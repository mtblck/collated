import * as pkijs from 'pkijs'

/**
 * Opening a digital ID (#220, ADR 0053): a .p12/.pfx file and its password
 * give a private key and its certificate chain. The key is imported into
 * WebCrypto as non-extractable, so nothing (Collated included) can read it
 * back out; it can be posted to the export worker to sign, and it's gone
 * with the tab. The file's bytes and password are dropped once it's open.
 * PKI.js reads the PKCS#12 and WebCrypto does the decryption.
 */

/** What signing needs and what the person is told about the ID. */
export interface DigitalId {
  /** Non-extractable, `sign` only. */
  key: CryptoKey
  /** The signer's certificate first, then any others the file holds (DER). */
  chain: Uint8Array[]
  /** Who it names, and who issued it ('' if it names nothing readable). */
  signer: string
  issuer: string
  /** It names itself as its issuer: anyone could have made it. */
  selfMade: boolean
  notBefore: Date
  notAfter: Date
}

/** Why an ID couldn't be opened, in words for the person. */
export class DigitalIdError extends Error {
  override name = 'DigitalIdError'
}

const KEY_BAG = '1.2.840.113549.1.12.10.1.1'
const SHROUDED_KEY_BAG = '1.2.840.113549.1.12.10.1.2'
const CERT_BAG = '1.2.840.113549.1.12.10.1.3'
const X509 = '1.2.840.113549.1.9.22.1'
const RSA = '1.2.840.113549.1.1.1'
const EC = '1.2.840.10045.2.1'
const CURVES: Record<string, string> = {
  '1.2.840.10045.3.1.7': 'P-256',
  '1.3.132.0.34': 'P-384',
  '1.3.132.0.35': 'P-521',
}
/** PKCS#12's own encryption schemes (RC2, RC4, Triple DES): browsers have none of them. */
const LEGACY_PBE = '1.2.840.113549.1.12.1.'
const CN = '2.5.4.3'
const O = '2.5.4.10'
const EMAIL = '1.2.840.113549.1.9.1'

const plain = (u8: Uint8Array) => u8.slice().buffer

/** A name's common name, else its organisation, else its email. */
export const nameOf = (name: pkijs.RelativeDistinguishedNames): string => {
  for (const oid of [CN, O, EMAIL]) {
    const found = name.typesAndValues.find((t) => t.type === oid)
    const value: unknown = (found?.value as { valueBlock?: { value?: unknown } } | undefined)
      ?.valueBlock?.value
    if (typeof value === 'string' && value.trim()) {
      return Array.from(value.trim()).slice(0, 200).join('')
    }
  }
  return ''
}

