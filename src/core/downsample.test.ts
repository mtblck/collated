import { describe, expect, it } from 'vitest'
import { boxDownsample } from './downsample'

describe('boxDownsample', () => {
  it('averages every grey pixel of each box once', () => {
    // 4×2 grey: left half 0 and 100, right half 200 and 255.
    const grey = new Uint8Array([0, 100, 200, 255, 100, 0, 255, 200])
    const out = boxDownsample(grey, 1, { width: 4, height: 2 }, 2, 1)
    expect([...out]).toEqual([50, 50, 50, 255, 228, 228, 228, 255])
  })

  it('keeps RGB channels apart', () => {
    const rgb = new Uint8Array([255, 0, 0, 0, 0, 255])
    const out = boxDownsample(rgb, 3, { width: 2, height: 1 }, 1, 1)
    expect([...out]).toEqual([128, 0, 128, 255])
  })

  it('puts each source column in one box when the sizes don’t divide', () => {
    const grey = new Uint8Array([30, 60, 90])
    const out = boxDownsample(grey, 1, { width: 3, height: 1 }, 2, 1)
    // Columns 0 and 1 go to the first box, column 2 to the second.
    expect([out[0], out[4]]).toEqual([45, 90])
  })
})
