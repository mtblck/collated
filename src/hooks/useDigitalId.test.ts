import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useDigitalId } from './useDigitalId'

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

  it('drops an open that finishes after the document started over', async () => {
    const generation = { current: 0 }
    const { result } = renderHook(() => useDigitalId(generation))
    act(() => {
      // Not an ID: it would be refused once read, but the document starts over first.
      result.current.signing.onOpen(new File([new Uint8Array([1, 2, 3])], 'id.p12'), 'secret')
      generation.current += 1
    })
    // The refusal arrives for a document that's gone, so nothing is said.
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(result.current.signing.error).toBeNull()
  })
})
