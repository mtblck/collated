import * as pkijs from 'pkijs'

/** Small CMS helpers shared by the signature and timestamp checks (#220, ADR 0052). */

const CN = '2.5.4.3'
const O = '2.5.4.10'
const EMAIL = '1.2.840.113549.1.9.1'

export const plain = (u8: Uint8Array) => u8.slice().buffer

export const same = (a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array) => {
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  return x.length === y.length && x.every((v, i) => v === y[i])
}

/** A name's common name, else its organisation, else its email. */
export const nameOf = (name: pkijs.RelativeDistinguishedNames): string => {
  for (const oid of [CN, O, EMAIL]) {
    const found = name.typesAndValues.find((t) => t.type === oid)
    const value: unknown = (found?.value as { valueBlock?: { value?: unknown } } | undefined)
      ?.valueBlock?.value
    if (typeof value === 'string' && value.trim())
      return Array.from(value.trim()).slice(0, 200).join('')
  }
  return ''
}

/** The certificate a signer info names (by issuer and serial number, or by key id), as PKI.js finds it. */
export const signerOf = async (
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

/** PKI.js's verify of signer 0 over `data`, without a chain (nothing is looked up). */
export const verifies = async (signed: pkijs.SignedData, data?: Uint8Array) =>
  (
    await signed.verify({
      signer: 0,
      ...(data ? { data: plain(data) } : {}),
      extendedMode: true,
      checkChain: false,
    })
  ).signatureVerified === true
