import * as pkijs from 'pkijs'
import {
  findSignatures,
  pdfDate,
  signedBytes,
  type SignatureReport,
  type SignatureSpan,
} from '../core/pdfSignatures'

/**
 * Checks a PDF's digital signatures on the device (#220, ADR 0052): for each,
 * whether what it signed is unchanged, who its ID names and who issued it,
 * and when it was signed. PKI.js reads the CMS and WebCrypto does the maths.
 * Nothing is sent, so no issuer is looked up: a signature that matches says
 * only that whoever held that ID signed these bytes.
 */

const CN = '2.5.4.3'
const O = '2.5.4.10'
const EMAIL = '1.2.840.113549.1.9.1'
const SIGNING_TIME = '1.2.840.113549.1.9.5'
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4'
const TIMESTAMP_TOKEN = '1.2.840.113549.1.9.16.2.14'
const CONTENT_TYPE = '1.2.840.113549.1.9.3'
const TST_INFO = '1.2.840.113549.1.9.16.1.4'

const plain = (u8: Uint8Array) => u8.slice().buffer

/** A name's common name, else its organisation, else its email. */
const nameOf = (name: pkijs.RelativeDistinguishedNames): string => {
  for (const oid of [CN, O, EMAIL]) {
    const found = name.typesAndValues.find((t) => t.type === oid)
    const value: unknown = (found?.value as { valueBlock?: { value?: unknown } } | undefined)
      ?.valueBlock?.value
    if (typeof value === 'string' && value.trim())
      return Array.from(value.trim()).slice(0, 200).join('')
  }
  return ''
}

const same = (a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array) => {
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  return x.length === y.length && x.every((v, i) => v === y[i])
}

/** The signer's digest of what it signed, and the name of the hash. */
const digestAttribute = (info: pkijs.SignerInfo) => {
  const attr = info.signedAttrs?.attributes.find((a) => a.type === MESSAGE_DIGEST)
  const value = (attr?.values[0] as { valueBlock?: { valueHexView?: Uint8Array } } | undefined)
    ?.valueBlock?.valueHexView
  return value ? value.slice() : null
}

const hashName = (info: pkijs.SignerInfo): string | null => {
  const found = pkijs.getAlgorithmByOID(info.digestAlgorithm.algorithmId)
  return 'name' in found ? found.name : null
}

/** The certificate a signer info names (by issuer and serial number, or by key id), as PKI.js finds it. */
const signerOf = async (
  signed: pkijs.SignedData,
  info: pkijs.SignerInfo,
): Promise<pkijs.Certificate | null> => {
  const certs = (signed.certificates ?? []).filter(
    (c): c is pkijs.Certificate => c instanceof pkijs.Certificate,
  )
  const sid: unknown = info.sid
  if (sid instanceof pkijs.IssuerAndSerialNumber) {
    return (
      certs.find((c) => c.issuer.isEqual(sid.issuer) && c.serialNumber.isEqual(sid.serialNumber)) ??
      null
    )
  }
  const block = sid as {
    idBlock?: { isConstructed?: boolean }
    valueBlock?: {
      valueHexView?: Uint8Array
      value?: { valueBlock: { valueHexView: Uint8Array } }[]
    }
  }
  const keyId = block.idBlock?.isConstructed
    ? block.valueBlock?.value?.[0]?.valueBlock.valueHexView
    : block.valueBlock?.valueHexView
  if (!keyId) return null
  for (const cert of certs) {
    const key = cert.subjectPublicKeyInfo.subjectPublicKey.valueBlock.valueHexView
    if (same(await crypto.subtle.digest('SHA-1', plain(key)), keyId)) return cert
  }
  return null
}

/**
 * The content type a signer info's signed attributes vouch for, if it has any.
 * The eContentType beside it is not signed, so only this one counts.
 */
const signedContentType = (info: pkijs.SignerInfo): string | null => {
  const attr = info.signedAttrs?.attributes.find((a) => a.type === CONTENT_TYPE)
  const value = attr?.values[0] as { getValue?: () => string } | undefined
  return typeof value?.getValue === 'function' ? value.getValue() : null
}

