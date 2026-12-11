/**
 * An Excel workbook from a PDF's layout (#221, ADR 0059): each table
 * `core/pdfLayout.ts` found is a sheet (a table that carries on over the
 * next pages, with the same columns, stays one sheet), and figures are
 * numbers Excel can add up. With no tables, one sheet has every line, its
 * columns in cells. Pure; written with fflate like the Word file.
 */
import { strToU8, zipSync, type Zippable } from 'fflate'
import { xmlText } from './docx'
import type { LayoutDocument } from './pdfLayout'

export interface Sheet {
  name: string
  rows: string[][]
}

/** Number formats, by the ids styles.xml gives them (built-in ids Excel knows). */
const FORMATS = {
  general: 0,
  whole: 3, // #,##0
  decimal: 4, // #,##0.00
  percent: 9, // 0%
  percentDecimal: 10, // 0.00%
} as const
type Format = keyof typeof FORMATS
/** Each format's place in styles.xml's cellXfs. */
const STYLE_INDEX: Record<Format, number> = {
  general: 0,
  whole: 1,
  decimal: 2,
  percent: 3,
  percentDecimal: 4,
}

export type Cell =
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number; format: Format }
  | { kind: 'empty' }

/**
 * A cell's value: "1,350.50", "$1,200", "(45)", "-45" and "12%" are numbers;
 * anything else stays text, including codes with leading zeros ("007"),
 * long digit strings (account numbers) and dates.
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
  const digits = (g.digits ?? '').replace(/,/gu, '')
  // A code, not a quantity.
  if (digits.length > 1 && digits.startsWith('0')) return { kind: 'text', text }
  if (digits.length > 15) return { kind: 'text', text }
  let value = Number(`${digits}.${g.fraction ?? '0'}`)
  if (g.sign || g.open) value = -value
  if (g.percent) {
    return {
      kind: 'number',
      value: value / 100,
      format: g.fraction ? 'percentDecimal' : 'percent',
    }
  }
  return {
    kind: 'number',
    value,
    format: g.fraction ? 'decimal' : g.digits?.includes(',') || g.currency ? 'whole' : 'general',
  }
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
        first: blocks.slice(0, k).every((b) => b.kind === 'picture'),
        last: blocks.slice(k + 1).every((b) => b.kind === 'picture'),
      })
    })
  })
  const taken = new Set<string>()
  if (!tables.length) {
    const rows = layout.pages.flatMap((blocks) =>
      blocks.flatMap((b) =>
        b.kind === 'paragraph' || b.kind === 'item'
          ? [
              b.spans
                .map((s) => s.text)
                .join('')
                .split('\t')
                .map((s) => s.trim()),
            ]
          : b.kind === 'table'
            ? b.rows
            : [],
      ),
    )
    return rows.length ? [{ name: sheetName('Text', taken), rows }] : []
  }
  const joined: { start: number; page: number; rows: string[][]; endsPage: boolean }[] = []
  for (const t of tables) {
    const before = joined.at(-1)
    const width = t.rows[0]?.length ?? 0
    if (
      before &&
      before.endsPage &&
      t.first &&
      t.page === before.page + 1 &&
      (before.rows[0]?.length ?? -1) === width
    ) {
      const header = before.rows[0]?.join('\u0000')
      const rows = t.rows[0]?.join('\u0000') === header ? t.rows.slice(1) : t.rows
      before.rows.push(...rows)
      before.page = t.page
      before.endsPage = t.last
    } else joined.push({ start: t.page, page: t.page, rows: t.rows, endsPage: t.last })
  }
  const starts = new Map<number, number>()
  return joined.map((t) => {
    const startPage = t.start
    const n = (starts.get(startPage) ?? 0) + 1
    starts.set(startPage, n)
    const several = joined.length > 1
    return {
      name: sheetName(
        several ? `Page ${String(startPage + 1)} table ${String(n)}` : 'Table',
        taken,
      ),
      rows: t.rows,
    }
  })
}

/** "A", "B", … "Z", "AA" … for column k (from 0). */
export const columnName = (k: number): string =>
  k < 26 ? String.fromCharCode(65 + k) : columnName(Math.floor(k / 26) - 1) + columnName(k % 26)

const sheetXml = (sheet: Sheet) => {
  const columns = Math.max(0, ...sheet.rows.map((r) => r.length))
  // Each column as wide as its longest text, within reason.
  const widths = Array.from({ length: columns }, (_, k) =>
    Math.min(60, Math.max(8, ...sheet.rows.map((r) => (r[k] ?? '').length + 2))),
  )
  const cols = columns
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
            const style = STYLE_INDEX[cell.format]
            return `<c r="${ref}"${style ? ` s="${String(style)}"` : ''}><v>${String(cell.value)}</v></c>`
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cell.text)}</t></is></c>`
        })
        .join('')
      return `<row r="${String(r + 1)}">${cells}</row>`
    })
    .join('')
  // The first row stays in view as a heading row when there's more below.
  const pane =
    sheet.rows.length > 1
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${rows}</sheetData></worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${(
  ['general', 'whole', 'decimal', 'percent', 'percentDecimal'] as const
)
  .map(
    (f) =>
      `<xf numFmtId="${String(FORMATS[f])}" fontId="0" fillId="0" borderId="0" xfId="0"${f === 'general' ? '' : ' applyNumberFormat="1"'}/>`,
  )
  .join(
    '',
  )}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

/** The .xlsx bytes for these sheets. */
export const buildXlsx = (sheets: readonly Sheet[], title = ''): Uint8Array => {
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
    'xl/styles.xml': strToU8(STYLES),
  }
  sheets.forEach((s, k) => {
    files[`xl/worksheets/sheet${String(k + 1)}.xml`] = strToU8(sheetXml(s))
  })
  return zipSync(files, { level: 6 })
}
