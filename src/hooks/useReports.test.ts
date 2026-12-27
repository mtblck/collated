import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { asset, page } from '../../tests/helpers'
import { useReports } from './useReports'

describe('useReports', () => {
  it('opens and closes each report by itself', () => {
    const assets = { a: asset('a') }
    const { result } = renderHook(() =>
      useReports({ pages: [page('p1', 'a')], assets, download: vi.fn() }),
    )
    expect(result.current.open).toEqual({
      leaks: false,
      hidden: false,
      signatures: false,
      compare: false,
    })
    act(() => {
      result.current.showCompare()
      result.current.showSignatures()
    })
    expect(result.current.open.compare).toBe(true)
    expect(result.current.open.signatures).toBe(true)
    act(() => {
      result.current.close('compare')
    })
    expect(result.current.open).toEqual({
      leaks: false,
      hidden: false,
      signatures: true,
      compare: false,
    })
  })
})
