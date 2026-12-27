import { afterEach, describe, expect, it, vi } from 'vitest'
import { zipImages } from './exportImages'

describe('zipImages', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('says nothing of when the images were saved', async () => {
    const at = async (iso: string) => {
      vi.useFakeTimers({ now: new Date(iso) })
      const zip = await zipImages([{ name: 'p1.png', blob: new Blob([new Uint8Array([1, 2, 3])]) }])
      return new Uint8Array(await zip.arrayBuffer())
    }
    expect(await at('2026-03-04T09:15:00')).toEqual(await at('2027-11-30T23:59:00'))
  })
})