/**
 * A timestamp token's TSTInfo, only if the token really is one: its content
 * type says TSTInfo both where it's signed and where it isn't, and the imprint
 * it carries is the hash of `imprinted`. PKI.js checks the imprint only when
 * the unsigned type says TSTInfo, and otherwise verifies the token over its own
 * content, so a token with that one byte changed would vouch for anything.
 */
const tstInfoOf = async (signed: pkijs.SignedData, imprinted: Uint8Array) => {
  const info = signed.signerInfos[0]
  const content = signed.encapContentInfo.eContent
  if (!info || !content) return null
  if (signed.encapContentInfo.eContentType !== TST_INFO) return null
  if (signedContentType(info) !== TST_INFO) return null
  const tst = pkijs.TSTInfo.fromBER(content.getValue())
  const algorithm = pkijs.getAlgorithmByOID(tst.messageImprint.hashAlgorithm.algorithmId)
  if (!('name' in algorithm)) return null
  const digest = await crypto.subtle.digest(algorithm.name, plain(imprinted))
  return same(digest, tst.messageImprint.hashedMessage.valueBlock.valueHexView) ? tst : null
}

/** A timestamp token's time, if it vouches for `imprinted` (the signature it stamps) and its own signature holds. */
const timestampOf = async (token: pkijs.ContentInfo, imprinted: Uint8Array) => {
  try {
    const signed = new pkijs.SignedData({ schema: token.content })
    const tst = await tstInfoOf(signed, imprinted)
    if (!tst) return null
    const result = await signed.verify({
      signer: 0,
      data: plain(imprinted),
      extendedMode: true,
      checkChain: false,
    })
    if (!result.signatureVerified) return null
    const info = signed.signerInfos[0]
    const stamper = info ? await signerOf(signed, info) : null
    return { at: tst.genTime, by: stamper ? nameOf(stamper.subject) : '' }
  } catch {
    return null
  }
}

const unreadable = (span: SignatureSpan): SignatureReport => ({
  kind: 'signature',
  verdict: 'unreadable',
  signer: '',
  issuer: '',
  selfMade: false,
  time: null,
  idDates: 'ok',
  reason: span.reason,
  location: span.location,
})

