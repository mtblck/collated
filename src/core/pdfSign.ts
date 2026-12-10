import { PDFArray, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } from '@cantoo/pdf-lib'
import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'

/**
 * Signs a finished PDF with a digital ID (#220, ADR 0053), in the export
 * worker: an incremental update adds an invisible signature field whose
 * `/Contents` is a CMS signature (adbe.pkcs7.detached, SHA-256) over every
 * byte but itself, so any later change shows. The key never leaves
 * WebCrypto (non-extractable); PKI.js builds the CMS.
 */

/** The ID to sign with: what core/digitalId.ts opened, posted to the worker. */
export interface SigningId {
  key: CryptoKey
  /** The signer's certificate first (DER). */
  chain: readonly Uint8Array[]
}

/** What the signature says besides who: as the person typed them, optional. */
export interface SigningDetails {
  reason?: string
  location?: string
}

const DATA = '1.2.840.113549.1.7.1'
const CONTENT_TYPE = '1.2.840.113549.1.9.3'
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4'
const SIGNING_TIME = '1.2.840.113549.1.9.5'
/** Ten digits: the largest byte offset a placeholder has room for. */
const PLACEHOLDER = 9_999_999_999

const plain = (u8: Uint8Array) => u8.slice().buffer

const encode = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))

const lastIndexOf = (bytes: Uint8Array, pattern: Uint8Array, before = bytes.length) => {
  for (let i = Math.min(before, bytes.length - pattern.length); i >= 0; i--) {
    let match = true
    for (let k = 0; k < pattern.length; k++) {
      if (bytes[i + k] !== pattern[k]) {
        match = false
        break
      }
    }
    if (match) return i
  }
  return -1
}

/** A PDF date for now, in UTC ("D:20261210120000Z"). */
const pdfNow = (now: Date) => `D:${now.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`

/** The CMS signature (DER) over `data`. */
const cmsSignature = async (id: SigningId, data: Uint8Array, now: Date) => {
  const certs = id.chain.map((der) => pkijs.Certificate.fromBER(plain(der)))
  const signer = certs[0]
  if (!signer) throw new Error('The ID has no certificate.')
  const digest = await crypto.subtle.digest('SHA-256', plain(data))
  const signed = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({ eContentType: DATA }),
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
              type: CONTENT_TYPE,
              values: [new asn1js.ObjectIdentifier({ value: DATA })],
            }),
            new pkijs.Attribute({
              type: SIGNING_TIME,
              // RFC 5652: UTCTime until 2049, GeneralizedTime from 2050.
              values: [
                now.getUTCFullYear() < 2050
                  ? new asn1js.UTCTime({ valueDate: now })
                  : new asn1js.GeneralizedTime({ valueDate: now }),
              ],
            }),
            new pkijs.Attribute({
              type: MESSAGE_DIGEST,
              values: [new asn1js.OctetString({ valueHex: digest })],
            }),
          ],
        }),
      }),
    ],
    certificates: certs,
  })
  await signed.sign(id.key, 0, 'SHA-256', plain(data))
  const content = new pkijs.ContentInfo({
    contentType: pkijs.ContentInfo.SIGNED_DATA,
    content: signed.toSchema(true),
  })
  return new Uint8Array(content.toSchema().toBER(false))
}

/**
 * The PDF signed: `bytes` with an incremental update holding the signature.
 * Nothing before it changes, so what was signed is exactly what was built.
 */
export const signPdf = async (
  bytes: Uint8Array,
  id: SigningId,
  details: SigningDetails = {},
  now = new Date(),
): Promise<Uint8Array> => {
  // Room for the signature: its certificates, its own few hundred bytes, and spare.
  const room = id.chain.reduce((n, c) => n + c.length, 0) + 4096
  const doc = await PDFDocument.load(bytes, { forIncrementalUpdate: true, updateMetadata: false })
  const page = doc.getPage(0)
  const signature = doc.context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: [0, PLACEHOLDER, PLACEHOLDER, PLACEHOLDER],
    Contents: PDFHexString.of('0'.repeat(room * 2)),
    M: PDFString.of(pdfNow(now)),
    ...(details.reason ? { Reason: PDFHexString.fromText(details.reason) } : {}),
    ...(details.location ? { Location: PDFHexString.fromText(details.location) } : {}),
  })
  const form = doc.catalog.getOrCreateAcroForm()
  const taken = new Set(form.getAllFields().map(([field]) => field.getFullyQualifiedName()))
  let name = 'Signature'
  for (let n = 2; taken.has(name); n++) name = `Signature ${String(n)}`
  const widget = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: PDFHexString.fromText(name),
      // Invisible: readers list it in their signature panel.
      Rect: [0, 0, 0, 0],
      F: 132,
      P: page.ref,
      V: doc.context.register(signature),
    }),
  )
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
  if (annots) annots.push(widget)
  else page.node.set(PDFName.of('Annots'), doc.context.obj([widget]))
  form.dict.set(PDFName.of('SigFlags'), PDFNumber.of(3))
  form.addField(widget)
  const out = new Uint8Array(await doc.commit())

  // Fill in the byte range, then sign everything but the hex string.
  const zeros = encode(`<${'0'.repeat(room * 2)}>`)
  const b = lastIndexOf(out, zeros)
  if (b < 0) throw new Error('The signature’s place wasn’t found.')
  const c = b + zeros.length
  const range = lastIndexOf(out, encode('/ByteRange'), b)
  const close = out.indexOf(0x5d, range)
  const width = close + 1 - range
  const filled = `/ByteRange [0 ${String(b)} ${String(c)} ${String(out.length - c)}]`
  if (range < 0 || filled.length > width) throw new Error('The signature’s range didn’t fit.')
  out.set(encode(filled.padEnd(width, ' ')), range)
  const data = new Uint8Array(b + out.length - c)
  data.set(out.subarray(0, b), 0)
  data.set(out.subarray(c), b)
  const der = await cmsSignature(id, data, now)
  if (der.length > room) throw new Error('The signature didn’t fit its place.')
  const hex = Array.from(der, (v) => v.toString(16).padStart(2, '0')).join('')
  out.set(encode(hex), b + 1)
  return out
}
