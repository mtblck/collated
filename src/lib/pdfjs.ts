import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

/**
 * pdf.js loads only when a PDF is used (~150 KB gzipped, plus its worker).
 * The legacy build, because pdf.js 6's modern build calls brand-new built-ins
 * (Map.prototype.getOrInsertComputed) that current Chromium and Safari
 * releases don't all have; the legacy build polyfills them.
 */
export const loadPdfJs = async () => {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

export type PdfJs = Awaited<ReturnType<typeof loadPdfJs>>

/** What a caller may add to how every PDF is opened. */
export interface OpenOptions {
  /** Fonts' names, to tell bold and italic (Word and Excel export). */
  fontExtraProperties?: boolean
}

/**
 * Starts opening a PDF the way every part of Collated does: a copy of the
 * bytes (pdf.js transfers, so detaches, the buffer it's given), errors only
 * in the console, and system fonts for fonts a file doesn't embed. Destroy
 * the task when done (see `withPdf`).
 */
export const openPdf = async (
  bytes: Uint8Array | Blob,
  options: OpenOptions = {},
): Promise<{ pdfjs: PdfJs; task: PDFDocumentLoadingTask }> => {
  const pdfjs = await loadPdfJs()
  const data =
    bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(await bytes.arrayBuffer())
  const task = pdfjs.getDocument({
    data,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
    ...options,
  })
  return { pdfjs, task }
}

/**
 * Opens a PDF, hands it to `read`, and frees it after, however `read` ends
 * (and when it can't be opened at all).
 */
export const withPdf = async <T>(
  bytes: Uint8Array | Blob,
  read: (pdf: PDFDocumentProxy, pdfjs: PdfJs) => Promise<T>,
  options: OpenOptions = {},
): Promise<T> => {
  const { pdfjs, task } = await openPdf(bytes, options)
  try {
    return await read(await task.promise, pdfjs)
  } finally {
    void task.destroy()
  }
}
