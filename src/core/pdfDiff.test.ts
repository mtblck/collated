import { describe, expect, it } from 'vitest'
import {
  bandAround,
  changeBoxes,
  changedPages,
  compareWords,
  editScript,
  joinHyphens,
  wordKey,
  wordsText,
  type DiffWord,
} from './pdfDiff'

const BOX = { x0: 0, y0: 0, x1: 0.1, y1: 0.02 }
/** Words from text, "|" starting the next page. */
const words = (text: string): DiffWord[] => {
  let page = 0
  const out: DiffWord[] = []
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (w === '|') page += 1
    else out.push({ text: w, page, box: BOX })
  }
  return out
}
const said = (older: string, newer: string) =>
  compareWords(words(older), words(newer))?.map((c) => [
    wordsText(c.removed),
    wordsText(c.added),
    c.olderPage,
    c.newerPage,
  ])

/** Applies a script to `a`, which must give `b`. */
const replay = (a: string[], b: string[], most = 100) => {
  const ops = editScript(a, b, most)
  if (!ops) return null
  const out: string[] = []
  let edits = 0
  for (const op of ops) {
    if (op.kind === 'same') {
      expect(a[op.a]).toBe(b[op.b])
      out.push(a[op.a] ?? '')
    } else {
      edits += 1
      if (op.kind === 'in') out.push(b[op.b] ?? '')
    }
  }
  expect(out).toEqual(b)
  // Every word of `a` is either kept or taken out, once, in order.
  const fromA = ops.flatMap((op) => (op.kind === 'in' ? [] : [op.a]))
  expect(fromA).toEqual(a.map((_, i) => i))
  return edits
}

describe('comparing two versions word by word (#217)', () => {
  it('finds the fewest words taken out and put in', () => {
    expect(replay([], [])).toBe(0)
    expect(replay(['a', 'b', 'c'], ['a', 'b', 'c'])).toBe(0)
    expect(replay(['a', 'b', 'c'], [])).toBe(3)
    expect(replay([], ['x', 'y'])).toBe(2)
    expect(replay('a b c a b b a'.split(' '), 'c b a b a c'.split(' '))).toBe(5)
    expect(
      replay('the rent is twelve hundred'.split(' '), 'the rent is fifteen hundred'.split(' ')),
    ).toBe(2)
    // Random pairs: the replay is always right.
    let seed = 7
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
    for (let i = 0; i < 200; i += 1) {
      const pick = () =>
        Array.from({ length: Math.floor(rand() * 12) }, () => 'abcd'[Math.floor(rand() * 4)] ?? 'a')
      replay(pick(), pick(), 50)
    }
  })

  it('gives up past the most edits it allows', () => {
    expect(editScript(['a', 'b', 'c', 'd'], ['w', 'x', 'y', 'z'], 7)).toBeNull()
    expect(editScript(['a', 'b', 'c', 'd'], ['w', 'x', 'y', 'z'], 8)).not.toBeNull()
    expect(editScript(['a'], ['a', 'b', 'c', 'd'], 2)).toBeNull()
  })

  it('groups words taken out and put in together into changes, with their pages', () => {
    expect(
      said('The rent is twelve hundred a month', 'The rent is fifteen hundred a month'),
    ).toEqual([['twelve', 'fifteen', 0, 0]])
    expect(
      said('Pets are allowed | with a deposit', 'Pets are not allowed | with a deposit'),
    ).toEqual([['', 'not', 0, 0]])
    // Text that moves to the next page isn't a change; what's taken out on page 2 is.
    expect(said('one two | three four five', 'one | two three five')).toEqual([['four', '', 1, 1]])
    expect(said('same words', 'same words')).toEqual([])
  })

  it('matches curly and straight quotes and dashes, not case', () => {
    expect(wordKey('“Tenant’s”')).toBe(wordKey('"Tenant\'s"'))
    expect(wordKey('1–2')).toBe('1-2')
    expect(said('Tenant’s duty', "Tenant's duty")).toEqual([])
    expect(said('tenant', 'Tenant')).toEqual([['tenant', 'Tenant', 0, 0]])
  })

  it('calls files too different to compare word by word', () => {
    const a = words(Array.from({ length: 30 }, (_, i) => `a${String(i)}`).join(' '))
    const b = words(Array.from({ length: 30 }, (_, i) => `b${String(i)}`).join(' '))
    expect(compareWords(a, b, 20)).toBeNull()
    expect(compareWords(a, b, 60)).toHaveLength(1)
  })

  it('shortens long changes and lists the pages with any', () => {
    const long = words(Array.from({ length: 100 }, () => 'word').join(' '))
    expect(wordsText(long, 20)).toBe('word word word word…')
    const changes = compareWords(words('a | b | c'), words('a | x | c | d')) ?? []
    expect(changedPages(changes)).toEqual([1, 3])
  })

  it('shows a strip of the page round a change, inside the page', () => {
    const at = (y0: number, y1: number): DiffWord => ({
      text: 'w',
      page: 0,
      box: { x0: 0.1, y0, x1: 0.2, y1 },
    })
    const band = (words: DiffWord[]) => bandAround(words.map((w) => w.box))
    expect(band([])).toBeNull()
    const mid = band([at(0.5, 0.52)])
    expect(mid?.top).toBeCloseTo(0.4)
    expect(mid?.bottom).toBeCloseTo(0.62)
    expect(band([at(0.01, 0.03)])).toEqual({ top: 0, bottom: expect.closeTo(0.22) as number })
    expect(band([at(0.97, 0.99)])).toEqual({ top: expect.closeTo(0.78) as number, bottom: 1 })
    const tall = band([at(0.2, 0.22), at(0.7, 0.72)])
    expect(tall?.top).toBeCloseTo(0.14)
    expect(tall?.bottom).toBeCloseTo(0.78)
  })

  it('joins words a line-end hyphen split, and matches hyphened words to joined ones', () => {
    const split = words('the agree- ment holds')
    expect(joinHyphens(split, [false, true, false, false]).map((w) => w.text)).toEqual([
      'the',
      'agreement',
      'holds',
    ])
    // Not at a line's end, or before a number, it stays as it is.
    expect(joinHyphens(split, [false, false, false, false])).toHaveLength(4)
    expect(joinHyphens(words('pages 1- 2'), [false, true, false])).toHaveLength(3)
    expect(wordKey('well-known')).toBe(wordKey('wellknown'))
  })

  it('places a change with no words on one side by the word before it there', () => {
    const at = (text: string, page: number, y: number): DiffWord => ({
      text,
      page,
      box: { x0: 0.1, y0: y, x1: 0.2, y1: y + 0.02 },
    })
    const [change] =
      compareWords(
        [at('keep', 0, 0.9), at('gone', 1, 0.1), at('end', 1, 0.2)],
        [at('keep', 0, 0.9), at('end', 0, 0.95)],
      ) ?? []
    expect(change).toBeDefined()
    if (!change) return
    expect(changeBoxes(change, 'older')).toEqual([at('gone', 1, 0.1).box])
    // The newer version has nothing of its own: the word before, at the foot of page 1.
    expect(change.newerPage).toBe(0)
    expect(changeBoxes(change, 'newer')).toEqual([at('keep', 0, 0.9).box])
    // A change at the very start has nothing before it.
    const [first] = compareWords([at('a', 0, 0.1)], [at('b', 0, 0.1)]) ?? []
    expect(first && changeBoxes({ ...first, added: [] }, 'newer')).toEqual([])
  })
})
