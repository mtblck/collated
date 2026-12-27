/**
 * An Excel workbook from a PDF's layout (#221, ADR 0059): each table
 * `core/pdfLayout.ts` found is a sheet (a table that carries on over the
 * next pages, with the same columns, stays one sheet), and figures are
 * numbers Excel can add up. With no tables, one sheet has every line, its
 * columns in cells. Pure; written with fflate like the Word file.
 */
import { strToU8, zipSync, type Zippable } from 'fflate'
import { xmlText } from './docx'
import { ZIP_TIME } from './zipTime'
import type { Block, LayoutDocument } from './pdfLayout'

export interface Sheet {
  name: string
  rows: string[][]
  /** Its first row is a table's header, kept in view as you scroll. */
  header: boolean
}

/** Number formats Excel has built in, by their codes; any other gets an id from 164. */
const BUILT_IN: Record<string, number> = {
  General: 0,
  '0': 1,
  '0.00': 2,
  '#,##0': 3,
  '#,##0.00': 4,
  '0%': 9,
  '0.00%': 10,
}

export type Cell =
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number; format: string }
  | { kind: 'empty' }

/** Plain whole numbers longer than this are references (account numbers, IDs), not amounts. */
const LONGEST_PLAIN = 11
/** Excel keeps 15 significant digits; longer figures stay text rather than be rounded. */
const MOST_DIGITS = 15
/** The longest line that may sit between two pages of one table ("Transactions (continued)"). */
const ASIDE_LENGTH = 80

/**
 * A cell's value: "1,350.50", "$1,200", "(45)", "-45" and "12%" are numbers,
 * with a number format that shows them as they were (the same decimals, the
 * thousands commas, the currency sign). Anything else stays text, including
 * codes with leading zeros ("007"), long plain digit runs (account numbers),
 * figures Excel would round, and dates.
 */
export const cellOf = (raw: string): Cell => {
  const text = raw.trim()
  if (!text) return { kind: 'empty' }
  const m =
    /^(?<open>\()?(?<sign>[-−–]?)\s*(?<currency>[$€£¥])?\s*(?<digits>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?<fraction>\d+))?\s*(?<percent>%)?(?<close>\))?$/u.exec(
      text,
    )
  const g = m?.groups
  if (!g) return { kind: 'text', text }
  // Brackets mean minus only as a pair.
  if (Boolean(g.open) !== Boolean(g.close)) return { kind: 'text', text }
  const grouped = g.digits?.includes(',') ?? false
  const digits = (g.digits ?? '').replace(/,/gu, '')
  const fraction = g.fraction ?? ''
  // A code, not a quantity.
  if (digits.length > 1 && digits.startsWith('0')) return { kind: 'text', text }
  if (digits.length + fraction.length > MOST_DIGITS) return { kind: 'text', text }
  const plain = !grouped && !fraction && !g.currency && !g.percent && !g.sign && !g.open
  if (plain && digits.length > LONGEST_PLAIN) return { kind: 'text', text }
  let value = Number(`${digits}.${fraction || '0'}`)
  if (g.sign || g.open) value = -value
  const decimals = fraction ? `.${'0'.repeat(fraction.length)}` : ''
  if (g.percent) {
    // Shown as a percentage: 12% is 0.12 in the cell.
    return {
      kind: 'number',
      value: Number((value / 100).toPrecision(MOST_DIGITS)),
      format: `0${decimals}%`,
    }
  }
  const body = `${grouped || g.currency ? '#,##0' : '0'}${decimals}`
  const format = g.currency ? `"${g.currency}"${body}` : body === '0' ? 'General' : body
  return { kind: 'number', value, format }
}

