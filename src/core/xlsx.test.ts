import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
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
const para = (text: string): Block => ({
  kind: 'paragraph',
  style: 'normal',
  spans: [{ text, bold: false, italic: false }],
  size: 11,
})

describe('cellOf', () => {
  it.each([
    ['1,200', { kind: 'number', value: 1200, format: 'whole' }],
    ['1,350.50', { kind: 'number', value: 1350.5, format: 'decimal' }],
    ['-45', { kind: 'number', value: -45, format: 'general' }],
    ['(45.00)', { kind: 'number', value: -45, format: 'decimal' }],
    ['$1,200', { kind: 'number', value: 1200, format: 'whole' }],
    ['12%', { kind: 'number', value: 0.12, format: 'percent' }],
    ['2.5%', { kind: 'number', value: 0.025, format: 'percentDecimal' }],
    ['980', { kind: 'number', value: 980, format: 'general' }],
  ])('reads %s as a number', (raw, cell) => {
    expect(cellOf(raw)).toEqual(cell)
  })

  it.each(['007', '12/03/2026', '1,20', 'North', '(45', '4111111111111111111', '1.2.3'])(
    'keeps %s as text',
    (raw) => {
      expect(cellOf(raw)).toEqual({ kind: 'text', text: raw })
    },
  )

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
        rows: [
          ['Date', 'Amount'],
          ['1 May', '10'],
          ['2 May', '20'],
        ],
      },
    ])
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
    expect(sheetsOf(doc([[para('Name\tTotal'), para('Ana\t12')]]))).toEqual([
      {
        name: 'Text',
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
          rows: [
            ['Region', 'Q3'],
            ['North & co', '1,350.50'],
          ],
        },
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
      ].sort(),
    )
    expect(text('xl/workbook.xml')).toContain('<sheet name="Table" sheetId="1" r:id="rId1"/>')
    const sheet = text('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<c r="B2" s="2"><v>1350.5</v></c>')
    expect(sheet).toContain('<t xml:space="preserve">North &amp; co</t>')
    expect(sheet).toContain('state="frozen"')
    expect(text('xl/styles.xml')).toContain('<xf numFmtId="4"')
  })
})
