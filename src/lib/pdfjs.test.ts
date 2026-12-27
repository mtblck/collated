import { beforeEach, describe, expect, it, vi } from 'vitest'

const destroy = vi.fn(() => Promise.resolve())
const getDocument = vi.fn()

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: {},
  VerbosityLevel: { ERRORS: 0 },
  getDocument,
}))
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '/worker.mjs' }))

const { withPdf } = await import('./pdfjs')

const opens = (result: Promise<unknown>) => {
  getDocument.mockReturnValue({ promise: result, destroy })
}

describe('withPdf', () => {
  beforeEach(() => {
    destroy.mockClear()
    getDocument.mockClear()
  })

  it('hands over a copy of the bytes, so the caller’s buffer stays usable', async () => {
    opens(Promise.resolve({ numPages: 2 }))
    const bytes = new Uint8Array([1, 2, 3])
    const pages = await withPdf(bytes, (pdf) => Promise.resolve(pdf.numPages))
    expect(pages).toBe(2)
    const [{ data }] = getDocument.mock.calls[0] as [{ data: Uint8Array }]
    expect(data).toEqual(bytes)
    expect(data.buffer).not.toBe(bytes.buffer)
    expect(destroy).toHaveBeenCalledOnce()
  })

  it('frees the PDF when reading it fails', async () => {
    opens(Promise.resolve({ numPages: 1 }))
    await expect(
      withPdf(new Uint8Array([1]), () => Promise.reject(new Error('no'))),
    ).rejects.toThrow('no')
    expect(destroy).toHaveBeenCalledOnce()
  })

  it('frees the PDF when it can’t be opened', async () => {
    opens(Promise.reject(new Error('broken')))
    await expect(withPdf(new Uint8Array([1]), () => Promise.resolve(0))).rejects.toThrow('broken')
    expect(destroy).toHaveBeenCalledOnce()
  })

  it('reads a Blob’s bytes and passes extra options on', async () => {
    opens(Promise.resolve({ numPages: 1 }))
    await withPdf(new Blob([new Uint8Array([9])]), () => Promise.resolve(0), {
      fontExtraProperties: true,
    })
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({ data: new Uint8Array([9]), fontExtraProperties: true }) as unknown,
    )
  })
})