/** The WebCrypto algorithm a PKCS#8 key imports as, and signs with. */
const algorithmOf = (info: pkijs.PrivateKeyInfo): RsaHashedImportParams | EcKeyImportParams => {
  const { algorithmId } = info.privateKeyAlgorithm
  const params: unknown = info.privateKeyAlgorithm.algorithmParams
  if (algorithmId === RSA) return { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
  if (algorithmId === EC) {
    const curve = CURVES[String((params as { valueBlock?: unknown } | undefined)?.valueBlock)]
    if (curve) return { name: 'ECDSA', namedCurve: curve }
  }
  throw new DigitalIdError(
    'This ID’s key is of a kind Collated can’t sign with yet. RSA and the common elliptic-curve keys work.',
  )
}

/** Whether `key` signs what `cert`'s public key checks: the pair belong together. */
const pairs = async (key: CryptoKey, cert: pkijs.Certificate, algorithm: Algorithm) => {
  const probe = crypto.getRandomValues(new Uint8Array(32))
  const sign = algorithm.name === 'ECDSA' ? { name: 'ECDSA', hash: 'SHA-256' } : algorithm
  const signature = await crypto.subtle.sign(sign, key, probe)
  try {
    const publicKey = await cert.getPublicKey({ algorithm: { algorithm, usages: ['verify'] } })
    return await crypto.subtle.verify(sign, publicKey, signature, probe)
  } catch {
    return false
  }
}

/**
 * Opens a .p12/.pfx with its password: its key (made non-extractable) and
 * the certificate that goes with it, with any others it holds after it.
 * Throws a DigitalIdError saying what's wrong in words.
 */
export const openDigitalId = async (bytes: Uint8Array, password: string): Promise<DigitalId> => {
  let pfx: pkijs.PFX
  try {
    pfx = pkijs.PFX.fromBER(plain(bytes))
  } catch {
    throw new DigitalIdError('That file isn’t a digital ID: choose a .p12 or .pfx file.')
  }
  const secret = plain(new TextEncoder().encode(password))
  const keys: pkijs.PrivateKeyInfo[] = []
  const certs: pkijs.Certificate[] = []
  try {
    // The file's own checksum is left out: wrong passwords show when the key won't decrypt.
    await pfx.parseInternalValues({ password: secret, checkIntegrity: false })
    const safe = (pfx.parsedValue as { authenticatedSafe?: pkijs.AuthenticatedSafe } | undefined)
      ?.authenticatedSafe
    if (!safe) throw new Error('empty')
    for (const content of safe.safeContents) {
      if (content.contentType === pkijs.ContentInfo.ENCRYPTED_DATA) {
        // A copy: reading the schema twice spoils it for PKI.js's own pass.
        const algorithm = pkijs.EncryptedData.fromBER(
          (content.content as { toBER(sizeOnly?: boolean): ArrayBuffer }).toBER(false),
        ).encryptedContentInfo.contentEncryptionAlgorithm.algorithmId
        if (algorithm.startsWith(LEGACY_PBE)) throw new LegacyEncryption()
      }
    }
    await safe.parseInternalValues({
      safeContents: safe.safeContents.map(() => ({ password: secret })),
    })
    const contents = (safe.parsedValue as { safeContents: { value: pkijs.SafeContents }[] })
      .safeContents
    for (const { value } of contents) {
      for (const bag of value.safeBags) {
        if (bag.bagId === SHROUDED_KEY_BAG) {
          const shrouded = bag.bagValue as pkijs.PKCS8ShroudedKeyBag
          if (shrouded.encryptionAlgorithm.algorithmId.startsWith(LEGACY_PBE)) {
            throw new LegacyEncryption()
          }
          // Protected in PKI.js's types, but the documented way to decrypt a bag.
          await (
            shrouded as unknown as {
              parseInternalValues(p: { password: ArrayBuffer }): Promise<void>
            }
          ).parseInternalValues({ password: secret })
          if (shrouded.parsedValue) keys.push(shrouded.parsedValue)
        } else if (bag.bagId === KEY_BAG) {
          keys.push(bag.bagValue as pkijs.PrivateKeyInfo)
        } else if (bag.bagId === CERT_BAG) {
          const certBag = bag.bagValue as pkijs.CertBag
          if (certBag.certId === X509 && certBag.parsedValue instanceof pkijs.Certificate) {
            certs.push(certBag.parsedValue)
          }
        }
      }
    }
  } catch (error) {
    if (error instanceof LegacyEncryption) {
      throw new DigitalIdError(
        'This ID is locked with older encryption (Triple DES or RC2) that browsers can’t open. Export it again with AES (in OpenSSL 3, the default; in Windows, “AES256-SHA256”) and choose the new file.',
      )
    }
    if (error instanceof DigitalIdError) throw error
    throw new DigitalIdError('That password doesn’t open this ID. Check it and try again.')
  }
  if (keys.length === 0 || certs.length === 0) {
    throw new DigitalIdError(
      'This file has no signing key and certificate together: export your ID with its private key.',
    )
  }
  let unsupported: DigitalIdError | null = null
  for (const info of keys) {
    let algorithm: ReturnType<typeof algorithmOf>
    try {
      algorithm = algorithmOf(info)
    } catch (error) {
      // Another key in the file may still be one we can sign with.
      if (!(error instanceof DigitalIdError)) throw error
      unsupported = error
      continue
    }
    let key: CryptoKey
    try {
      key = await crypto.subtle.importKey(
        'pkcs8',
        plain(new Uint8Array(info.toSchema().toBER(false))),
        algorithm,
        false,
        ['sign'],
      )
    } catch {
      continue
    }
    for (const cert of certs) {
      if (!(await pairs(key, cert, algorithm))) continue
      const others = certs.filter((c) => c !== cert)
      return {
        key,
        chain: [cert, ...others].map((c) => new Uint8Array(c.toSchema().toBER(false))),
        signer: nameOf(cert.subject),
        issuer: nameOf(cert.issuer),
        selfMade: cert.subject.isEqual(cert.issuer),
        notBefore: cert.notBefore.value,
        notAfter: cert.notAfter.value,
      }
    }
  }
  throw (
    unsupported ??
    new DigitalIdError(
      'This ID’s key doesn’t match any certificate in the file: export it again with its certificate.',
    )
  )
}

class LegacyEncryption extends Error {}
