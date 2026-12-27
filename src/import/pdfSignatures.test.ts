// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { derLength, findSignatures, pdfDate, pdfStringAt } from '../core/pdfSignatures'
import { checkPdfSignatures } from './pdfSignatures'

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, `../../tests/fixtures/${name}.pdf`)))

/** The DER of the TSTInfo content type, whose last byte names it. */
const TST_INFO = [0x06, 0x0b, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x10, 0x01, 0x04]

/** A copy of `bytes` whose first signature's unsigned TSTInfo content type names something else. */
const retyped = (bytes: Uint8Array) => {
  const out = bytes.slice()
  const span = findSignatures(out)[0]
  if (!span) throw new Error('no signature')
  const der = span.contents.slice()
  const at = der.findIndex((_, i) => TST_INFO.every((v, k) => der[i + k] === v))
  if (at < 0) throw new Error('no TSTInfo')
  der[at + TST_INFO.length - 1] = 0x05
  const hex = Array.from(der, (b) => b.toString(16).padStart(2, '0')).join('')
  const start = span.byteRange[1] + 1
  for (let k = 0; k < hex.length; k++) out[start + k] = hex.charCodeAt(k)
  return out
}

/** A copy of `bytes` with the first `from` written over as `to` (same length). */
const edited = (bytes: Uint8Array, from: string, to: string) => {
  const out = bytes.slice()
  const at = Buffer.from(out).toString('latin1').indexOf(from)
  if (at < 0) throw new Error(`no ${from}`)
  for (let k = 0; k < to.length; k++) out[at + k] = to.charCodeAt(k)
  return out
}

describe('checking a PDF’s signatures (#220)', () => {
  it('finds a signature, who signed and that nothing changed since', async () => {
    const [report, ...rest] = await checkPdfSignatures(fixture('signed'))
    expect(rest).toEqual([])
    expect(report).toMatchObject({
      kind: 'signature',
      verdict: 'intact',
      signer: 'Ana Garcia',
      issuer: 'Ana Garcia',
      selfMade: true,
      idDates: 'ok',
      reason: 'I agree to the lease',
      location: 'Boston',
    })
    // The device's own clock (openssl's signing time), not a timestamp.
    expect(report?.time?.source).toBe('device')
  })

  it('tells a file with more added after signing from one changed', async () => {
    const [edited] = await checkPdfSignatures(fixture('signed-then-edited'))
    expect(edited?.verdict).toBe('added-to')
    const [tampered] = await checkPdfSignatures(fixture('signed-tampered'))
    expect(tampered?.verdict).toBe('changed')
    expect(tampered?.signer).toBe('Ana Garcia')
  })

  it('checks each of several signatures in the order they were made', async () => {
    const reports = await checkPdfSignatures(fixture('signed-twice'))
    expect(reports.map((r) => [r.signer, r.verdict])).toEqual([
      ['Ana Garcia', 'added-to'],
      ['Ben Okafor', 'intact'],
    ])
  })

  it('finds nothing in an unsigned PDF, and skips ranges that don’t fit the file', async () => {
    expect(await checkPdfSignatures(fixture('form'))).toEqual([])
    const fake = new TextEncoder().encode('%PDF-1.7\n/ByteRange [0 10 20 999999] <00>')
    expect(findSignatures(fake)).toEqual([])
  })

  it('says a signature that can’t be read is unreadable, not changed', async () => {
    const bytes = fixture('signed')
    const [span] = findSignatures(bytes)
    const broken = bytes.slice()
    // Garble the signature's own bytes (the hex in the gap).
    const at = (span?.byteRange[1] ?? 0) + 3
    broken.set(new TextEncoder().encode('ffff'), at)
    const [report] = await checkPdfSignatures(broken)
    expect(report?.verdict).toBe('unreadable')
  })

  it('dates a signature by a timestamp token only when the token is over that signature', async () => {
    const [stamped] = await checkPdfSignatures(fixture('signed-timestamped'))
    expect(stamped).toMatchObject({ verdict: 'intact', signer: 'Ana Garcia' })
    expect(stamped?.time).toMatchObject({ source: 'timestamp', by: 'Collated test TSA' })
    // A real token, but over some other signature: it vouches for nothing here.
    const [wrong] = await checkPdfSignatures(fixture('signed-wrong-timestamp'))
    expect(wrong?.verdict).toBe('intact')
    expect(wrong?.time?.source).toBe('device')
  })

  it('reads a document timestamp as a timestamp, not a signature', async () => {
    const [report, ...rest] = await checkPdfSignatures(fixture('timestamp'))
    expect(rest).toEqual([])
    expect(report).toMatchObject({
      kind: 'timestamp',
      verdict: 'intact',
      signer: 'Collated test TSA',
    })
    expect(report?.time).toMatchObject({ source: 'timestamp', by: 'Collated test TSA' })
  })

  it('never takes a token whose content type was changed as a timestamp', async () => {
    // A document timestamp over an edited file, with the token's unsigned type retyped.
    const changed = edited(fixture('timestamp'), 'Boston', 'Moston')
    const [plainEdit] = await checkPdfSignatures(changed)
    expect(plainEdit?.verdict).toBe('changed')
    const [forged] = await checkPdfSignatures(retyped(changed))
    expect(forged?.verdict).not.toBe('intact')
    expect(forged?.time).toBeNull()
    const [retypedOnly] = await checkPdfSignatures(retyped(fixture('timestamp')))
    expect(retypedOnly?.verdict).not.toBe('intact')
    // A real token over some other signature, retyped: still no timestamp time.
    const [reused] = await checkPdfSignatures(retyped(fixture('signed-wrong-timestamp')))
    expect(reused?.verdict).toBe('intact')
    expect(reused?.time?.source).toBe('device')
  })

  it('finds the signer by key id as well as by issuer and serial', async () => {
    const [report] = await checkPdfSignatures(fixture('signed-keyid'))
    expect(report).toMatchObject({ verdict: 'intact', signer: 'Ana Garcia' })
  })

  it('checks older adbe.pkcs7.sha1 signatures, and catches a change in one', async () => {
    const [intact] = await checkPdfSignatures(fixture('signed-sha1'))
    expect(intact).toMatchObject({ verdict: 'intact', signer: 'Ana Garcia' })
    const [tampered] = await checkPdfSignatures(fixture('signed-sha1-tampered'))
    expect(tampered).toMatchObject({ verdict: 'changed', signer: 'Ana Garcia' })
  })

  it('reads PDF strings, dates and DER lengths', () => {
    expect(pdfStringAt('/Name (A \\(B\\) \\101)', 6)).toBe('A (B) A')
    expect(pdfStringAt(' <FEFF0041004E>', 0)).toBe('AN')
    expect(pdfStringAt('(line\\nbreak)', 0)).toBe('line break')
    expect(pdfDate("D:20261201120000+01'00'")?.toISOString()).toBe('2026-12-01T11:00:00.000Z')
    expect(pdfDate('D:2026')?.toISOString()).toBe('2026-01-01T00:00:00.000Z')
    expect(pdfDate('nonsense')).toBeNull()
    expect(derLength(Uint8Array.of(0x30, 0x82, 0x01, 0x00))).toBe(260)
    expect(derLength(Uint8Array.of(0x30, 0x05))).toBe(7)
  })
})
