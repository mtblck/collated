import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { asset } from '../../tests/helpers'
import type { Quad } from '../core/perspective'
import { assetStore } from '../import/assetStore'
import { ImportError } from '../import/errors'
import type { ImportOptions, Imported } from '../import/importFile'
import { useReadFiles } from './useReadFiles'

const file = (name: string) => new File([new Uint8Array([1])], name)
const imported = (id: string): Imported => ({
  assets: [{ ...asset(id), bytesId: `b-${id}` }],
  files: [{ id: `b-${id}`, bytes: new Uint8Array([7]) }],
})
const square: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]

const setup = (
  importFile: (file: File, newId: () => string, options?: ImportOptions) => Promise<Imported>,
) => {
  const generationRef = { current: 0 }
  const hook = renderHook(() => useReadFiles({ importFile, newId: () => 'id', generationRef }))
  return { ...hook, generationRef }
}

describe('useReadFiles', () => {
  it('reads each file, keeps its bytes outside React state and crops one-page files', async () => {
    const { result } = setup((f) => Promise.resolve(imported(f.name)))
    let read: Awaited<ReturnType<typeof result.current.readFiles>> = null
    await act(async () => {
      read = await result.current.readFiles([file('a'), file('b')], [square, null])
    })
    expect(read).toEqual({
      added: [expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'b' })],
      cropped: { a: square },
      failed: [],
    })
    expect(assetStore.get('b-a')).toEqual(new Uint8Array([7]))
    expect(result.current.importing).toBeNull()
  })

  it("says why each file couldn't be read, and goes on with the rest", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result } = setup((f) =>
      f.name === 'bad.txt'
        ? Promise.reject(new ImportError('That kind of file isn’t supported.'))
        : f.name === 'odd.png'
          ? Promise.reject(new Error('boom'))
          : Promise.resolve(imported(f.name)),
    )
    let read: Awaited<ReturnType<typeof result.current.readFiles>> = null
    await act(async () => {
      read = await result.current.readFiles([file('bad.txt'), file('odd.png'), file('ok')])
    })
    expect(read).toMatchObject({
      added: [expect.objectContaining({ id: 'ok' })],
      failed: [
        'bad.txt: That kind of file isn’t supported.',
        'odd.png: It could not be read as an image or PDF.',
      ],
    })
    // Only the unexpected failure is a bug worth logging.
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })

  it('asks for a PDF’s password and forgets the prompt once answered', async () => {
    const { result } = setup(async (f, _newId, options) => {
      const given = await options?.askPassword?.(false)
      return given === 'secret' ? imported(f.name) : { assets: [], files: [] }
    })
    let reading: ReturnType<typeof result.current.readFiles> | undefined
    act(() => {
      reading = result.current.readFiles([file('locked.pdf')])
    })
    await waitFor(() => {
      expect(result.current.locked).toMatchObject({ name: 'locked.pdf', wrong: false, ask: 1 })
    })
    await act(async () => {
      result.current.locked?.answer('secret')
      await reading
    })
    expect(result.current.locked).toBeNull()
    expect(await reading).toMatchObject({ added: [expect.objectContaining({ id: 'locked.pdf' })] })
  })

  it('shows how far it has read, and asks again after a wrong password', async () => {
    const { result } = setup(async (f, _newId, options) => {
      options?.onPage?.(1, 3)
      if ((await options?.askPassword?.(false)) !== 'secret') await options?.askPassword?.(true)
      return imported(f.name)
    })
    let reading: ReturnType<typeof result.current.readFiles> | undefined
    act(() => {
      reading = result.current.readFiles([file('retry.pdf')])
    })
    await waitFor(() => {
      expect(result.current.locked).toMatchObject({ wrong: false, ask: 1 })
    })
    expect(result.current.importing).toEqual({ file: 1, files: 1, pages: { done: 1, total: 3 } })
    act(() => {
      result.current.locked?.answer('nope')
    })
    await waitFor(() => {
      expect(result.current.locked).toMatchObject({ wrong: true, ask: 2 })
    })
    await act(async () => {
      result.current.locked?.answer('secret')
      await reading
    })
    expect(result.current.locked).toBeNull()
    expect(result.current.importing).toBeNull()
  })

  it('stops reading and adds nothing once the document changed under it', async () => {
    const generationRef = { current: 0 }
    const importFile = vi.fn((f: File) => {
      generationRef.current += 1
      return Promise.resolve(imported(f.name))
    })
    const { result } = renderHook(() =>
      useReadFiles({ importFile, newId: () => 'id', generationRef }),
    )
    let read: Awaited<ReturnType<typeof result.current.readFiles>> = null
    await act(async () => {
      read = await result.current.readFiles([file('late-a'), file('late-b')])
    })
    expect(read).toBeNull()
    expect(importFile).toHaveBeenCalledTimes(1)
    expect(assetStore.has('b-late-a')).toBe(false)
    expect(result.current.importing).toBeNull()
  })

  it('waits for what the pages need while reading still shows', async () => {
    let ready: () => void = () => undefined
    const beforeAdding = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          ready = resolve
        }),
    )
    const generationRef = { current: 0 }
    const { result } = renderHook(() =>
      useReadFiles({
        importFile: (f) => Promise.resolve(imported(`wait-${f.name}`)),
        newId: () => 'id',
        generationRef,
        beforeAdding,
      }),
    )
    let reading: ReturnType<typeof result.current.readFiles> | undefined
    act(() => {
      reading = result.current.readFiles([file('a')])
    })
    await waitFor(() => {
      expect(beforeAdding).toHaveBeenCalledOnce()
    })
    expect(result.current.importing).not.toBeNull()
    await act(async () => {
      ready()
      await reading
    })
    expect(result.current.importing).toBeNull()
    expect(await reading).toMatchObject({ added: [expect.objectContaining({ id: 'wait-a' })] })
  })
})
