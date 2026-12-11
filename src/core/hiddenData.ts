/**
 * The hidden-data report (#210, ADR 0043): what a file carries besides what
 * shows, read on the device, so people can see what the export leaves out.
 * Pure parsing here (JPEG EXIF, PDF revisions, pdf.js's info dictionary);
 * the pdf.js part is import/hiddenData.ts.
 */

/**
 * One thing a file carries that doesn't show: a name, its value where it's
 * short, and what the PDF Collated exports has instead (core/pdf.ts
 * `buildPdf`, core/pdfSanitize.ts, core/jpegClean.ts).
 */
export interface HiddenItem {
  label: string
  value: string
  after: string
}

export const REMOVED = 'Left out'

/** What the export has for a detail people can type in Export options (#211). */
export const GIVEN = 'Only what you type in Export'
const TOOL = 'Collated'
const DAY = 'The day you export, without the time'

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(Math.max(0, start), Math.min(bytes.length, end)))

/** Printable text from a NUL-terminated EXIF ASCII value, trimmed (at most 256 bytes: counts can be corrupt). */
const text = (bytes: Uint8Array, start: number, length: number) =>
  ascii(bytes, start, start + Math.min(length, 256))
    .replace(/\0.*$/s, '')
    .replace(/[^\x20-\x7e]/g, '')
    .trim()

interface Tiff {
  view: DataView
  tiff: number
  little: boolean
}

const entryAt = ({ view, tiff, little }: Tiff, ifd: number, tag: number): number | null => {
  const start = tiff + ifd
  if (start + 2 > view.byteLength) return null
  const count = view.getUint16(start, little)
  for (let i = 0; i < count; i++) {
    const entry = start + 2 + i * 12
    if (entry + 12 > view.byteLength) return null
    if (view.getUint16(entry, little) === tag) return entry
  }
  return null
}

/** An ASCII entry's text (types 2), wherever it's stored. */
const asciiEntry = (t: Tiff, bytes: Uint8Array, entry: number | null): string | null => {
  if (entry === null) return null
  const count = t.view.getUint32(entry + 4, t.little)
  const at = count <= 4 ? entry + 8 : t.tiff + t.view.getUint32(entry + 8, t.little)
  const value = text(bytes, at, count)
  return value || null
}

/** Three rationals (degrees, minutes, seconds) as decimal degrees. */
const degreesAt = (t: Tiff, entry: number | null): number | null => {
  if (entry === null || t.view.getUint32(entry + 4, t.little) !== 3) return null
  const at = t.tiff + t.view.getUint32(entry + 8, t.little)
  if (at + 24 > t.view.byteLength) return null
  const part = (i: number) => {
    const den = t.view.getUint32(at + i * 8 + 4, t.little)
    return den === 0 ? 0 : t.view.getUint32(at + i * 8, t.little) / den
  }
  return part(0) + part(1) / 60 + part(2) / 3600
}

/** What a JPEG's EXIF and other segments say besides the picture. */
export interface PhotoDetails {
  camera: string | null
  /** EXIF DateTimeOriginal as written ("2026:05:01 14:03:22"). */
  taken: string | null
  /** Where it was taken, decimal degrees; null without GPS position. */
  location: { lat: number; lon: number } | null
  /** Other kinds of data found (XMP, IPTC, comment). */
  other: string[]
}

/** Reads what a JPEG carries besides its picture; null for anything else. */
export const readPhotoDetails = (bytes: Uint8Array): PhotoDetails | null => {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const details: PhotoDetails = { camera: null, taken: null, location: null, other: [] }
  const other = new Set<string>()
  let offset = 2
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1] ?? 0
    if (marker === 0xff) {
      offset += 1
      continue
    }
    if (marker === 0xda || marker === 0xd9) break
    const length = view.getUint16(offset + 2)
    const body = offset + 4
    if (marker === 0xe1 && ascii(bytes, body, body + 6) === 'Exif\0\0') {
      readExif(bytes, view, body + 6, details)
    } else if (
      marker === 0xe1 &&
      ascii(bytes, body, body + 28) === 'http://ns.adobe.com/xap/1.0/'
    ) {
      other.add('XMP metadata')
    } else if (marker === 0xed) {
      other.add('IPTC captions and credits')
    } else if (marker === 0xfe) {
      other.add('A comment')
    }
    offset += 2 + length
  }
  details.other = [...other]
  return details
}

