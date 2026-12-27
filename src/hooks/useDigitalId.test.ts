import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DigitalId } from '../core/digitalId'
import { useDigitalId } from './useDigitalId'

/** Opens settle only when the test says, so what happens meanwhile can be checked. */
let settle: { reject: (error: Error) => void } = { reject: () => undefined }
vi.mock('../core/digitalId', () => ({
  openDigitalId: () =>
    new Promise<DigitalId>((_resolve, reject) => {
      settle = { reject }
    }),
}))
const notAnId = () => {
  const error = new Error('That file isn’t a digital ID.')
  error.name = 'DigitalIdError'
  return error
}
const smallFile = () => new File([new Uint8Array([1, 2, 3])], 'id.p12')

const bigFile = () => new File([new Uint8Array(1_000_001)], 'id.p12')

describe('useDigitalId', () => {
  it('refuses a file too big to be an ID, and forgets everything on forget', async () => {
    const generation = { current: 0 }
    const { result } = renderHook(() => useDigitalId(generation))
    act(() => {
      result.current.signing.onReason('Approved')
      result.current.signing.onPlace('Leeds')
      result.current.signing.onOpen(bigFile(), 'secret')
    })
    await waitFor(() => {
      expect(result.current.signing.error).toBe('That file is too big to be a digital ID.')
    })
    expect(result.current.signing.opening).toBe(false)
    expect(result.current.reason).toBe('Approved')
    act(() => {
      result.current.forget()
    })
    expect(result.current.signing.error).toBeNull()
    expect(result.current.reason).toBe('')
    expect(result.current.place).toBe('')
  })

  it('says why an open failed', async () => {
    const generation = { current: 0 }
    const { result } = renderHook(() => useDigitalId(generation))
    act(() => {
      result.current.signing.onOpen(smallFile(), 'secret')
    })
    await waitFor(() => {
      expect(result.current.signing.opening).toBe(true)
    })
    await act(async () => {
      settle.reject(notAnId())
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.signing.error).toBe('That file isn’t a digital ID.')
    })
    expect(result.current.signing.opening).toBe(false)
  })

  it.each(['the document started over', 'the ID was removed'])(
    'drops an open that finishes after %s',
    async (why) => {
      const generation = { current: 0 }
      const { result } = renderHook(() => useDigitalId(generation))
      act(() => {
        result.current.signing.onOpen(smallFile(), 'secret')
      })
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      act(() => {
        if (why === 'the ID was removed') result.current.signing.onRemove()
        else generation.current += 1
      })
      await act(async () => {
        settle.reject(notAnId())
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(result.current.signing.error).toBeNull()
    },
  )
})
