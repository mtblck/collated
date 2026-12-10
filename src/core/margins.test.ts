import { describe, expect, it } from 'vitest'
import {
  JOIN,
  MARGIN_MIN_SIZE,
  NO_BATES,
  NO_HEADER_FOOTER,
  batesText,
  fillPlaceholders,
  isoDay,
  marginFacts,
  marginMarks,
  usesFoot,
} from './margins'
import { textWidth } from './watermark'

const letter = { width: 612, height: 792 }
const facts = { count: 3, file: 'Lease', date: '2026-12-10' }
const off = {
  pageNumbers: { show: false, position: 'bottom-center' as const, start: 1 },
  headerFooter: NO_HEADER_FOOTER,
  bates: NO_BATES,
}
const footer = (text: Partial<typeof NO_HEADER_FOOTER.text>) => ({
  show: true,
  text: { ...NO_HEADER_FOOTER.text, ...text },
})

describe('fillPlaceholders', () => {
  it('fills the four placeholders and leaves anything else', () => {
    expect(
      fillPlaceholders('Page {page} of {pages} · {file} · {date} · {other}', {
        page: 2,
        pages: 9,
        file: 'Lease',
        date: '2026-12-10',
      }),
    ).toBe('Page 2 of 9 · Lease · 2026-12-10 · {other}')
  })
})

describe('batesText', () => {
  it('pads the number and adds the prefix and suffix', () => {
    expect(batesText({ ...NO_BATES, prefix: 'ABC', suffix: '-C', start: 41 }, 1)).toBe(
      'ABC000042-C',
    )
    expect(batesText({ ...NO_BATES, digits: 2, start: 123 }, 0)).toBe('123')
  })
})

describe('isoDay and marginFacts', () => {
  it('writes the local day, and names the file as the export does', () => {
    const at = new Date(2026, 0, 5, 23, 59)
    expect(isoDay(at)).toBe('2026-01-05')
    expect(marginFacts('Tax 2026', 4, at)).toEqual({
      count: 4,
      file: 'Tax-2026',
      date: '2026-01-05',
    })
    expect(marginFacts('', 4, at).file).toBe('scans-2026-01-05')
  })
})

describe('marginMarks', () => {
  it('is empty with everything off', () => {
    expect(marginMarks(off, 0, facts, letter, 36)).toEqual([])
  })

  it('places each position in the margin bands, the sides at the inset', () => {
    const marks = marginMarks(
      {
        ...off,
        headerFooter: footer({ 'top-left': '{file}', 'bottom-right': 'Page {page} of {pages}' }),
      },
      1,
      facts,
      letter,
      72,
    )
    expect(marks).toEqual([
      { text: 'Lease', x: 36, baseline: 36 + 3, align: 'left', size: 9 },
      { text: 'Page 2 of 3', x: 576, baseline: 792 - 36 + 3, align: 'right', size: 9 },
    ])
    expect(usesFoot(marks, letter)).toBe(true)
    expect(usesFoot(marks.slice(0, 1), letter)).toBe(false)
  })

  it('numbers {page} and {pages} as the page numbers do', () => {
    const marks = marginMarks(
      {
        ...off,
        pageNumbers: { ...off.pageNumbers, start: 5 },
        headerFooter: footer({ 'bottom-left': '{page}/{pages}' }),
      },
      0,
      facts,
      letter,
      0,
    )
    expect(marks[0]?.text).toBe('5/7')
  })

  it('joins what shares a position: the text, then Bates, then the page number', () => {
    const marks = marginMarks(
      {
        pageNumbers: { show: true, position: 'bottom-right', start: 1 },
        headerFooter: footer({ 'bottom-right': 'Confidential' }),
        bates: { ...NO_BATES, show: true, prefix: 'X', digits: 3, start: 7 },
      },
      2,
      facts,
      letter,
      0,
    )
    expect(marks.map((m) => m.text)).toEqual([['Confidential', 'X009', '3'].join(JOIN)])
  })

  it('composes accents, so the font can write them', () => {
    const marks = marginMarks(
      { ...off, headerFooter: footer({ 'top-center': 'Re\u0301sume\u0301' }) },
      0,
      facts,
      letter,
      0,
    )
    expect(marks[0]?.text).toBe('Résumé')
  })

  it('keeps one line, without control characters, and drops blank text', () => {
    const marks = marginMarks(
      { ...off, headerFooter: footer({ 'top-center': 'A\tB\nC', 'top-right': '   ' }) },
      0,
      facts,
      letter,
      0,
    )
    expect(marks.map((m) => m.text)).toEqual(['A B C'])
  })

  it('shrinks long text to its third of the row when the row is shared', () => {
    const long = 'A very long line of footer text that will not fit in a third'
    const alone = marginMarks(
      { ...off, headerFooter: footer({ 'bottom-left': long }) },
      0,
      facts,
      letter,
      36,
    )
    expect(alone[0]?.size).toBe(9)
    const shared = marginMarks(
      { ...off, headerFooter: footer({ 'bottom-left': long, 'bottom-right': '1' }) },
      0,
      facts,
      letter,
      36,
    )
    const mark = shared[0]
    if (!mark) throw new Error('no mark')
    expect(textWidth(mark.text, mark.size)).toBeCloseTo((612 - 36 - 16) / 3, 6)
    const huge = marginMarks(
      { ...off, headerFooter: footer({ 'bottom-left': long.repeat(4), 'bottom-right': '1' }) },
      0,
      facts,
      letter,
      36,
    )
    expect(huge[0]?.size).toBe(MARGIN_MIN_SIZE)
    // Still too wide at the smallest size: cut short to its room.
    const cut = huge[0]
    if (!cut) throw new Error('no mark')
    expect(cut.text.endsWith('…')).toBe(true)
    expect(textWidth(cut.text, cut.size)).toBeLessThanOrEqual((612 - 36 - 16) / 3)
  })
})
