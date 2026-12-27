import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useDiscardWait } from './useDiscardWait'
import { useNotices } from './useNotices'

const setup = () => {
  const discard = vi.fn()
  const announce = vi.fn()
  const { result } = renderHook(() => {
    const notices = useNotices(() => undefined)
    const wait = useDiscardWait({
      flash: notices.flash,
      drop: notices.drop,
      announce,
      discard,
    })
    return { notices, wait }
  })
  return { result, discard }
}

describe('useDiscardWait', () => {
  it('discards once a message pushes its notice out', () => {
    const { result, discard } = setup()
    act(() => {
      result.current.wait.onDiscard()
    })
    expect(result.current.wait.discarding).toBe(true)
    expect(discard).not.toHaveBeenCalled()
    act(() => {
      result.current.notices.notify('That file couldn’t be read.')
    })
    expect(discard).toHaveBeenCalledOnce()
    expect(result.current.wait.discarding).toBe(false)
  })

  it('keeps the document when Undo is used or files are added instead', () => {
    const { result, discard } = setup()
    act(() => {
      result.current.wait.onDiscard()
    })
    act(() => {
      result.current.notices.notices[0]?.action?.run()
    })
    expect(result.current.wait.discarding).toBe(false)
    act(() => {
      result.current.wait.onDiscard()
    })
    act(() => {
      result.current.wait.end()
    })
    expect(result.current.notices.notices).toHaveLength(0)
    expect(discard).not.toHaveBeenCalled()
  })

  it('discards at once when a message is already up', () => {
    const { result, discard } = setup()
    act(() => {
      result.current.notices.notify('Something needs reading.')
    })
    act(() => {
      result.current.wait.onDiscard()
    })
    expect(discard).toHaveBeenCalledOnce()
    expect(result.current.wait.discarding).toBe(false)
  })
})
