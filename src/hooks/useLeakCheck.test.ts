import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { asset, page } from '../../tests/helpers'
import type { Leak } from '../core/leaks'
import { blankPage, type Asset, type Slot } from '../core/model'
import {
  leakKey,
  leakTargets,
  useLeakCheck,
  type CheckLeaks,
  type LeakTarget,
} from './useLeakCheck'

const pdf = (id: string, pdfPage: number) =>
  asset(id, { format: 'pdf', bytesId: 'file', pdfPage, name: `file · p${String(pdfPage + 1)}` })
const assets: Record<string, Asset> = {
  a: pdf('a', 0),
  b: pdf('b', 1),
  photo: asset('photo'),
}
const slot = (assetId: string): Slot => {
  const { id: _id, ...rest } = page('x', assetId)
  return rest
}
const box = { x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.12 }
const leak: Leak = { text: 'secret', kind: 'covered', box }

describe('leakTargets', () => {
  it('lists every PDF picture in page order, with combined pages by picture', () => {
    const pages = [
      page('p1', 'photo'),
      blankPage('blank'),
      page('p3', 'a', { redactions: [box] }),
      page('p4', 'b', { sheet: { kind: 'two', slots: [slot('photo'), slot('b')] } }),
    ]
    const targets = leakTargets(pages, assets)
    expect(targets.map((t) => [t.label, t.pageId, t.slot, t.pdfPage])).toEqual([
      ['Page 3', 'p3', undefined, 0],
      ['Page 4, picture 2', 'p4', 1, 1],
    ])
    expect(targets[0]?.redactions).toEqual([box])
  })
})

const targetsOf = (...pages: [string, number][]): LeakTarget[] =>
  pages.map(([bytesId, pdfPage]) => ({
    pageId: `${bytesId}${String(pdfPage)}`,
    label: '',
    bytesId,
    pdfPage,
    redactions: [],
  }))

/** A check that waits for `release` before answering, reporting each page. */
const gated = () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const check = vi.fn<CheckLeaks>(async (_bytesId, pdfPages, onPage) => {
    await gate
    for (const pdfPage of pdfPages) {
      if (!onPage({ pdfPage, leaks: [leak] })) break
    }
  })
  return {
    check,
    release: () => {
      release?.()
    },
  }
}

describe('useLeakCheck', () => {
  it('checks each page once and keeps what it found', async () => {
    const check = vi.fn<CheckLeaks>((_id, pdfPages, onPage) => {
      for (const pdfPage of pdfPages) onPage({ pdfPage, leaks: pdfPage === 1 ? [leak] : [] })
      return Promise.resolve()
    })
    const { result } = renderHook(() => useLeakCheck(check))
    act(() => {
      result.current.start(targetsOf(['f', 0], ['f', 1]))
    })
    await waitFor(() => {
      expect(result.current.state.progress).toBeNull()
    })
    expect(result.current.state.found.get(leakKey({ bytesId: 'f', pdfPage: 1 }))).toEqual([leak])
    expect(result.current.state.found.get(leakKey({ bytesId: 'f', pdfPage: 0 }))).toEqual([])
    act(() => {
      result.current.start(targetsOf(['f', 0], ['f', 1], ['g', 0]))
    })
    await waitFor(() => {
      expect(result.current.state.progress).toBeNull()
    })
    expect(check).toHaveBeenCalledTimes(2)
    expect(check.mock.calls[1]?.slice(0, 2)).toEqual(['g', [0]])
  })

  it('stops an older run when a new one starts, and reports only the new one', async () => {
    const first = gated()
    const second = gated()
    let check: CheckLeaks = first.check
    const { result } = renderHook(() => useLeakCheck((...args) => check(...args)))
    act(() => {
      result.current.start(targetsOf(['f', 0], ['f', 1]))
    })
    check = second.check
    act(() => {
      result.current.start(targetsOf(['f', 0], ['f', 1]))
    })
    const run = result.current.state.run
    first.release()
    await waitFor(() => {
      expect(first.check).toHaveBeenCalled()
    })
    // The old run stopped after its first page and said nothing.
    expect(result.current.state.progress).toEqual({ done: 0, total: 2 })
    second.release()
    await waitFor(() => {
      expect(result.current.state.progress).toBeNull()
    })
    expect(result.current.state.run).toBe(run)
    expect(result.current.state.found.size).toBe(2)
  })

  it('says the check failed when a page can’t be drawn, keeping the pages done before it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const check = vi.fn<CheckLeaks>((_id, _pages, onPage) => {
      onPage({ pdfPage: 0, leaks: [leak] })
      return Promise.reject(new Error('no canvas'))
    })
    const { result } = renderHook(() => useLeakCheck(check))
    act(() => {
      result.current.start(targetsOf(['f', 0], ['f', 1]))
    })
    await waitFor(() => {
      expect(result.current.state.failed).toBe(true)
    })
    expect(result.current.state.progress).toBeNull()
    expect(result.current.state.found.get(leakKey({ bytesId: 'f', pdfPage: 0 }))).toEqual([leak])
    error.mockRestore()
  })
})
