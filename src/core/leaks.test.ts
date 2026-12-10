import { describe, expect, it } from 'vitest'
import {
  CORE,
  boxesFor,
  centreIn,
  hiddenKind,
  inkIn,
  isCoveredBy,
  isDealtWith,
  isWord,
  mergeLeaks,
  mostlyOff,
  runBox,
  toFractions,
  wordsOf,
  type Leak,
} from './leaks'

/** An RGBA canvas of one grey, with an optional rectangle of another. */
const canvas = (
  w: number,
  h: number,
  ground: number,
  patch?: { x0: number; y0: number; x1: number; y1: number; v: number },
) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inPatch =
        patch !== undefined && x >= patch.x0 && x < patch.x1 && y >= patch.y0 && y < patch.y1
      const v = inPatch ? patch.v : ground
      data.set([v, v, v, 255], (y * w + x) * 4)
    }
  }
  return data
}

describe('inkIn and hiddenKind', () => {
  const all = { x0: 0, y0: 0, x1: 40, y1: 20 }
  it('finds no ink on a plain white region: hidden in the page colour', () => {
    const found = inkIn(canvas(40, 20, 255), 40, 20, all)
    expect(found.ink).toBe(0)
    expect(hiddenKind(found)).toBe('blended')
  })
  it('finds no ink under a black box: covered', () => {
    const found = inkIn(canvas(40, 20, 0), 40, 20, all)
    expect(hiddenKind(found)).toBe('covered')
  })
  it('finds ink where letters are drawn', () => {
    // A stroke 15% of the region, like a word's glyphs.
    const found = inkIn(canvas(40, 20, 255, { x0: 5, y0: 5, x1: 17, y1: 15, v: 20 }), 40, 20, all)
    expect(found.ink).toBeCloseTo(0.15, 2)
    expect(hiddenKind(found)).toBeNull()
  })
  it('counts all but invisible grey text on white as hidden, and a light watermark as shown', () => {
    const faint = inkIn(canvas(40, 20, 255, { x0: 5, y0: 5, x1: 17, y1: 15, v: 248 }), 40, 20, all)
    expect(hiddenKind(faint)).toBe('blended')
    const watermark = inkIn(
      canvas(40, 20, 255, { x0: 5, y0: 5, x1: 17, y1: 15, v: 229 }),
      40,
      20,
      all,
    )
    expect(hiddenKind(watermark)).toBeNull()
  })
  it('judges a word by its middle, so a box drawn tight round it still hides it', () => {
    // 20 px type on a baseline at y 100, 200 px long; a black box from
    // 0.2 em below the baseline to 0.8 em above it, on white.
    const tx = [20, 0, 0, -20, 50, 100]
    const data = canvas(400, 200, 255, { x0: 50, y0: 84, x1: 250, y1: 104, v: 0 })
    const whole = runBox(tx, 200, 0, 1)
    const core = runBox(tx, 200, 0, 1, CORE)
    expect(hiddenKind(inkIn(data, 400, 200, whole))).toBeNull()
    expect(hiddenKind(inkIn(data, 400, 200, core))).toBe('covered')
  })
  it('clips the region to the canvas', () => {
    const found = inkIn(canvas(10, 10, 255), 10, 10, { x0: -5, y0: -5, x1: 5, y1: 5 })
    expect(found.pixels).toBe(25)
    expect(inkIn(canvas(10, 10, 255), 10, 10, { x0: 20, y0: 0, x1: 30, y1: 5 }).pixels).toBe(0)
  })
})

describe('wordsOf', () => {
  it('splits a run into words with their share of its length', () => {
    expect(wordsOf('Acct 1234')).toEqual([
      { text: 'Acct', from: 0, to: 4 / 9 },
      { text: '1234', from: 5 / 9, to: 1 },
    ])
    expect(wordsOf('')).toEqual([])
    expect(wordsOf('   ')).toEqual([])
  })
  it('only judges words with a letter or digit', () => {
    expect(isWord('—')).toBe(false)
    expect(isWord('.')).toBe(false)
    expect(isWord('Žofie')).toBe(true)
    expect(isWord('١٢٣')).toBe(true)
  })
})

