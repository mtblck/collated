import { documentText, pageText } from '../core/pdfText'

/**
 * The words of an exported PDF as plain text (#214). Reading the finished PDF,
 * rather than each page's source, gives exactly the text the PDF carries: PDF
 * pages' own text, OCR words for pages that are pictures, nothing from under a
 * black-out (the export removes it first, ADR 0009), and text marks from Fill
 * and sign. One page at a time, freed before the next.
 */
export const pdfToText = async (
  pdf: Blob,
  onProgress?: (done: number, total: number) => void,
): Promise<string> => {
  const { loadPdfJs } = await import('../import/importPdf')
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: new Uint8Array(await pdf.arrayBuffer()),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  })
  const doc = await task.promise
  try {
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n += 1) {
      onProgress?.(n - 1, doc.numPages)
      const page = await doc.getPage(n)
      try {
        pages.push(pageText((await page.getTextContent()).items))
      } finally {
        page.cleanup()
      }
    }
    onProgress?.(doc.numPages, doc.numPages)
    return documentText(pages)
  } finally {
    void task.destroy()
  }
}
