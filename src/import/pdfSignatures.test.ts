// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { describe, expect, it } from 'vitest'
import { openDigitalId } from '../core/digitalId'
import { derLength, findSignatures, pdfDate, pdfStringAt, signedBytes } from '../core/pdfSignatures'
import { checkPdfSignatures } from './pdfSignatures'

const fixtureFile = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, `../../tests/fixtures/${name}`)))
const fixture = (name: string) => fixtureFile(`${name}.pdf`)

/** `bytes` with its first signature's /Contents replaced by `der` (zero-padded, as signers leave it). */
const withContents = (bytes: Uint8Array, der: Uint8Array) => {
  const out = bytes.slice()
  const span = findSignatures(out)[0]
  if (!span) throw new Error('no signature')
  const room = span.byteRange[2] - span.byteRange[1] - 2
  const hex = Array.from(der, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .padEnd(room, '0')
  if (hex.length > room) throw new Error('no room')
  const start = span.byteRange[1] + 1
  for (let k = 0; k < hex.length; k++) out[start + k] = hex.charCodeAt(k)
  return out
}

/** A CMS with no signed attributes that signs `content` and carries it inside, by the test ID. */
const bareSignatureOver = async (content: Uint8Array) => {
  const id = await openDigitalId(fixtureFile('id-rsa.p12'), 'collated')
  const certs = id.chain.map((der) => pkijs.Certificate.fromBER(der.slice().buffer))
  const signer = certs[0]
  if (!signer) throw new Error('no certificate')
  const signed = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({
      eContentType: '1.2.840.113549.1.7.1',
      eContent: new asn1js.OctetString({ valueHex: content.slice().buffer }),
    }),
    signerInfos: [
      new pkijs.SignerInfo({
        version: 1,
        sid: new pkijs.IssuerAndSerialNumber({
          issuer: signer.issuer,
          serialNumber: signer.serialNumber,
        }),
      }),
    ],
    certificates: certs,
  })
  await signed.sign(id.key, 0, 'SHA-256')
  const info = new pkijs.ContentInfo({
    contentType: pkijs.ContentInfo.SIGNED_DATA,
    content: signed.toSchema(true),
  })
  return new Uint8Array(info.toSchema().toBER(false))
}

/**
 * A document-timestamp token over `data` made with the test ID, whose signed
 * content-type attribute says `signedType` (TSTInfo in a real one).
 */
const tokenSignedAs = async (data: Uint8Array, signedType: string) => {
  const id = await openDigitalId(fixtureFile('id-rsa.p12'), 'collated')
  const certs = id.chain.map((der) => pkijs.Certificate.fromBER(der.slice().buffer))
  const signer = certs[0]
  if (!signer) throw new Error('no certificate')
  const tst = new pkijs.TSTInfo({
    version: 1,
    policy: '1.2.3.4',
    messageImprint: new pkijs.MessageImprint({
      hashAlgorithm: new pkijs.AlgorithmIdentifier({ algorithmId: '2.16.840.1.101.3.4.2.1' }),
      hashedMessage: new asn1js.OctetString({
        valueHex: await crypto.subtle.digest('SHA-256', data.slice().buffer),
      }),
    }),
    serialNumber: new asn1js.Integer({ value: 7 }),
    genTime: new Date('2001-02-03T04:05:06Z'),
  })
  const tstDer = tst.toSchema().toBER(false)
  const signed = new pkijs.SignedData({
    version: 3,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({
      eContentType: '1.2.840.113549.1.9.16.1.4',
      eContent: new asn1js.OctetString({ valueHex: tstDer }),
    }),
    signerInfos: [
      new pkijs.SignerInfo({
        version: 1,
        sid: new pkijs.IssuerAndSerialNumber({
          issuer: signer.issuer,
          serialNumber: signer.serialNumber,
        }),
        signedAttrs: new pkijs.SignedAndUnsignedAttributes({
          type: 0,
          attributes: [
            new pkijs.Attribute({
              type: '1.2.840.113549.1.9.3',
              values: [new asn1js.ObjectIdentifier({ value: signedType })],
            }),
            new pkijs.Attribute({
              type: '1.2.840.113549.1.9.4',
              values: [
                new asn1js.OctetString({ valueHex: await crypto.subtle.digest('SHA-256', tstDer) }),
              ],
            }),
          ],
        }),
      }),
    ],
    certificates: certs,
  })
  await signed.sign(id.key, 0, 'SHA-256')
  const info = new pkijs.ContentInfo({
    contentType: pkijs.ContentInfo.SIGNED_DATA,
    content: signed.toSchema(true),
  })
  return new Uint8Array(info.toSchema().toBER(false))
}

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
    expect(forged?.verdict).toBe('unreadable')
    expect(forged?.time).toBeNull()
    const [retypedOnly] = await checkPdfSignatures(retyped(fixture('timestamp')))
    expect(retypedOnly?.verdict).toBe('unreadable')
    expect(retypedOnly?.time).toBeNull()
    // A real token over some other signature, retyped: still no timestamp time.
    const [reused] = await checkPdfSignatures(retyped(fixture('signed-wrong-timestamp')))
    expect(reused?.verdict).toBe('intact')
    expect(reused?.time?.source).toBe('device')
  })

  it('says a document timestamp it can’t read is unreadable, not changed', async () => {
    const bytes = fixture('timestamp')
    const span = findSignatures(bytes)[0]
    if (!span) throw new Error('no signature')
    // The TSTInfo's own SEQUENCE tag, just after its OCTET STRING wrapper, made a SET.
    const der = span.contents.slice()
    const at = der.findIndex((_, i) => TST_INFO.every((v, k) => der[i + k] === v))
    const seq = der.indexOf(0x30, der.indexOf(0x04, at + TST_INFO.length))
    der[seq] = 0x31
    const [report] = await checkPdfSignatures(withContents(bytes, der))
    expect(report).toMatchObject({ kind: 'timestamp', verdict: 'unreadable' })
  })

  it('refuses a signature without signed attributes that carries content of its own', async () => {
    // Signs other bytes and carries them: checked over those, it would read as intact.
    const [report] = await checkPdfSignatures(
      withContents(fixture('signed'), await bareSignatureOver(Uint8Array.of(1, 2, 3))),
    )
    expect(report?.verdict).toBe('unreadable')
  })

  it('takes a token’s time only when its signer signed it as a timestamp', async () => {
    const bytes = fixture('timestamp')
    const span = findSignatures(bytes)[0]
    if (!span) throw new Error('no signature')
    const data = signedBytes(bytes, span)
    // Signed as a TSTInfo: a timestamp (by a self-made ID here, which the report says).
    const [real] = await checkPdfSignatures(
      withContents(bytes, await tokenSignedAs(data, '1.2.840.113549.1.9.16.1.4')),
    )
    expect(real).toMatchObject({ verdict: 'intact', time: { source: 'timestamp' } })
    // Signed as plain data, with TSTInfo only in the unsigned type: vouches for nothing.
    const [other] = await checkPdfSignatures(
      withContents(bytes, await tokenSignedAs(data, '1.2.840.113549.1.7.1')),
    )
    expect(other?.verdict).toBe('unreadable')
    expect(other?.time).toBeNull()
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
