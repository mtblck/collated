import { describe, expect, it } from 'vitest'
import { bestShift, changedAreas, greyOf, onNewer, overlay, shrink, type Grey } from './pictureDiff'

/** A white page with black rectangles [x, y, w, h], shifted by (dx, dy). */
const page = (
  width: number,
  height: number,
  rects: [number, number, number, number][],
  dx = 0,
  dy = 0,
): Grey => {
  const data = new Uint8Array(width * height).fill(255)
  for (const [x, y, w, h] of rects)
    for (let j = y + dy; j < y + dy + h; j += 1)
      for (let i = x + dx; i < x + dx + w; i += 1)
        if (i >= 0 && j >= 0 && i < width && j < height) data[j * width + i] = 0
  return { width, height, data }
}

/** Lines of "text": short bars in rows, like words on a page. */
const text = (): [number, number, number, number][] => {
  const rects: [number, number, number, number][] = []
  for (let line = 0; line < 12; line += 1)
    for (let word = 0; word < 6; word += 1)
      rects.push([20 + word * 45 + ((line * 7) % 11), 20 + line * 26, 30 + ((word * 13) % 9), 10])
  return rects
}

describe('Comparing pages as pictures (#217)', () => {
  it('turns RGBA into grey', () => {
    const grey = greyOf(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1)
    expect([...grey.data]).toEqual([255, 0])
  })

  it('shrinks by averaging', () => {
    const g = shrink(page(4, 4, [[0, 0, 2, 2]]), 2)
    expect([...g.data]).toEqual([0, 255, 255, 255])
  })

  it('finds how far a scan was fed off, and then finds nothing changed', () => {
    const a = page(320, 360, text())
    const b = page(320, 360, text(), 7, -5)
    const shift = bestShift(a, b, 24)
    expect(shift).toEqual({ dx: 7, dy: -5 })
    expect(changedAreas(a, b, shift)).toEqual([])
  })

  it('lets a pixel of difference at the edges go', () => {
    const a = page(320, 360, text())
    const b = page(320, 360, text(), 1, 1)
    expect(changedAreas(a, b, { dx: 0, dy: 0 })).toEqual([])
  })

  it('marks a word put in and a word taken out, each where it is', () => {
    const base = text()
    const a = page(320, 360, [...base, [100, 330, 40, 10]])
    const b = page(320, 360, [...base, [220, 335, 50, 10]], 4, 3)
    const shift = bestShift(a, b, 24)
    expect(shift).toEqual({ dx: 4, dy: 3 })
    const areas = changedAreas(a, b, shift)
    expect(areas).toHaveLength(2)
    const [taken, put] = areas as [(typeof areas)[0], (typeof areas)[0]]
    // Each word's place, in fractions of the older page.
    expect(taken.x0).toBeLessThanOrEqual(100 / 320)
    expect(taken.x1).toBeGreaterThanOrEqual(140 / 320)
    expect(taken.x1).toBeLessThan(220 / 320)
    expect(put.x0).toBeLessThanOrEqual(220 / 320)
    expect(put.x0).toBeGreaterThan(140 / 320)
    expect(put.x1).toBeGreaterThanOrEqual(270 / 320)
    expect(put.y0).toBeLessThanOrEqual(335 / 360)
    expect(put.y1).toBeGreaterThanOrEqual(345 / 360)
    // And on the newer page, moved with it.
    const there = onNewer(put, shift, 320, 360)
    expect(there.x0).toBeCloseTo(put.x0 + 4 / 320)
  })

  it('ignores speckle', () => {
    const a = page(320, 360, text())
    const b = page(320, 360, [...text(), [300, 10, 1, 1], [10, 300, 2, 1]])
    expect(changedAreas(a, b, { dx: 0, dy: 0 })).toEqual([])
  })

  it('lays the pages over each other: both black, older only red, newer only blue', () => {
    const a = page(3, 1, [
      [0, 0, 1, 1],
      [1, 0, 1, 1],
    ])
    const b = page(3, 1, [
      [0, 0, 1, 1],
      [2, 0, 1, 1],
    ])
    const rgba = [...overlay(a, b, { dx: 0, dy: 0 })]
    expect(rgba.slice(0, 4)).toEqual([0, 0, 0, 255])
    expect(rgba.slice(4, 8)).toEqual([255, 0, 0, 255])
    expect(rgba.slice(8, 12)).toEqual([0, 0, 255, 255])
  })
})
