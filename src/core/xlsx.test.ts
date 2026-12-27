import { unzipSync } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Block, LayoutDocument } from './pdfLayout'
import { buildXlsx, cellOf, columnName, sheetsOf } from './xlsx'

const doc = (pages: Block[][]): LayoutDocument => ({
  pages,
  bodySize: 11,
  paper: { width: 612, height: 792 },
  margins: { top: 72, right: 72, bottom: 72, left: 72 },
})
const table = (rows: string[][]): Block => ({
  kind: 'table',
  rows,
  widths: rows[0]?.map(() => 1 / (rows[0]?.length ?? 1)) ?? [],
})
const para = (text: string, lines?: string[]): Block => ({
  kind: 'paragraph',
  style: 'normal',
  spans: [{ text, bold: false, italic: false }],
  size: 11,
  ...(lines ? { lines } : {}),
})

describe('cellOf', () => {
  it.each([
    ['1,200', 1200, '#,##0'],
    ['1,350.50', 1350.5, '#,##0.00'],
    ['1350.50', 1350.5, '0.00'],
    ['1.2345', 1.2345, '0.0000'],
    ['-45', -45, 'General'],
    ['(45.00)', -45, '0.00'],
    ['$1,200', 1200, '"$"#,##0'],
    ['€500.5', 500.5, '"€"#,##0.0'],
    ['12%', 0.12, '0%'],
    ['2.5%', 0.025, '0.0%'],
    ['980', 980, 'General'],
    ['12345678901', 12345678901, 'General'],
  ])('reads %s as a number', (raw, value, format) => {
    expect(cellOf(raw)).toEqual({ kind: 'number', value, format })
  })

  it.each([
    '007',
    '12/03/2026',
    '1,20',
    'North',
    '(45',
    '123456789012',
    '1234567890123.4567',
    '1.2.3',
  ])('keeps %s as text', (raw) => {
    expect(cellOf(raw)).toEqual({ kind: 'text', text: raw })
  })

  it('leaves a blank cell empty', () => {
    expect(cellOf('  ')).toEqual({ kind: 'empty' })
  })
})

describe('columnName', () => {
  it('counts A to Z, then AA', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA'])
  })
})

describe('sheetsOf', () => {
  it('joins a table that runs onto the next page, dropping its repeated header', () => {
    const sheets = sheetsOf(
      doc([
        [
          para('Statement'),
          table([
            ['Date', 'Amount'],
            ['1 May', '10'],
          ]),
        ],
        [
          table([
            ['Date', 'Amount'],
            ['2 May', '20'],
          ]),
          para('End'),
        ],
      ]),
    )
    expect(sheets).toEqual([
      {
        name: 'Table',
        header: true,
        rows: [
          ['Date', 'Amount'],
          ['1 May', '10'],
          ['2 May', '20'],
        ],
      },
    ])
  })

  it('carries a table on past a short line at the top of the next page', () => {
    const sheets = sheetsOf(
      doc([
        [
          table([
            ['Date', 'Amount'],
            ['1 May', '10'],
          ]),
        ],
        [
          para('Transactions (continued)'),
          table([
            ['Date', 'Amount'],
            ['2 May', '20'],
          ]),
        ],
      ]),
    )
    expect(sheets.map((s) => s.rows.length)).toEqual([3])
  })

  it('keeps tables apart when text comes between them, named by page', () => {
    const sheets = sheetsOf(
      doc([
        [table([['a', 'b']]), para('between'), table([['c', 'd', 'e']])],
        [table([['f', 'g']])],
      ]),
    )
    expect(sheets.map((s) => s.name)).toEqual([
      'Page 1 table 1',
      'Page 1 table 2',
      'Page 2 table 1',
    ])
  })

  it('makes one sheet of the lines when there are no tables', () => {
    // Lines a paragraph joined are still a row apiece.
    expect(sheetsOf(doc([[para('Name\tTotal Ana\t12', ['Name\tTotal', 'Ana\t12'])]]))).toEqual([
      {
        name: 'Text',
        header: false,
        rows: [
          ['Name', 'Total'],
          ['Ana', '12'],
        ],
      },
    ])
    expect(sheetsOf(doc([[]]))).toEqual([])
  })
})

describe('buildXlsx', () => {
  const files = unzipSync(
    buildXlsx(
      [
        {
          name: 'Table',
          header: true,
          rows: [
            ['Region', 'Q3', 'Rate'],
            ['North & co', '1,350.50', '1.2345'],
          ],
        },
        { name: 'Text', header: false, rows: [['Dear Ms Smith,'], ['Thanks']] },
      ],
      'Q3',
    ),
  )
  const text = (name: string) => new TextDecoder().decode(files[name])

  it('writes a workbook with the sheet, numbers as numbers and text escaped', () => {
    expect(Object.keys(files).sort()).toEqual(
      [
        '[Content_Types].xml',
        '_rels/.rels',
        'docProps/core.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/workbook.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
      ].sort(),
    )
    expect(text('xl/workbook.xml')).toContain('<sheet name="Table" sheetId="1" r:id="rId1"/>')
    const sheet = text('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<c r="B2" s="1"><v>1350.5</v></c>')
    expect(sheet).toContain('<t xml:space="preserve">North &amp; co</t>')
    expect(sheet).toContain('<c r="C2" s="2"><v>1.2345</v></c>')
    expect(sheet).toContain('state="frozen"')
    expect(text('xl/worksheets/sheet2.xml')).not.toContain('state="frozen"')
    const styles = text('xl/styles.xml')
    expect(styles).toContain('<numFmt numFmtId="164" formatCode="0.0000"/>')
    expect(styles).toMatch(
      /<cellXfs count="3"><xf numFmtId="0"[^>]*\/><xf numFmtId="4"[^>]*\/><xf numFmtId="164"/,
    )
  })
})

describe('the .xlsx says nothing of when it was made', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is the same file whenever it is saved', () => {
    const at = (iso: string) => {
      vi.useFakeTimers({ now: new Date(iso) })
      return buildXlsx([{ name: 'Table', header: false, rows: [['1']] }], 'Q3')
    }
    expect(at('2026-03-04T09:15:00')).toEqual(at('2027-11-30T23:59:00'))
  })
})
