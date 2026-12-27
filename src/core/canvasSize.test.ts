import { describe, expect, it } from 'vitest'
import { fitTurned, sourceRect, turnedCanvas, withinCanvas } from './canvasSize'
import type { Quad } from './perspective'

describe('withinCanvas', () => {
  it('keeps a size that fits', () => {
    expect(withinCanvas(800, 600, 1_000_000)).toEqual({ width: 800, height: 600 })
  })

  it('scales a size past the limit down to it, keeping the shape', () => {
    const size = withinCanvas(4000, 3000, 1_200_000)
    expect(size).toEqual({ width: 1265, height: 949 })
    expect(size.width * size.height).toBeLessThanOrEqual(1_200_000 * 1.002)
  })

  it('never gives a side under one pixel', () => {
    expect(withinCanvas(0.2, 0.4)).toEqual({ width: 1, height: 1 })
  })
})

describe('sourceRect', () => {
  it('reads a part of the image in its own pixels', () => {
    const rect = sourceRect(1000, 500, null, { x0: 0.1, y0: 0.2, x1: 0.6, y1: 1 })
    expect(rect).toMatchObject({ sx: 100, sy: 100, sw: 500, sh: 400 })
    expect(rect.natural).toEqual({ width: 500, height: 400 })
  })

  it('reads the whole image when corners flatten it, whatever the part', () => {
    const corners: Quad = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ]
    const rect = sourceRect(1000, 500, corners, { x0: 0.5, y0: 0.5, x1: 1, y1: 1 })
    expect(rect.crop).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 })
    expect(rect).toMatchObject({ sx: 0, sy: 0, sw: 1000, sh: 500 })
    expect(rect.natural).toEqual({ width: 1000, height: 500 })
  })

  it('reads at least a pixel of a part with no width', () => {
    const rect = sourceRect(100, 100, null, { x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5 })
    expect(rect.sw).toBe(1)
    expect(rect.sh).toBe(1)
  })
})

describe('fitTurned', () => {
  it('fits the long side of the turned picture to the edge', () => {
    expect(fitTurned({ width: 2000, height: 1000 }, 90, 1000)).toEqual({ width: 1000, height: 500 })
  })

  it('fits a picture turned at an angle by its bounds', () => {
    const size = fitTurned({ width: 1000, height: 1000 }, 45, 1000)
    const turned = turnedCanvas(size.width, size.height, 45)
    expect(Math.max(turned.width, turned.height)).toBeLessThanOrEqual(1001)
    expect(size.width).toBe(707)
  })

  it('never makes a picture bigger', () => {
    expect(fitTurned({ width: 300, height: 200 }, 0, 1000)).toEqual({ width: 300, height: 200 })
  })
})

describe('turnedCanvas', () => {
  it('swaps the sides for a quarter turn', () => {
    expect(turnedCanvas(300, 200, 90)).toEqual({ width: 200, height: 300 })
  })
})