const readExif = (bytes: Uint8Array, view: DataView, tiff: number, out: PhotoDetails) => {
  if (tiff + 8 > view.byteLength) return
  const order = view.getUint16(tiff)
  const little = order === 0x4949
  if (!little && order !== 0x4d4d) return
  const t: Tiff = { view, tiff, little }
  const ifd0 = view.getUint32(tiff + 4, little)
  const make = asciiEntry(t, bytes, entryAt(t, ifd0, 0x010f))
  const model = asciiEntry(t, bytes, entryAt(t, ifd0, 0x0110))
  // Models often repeat the make ("Canon" + "Canon EOS R6").
  out.camera =
    make && model && !model.toLowerCase().startsWith(make.toLowerCase())
      ? `${make} ${model}`
      : (model ?? make)
  const exif = entryAt(t, ifd0, 0x8769)
  if (exif !== null) {
    out.taken = asciiEntry(t, bytes, entryAt(t, view.getUint32(exif + 8, little), 0x9003))
    if (out.taken?.startsWith('0000')) out.taken = null
  }
  const gps = entryAt(t, ifd0, 0x8825)
  if (gps !== null) {
    const ifd = view.getUint32(gps + 8, little)
    const lat = degreesAt(t, entryAt(t, ifd, 0x0002))
    const lon = degreesAt(t, entryAt(t, ifd, 0x0004))
    if (lat !== null && lon !== null && (lat !== 0 || lon !== 0)) {
      const latRef = asciiEntry(t, bytes, entryAt(t, ifd, 0x0001))
      const lonRef = asciiEntry(t, bytes, entryAt(t, ifd, 0x0003))
      out.location = { lat: latRef === 'S' ? -lat : lat, lon: lonRef === 'W' ? -lon : lon }
    }
  }
}

/** The rows a photo's details make, or none. */
export const photoItems = (details: PhotoDetails | null): HiddenItem[] => {
  if (!details) return []
  const items: HiddenItem[] = []
  if (details.camera) items.push({ label: 'Camera', value: details.camera, after: REMOVED })
  if (details.taken) {
    const [date = '', time = ''] = details.taken.split(' ')
    items.push({
      label: 'Taken',
      value: `${date.replaceAll(':', '-')} ${time}`.trim(),
      after: REMOVED,
    })
  }
  if (details.location) {
    const { lat, lon } = details.location
    items.push({
      label: 'Location',
      value: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      after: REMOVED,
    })
  }
  for (const kind of details.other) items.push({ label: kind, value: '', after: REMOVED })
  return items
}

/**
 * How many earlier versions a PDF keeps after its saved edits (incremental
 * updates): each save adds an end-of-file marker. A linearized ("fast web
 * view") file has a second one of its own, which isn't an edit.
 */
export const earlierVersions = (bytes: Uint8Array): number => {
  let eofs = 0
  // Search as text in one pass; %%EOF is plain ASCII in every PDF.
  for (
    let i = bytes.indexOf(0x25);
    i >= 0 && i + 5 <= bytes.length;
    i = bytes.indexOf(0x25, i + 1)
  ) {
    if (
      bytes[i + 1] === 0x25 &&
      bytes[i + 2] === 0x45 &&
      bytes[i + 3] === 0x4f &&
      bytes[i + 4] === 0x46
    ) {
      eofs += 1
    }
  }
  const linearized = ascii(bytes, 0, 1024).includes('/Linearized')
  return Math.max(0, eofs - 1 - (linearized ? 1 : 0))
}

/** The document-information fields people recognise, in this order. */
const INFO_FIELDS: readonly [key: string, label: string, after: string][] = [
  ['Title', 'Title', GIVEN],
  ['Author', 'Author', GIVEN],
  ['Subject', 'Subject', GIVEN],
  ['Keywords', 'Keywords', GIVEN],
  ['Creator', 'Made with', TOOL],
  ['Producer', 'Saved as PDF by', TOOL],
  ['CreationDate', 'Created', DAY],
  ['ModDate', 'Last changed', DAY],
]

/** "D:20260501140322+02'00'" → "2026-05-01 14:03"; anything else as it is. */
export const pdfDate = (raw: string) => {
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(raw)
  if (!m) return raw
  const [, y, mo = '01', d = '01', h, mi] = m
  return `${y ?? ''}-${mo}-${d}${h ? ` ${h}:${mi ?? '00'}` : ''}`
}

const clip = (value: string) => (value.length > 120 ? `${value.slice(0, 119)}…` : value)

