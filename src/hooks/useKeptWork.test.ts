import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc } from '../../tests/helpers'
import type { History } from '../core/history'
import type { DocState } from '../core/model'
import type { SaveResult, SavedSummary, WorkStore } from '../state/workStore'
import { useKeptWork } from './useKeptWork'

const historyOf = (pages: number): History<DocState> => ({
  past: [],
  present: doc(pages),
  future: [],
  lastKey: null,
})

const store = (saved: SavedSummary | null, result: SaveResult = 'saved') => {
  let answer: (summary: SavedSummary | null) => void = () => undefined
  const work = {
    peek: vi.fn(
      () =>
        new Promise<SavedSummary | null>((resolve) => {
          answer = resolve
        }),
    ),
    restore: vi.fn(() => Promise.resolve(null)),
    save: vi.fn(() => Promise.resolve(result)),
    clear: vi.fn(() => Promise.resolve()),
  } satisfies WorkStore
  /** The device answers whether there's a document from last time. */
  const answerPeek = async () => {
    await act(async () => {
      answer(saved)
      await Promise.resolve()
    })
  }
  return { work, answerPeek }
}

const setup = (work: WorkStore, keepWork = true) => {
  const notify = vi.fn()
  const hook = renderHook(
    ({ history, selectedId }: { history: History<DocState>; selectedId: string | null }) =>
      useKeptWork({ work, keepWork, history, keptSelection: selectedId, notify }),
    { initialProps: { history: historyOf(1), selectedId: null as string | null } },
  )
  return { ...hook, notify }
}

describe('useKeptWork', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('offers last visit’s document and saves nothing until it’s settled', async () => {
    const { work, answerPeek } = store({ savedAt: 1, pages: 3 })
    const { result, rerender } = setup(work)
    expect(result.current.offer).toBe('pending')
    // The empty document this page starts with never overwrites the kept one.
    rerender({ history: historyOf(2), selectedId: null })
    act(() => {
      vi.advanceTimersByTime(1000)
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(work.save).not.toHaveBeenCalled()
    await answerPeek()
    expect(result.current.offer).toEqual({ savedAt: 1, pages: 3 })
    act(() => {
      vi.advanceTimersByTime(1000)
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(work.save).not.toHaveBeenCalled()
    expect(await result.current.saveNow()).toBeNull()
    expect(result.current.keeping()).toBe(false)
  })

  it('saves shortly after each change, and straight away when the page is hidden', async () => {
    const { work, answerPeek } = store(null)
    const { result, rerender } = setup(work)
    await answerPeek()
    expect(result.current.offer).toBeNull()
    expect(result.current.keeping()).toBe(true)
    const next = historyOf(2)
    rerender({ history: next, selectedId: 'p1' })
    act(() => {
      vi.advanceTimersByTime(399)
    })
    // The change restarted the wait.
    expect(work.save).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(work.save).toHaveBeenLastCalledWith(next, 'p1')
    rerender({ history: historyOf(3), selectedId: 'p1' })
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(work.save).toHaveBeenCalledTimes(2)
    // Once saved, the timer doesn't save it again.
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(work.save).toHaveBeenCalledTimes(2)
  })

  it('says once when the document is too big to keep, and stops trying until told to retry', async () => {
    const { work, answerPeek } = store(null, 'too-big')
    const { result, rerender, notify } = setup(work)
    await answerPeek()
    await act(async () => {
      vi.advanceTimersByTime(400)
      await Promise.resolve()
    })
    expect(notify).toHaveBeenCalledTimes(1)
    expect(result.current.keeping()).toBe(false)
    rerender({ history: historyOf(2), selectedId: null })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(work.save).toHaveBeenCalledTimes(1)
    expect(await result.current.saveNow()).toBeNull()
    act(() => {
      result.current.retry()
    })
    expect(result.current.keeping()).toBe(true)
    expect(await result.current.saveNow()).toBe('too-big')
    expect(result.current.keeping()).toBe(false)
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('drops a late answer once the offer is settled, and saves', async () => {
    const { work, answerPeek } = store({ savedAt: 1, pages: 3 })
    const { result } = setup(work)
    act(() => {
      result.current.setOffer(null)
    })
    await answerPeek()
    expect(result.current.offer).toBeNull()
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(work.save).toHaveBeenCalledTimes(1)
  })

  it('neither offers nor saves with Keep work off', () => {
    const { work } = store({ savedAt: 1, pages: 3 })
    const { result } = setup(work, false)
    expect(result.current.offer).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(work.peek).not.toHaveBeenCalled()
    expect(work.save).not.toHaveBeenCalled()
  })
})
