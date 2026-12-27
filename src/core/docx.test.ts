import { unzipSync } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildDocx, xmlText } from './docx'
import type { LayoutDocument } from './pdfLayout'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const plain = (text: string) => [{ text, bold: false, italic: false }]

const layout: LayoutDocument = {
  pages: [
    [
      { kind: 'paragraph', style: 'h1', spans: plain('Tom & Jerry <report>'), size: 20 },
      { kind: 'item', ordered: true, spans: plain('First'), size: 11, list: 1, start: 4 },
      { kind: 'table', rows: [['A', 'B']], widths: [0.25, 0.75] },
      { kind: 'picture', id: 'p1', width: 216, height: 108 },
    ],
    [{ kind: 'paragraph', style: 'normal', spans: plain('Page two\tend'), size: 11 }],
  ],
  bodySize: 11,
  paper: { width: 612, height: 792 },
  margins: { top: 72, right: 72, bottom: 72, left: 72 },
}

describe('xmlText', () => {
  it('escapes markup and drops characters XML can’t hold', () => {
    expect(xmlText('a<b>&"c"\u0001')).toBe('a&lt;b&gt;&amp;&quot;c&quot;')
  })
})

describe('buildDocx', () => {
  const files = unzipSync(buildDocx(layout, new Map([['p1', { bytes: PNG, type: 'png' }]]), 'Q3'))
  const text = (name: string) => new TextDecoder().decode(files[name])

  it('has every part Word needs', () => {
    expect(Object.keys(files).sort()).toEqual(
      [
        '[Content_Types].xml',
        '_rels/.rels',
        'docProps/core.xml',
        'word/_rels/document.xml.rels',
        'word/document.xml',
        'word/media/image1.png',
        'word/numbering.xml',
        'word/styles.xml',
      ].sort(),
    )
    expect(files['word/media/image1.png']).toEqual(PNG)
    expect(text('docProps/core.xml')).toContain('<dc:title>Q3</dc:title>')
  })

  it('writes headings, numbered items, tables, pictures and page breaks', () => {
    const xml = text('word/document.xml')
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>')
    expect(xml).toContain('Tom &amp; Jerry &lt;report&gt;')
    expect(xml).toMatch(/<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="1"\/><\/w:numPr>/)
    expect(xml).toContain('<w:tbl>')
    // 468pt of text width: a quarter and three quarters, in twentieths.
    expect(xml).toContain('<w:tcW w:w="2340" w:type="dxa"/>')
    expect(xml).toContain('<w:tcW w:w="7020" w:type="dxa"/>')
    // 216pt × 108pt in EMUs.
    expect(xml).toContain('cx="2743200" cy="1371600"')
    expect(xml).toContain('<w:br w:type="page"/>')
    expect(xml).toContain('<w:tab/>')
    expect(xml).toContain('<w:pgSz w:w="12240" w:h="15840"/>')
    expect(text('word/numbering.xml')).toContain('<w:start w:val="4"/><w:numFmt w:val="decimal"/>')
    expect(text('word/_rels/document.xml.rels')).toContain('Target="media/image1.png"')
  })

  it('fits a tall picture into the page’s text area', () => {
    const tall: LayoutDocument = {
      ...layout,
      pages: [[{ kind: 'picture', id: 'p1', width: 200, height: 1296 }]],
    }
    const xml = new TextDecoder().decode(
      unzipSync(buildDocx(tall, new Map([['p1', { bytes: PNG, type: 'png' }]])))[
        'word/document.xml'
      ],
    )
    // 648pt of text height: half the picture's height, so half its width too.
    expect(xml).toContain('cx="1270000" cy="8229600"')
  })

  it('leaves out a picture it has no pixels for', () => {
    const bare = unzipSync(buildDocx(layout, new Map()))
    expect(Object.keys(bare).some((n) => n.startsWith('word/media/'))).toBe(false)
    expect(new TextDecoder().decode(bare['word/document.xml'])).not.toContain('<w:drawing>')
  })
})

describe('the .docx says nothing of when it was made', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is the same file whenever it is saved', () => {
    const at = (iso: string) => {
      vi.useFakeTimers({ now: new Date(iso) })
      return buildDocx(layout, new Map([['p1', { bytes: PNG, type: 'png' }]]), 'Q3')
    }
    expect(at('2026-03-04T09:15:00')).toEqual(at('2027-11-30T23:59:00'))
  })
})
