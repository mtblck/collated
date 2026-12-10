/**
 * Finding a PDF's digital signatures (#220, ADR 0052): pure byte reading, no
 * crypto. A signature's dictionary says which bytes it covers (`/ByteRange`,
 * everything but its own `/Contents`) and carries the signature itself (CMS,
 * DER in hex) in that gap. import/pdfSignatures.ts checks each with PKI.js.
 */

/** What a signature's dictionary says, besides the signature itself. */
export interface SignatureSpan {
  /** [start, length, start, length] of the two signed pieces. */
  byteRange: readonly [number, number, number, number]
  /** The signature (CMS), without the hex string's zero padding. */
  contents: Uint8Array
  subFilter: string
  /** As the signer typed them, if they did: never proof of anything. */
  name: string
  reason: string
  location: string
  /** The `/M` date, as the signer's device gave it ("D:20261201120000Z"). */
  claimedTime: string
  /** Whether the signed pieces run to the end of the file (nothing added since). */
  wholeFile: boolean
}

const encode = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))

/** Where `pattern` next starts in `bytes` at or after `from`, or -1. */
export const indexOfBytes = (bytes: Uint8Array, pattern: Uint8Array, from = 0): number => {
  const first = pattern[0]
  if (first === undefined) return -1
  for (let i = bytes.indexOf(first, from); i !== -1; i = bytes.indexOf(first, i + 1)) {
    if (i + pattern.length > bytes.length) return -1
    let match = true
    for (let k = 1; k < pattern.length; k++) {
      if (bytes[i + k] !== pattern[k]) {
        match = false
        break
      }
    }
    if (match) return i
  }
  return -1
}

/** Where `pattern` last starts in `bytes` before `before`, or -1. */
const lastIndexOfBytes = (bytes: Uint8Array, pattern: Uint8Array, before: number): number => {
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

const latin1 = (bytes: Uint8Array) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return text
}

const isSpace = (c: string | undefined) => c !== undefined && ' \n\r\t\f\0'.includes(c)

/** The longest text shown from a signature's dictionary. */
const MOST = 200

/** A PDF string's text: a literal `(…)` or a hex `<…>` string, UTF-16 with a BOM or PDFDocEncoding. */
export const pdfStringAt = (text: string, at: number): string => {
  let i = at
  while (isSpace(text[i])) i++
  const raw: number[] = []
  if (text[i] === '(') {
    let depth = 1
    i++
    while (i < text.length && depth > 0 && raw.length < MOST * 4) {
      const c = text[i] ?? ''
      if (c === '\\') {
        const next = text[i + 1] ?? ''
        const escaped: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 }
        if (next in escaped) {
          raw.push(escaped[next] ?? 0)
          i += 2
        } else if (/[0-7]/.test(next)) {
          const digits = /^[0-7]{1,3}/.exec(text.slice(i + 1, i + 4))?.[0] ?? '0'
          raw.push(parseInt(digits, 8) & 0xff)
          i += 1 + digits.length
        } else if (next === '\r' || next === '\n') {
          i += next === '\r' && text[i + 2] === '\n' ? 3 : 2
        } else {
          raw.push(next.charCodeAt(0))
          i += 2
        }
        continue
      }
      if (c === '(') depth++
      if (c === ')') depth--
      if (depth > 0) raw.push(c.charCodeAt(0))
      i++
    }
  } else if (text[i] === '<' && text[i + 1] !== '<') {
    const end = text.indexOf('>', i)
    const hex = text.slice(i + 1, end < 0 ? i + 1 : end).replace(/[^0-9a-f]/gi, '')
    for (let k = 0; k < hex.length && raw.length < MOST * 4; k += 2) {
      raw.push(parseInt(hex.slice(k, k + 2).padEnd(2, '0'), 16))
    }
  } else {
    return ''
  }
  let out = ''
  if (raw[0] === 0xfe && raw[1] === 0xff) {
    for (let k = 2; k + 1 < raw.length; k += 2)
      out += String.fromCharCode(((raw[k] ?? 0) << 8) | (raw[k + 1] ?? 0))
  } else {
    out = String.fromCharCode(...raw)
  }
  // Control characters out, and no longer than anyone needs to read.
  // eslint-disable-next-line no-control-regex
  return Array.from(out.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim())
    .slice(0, MOST)
    .join('')
}

/** The value of `/Key` in a dictionary's text: a string's text, or a name without its slash. */
const valueOf = (dict: string, key: string): string => {
  const found = new RegExp(`/${key}(?=[\\s/(<\\[])`).exec(dict)
  if (!found) return ''
  const at = found.index + found[0].length
  let i = at
  while (isSpace(dict[i])) i++
  if (dict[i] === '/') return /^\/([^\s/<>()[\]{}%]+)/.exec(dict.slice(i))?.[1] ?? ''
  return pdfStringAt(dict, i)
}

/** How long the DER value at the start of `bytes` is, with its header; 0 if it can't be read. */
export const derLength = (bytes: Uint8Array): number => {
  if (bytes.length < 2) return 0
  const first = bytes[1] ?? 0
  if (first < 0x80) return 2 + first
  const count = first & 0x7f
  if (count === 0 || count > 4 || bytes.length < 2 + count) return 0
  let length = 0
  for (let k = 0; k < count; k++) length = length * 256 + (bytes[2 + k] ?? 0)
  return 2 + count + length
}

