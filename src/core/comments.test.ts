import { describe, expect, it } from 'vitest'
import {
  COMMENT_MAX_LENGTH,
  HIGHLIGHT_COLOURS,
  INK_THICKNESS,
  cleanComment,
  commentReady,
  commentShape,
  commentText,
  inkFrom,
  inkPoints,
  isCommentMark,
  newHighlight,
  newNote,
  withCommentSize,
} from './comments'
import { cleanMark, markReady } from './marks'
import type { HighlightMark, InkMark } from './model'

const LETTER = { width: 612, height: 792 }
/** `inkFrom` for strokes that make a mark. */
const pen = (...args: Parameters<typeof inkFrom>): InkMark => {
  const mark = inkFrom(...args)
  if (!mark) throw new Error('no mark')
  return mark
}
const round = (list: readonly number[] | undefined) =>
  list?.map((n) => Math.round(n * 1e6) / 1e6 + 0)

describe('comments (#218)', () => {
  it('knows comments from other marks', () => {
    expect(isCommentMark(newNote('n', LETTER, { x: 0.5, y: 0.5 }))).toBe(true)
    expect(
      isCommentMark({
        id: 't',
        kind: 'tick',
        x: 0.5,
        y: 0.5,
        angle: 0,
        width: 0.1,
        colour: '#000000',
      }),
    ).toBe(false)
  })

  it('starts a highlight about a line of text long', () => {
    const h = newHighlight('h', LETTER, { x: 0.4, y: 0.3 })
    expect(h.width * LETTER.width).toBeCloseTo(180)
    expect(h.height * LETTER.width).toBeCloseTo(16)
    expect(h.colour).toBe(HIGHLIGHT_COLOURS[0].hex)
    const shape = commentShape(h, LETTER)
    expect(shape.box).toMatchObject({ cx: 0.4 * 612, cy: 0.3 * 792, width: 180, height: 16 })
  })

  it('keeps comments upright, in their palettes and within their limits', () => {
    const h: HighlightMark = {
      ...newHighlight('h', LETTER, { x: 0.5, y: 0.5 }),
      angle: 20,
      width: 9,
      height: -1,
      colour: '#123456',
      text: 'a\r\nb',
    }
    const clean = cleanComment(h)
    expect(clean).toMatchObject({ angle: 0, width: 1, height: 0.005, text: 'a\nb' })
    expect(clean.colour).toBe(HIGHLIGHT_COLOURS[0].hex)
    // cleanMark goes through it too.
    expect(cleanMark(h)).toMatchObject({ angle: 0, width: 1 })
  })

  it('cuts what a comment says at its limit, composed', () => {
    expect(commentText('é')).toBe('é')
    expect(Array.from(commentText('😀'.repeat(COMMENT_MAX_LENGTH + 5)))).toHaveLength(
      COMMENT_MAX_LENGTH,
    )
  })

  it('resizes a highlight keeping its shape', () => {
    const h = newHighlight('h', LETTER, { x: 0.5, y: 0.5 })
    const bigger = withCommentSize(h, h.width * 2) as HighlightMark
    expect(bigger.width / bigger.height).toBeCloseTo(h.width / h.height)
    expect(bigger.width).toBeCloseTo(h.width * 2)
  })

  it('drops an empty note but keeps an empty highlight', () => {
    const note = newNote('n', LETTER, { x: 0.5, y: 0.5 })
    expect(commentReady(note)).toBe(false)
    expect(markReady({ ...note, text: 'Check this' }, {})).toBe(true)
    expect(commentReady(newHighlight('h', LETTER, { x: 0.5, y: 0.5 }))).toBe(true)
  })

  describe('pen strokes', () => {
    const line = [
      { x: 0.1, y: 0.2 },
      { x: 0.3, y: 0.2 },
    ]

    it('centres strokes in the mark, in widths of their span', () => {
      const mark = pen('i', LETTER, [line], '#000000')
      expect(mark.x).toBeCloseTo(0.2)
      expect(mark.y).toBeCloseTo(0.2)
      expect(mark.width).toBeCloseTo(0.2)
      expect(mark.thickness * LETTER.width).toBeCloseTo(INK_THICKNESS)
      expect(round(mark.strokes[0])).toEqual([-0.5, 0, 0.5, 0])
      // Back on the page, where they were drawn.
      const [points] = inkPoints(mark, LETTER)
      expect(points?.[0]?.[0]).toBeCloseTo(0.1 * 612)
      expect(points?.[1]?.[1]).toBeCloseTo(0.2 * 792)
    })

    it('adds strokes onto the same mark, keeping the first ones where they were', () => {
      const first = pen('i', LETTER, [line], '#c0262d')
      const both = pen(
        'i',
        LETTER,
        [
          [
            { x: 0.5, y: 0.6 },
            { x: 0.5, y: 0.7 },
          ],
        ],
        '#000000',
        first,
      )
      expect(both.strokes).toHaveLength(2)
      // The pen's colour stays the mark's.
      expect(both.colour).toBe('#c0262d')
      const [a, b] = inkPoints(both, LETTER)
      expect(a?.[0]?.[0]).toBeCloseTo(0.1 * 612)
      expect(a?.[0]?.[1]).toBeCloseTo(0.2 * 792)
      expect(b?.[1]?.[1]).toBeCloseTo(0.7 * 792)
    })

    it('thins points closer than the pen can show, but keeps the end', () => {
      const many = Array.from({ length: 101 }, (_, i) => ({ x: 0.1 + i * 0.00001, y: 0.5 }))
      const ink = pen('i', LETTER, [many], '#000000')
      expect(ink.strokes[0]?.length).toBe(4)
    })

    it('gives a dot some width and nothing for no strokes', () => {
      expect(inkFrom('i', LETTER, [], '#000000')).toBeNull()
      const dot = pen('i', LETTER, [[{ x: 0.5, y: 0.5 }]], '#000000')
      expect(dot.width * 612).toBeCloseTo(4)
    })

    it('keeps a straight down stroke its length on a wide page', () => {
      const wide = { width: 1191, height: 842 }
      const mark = pen(
        'i',
        wide,
        [
          [
            { x: 0.5, y: 0.1 },
            { x: 0.5, y: 0.1 + 300 / 842 },
          ],
        ],
        '#000000',
      )
      const [points] = inkPoints(mark, wide)
      expect((points?.[1]?.[1] ?? 0) - (points?.[0]?.[1] ?? 0)).toBeCloseTo(300)
    })

    it('boxes strokes with half the pen round them', () => {
      const ink = pen('i', LETTER, [line], '#000000')
      const shape = commentShape(ink, LETTER)
      expect(shape.look).toBe('ink')
      if (shape.look !== 'ink') return
      expect(shape.box.width).toBeCloseTo(0.2 * 612 + INK_THICKNESS)
      expect(shape.box.height).toBeCloseTo(2 * INK_THICKNESS)
      expect(round(shape.strokes[0]?.[0])).toEqual([1, 2])
    })
  })
})