describe('runBox', () => {
  it('places upright text from a little above to a little below its baseline', () => {
    // 10 px type at (100, 50), 80 px long; the second half of it.
    const box = runBox([10, 0, 0, -10, 100, 50], 80, 0.5, 1)
    expect(box.x0).toBeCloseTo(140)
    expect(box.x1).toBeCloseTo(180)
    expect(box.y0).toBeCloseTo(41.5)
    expect(box.y1).toBeCloseTo(52.5)
  })
  it('turns with text set at a quarter turn', () => {
    // Running down the page (angle 90°).
    const box = runBox([0, 10, 10, 0, 100, 50], 80, 0, 1)
    expect(box.y0).toBeCloseTo(50)
    expect(box.y1).toBeCloseTo(130)
    expect(box.x1 - box.x0).toBeCloseTo(11)
  })
})

describe('toFractions', () => {
  it('pads by a share of the height and stays on the page', () => {
    expect(toFractions({ x0: 10, y0: 10, x1: 50, y1: 30 }, 100, 100)).toEqual({
      x0: 0.07,
      y0: 0.07,
      x1: 0.53,
      y1: 0.33,
    })
    const edge = toFractions({ x0: 0, y0: 90, x1: 100, y1: 100 }, 100, 100)
    expect(edge).toEqual({ x0: 0, y0: 0.885, x1: 1, y1: 1 })
  })
})

const leak = (text: string, kind: Leak['kind'], x0: number, x1: number, y0 = 0.1): Leak => ({
  text,
  kind,
  box: { x0, y0, x1, y1: y0 + 0.02 },
})

describe('mergeLeaks', () => {
  it('joins hidden words of a kind that came one after the other on a line', () => {
    const merged = mergeLeaks([
      { at: 1, leak: leak('Account', 'covered', 0.1, 0.2) },
      { at: 2, leak: leak('12345678', 'covered', 0.21, 0.3) },
      { at: 3, leak: leak('secret', 'blended', 0.31, 0.4) },
      { at: 4, leak: leak('next', 'blended', 0.1, 0.2, 0.5) },
    ])
    expect(merged.map((l) => l.text)).toEqual(['Account 12345678', 'secret', 'next'])
    expect(merged[0]?.box).toEqual({ x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.1 + 0.02 })
  })
  it('never joins across a word that shows', () => {
    // "name of address": "of" (2) shows.
    const merged = mergeLeaks([
      { at: 1, leak: leak('name', 'covered', 0.1, 0.2) },
      { at: 3, leak: leak('address', 'covered', 0.22, 0.4) },
    ])
    expect(merged.map((l) => l.text)).toEqual(['name', 'address'])
  })
})

describe('mostlyOff', () => {
  it('tells a word mostly off the drawing', () => {
    expect(mostlyOff({ x0: 90, y0: 10, x1: 120, y1: 20 }, 100, 100)).toBe(true)
    expect(mostlyOff({ x0: 80, y0: 10, x1: 110, y1: 20 }, 100, 100)).toBe(false)
    expect(mostlyOff({ x0: 10, y0: -40, x1: 20, y1: -30 }, 100, 100)).toBe(true)
  })
})

describe('isDealtWith and boxesFor', () => {
  const covered = leak('Account', 'covered', 0.1, 0.2)
  const marked = leak('Name', 'marked', 0.5, 0.6)
  it('needs a box over nine tenths of a finding', () => {
    expect(isCoveredBy(covered.box, [{ x0: 0, y0: 0, x1: 0.195, y1: 1 }])).toBe(true)
    expect(isCoveredBy(covered.box, [{ x0: 0, y0: 0, x1: 0.15, y1: 1 }])).toBe(false)
  })
  it('counts hidden text on a page with any box as gone: the page goes in as a picture', () => {
    const elsewhere = [{ x0: 0.8, y0: 0.8, x1: 0.9, y1: 0.9 }]
    expect(isDealtWith(covered, [])).toBe(false)
    expect(isDealtWith(covered, elsewhere)).toBe(true)
    // An unapplied mark's words still show in the picture.
    expect(isDealtWith(marked, elsewhere)).toBe(false)
    expect(boxesFor([covered, marked], elsewhere)).toEqual([marked.box])
    expect(boxesFor([covered, marked])).toEqual([covered.box, marked.box])
  })
})

describe('centreIn', () => {
  it('is true when the middle of a word is in the mark', () => {
    const mark = { x0: 0, y0: 0, x1: 50, y1: 50 }
    expect(centreIn({ x0: 40, y0: 10, x1: 58, y1: 20 }, mark)).toBe(true)
    expect(centreIn({ x0: 45, y0: 10, x1: 70, y1: 20 }, mark)).toBe(false)
  })
})