const BYTE_RANGE = encode('/ByteRange')
const OBJ = encode(' obj')
const ENDOBJ = encode('endobj')

/**
 * Every signature the file's bytes hold, in file order: each `/ByteRange`
 * that covers the file from its first byte with a hex string in its gap.
 * Ranges that point anywhere else are left out (they can't be checked), and
 * a range written twice counts once.
 */
export const findSignatures = (bytes: Uint8Array): SignatureSpan[] => {
  const spans: SignatureSpan[] = []
  const seen = new Set<string>()
  for (
    let at = indexOfBytes(bytes, BYTE_RANGE);
    at !== -1;
    at = indexOfBytes(bytes, BYTE_RANGE, at + 1)
  ) {
    const head = latin1(bytes.subarray(at, at + 80))
    const match = /^\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(head)
    if (!match) continue
    const [a, b, c, d] = match.slice(1, 5).map(Number) as [number, number, number, number]
    const key = `${String(b)} ${String(c)} ${String(d)}`
    if (a !== 0 || b <= 0 || c <= b || d < 0 || c + d > bytes.length || seen.has(key)) continue
    if (bytes[b] !== 0x3c || bytes[c - 1] !== 0x3e) continue
    seen.add(key)
    const digits = latin1(bytes.subarray(b + 1, c - 1)).replace(/\s+/g, '')
    if (!/^[0-9a-f]*$/i.test(digits)) continue
    // A missing last digit counts as 0.
    const hex = digits.length % 2 ? `${digits}0` : digits
    const der = new Uint8Array(hex.length / 2)
    for (let k = 0; k < der.length; k++) der[k] = parseInt(hex.slice(k * 2, k * 2 + 2), 16)
    const length = derLength(der)
    // The dictionary: from its object's start to the gap, and from the gap to `endobj`.
    const start = lastIndexOfBytes(bytes, OBJ, Math.min(at, b))
    const end = indexOfBytes(bytes, ENDOBJ, c)
    const dict =
      latin1(bytes.subarray(start < 0 ? Math.max(0, b - 4096) : start, b)) +
      latin1(bytes.subarray(c, end < 0 ? Math.min(bytes.length, c + 4096) : end))
    let tail = c + d
    while (tail < bytes.length && isSpace(String.fromCharCode(bytes[tail] ?? 0))) tail++
    spans.push({
      byteRange: [a, b, c, d],
      contents: der.subarray(0, length > 0 && length <= der.length ? length : der.length),
      subFilter: valueOf(dict, 'SubFilter'),
      name: valueOf(dict, 'Name'),
      reason: valueOf(dict, 'Reason'),
      location: valueOf(dict, 'Location'),
      claimedTime: valueOf(dict, 'M'),
      wholeFile: tail >= bytes.length,
    })
  }
  return spans
}

/** The bytes a signature covers: its two pieces, joined. */
export const signedBytes = (bytes: Uint8Array, span: SignatureSpan): Uint8Array => {
  const [a, b, c, d] = span.byteRange
  const out = new Uint8Array(b + d)
  out.set(bytes.subarray(a, a + b), 0)
  out.set(bytes.subarray(c, c + d), b)
  return out
}

/** A PDF date ("D:20261201120000+01'00'") as a Date, or null. */
export const pdfDate = (text: string): Date | null => {
  const m = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(Z|[+-]\d{2}'?\d{0,2}'?)?/.exec(
    text.trim(),
  )
  if (!m) return null
  const [, y, mo = '01', da = '01', h = '00', mi = '00', s = '00', zone = ''] = m
  let offset = 0
  const z = /^([+-])(\d{2})'?(\d{2})?/.exec(zone)
  if (z) offset = (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3] ?? 0))
  const time = Date.UTC(Number(y), Number(mo) - 1, Number(da), Number(h), Number(mi), Number(s))
  return Number.isFinite(time) ? new Date(time - offset * 60_000) : null
}

/** What checking a signature found (import/pdfSignatures.ts). */
export type SignatureVerdict =
  /** It matches, and nothing was added to the file after it. */
  | 'intact'
  /** It matches what it signed, and more was added to the file after. */
  | 'added-to'
  /** What it signed was changed since, or the signature doesn't match its ID. */
  | 'changed'
  /** It couldn't be read or is of a kind Collated can't check. */
  | 'unreadable'

export interface SignatureReport {
  /** A signature by a person, or a document timestamp (a service vouching for a time). */
  kind: 'signature' | 'timestamp'
  verdict: SignatureVerdict
  /** Who the ID names (its common name, organisation or email), or '' if unread. */
  signer: string
  /** Who issued the ID; '' if unread. */
  issuer: string
  /** The ID names itself as its issuer: anyone could have made it. */
  selfMade: boolean
  /**
   * When it was signed, and who says so: the signer's clock, or a timestamp
   * whose own signature checks out, by `by` (a service Collated can't vouch for).
   */
  time: { at: Date; source: 'device' | 'timestamp'; by: string } | null
  /** When the signing time fell outside the ID's dates. */
  idDates: 'ok' | 'expired' | 'not-yet'
  reason: string
  location: string
}
