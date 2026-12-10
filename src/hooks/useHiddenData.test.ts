import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { asset, page } from '../../tests/helpers'
import type { HiddenItem } from '../core/hiddenData'
import { blankPage, type Asset, type Slot } from '../core/model'
import { hiddenFiles, signatureFiles, useHiddenData, type InspectPdf } from './useHiddenData'

const assets: Record<string, Asset> = {
  p1: asset('p1', { format: 'pdf', bytesId: 'doc', pdfPage: 0, name: 'report · p1' }),
  p2: asset('p2', { format: 'pdf', bytesId: 'doc', pdfPage: 1, name: 'report · p2' }),
  photo: asset('photo'),
  shot: asset('shot', { format: 'png', name: 'shot.png' }),
}
const slot = (assetId: string): Slot => {
  const { id: _id, ...rest } = page('x', assetId)
  return rest
}
const author: HiddenItem = { label: 'Author', value: 'Jordan', after: 'Left out' }

describe('signatureFiles (#220)', () => {
  it('lists only PDFs, saying which are unlocked copies', () => {
    const locked = {
      ...assets,
      l1: asset('l1', {
        format: 'pdf',
        bytesId: 'lk',
        pdfPage: 0,
        name: 'lease.pdf',
        unlocked: true,
      }),
    }
    expect(
      signatureFiles([page('a', 'p1'), page('b', 'photo'), page('c', 'l1')], locked).map((f) => [
        f.name,
        f.unlocked,
      ]),
    ).toEqual([
      ['report', false],
      ['lease.pdf', true],
    ])
  })
})

describe('hiddenFiles', () => {
  it('lists each file once, in page order, named as it came in', () => {
    const pages = [
      page('a', 'p2'),
      blankPage('b'),
      page('c', 'photo', { sheet: { kind: 'two', slots: [slot('photo'), slot('shot')] } }),
      page('d', 'p1'),
    ]
    expect(hiddenFiles(pages, assets)).toEqual([
      { bytesId: 'doc', name: 'report', format: 'pdf', converted: false, unlocked: false },
      { bytesId: 'photo', name: 'photo.jpg', format: 'jpeg', converted: false, unlocked: false },
      { bytesId: 'shot', name: 'shot.png', format: 'png', converted: false, unlocked: false },
    ])
  })
  it('lists a multi-page TIFF once, and says converted pictures kept only their pixels', () => {
    const tiff: Record<string, Asset> = {
      t1: asset('t1', { format: 'png', name: 'scan · p1', fileId: 'scan' }),
      t2: asset('t2', { format: 'png', name: 'scan · p2', fileId: 'scan' }),
      heic: asset('heic', { name: 'IMG_0001.HEIC' }),
    }
    expect(hiddenFiles([page('a', 't1'), page('b', 't2'), page('c', 'heic')], tiff)).toEqual([
      { bytesId: 't1', name: 'scan', format: 'png', converted: true, unlocked: false },
      { bytesId: 'heic', name: 'IMG_0001.HEIC', format: 'jpeg', converted: true, unlocked: false },
    ])
  })
})

describe('useHiddenData', () => {
  const files = hiddenFiles([page('a', 'p1'), page('b', 'photo')], assets)
  it('reads PDFs with pdf.js and photos here, each file once', async () => {
    const inspect = vi.fn<InspectPdf>(() => Promise.resolve([author]))
    // A JPEG with no EXIF: nothing found.
    const bytesOf = vi.fn(() => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))
    const { result } = renderHook(() => useHiddenData(inspect, bytesOf))
    act(() => {
      result.current.start(files)
    })
    expect(result.current.state.checking).toBe(true)
    await waitFor(() => {
      expect(result.current.state.checking).toBe(false)
    })
    expect(result.current.state.found.get('doc')).toEqual([author])
    expect(result.current.state.found.get('photo')).toEqual([])
    act(() => {
      result.current.start(files)
    })
    expect(result.current.state.checking).toBe(false)
    expect(inspect).toHaveBeenCalledTimes(1)
    expect(bytesOf).toHaveBeenCalledTimes(1)
  })
  it('reads a file once when the report is reopened while it’s still reading', async () => {
    let finish: ((items: HiddenItem[]) => void) | undefined
    const inspect = vi.fn<InspectPdf>(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const { result } = renderHook(() =>
      useHiddenData(inspect, () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9])),
    )
    act(() => {
      result.current.start(files)
    })
    act(() => {
      result.current.start(files)
    })
    finish?.([author])
    await waitFor(() => {
      expect(result.current.state.checking).toBe(false)
    })
    expect(inspect).toHaveBeenCalledTimes(1)
    expect(result.current.state.found.get('doc')).toEqual([author])
  })
  it('says some files couldn’t be read, keeping the rest', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const inspect = vi.fn<InspectPdf>(() => Promise.reject(new Error('damaged')))
    const { result } = renderHook(() =>
      useHiddenData(inspect, () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9])),
    )
    act(() => {
      result.current.start(files)
    })
    await waitFor(() => {
      expect(result.current.state.failed).toBe(true)
    })
    expect(result.current.state.found.has('doc')).toBe(false)
    expect(result.current.state.found.get('photo')).toEqual([])
    error.mockRestore()
  })
})
