import { EXCEL_TYPE } from '../core/filename'
import { layoutDocument } from '../core/pdfLayout'
import { buildXlsx, sheetsOf } from '../core/xlsx'
import { readLayoutPages } from './pdfDocument'

/**
 * A built PDF as an Excel workbook (#221, ADR 0059): its tables as sheets,
 * read the way the Word export reads them, or null when it has no words.
 */
export const pdfToExcel = async (
  pdf: Blob,
  title: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob | null> => {
  const { loadPdfJs } = await import('../import/importPdf')
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: new Uint8Array(await pdf.arrayBuffer()),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    fontExtraProperties: true,
    useSystemFonts: true,
  })
  const doc = await task.promise
  try {
    const { pages } = await readLayoutPages(doc, {
      ops: pdfjs.OPS as unknown as Record<string, number>,
      ...(onProgress ? { onProgress } : {}),
    })
    const sheets = sheetsOf(layoutDocument(pages))
    if (!sheets.length) return null
    return new Blob([buildXlsx(sheets, title) as Uint8Array<ArrayBuffer>], { type: EXCEL_TYPE })
  } finally {
    void task.destroy()
  }
}
