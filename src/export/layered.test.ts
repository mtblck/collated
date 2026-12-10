import { afterEach, describe, expect, it, vi } from 'vitest'

describe('layeredImage cache', () => {
  afterEach(() => {
    vi.doUnmock('../import/importPdf')
    vi.doUnmock('../import/assetStore')
    vi.resetModules()
  })

  it('forgetForced drops the forced drawings (PDF/A, #116) and keeps the rest', async () => {
    const layeredPage = vi.fn(() => Promise.resolve({ hidden: true, jpeg: new Uint8Array([1]) }))
    vi.doMock('../import/importPdf', () => ({ layeredPage }))
    vi.doMock('../import/assetStore', () => ({ assetStore: { get: () => new Uint8Array() } }))
    const { forgetForced, layeredImage } = await import('./layered')
    const page = { bytesId: 'f', pdfPage: 0 }
    await layeredImage(page, true)
    await layeredImage(page)
    expect(layeredPage).toHaveBeenCalledTimes(2)
    forgetForced()
    await layeredImage(page)
    expect(layeredPage).toHaveBeenCalledTimes(2)
    await layeredImage(page, true)
    expect(layeredPage).toHaveBeenCalledTimes(3)
  })
})

describe('pictureOnlyPage (#194)', () => {
  afterEach(() => {
    vi.doUnmock('../import/importPdf')
    vi.doUnmock('../import/assetStore')
    vi.resetModules()
  })

  const setup = async (
    pagesWithText: () => Promise<boolean[]>,
    jpeg: Uint8Array | null = new Uint8Array([0xff, 0xd8]),
  ) => {
    const layeredPage = vi.fn(() => Promise.resolve({ hidden: true, jpeg }))
    const found = vi.fn(pagesWithText)
    vi.doMock('../import/importPdf', () => ({ layeredPage, pagesWithText: found }))
    vi.doMock('../import/assetStore', () => ({ assetStore: { get: () => new Uint8Array() } }))
    const layered = await import('./layered')
    return { ...layered, layeredPage, found }
  }

  it('draws only pages with no text, checking each file once', async () => {
    const { pictureOnlyPage, layeredPage, found } = await setup(() =>
      Promise.resolve([false, true]),
    )
    // No pdfPage means the first page.
    const draw = await pictureOnlyPage({ bytesId: 'f' }, 2600)
    expect(await pictureOnlyPage({ bytesId: 'f', pdfPage: 1 }, 2600)).toBeNull()
    expect(found).toHaveBeenCalledTimes(1)
    expect(layeredPage).not.toHaveBeenCalled()
    expect(await draw?.()).toEqual(new Uint8Array([0xff, 0xd8]))
    expect(layeredPage).toHaveBeenCalledWith(expect.anything(), 0, {
      force: true,
      maxEdge: 2600,
      annotations: false,
    })
  })

  it('treats a page it can’t check as having text, and checks again next time', async () => {
    let calls = 0
    const { pictureOnlyPage, found } = await setup(() =>
      calls++ === 0 ? Promise.reject(new Error('damaged')) : Promise.resolve([false]),
    )
    expect(await pictureOnlyPage({ bytesId: 'f', pdfPage: 0 }, 2600)).toBeNull()
    expect(await pictureOnlyPage({ bytesId: 'f', pdfPage: 0 }, 2600)).toBeTypeOf('function')
    expect(found).toHaveBeenCalledTimes(2)
  })

  it('rejects when the page can’t be drawn, and Start over forgets the answers', async () => {
    const { pictureOnlyPage, forgetLayered, found } = await setup(
      () => Promise.resolve([false]),
      null,
    )
    const draw = await pictureOnlyPage({ bytesId: 'f', pdfPage: 0 }, 2600)
    await expect(draw?.()).rejects.toThrow('couldn’t be drawn')
    forgetLayered()
    await pictureOnlyPage({ bytesId: 'f', pdfPage: 0 }, 2600)
    expect(found).toHaveBeenCalledTimes(2)
  })
})