/** The info dictionary pdf.js read, as rows; custom keys are counted, not shown. */
export const infoItems = (info: Record<string, unknown>): HiddenItem[] => {
  const items: HiddenItem[] = []
  for (const [key, label, after] of INFO_FIELDS) {
    const value = info[key]
    if (typeof value !== 'string' || !value.trim()) continue
    items.push({ label, value: clip(key.endsWith('Date') ? pdfDate(value) : value.trim()), after })
  }
  const custom = info.Custom
  if (custom && typeof custom === 'object') {
    const n = Object.keys(custom).length
    if (n > 0) {
      items.push({
        label: `${String(n)} more ${n === 1 ? 'field' : 'fields'}`,
        value: clip(Object.keys(custom).join(', ')),
        after: REMOVED,
      })
    }
  }
  return items
}

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`

/** What pdf.js found in a PDF besides its info dictionary. */
export interface PdfExtras {
  xmp: boolean
  /** Comments and markups (notes, highlights, stamps, drawings). */
  comments: number
  formFields: number
  attachments: readonly string[]
  scripts: boolean
  earlierVersions: number
  /** Digital signatures (#220), found by core/pdfSignatures.ts. */
  signatures?: number
}

/** The rows a PDF's extras make, or none. */
export const extraItems = (extras: PdfExtras): HiddenItem[] => {
  const items: HiddenItem[] = []
  if (extras.xmp) {
    items.push({
      label: 'XMP metadata',
      value: '',
      after:
        'Left out (with PDF/A on, a new one with only the details you type, Collated and the day)',
    })
  }
  if (extras.comments > 0) {
    items.push({
      label: 'Comments and markups',
      value: count(extras.comments, 'comment', 'comments'),
      after:
        'Drawn on the page as they show, without the text in them, unless you keep comments when you export',
    })
  }
  if (extras.formFields > 0) {
    items.push({
      label: 'Form fields',
      value: count(extras.formFields, 'field', 'fields'),
      after: 'Drawn on the page as filled in, unless you keep the form fillable when you export',
    })
  }
  if (extras.attachments.length > 0) {
    items.push({
      label: 'Attached files',
      value: clip(extras.attachments.join(', ')),
      after: REMOVED,
    })
  }
  if (extras.scripts) {
    items.push({ label: 'Scripts', value: 'JavaScript that runs in some viewers', after: REMOVED })
  }
  if ((extras.signatures ?? 0) > 0) {
    items.push({
      label: 'Digital signatures',
      value: `${count(extras.signatures ?? 0, 'signature', 'signatures')} (More, Check signatures shows who signed)`,
      after:
        'Left out: any change to a file breaks its signatures, so keep the original to show them. Sign with your own digital ID and the export carries only yours',
    })
  }
  if (extras.earlierVersions > 0) {
    items.push({
      label: 'Earlier versions',
      value: `${count(extras.earlierVersions, 'saved edit', 'saved edits')}, ${extras.earlierVersions === 1 ? 'keeping' : 'each keeping'} what it replaced`,
      after: REMOVED,
    })
  }
  return items
}

const isSpace = (b: number | undefined) =>
  b === 0x20 || b === 0x0a || b === 0x0d || b === 0x09 || b === 0x0c || b === 0x00

/** Bytes that end a PDF name: whitespace or a delimiter. */
const endsName = (b: number | undefined) =>
  b === undefined || isSpace(b) || '()<>[]{}/%'.includes(String.fromCharCode(b))

const HEX = /^[0-9a-f]{2}$/i

/** The PDF name starting at `at` (a slash), with `#xx` escapes undone, and where it ends. */
function nameAt(bytes: Uint8Array, at: number): { name: string; end: number } {
  let name = ''
  let i = at + 1
  // Longer names than any this looks for are cut short; they never match.
  while (!endsName(bytes[i]) && name.length <= 16) {
    const b = bytes[i] ?? 0
    const hex = b === 0x23 ? String.fromCharCode(bytes[i + 1] ?? 0, bytes[i + 2] ?? 0) : ''
    if (HEX.test(hex)) {
      name += String.fromCharCode(parseInt(hex, 16))
      i += 3
    } else {
      name += String.fromCharCode(b)
      i++
    }
  }
  return { name, end: i }
}

/**
 * Whether the file has an uncompressed `/S /JavaScript` action anywhere
 * (escaped names such as `/J#61vaScript` too), read byte by byte without
 * decoding the whole file. pdf.js doesn't report a link's script, so this
 * catches what its document actions miss.
 */
export function hasJavaScriptAction(bytes: Uint8Array): boolean {
  // Where the last `/S` name ended, while only whitespace has followed it.
  let afterS = -1
  for (let i = bytes.indexOf(0x2f); i !== -1; i = bytes.indexOf(0x2f, i + 1)) {
    let j = i - 1
    while (j > afterS && isSpace(bytes[j])) j--
    const { name, end } = nameAt(bytes, i)
    if (j === afterS && afterS !== -1 && name === 'JavaScript') return true
    afterS = name === 'S' ? end - 1 : -1
  }
  return false
}
