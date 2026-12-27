import { withPdf } from '../lib/pdfjs'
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
  return withPdf(
    pdf,
    async (doc, pdfjs) => {
      const { pages } = await readLayoutPages(doc, {
        ops: pdfjs.OPS as unknown as Record<string, number>,
        ...(onProgress ? { onProgress } : {}),
      })
      const sheets = sheetsOf(layoutDocument(pages))
      if (!sheets.length) return null
      return new Blob([buildXlsx(sheets, title) as Uint8Array<ArrayBuffer>], { type: EXCEL_TYPE })
    },
    { fontExtraProperties: true },
  )
}
