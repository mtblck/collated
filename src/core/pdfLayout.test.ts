import { describe, expect, it } from 'vitest'
import { layoutDocument, linesOf, type LayoutPage, type TextRun } from './pdfLayout'

const W = 612
const H = 792
/** One run, about 0.5 em a letter. */
const run = (text: string, x: number, y: number, size = 11, bold = false): TextRun => ({
  text,
  x,
  y,
  width: text.length * size * 0.5,
  size,
  bold,
  italic: false,
})
const page = (runs: TextRun[], pictures: LayoutPage['pictures'] = []): LayoutPage => ({
  width: W,
  height: H,
  runs,
  pictures,
})
const words = (spans: { text: string }[]) => spans.map((s) => s.text).join('')

describe('linesOf', () => {
  it('groups runs on one baseline, left to right', () => {
    const lines = linesOf([run('world', 120, 100.2), run('Hello ', 72, 100), run('Next', 72, 120)])
    expect(lines).toHaveLength(2)
    expect(lines[0]?.segments.map((s) => s.runs.map((r) => r.text).join(''))).toEqual([
      'Hello world',
    ])
  })
})

describe('layoutDocument', () => {
  it('finds headings by size, paragraphs, and lists', () => {
    const doc = layoutDocument([
      page([
        run('Quarterly report', 72, 80, 20, true),
        run('This quarter went well for every region we sell in, and', 72, 110),
        run('the numbers below show it.', 72, 124),
        run('Highlights', 72, 160, 15, true),
        run('•', 72, 190),
        run('More orders', 90, 190),
        run('•', 72, 206),
        run('Fewer returns', 90, 206),
        run('1.', 72, 240),
        run('Hire', 90, 240),
        run('2.', 72, 256),
        run('Ship', 90, 256),
      ]),
    ])
    const blocks = doc.pages[0] ?? []
    expect(doc.bodySize).toBe(11)
    expect(blocks.map((b) => (b.kind === 'paragraph' ? b.style : b.kind))).toEqual([
      'h1',
      'normal',
      'h2',
      'item',
      'item',
      'item',
      'item',
    ])
    const para = blocks[1]
    expect(para?.kind === 'paragraph' && words(para.spans)).toBe(
      'This quarter went well for every region we sell in, and the numbers below show it.',
    )
    const items = blocks.filter((b) => b.kind === 'item')
    expect(items.map((b) => [b.ordered, words(b.spans), b.list])).toEqual([
      [false, 'More orders', 1],
      [false, 'Fewer returns', 1],
      [true, 'Hire', 2],
      [true, 'Ship', 2],
    ])
  })

  it('measures a page in bigger type against its own body size', () => {
    const big = 'Thank you for your order, which was shipped today and should arrive soon.'
    const doc = layoutDocument([
      page([
        run('Report', 72, 80, 20),
        ...[0, 1, 2, 3, 4].map((i) => run(`${big} ${String(i)}`, 72, 120 + i * 14)),
      ]),
      page([0, 1, 2, 3, 4].map((i) => run(`${big} ${String(i)}`, 40, 100 + i * 20, 16))),
    ])
    const styles = doc.pages.map((blocks) =>
      blocks.map((b) => (b.kind === 'paragraph' ? b.style : b.kind)),
    )
    expect(styles).toEqual([['h1', 'normal'], ['normal']])
  })

  it('keeps a wrapped item together when its number and words are one run', () => {
    const doc = layoutDocument([
      page([
        run('3. Pay the deposit before the first of the month and keep', 72, 100),
        run('the receipt somewhere safe.', 72 + 3 * 5.5, 114),
        run('4. Move in.', 72, 128),
      ]),
    ])
    const blocks = doc.pages[0] ?? []
    expect(blocks.map((b) => (b.kind === 'item' ? [words(b.spans), b.start] : b.kind))).toEqual([
      ['Pay the deposit before the first of the month and keep the receipt somewhere safe.', 3],
      ['Move in.', 4],
    ])
  })

  it('carries a list on across a page break', () => {
    const doc = layoutDocument([
      page([run('1.', 72, 700), run('First', 90, 700)]),
      page([run('2.', 72, 100), run('Second', 90, 100)]),
    ])
    const lists = doc.pages.flat().map((b) => (b.kind === 'item' ? b.list : 0))
    expect(lists).toEqual([1, 1])
  })

  it('doesn’t make a list item of a paragraph line that starts like one', () => {
    const doc = layoutDocument([
      page([
        run('The rent is due as set out in the lease, which was signed by', 72, 100),
        run('J. Smith on behalf of the owner, and the tenant agrees to it.', 72, 114),
      ]),
    ])
    expect((doc.pages[0] ?? []).map((b) => b.kind)).toEqual(['paragraph'])
  })

  it('leaves out text inside a picture, which the picture already shows', () => {
    const doc = layoutDocument([
      page(
        [run('Q1', 100, 200, 8), run('Q2', 150, 200, 8), run('Below the chart.', 72, 400)],
        [{ id: 'chart', x: 72, y: 150, width: 216, height: 108 }],
      ),
    ])
    expect(
      (doc.pages[0] ?? []).map((b) => (b.kind === 'paragraph' ? words(b.spans) : b.kind)),
    ).toEqual(['picture', 'Below the chart.'])
  })

  it('joins a word broken by a hyphen at the end of a line', () => {
    const doc = layoutDocument([
      page([
        run('We checked every docu-', 72, 100),
        run('ment twice before it was sent.', 72, 114),
      ]),
    ])
    const [p] = doc.pages[0] ?? []
    expect(p?.kind === 'paragraph' && words(p.spans)).toBe(
      'We checked every document twice before it was sent.',
    )
  })

  it('makes a table of lines split into the same columns', () => {
    const rows = [
      ['Region', 'Q2', 'Q3'],
      ['North', '1,200', '1,350.50'],
      ['South', '980', '1,020'],
    ]
    const doc = layoutDocument([
      page(rows.flatMap((r, i) => r.map((cell, k) => run(cell, 72 + k * 150, 100 + i * 20)))),
    ])
    const [t] = doc.pages[0] ?? []
    expect(t?.kind).toBe('table')
    if (t?.kind !== 'table') return
    expect(t.rows).toEqual(rows)
    expect(t.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
  })

  it('reads two columns of prose left column first', () => {
    const left = 'Left column words that run on for a while'
    const right = 'Right column words that also run on a bit'
    const runs: TextRun[] = []
    for (let i = 0; i < 6; i++) {
      runs.push(run(`${left} ${String(i)}`, 72, 100 + i * 14))
      runs.push(run(`${right} ${String(i)}`, 330, 100 + i * 14))
    }
    const text = (layoutDocument([page(runs)]).pages[0] ?? [])
      .map((b) => (b.kind === 'paragraph' ? words(b.spans) : ''))
      .join(' ')
    expect(text.indexOf('Left column words that run on for a while 5')).toBeLessThan(
      text.indexOf('Right column words that also run on a bit 0'),
    )
  })

  it('drops running headers and page numbers repeated on every page', () => {
    const pages = [1, 2, 3].map((n) =>
      page([
        run('Acme Ltd annual review', 72, 40, 9),
        run(`Body text on page ${String(n)} goes here.`, 72, 300),
        // Baselines a fraction of a point apart still count as one height.
        run(`Page ${String(n)}`, 290, 773.9 + n * 0.1, 9),
      ]),
    )
    const doc = layoutDocument(pages)
    expect(
      doc.pages.map((blocks) =>
        blocks.map((b) => (b.kind === 'paragraph' ? words(b.spans) : b.kind)),
      ),
    ).toEqual([1, 2, 3].map((n) => [`Body text on page ${String(n)} goes here.`]))
  })

  it('puts a picture before the text below it and skips tiny ones', () => {
    const doc = layoutDocument([
      page(
        [run('Above the chart.', 72, 100), run('Below the chart.', 72, 400)],
        [
          { id: 'chart', x: 72, y: 150, width: 216, height: 108 },
          { id: 'dot', x: 72, y: 300, width: 4, height: 4 },
        ],
      ),
    ])
    expect((doc.pages[0] ?? []).map((b) => (b.kind === 'picture' ? b.id : b.kind))).toEqual([
      'paragraph',
      'chart',
      'paragraph',
    ])
  })
})