/** Sheet names: at most 31 characters, none of []:*?/\, unique. */
const sheetName = (wanted: string, taken: Set<string>) => {
  const base = wanted.replace(/[[\]:*?/\\]/gu, ' ').slice(0, 28) || 'Sheet'
  let name = base
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${String(n)}`
  taken.add(name.toLowerCase())
  return name
}

/**
 * What may sit between a table's end on one page and its start on the
 * next: pictures, and one short line ("Transactions (continued)").
 */
const aside = (b: Block) =>
  b.kind === 'picture' ||
  (b.kind === 'paragraph' &&
    (b.lines?.length ?? 1) === 1 &&
    b.spans.map((s) => s.text).join('').length <= ASIDE_LENGTH)

/**
 * The sheets a layout makes: its tables, joined where one carries on from
 * the end of a page to the start of the next with the same number of
 * columns (a repeated header row is dropped); or, with no tables, one sheet
 * of every line, split into cells where the PDF set it in columns.
 */
export const sheetsOf = (layout: LayoutDocument): Sheet[] => {
  const tables: { page: number; rows: string[][]; first: boolean; last: boolean }[] = []
  layout.pages.forEach((blocks, page) => {
    blocks.forEach((block, k) => {
      if (block.kind !== 'table') return
      tables.push({
        page,
        rows: block.rows.map((r) => [...r]),
        first: blocks.slice(0, k).every(aside),
        last: blocks.slice(k + 1).every(aside),
      })
    })
  })
  const taken = new Set<string>()
  if (!tables.length) {
    // Each line as the PDF set it is a row, its columns in cells.
    const rows = layout.pages.flatMap((blocks) =>
      blocks.flatMap((b) =>
        b.kind === 'paragraph' || b.kind === 'item'
          ? (b.lines ?? [b.spans.map((s) => s.text).join('')]).map((line) =>
              line.split('\t').map((s) => s.trim()),
            )
          : [],
      ),
    )
    return rows.length ? [{ name: sheetName('Text', taken), rows, header: false }] : []
  }
  const joined: { start: number; page: number; rows: string[][]; endsPage: boolean }[] = []
  for (const t of tables) {
    const before = joined.at(-1)
    const width = t.rows[0]?.length ?? 0
    if (
      before?.endsPage &&
      t.first &&
      t.page === before.page + 1 &&
      (before.rows[0]?.length ?? -1) === width
    ) {
      const header = before.rows[0]?.join('\u0000')
      const rows = t.rows[0]?.join('\u0000') === header ? t.rows.slice(1) : t.rows
      for (const row of rows) before.rows.push(row)
      before.page = t.page
      before.endsPage = t.last
    } else joined.push({ start: t.page, page: t.page, rows: t.rows, endsPage: t.last })
  }
  const starts = new Map<number, number>()
  return joined.map((t) => {
    const n = (starts.get(t.start) ?? 0) + 1
    starts.set(t.start, n)
    return {
      name: sheetName(
        joined.length > 1 ? `Page ${String(t.start + 1)} table ${String(n)}` : 'Table',
        taken,
      ),
      rows: t.rows,
      header: true,
    }
  })
}

/** "A", "B", … "Z", "AA" … for column k (from 0). */
export const columnName = (k: number): string =>
  k < 26 ? String.fromCharCode(65 + k) : columnName(Math.floor(k / 26) - 1) + columnName(k % 26)

const sheetXml = (sheet: Sheet, styleOf: (format: string) => number) => {
  // Column count and widths in one pass (no spreading: a sheet can have
  // more rows than a call takes arguments).
  const widths: number[] = []
  for (const row of sheet.rows)
    row.forEach((cell, k) => {
      widths[k] = Math.max(widths[k] ?? 8, Math.min(60, cell.length + 2))
    })
  const cols = widths.length
    ? `<cols>${widths
        .map(
          (w, k) =>
            `<col min="${String(k + 1)}" max="${String(k + 1)}" width="${String(w)}" customWidth="1"/>`,
        )
        .join('')}</cols>`
    : ''
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row
        .map((raw, k) => {
          const ref = `${columnName(k)}${String(r + 1)}`
          const cell = cellOf(raw)
          if (cell.kind === 'empty') return ''
          if (cell.kind === 'number') {
            const style = styleOf(cell.format)
            return `<c r="${ref}"${style ? ` s="${String(style)}"` : ''}><v>${String(cell.value)}</v></c>`
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cell.text)}</t></is></c>`
        })
        .join('')
      return `<row r="${String(r + 1)}">${cells}</row>`
    })
    .join('')
  // A table's header row stays in view when there's more below.
  const pane =
    sheet.header && sheet.rows.length > 1
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${rows}</sheetData></worksheet>`
}

/** styles.xml with a cell style per number format used, in order (the first is General). */
const stylesXml = (formats: readonly string[]) => {
  const custom = new Map<string, number>()
  const idOf = (code: string) => {
    const known = BUILT_IN[code]
    if (known !== undefined) return known
    const id = custom.get(code) ?? 164 + custom.size
    custom.set(code, id)
    return id
  }
  const xfs = formats
    .map((code) => {
      const id = idOf(code)
      return `<xf numFmtId="${String(id)}" fontId="0" fillId="0" borderId="0" xfId="0"${id ? ' applyNumberFormat="1"' : ''}/>`
    })
    .join('')
  const numFmts = custom.size
    ? `<numFmts count="${String(custom.size)}">${[...custom]
        .map(([code, id]) => `<numFmt numFmtId="${String(id)}" formatCode="${xmlText(code)}"/>`)
        .join('')}</numFmts>`
    : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmts}<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${String(formats.length)}">${xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
}

/** The .xlsx bytes for these sheets. */
export const buildXlsx = (sheets: readonly Sheet[], title = ''): Uint8Array => {
  // Each number format used gets a cell style, in the order first met.
  const formats = ['General']
  const styleOf = (format: string) => {
    let k = formats.indexOf(format)
    if (k < 0) k = formats.push(format) - 1
    return k
  }
  const sheetFiles = sheets.map((sheet) => strToU8(sheetXml(sheet, styleOf)))
  const files: Zippable = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map(
        (_, k) =>
          `<Override PartName="/xl/worksheets/sheet${String(k + 1)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join(
        '',
      )}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'docProps/core.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(title)}</dc:title><dc:creator>Collated</dc:creator></cp:coreProperties>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
      .map(
        (s, k) =>
          `<sheet name="${xmlText(s.name)}" sheetId="${String(k + 1)}" r:id="rId${String(k + 1)}"/>`,
      )
      .join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, k) =>
          `<Relationship Id="rId${String(k + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${String(k + 1)}.xml"/>`,
      )
      .join(
        '',
      )}<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(stylesXml(formats)),
  }
  sheetFiles.forEach((bytes, k) => {
    files[`xl/worksheets/sheet${String(k + 1)}.xml`] = bytes
  })
  return zipSync(files, { level: 6, mtime: ZIP_TIME })
}
