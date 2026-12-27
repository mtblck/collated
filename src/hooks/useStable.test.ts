import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useStable } from './useStable'

describe('useStable', () => {
  it('keeps one function that calls the latest one', () => {
    const { result, rerender } = renderHook(({ n }) => useStable((x: number) => x + n), {
      initialProps: { n: 1 },
    })
    const first = result.current
    expect(first(1)).toBe(2)
    rerender({ n: 10 })
    expect(result.current).toBe(first)
    expect(first(1)).toBe(11)
  })
})
