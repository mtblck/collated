import { describe, expect, it } from 'vitest'
import { PICTURE_MAX_SIDE, pictureSize } from './pictureMark'

describe('pictureSize (#213)', () => {
  it('keeps a small picture as it is and makes a large one fit', () => {
    expect(pictureSize(400, 200)).toEqual({ width: 400, height: 200 })
    expect(pictureSize(4000, 3000)).toEqual({ width: PICTURE_MAX_SIDE, height: 1200 })
    expect(pictureSize(1000, 8000)).toEqual({ width: 200, height: PICTURE_MAX_SIDE })
    expect(pictureSize(0, 0)).toEqual({ width: 1, height: 1 })
  })
})
