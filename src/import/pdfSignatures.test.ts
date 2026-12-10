// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { derLength, findSignatures, pdfDate, pdfStringAt } from '../core/pdfSignatures'
import { checkPdfSignatures } from './pdfSignatures'

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, `../../tests/fixtures/${name}.pdf`)))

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
