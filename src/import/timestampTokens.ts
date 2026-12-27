import * as pkijs from 'pkijs'
import { nameOf, plain, same, signerOf, verifies } from './cms'

/**
 * RFC 3161 timestamp tokens (#220, ADR 0052): a TSA's signed TSTInfo, which
 * vouches that the bytes it imprints existed at its genTime.
 *
 * A token counts only when its content type says TSTInfo both where it is
 * signed and where it isn't, and its imprint is the hash of what it stamps.
 * PKI.js checks the imprint only when the unsigned type says TSTInfo, and
 * otherwise verifies the token over its own content, so a token with that
 * byte changed would otherwise vouch for anything.
 */

const CONTENT_TYPE = '1.2.840.113549.1.9.3'
const TST_INFO = '1.2.840.113549.1.9.16.1.4'

/** The content type a signer info's signed attributes vouch for, if it has any. */
const signedContentType = (info: pkijs.SignerInfo): string | null => {
  const attr = info.signedAttrs?.attributes.find((a) => a.type === CONTENT_TYPE)
  const value = attr?.values[0] as { getValue?: () => string } | undefined
  return typeof value?.getValue === 'function' ? value.getValue() : null
}

/**
 * A token's TSTInfo checked against `imprinted`: the TSTInfo when its imprint
 * matches, 'mismatch' when it is a readable TSTInfo over other bytes, and
 * 'unreadable' when it isn't a TSTInfo that can be read at all.
 */
export const readTstInfo = async (
  signed: pkijs.SignedData,
  imprinted: Uint8Array,
): Promise<pkijs.TSTInfo | 'mismatch' | 'unreadable'> => {
  const info = signed.signerInfos[0]
  const content = signed.encapContentInfo.eContent
  if (!info || !content) return 'unreadable'
  if (signed.encapContentInfo.eContentType !== TST_INFO) return 'unreadable'
  if (signedContentType(info) !== TST_INFO) return 'unreadable'
  try {
    const tst = pkijs.TSTInfo.fromBER(content.getValue())
    const algorithm = pkijs.getAlgorithmByOID(tst.messageImprint.hashAlgorithm.algorithmId)
    if (!('name' in algorithm)) return 'unreadable'
    const digest = await crypto.subtle.digest(algorithm.name, plain(imprinted))
    return same(digest, tst.messageImprint.hashedMessage.valueBlock.valueHexView) ? tst : 'mismatch'
  } catch {
    return 'unreadable'
  }
}

/** A token's time, if it vouches for `imprinted` (the signature it stamps) and its own signature holds. */
export const timestampOf = async (token: pkijs.ContentInfo, imprinted: Uint8Array) => {
  try {
    const signed = new pkijs.SignedData({ schema: token.content })
    const tst = await readTstInfo(signed, imprinted)
    if (typeof tst === 'string') return null
    if (!(await verifies(signed, imprinted))) return null
    const info = signed.signerInfos[0]
    const stamper = info ? await signerOf(signed, info) : null
    return { at: tst.genTime, by: stamper ? nameOf(stamper.subject) : '' }
  } catch {
    return null
  }
}

/**
 * A document timestamp (ETSI.RFC3161) over `data`: whether it vouches for
 * these bytes, and its time when it does. Throws as PKI.js does when its own
 * signature doesn't hold; 'unreadable' when it isn't a TSTInfo.
 */
export const checkDocumentTimestamp = async (
  signed: pkijs.SignedData,
  data: Uint8Array,
): Promise<{ matches: boolean; genTime: Date | null } | 'unreadable'> => {
  const tst = await readTstInfo(signed, data)
  if (tst === 'unreadable') return 'unreadable'
  if (tst === 'mismatch') return { matches: false, genTime: null }
  const matches = await verifies(signed, data)
  return { matches, genTime: matches ? tst.genTime : null }
}
