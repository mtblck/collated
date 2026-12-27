import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useNotices } from './useNotices'

const setup = () => {
  const onProblem = vi.fn()
  const { result } = renderHook(() => useNotices(onProblem))
  return { result, onProblem }
}

describe('useNotices', () => {
  it('runs a brief notice’s onGone however it goes, but not by its own button', () => {
    const { result, onProblem } = setup()
    const gone = vi.fn()
    const undo = vi.fn()
    let id: number | null = null
    act(() => {
      id = result.current.flash('Removed page 1.', { label: 'Undo', run: undo }, gone)
    })
    expect(result.current.notices).toHaveLength(1)
    // Its own button: the action runs, onGone doesn't.
    act(() => {
      result.current.notices[0]?.action?.run()
    })
    expect(undo).toHaveBeenCalledOnce()
    expect(gone).not.toHaveBeenCalled()
    expect(result.current.notices).toHaveLength(0)
    // Dismissed.
    act(() => {
      id = result.current.flash('Discarded.', undefined, gone)
    })
    act(() => {
      if (id !== null) result.current.dismiss(id)
    })
    expect(gone).toHaveBeenCalledOnce()
    // Pushed out by a message that needs reading.
    act(() => {
      result.current.flash('Discarded.', undefined, gone)
    })
    act(() => {
      result.current.notify('That file couldn’t be read.')
    })
    expect(gone).toHaveBeenCalledTimes(2)
    expect(onProblem).toHaveBeenCalledOnce()
    expect(result.current.problemUp()).toBe(true)
    // Not over a message: nothing shows.
    act(() => {
      id = result.current.flash('Saved.')
    })
    expect(id).toBeNull()
  })

  it('drops a notice without its onGone', () => {
    const { result } = setup()
    const gone = vi.fn()
    let id: number | null = null
    act(() => {
      id = result.current.flash('Discarded.', undefined, gone)
    })
    act(() => {
      if (id !== null) result.current.drop(id)
    })
    expect(result.current.notices).toHaveLength(0)
    expect(gone).not.toHaveBeenCalled()
  })
})