/** Checks one signature against the file's bytes. */
export const checkSignature = async (
  bytes: Uint8Array,
  span: SignatureSpan,
): Promise<SignatureReport> => {
  const kind = span.subFilter === 'ETSI.RFC3161' ? 'timestamp' : 'signature'
  const detached = ['adbe.pkcs7.detached', 'ETSI.CAdES.detached', 'ETSI.RFC3161'].includes(
    span.subFilter,
  )
  if (!detached && span.subFilter !== 'adbe.pkcs7.sha1') return unreadable(span)
  let signed: pkijs.SignedData
  let info: pkijs.SignerInfo | undefined
  try {
    const content = pkijs.ContentInfo.fromBER(plain(span.contents))
    if (content.contentType !== pkijs.ContentInfo.SIGNED_DATA) return unreadable(span)
    signed = new pkijs.SignedData({ schema: content.content })
    info = signed.signerInfos[0]
  } catch {
    return unreadable(span)
  }
  if (!info) return unreadable(span)

  const data = signedBytes(bytes, span)
  const hash = hashName(info)
  if (!hash) return unreadable(span)
  let matches: boolean
  try {
    const wanted = digestAttribute(info)
    if (kind === 'signature' && detached && wanted) {
      // What it signed first: a changed file is told apart from a bad signature.
      const digest = new Uint8Array(await crypto.subtle.digest(hash, plain(data)))
      matches =
        same(digest, wanted) &&
        (
          await signed.verify({
            signer: 0,
            data: plain(data),
            extendedMode: true,
            checkChain: false,
          })
        ).signatureVerified === true
    } else if (kind === 'timestamp') {
      // A document timestamp: a real TSTInfo whose imprint is these bytes, signed by the TSA.
      const tst = await tstInfoOf(signed, data).catch(() => null)
      if (!tst) {
        // A token that isn't a TSTInfo vouches for nothing; one over other bytes is a changed file.
        if (signed.encapContentInfo.eContentType !== TST_INFO || !signed.encapContentInfo.eContent)
          return unreadable(span)
        if (signedContentType(info) !== TST_INFO) return unreadable(span)
        matches = false
      } else {
        const result = await signed.verify({
          signer: 0,
          data: plain(data),
          extendedMode: true,
          checkChain: false,
        })
        matches = result.signatureVerified === true
      }
    } else if (detached) {
      // A signature over the bytes themselves (no signed attributes). With content of its
      // own, PKI.js would verify that instead of the file, so it must carry none.
      if (signed.encapContentInfo.eContent) return unreadable(span)
      const result = await signed.verify({
        signer: 0,
        data: plain(data),
        extendedMode: true,
        checkChain: false,
      })
      matches = result.signatureVerified === true
    } else {
      // adbe.pkcs7.sha1: the signature covers a SHA-1 digest of the signed bytes.
      const result = await signed.verify({ signer: 0, extendedMode: true, checkChain: false })
      const inner = signed.encapContentInfo.eContent?.getValue()
      const digest = await crypto.subtle.digest('SHA-1', plain(data))
      matches = result.signatureVerified === true && !!inner && same(digest, inner)
    }
  } catch (error) {
    // PKI.js throws when what was signed doesn't match, as well as when it can't read.
    const reason = error as { signatureVerified?: boolean | null }
    if (reason.signatureVerified === false) matches = false
    else return unreadable(span)
  }
  // The certificate the signature names, not just the first in the set (it may be a CA's).
  const signer = await signerOf(signed, info).catch(() => null)

  // When: a timestamp's time if one vouches for this signature, else what the signer's device said.
  let time: SignatureReport['time'] = null
  if (kind === 'timestamp') {
    const genTime = signed.encapContentInfo.eContent
      ? (() => {
          try {
            return pkijs.TSTInfo.fromBER(signed.encapContentInfo.eContent.getValue()).genTime
          } catch {
            return null
          }
        })()
      : null
    if (genTime && matches)
      time = { at: genTime, source: 'timestamp', by: signer ? nameOf(signer.subject) : '' }
  } else {
    const token = info.unsignedAttrs?.attributes.find((a) => a.type === TIMESTAMP_TOKEN)
    if (token?.values[0]) {
      try {
        const stamped = await timestampOf(
          new pkijs.ContentInfo({ schema: token.values[0] }),
          info.signature.valueBlock.valueHexView,
        )
        if (stamped) time = { ...stamped, source: 'timestamp' }
      } catch {
        // An unreadable timestamp vouches for nothing.
      }
    }
    if (!time) {
      const attr = info.signedAttrs?.attributes.find((a) => a.type === SIGNING_TIME)
      const value = (attr?.values[0] as { toDate?: () => Date } | undefined)?.toDate?.()
      const at = value ?? pdfDate(span.claimedTime)
      if (at && Number.isFinite(at.getTime())) time = { at, source: 'device', by: '' }
    }
  }

  // With no time at all, there's nothing to hold the ID's dates against.
  const when = time?.at
  const idDates: SignatureReport['idDates'] =
    !signer || !when
      ? 'ok'
      : when < signer.notBefore.value
        ? 'not-yet'
        : when > signer.notAfter.value
          ? 'expired'
          : 'ok'
  return {
    kind,
    verdict: !matches ? 'changed' : span.wholeFile ? 'intact' : 'added-to',
    signer: signer ? nameOf(signer.subject) : '',
    issuer: signer ? nameOf(signer.issuer) : '',
    selfMade: !!signer && signer.subject.isEqual(signer.issuer),
    time,
    idDates,
    reason: span.reason,
    location: span.location,
  }
}

/** Every signature in a PDF, checked, in the order they were made. */
export const checkPdfSignatures = async (bytes: Uint8Array): Promise<SignatureReport[]> => {
  const reports: SignatureReport[] = []
  for (const span of findSignatures(bytes)) reports.push(await checkSignature(bytes, span))
  return reports
}
