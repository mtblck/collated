import * as pkijs from 'pkijs'
import {
  findSignatures,
  pdfDate,
  signedBytes,
  type SignatureReport,
  type SignatureSpan,
} from '../core/pdfSignatures'
import { nameOf, plain, same, signerOf, verifies } from './cms'
import { checkDocumentTimestamp, timestampOf } from './timestampTokens'

/**
 * Checks a PDF's digital signatures on the device (#220, ADR 0052): for each,
 * whether what it signed is unchanged, who its ID names and who issued it,
 * and when it was signed. PKI.js reads the CMS and WebCrypto does the maths.
 * Nothing is sent, so no issuer is looked up: a signature that matches says
 * only that whoever held that ID signed these bytes.
 */

const SIGNING_TIME = '1.2.840.113549.1.9.5'
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4'
const TIMESTAMP_TOKEN = '1.2.840.113549.1.9.16.2.14'
const DETACHED = ['adbe.pkcs7.detached', 'ETSI.CAdES.detached', 'ETSI.RFC3161']

/** The signer's digest of what it signed. */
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

const kindOf = (span: SignatureSpan) =>
  span.subFilter === 'ETSI.RFC3161' ? ('timestamp' as const) : ('signature' as const)

const unreadable = (span: SignatureSpan): SignatureReport => ({
  kind: kindOf(span),
  verdict: 'unreadable',
  signer: '',
  issuer: '',
  selfMade: false,
  time: null,
  idDates: 'ok',
  reason: span.reason,
  location: span.location,
})

/** The CMS in a signature's /Contents and its first signer, or null if it can't be read. */
const readCms = (span: SignatureSpan) => {
  try {
    const content = pkijs.ContentInfo.fromBER(plain(span.contents))
    if (content.contentType !== pkijs.ContentInfo.SIGNED_DATA) return null
    const signed = new pkijs.SignedData({ schema: content.content })
    const info = signed.signerInfos[0]
    return info ? { signed, info } : null
  } catch {
    return null
  }
}

/** A detached signature with signed attributes: the file's own digest first, so a changed file is told apart from a bad signature. */
const matchesWithAttributes = async (
  signed: pkijs.SignedData,
  data: Uint8Array,
  hash: string,
  wanted: Uint8Array,
) => {
  const digest = new Uint8Array(await crypto.subtle.digest(hash, plain(data)))
  return same(digest, wanted) && (await verifies(signed, data))
}

/**
 * adbe.pkcs7.sha1: the signature covers a SHA-1 digest of the signed bytes,
 * carried as the CMS's own content.
 */
const matchesSha1 = async (signed: pkijs.SignedData, data: Uint8Array) => {
  const verified = await verifies(signed)
  const inner = signed.encapContentInfo.eContent?.getValue()
  const digest = await crypto.subtle.digest('SHA-1', plain(data))
  return verified && !!inner && same(digest, inner)
}

/** When the signer's device said it signed: the signing-time attribute, else the PDF's /M. */
const deviceTime = (info: pkijs.SignerInfo, span: SignatureSpan): SignatureReport['time'] => {
  const attr = info.signedAttrs?.attributes.find((a) => a.type === SIGNING_TIME)
  const value = (attr?.values[0] as { toDate?: () => Date } | undefined)?.toDate?.()
  const at = value ?? pdfDate(span.claimedTime)
  return at && Number.isFinite(at.getTime()) ? { at, source: 'device', by: '' } : null
}

/** A timestamp's time if a token in the signer info vouches for this signature, else the device's. */
const signatureTime = async (
  info: pkijs.SignerInfo,
  span: SignatureSpan,
): Promise<SignatureReport['time']> => {
  const token = info.unsignedAttrs?.attributes.find((a) => a.type === TIMESTAMP_TOKEN)
  if (token?.values[0]) {
    try {
      const stamped = await timestampOf(
        new pkijs.ContentInfo({ schema: token.values[0] }),
        info.signature.valueBlock.valueHexView,
      )
      if (stamped) return { ...stamped, source: 'timestamp' }
    } catch {
      // An unreadable timestamp vouches for nothing.
    }
  }
  return deviceTime(info, span)
}

/** Whether the ID was in its dates at the time given; with no time, nothing to hold them against. */
const idDatesAt = (signer: pkijs.Certificate | null, when: Date | undefined) =>
  !signer || !when
    ? 'ok'
    : when < signer.notBefore.value
      ? 'not-yet'
      : when > signer.notAfter.value
        ? 'expired'
        : 'ok'

/** Checks one signature against the file's bytes. */
export const checkSignature = async (
  bytes: Uint8Array,
  span: SignatureSpan,
): Promise<SignatureReport> => {
  const kind = kindOf(span)
  const detached = DETACHED.includes(span.subFilter)
  if (!detached && span.subFilter !== 'adbe.pkcs7.sha1') return unreadable(span)
  const cms = readCms(span)
  if (!cms) return unreadable(span)
  const { signed, info } = cms

  const data = signedBytes(bytes, span)
  const hash = hashName(info)
  if (!hash) return unreadable(span)
  let matches: boolean
  let stampedAt: Date | null = null
  try {
    const wanted = digestAttribute(info)
    if (kind === 'timestamp') {
      const checked = await checkDocumentTimestamp(signed, data)
      if (checked === 'unreadable') return unreadable(span)
      matches = checked.matches
      stampedAt = checked.genTime
    } else if (detached && wanted) {
      matches = await matchesWithAttributes(signed, data, hash, wanted)
    } else if (detached) {
      // A signature over the bytes themselves (no signed attributes). With content of
      // its own, PKI.js would verify that instead of the file, so it must carry none.
      if (signed.encapContentInfo.eContent) return unreadable(span)
      matches = await verifies(signed, data)
    } else {
      matches = await matchesSha1(signed, data)
    }
  } catch (error) {
    // PKI.js throws when what was signed doesn't match, as well as when it can't read.
    const reason = error as { signatureVerified?: boolean | null }
    if (reason.signatureVerified === false) matches = false
    else return unreadable(span)
  }
  // The certificate the signature names, not just the first in the set (it may be a CA's).
  const signer = await signerOf(signed, info).catch(() => null)

  // When: a timestamp's time if one vouches for this, else what the signer's device said.
  const time: SignatureReport['time'] =
    kind === 'timestamp'
      ? stampedAt && matches
        ? { at: stampedAt, source: 'timestamp', by: signer ? nameOf(signer.subject) : '' }
        : null
      : await signatureTime(info, span)

  return {
    kind,
    verdict: !matches ? 'changed' : span.wholeFile ? 'intact' : 'added-to',
    signer: signer ? nameOf(signer.subject) : '',
    issuer: signer ? nameOf(signer.issuer) : '',
    selfMade: !!signer && signer.subject.isEqual(signer.issuer),
    time,
    idDates: idDatesAt(signer, time?.at),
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
