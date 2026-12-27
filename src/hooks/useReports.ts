import { useCallback, useState } from 'react'
import type {
  ComparePictures,
  DrawOverlay,
  DrawPage,
  ReadWords,
  SaveMarkup,
} from '../components/PdfCompare'
import { markupFilename } from '../core/filename'
import type { Asset, Page } from '../core/model'
import { markUpPdf } from '../export/exportPdf'
import { assetStore } from '../import/assetStore'
import {
  hiddenFiles,
  signatureFiles,
  useFileReport,
  useHiddenData,
  type HiddenFile,
  type InspectPdf,
} from './useHiddenData'
import { leakTargets, useLeakCheck, type CheckLeaks } from './useLeakCheck'

/** The reports that read the files and show what they found, each in its own dialog. */
export type Report = 'leaks' | 'hidden' | 'signatures' | 'compare'

const checkLeaks: CheckLeaks = async (bytesId, pdfPages, onPage) => {
  const { checkPdfLeaks } = await import('../import/leakCheck')
  return checkPdfLeaks(assetStore.get(bytesId), pdfPages, onPage)
}
const inspectPdf: InspectPdf = async (bytesId) => {
  const { inspectPdf: inspect } = await import('../import/hiddenData')
  return inspect(assetStore.get(bytesId))
}
const bytesOf = (bytesId: string) => assetStore.get(bytesId)
const readSignatures = async (file: HiddenFile) => {
  // An unlocked copy isn't the file that was signed (the dialog says so).
  if (file.format !== 'pdf' || file.converted || file.unlocked) return []
  const { checkPdfSignatures } = await import('../import/pdfSignatures')
  return checkPdfSignatures(assetStore.get(file.bytesId))
}
const readWords: ReadWords = async (bytesId) => {
  const { readPdfWords } = await import('../import/pdfCompare')
  return readPdfWords(assetStore.get(bytesId))
}
const drawComparePage: DrawPage = async (bytesId, page) => {
  const { drawPdfPage } = await import('../import/pdfCompare')
  return drawPdfPage(assetStore.get(bytesId), page, 1200)
}
const comparePictures: ComparePictures = async (older, newer, onPage) => {
  const { comparePdfPictures } = await import('../import/pdfCompare')
  return comparePdfPictures(assetStore.get(older), assetStore.get(newer), onPage)
}
const drawOverlay: DrawOverlay = async (older, newer, page) => {
  const { drawPictureOverlay } = await import('../import/pdfCompare')
  return drawPictureOverlay(assetStore.get(older), assetStore.get(newer), page)
}

/**
 * The reports on the files (ADR 0042, 0043, 0052, 0054): the check for
 * hidden text (#209), what the files carry besides what shows (#210), who
 * signed the PDFs (#220) and comparing two versions (#217). Each opens from
 * the More menu, or by App once a task page's pages are in; the readers load
 * their code only when used.
 */
export const useReports = ({
  pages,
  assets,
  download,
}: {
  pages: readonly Page[]
  assets: Readonly<Record<string, Asset>>
  download: (blob: Blob, name: string) => void
}) => {
  // Each dialog opens and closes by itself, as each did when App held them.
  const [open, setOpenState] = useState<Readonly<Record<Report, boolean>>>({
    leaks: false,
    hidden: false,
    signatures: false,
    compare: false,
  })
  const setOpen = useCallback((report: Report, shown = true) => {
    setOpenState((all) => ({ ...all, [report]: shown }))
  }, [])
  const close = useCallback(
    (report: Report) => {
      setOpen(report, false)
    },
    [setOpen],
  )

  const leaks = useLeakCheck(checkLeaks)
  const startLeaks = leaks.start
  const checkPages = useCallback(() => {
    startLeaks(leakTargets(pages, assets))
  }, [assets, pages, startLeaks])
  const showLeaks = useCallback(() => {
    checkPages()
    setOpen('leaks')
  }, [checkPages, setOpen])

  const hidden = useHiddenData(inspectPdf, bytesOf)
  const startHidden = hidden.start
  const showHidden = useCallback(() => {
    startHidden(hiddenFiles(pages, assets))
    setOpen('hidden')
  }, [assets, pages, setOpen, startHidden])

  const signatures = useFileReport(readSignatures)
  const startSignatures = signatures.start
  const showSignatures = useCallback(() => {
    startSignatures(signatureFiles(pages, assets))
    setOpen('signatures')
  }, [assets, pages, setOpen, startSignatures])

  const showCompare = useCallback(() => {
    setOpen('compare')
  }, [setOpen])
  const saveMarkup = useCallback<SaveMarkup>(
    async (bytesId, notes, name) => {
      const file = await markUpPdf(assetStore.get(bytesId), notes)
      download(
        new Blob([file as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        markupFilename(name),
      )
    },
    [download],
  )

  return {
    open,
    close,
    leaks: leaks.state,
    hidden: hidden.state,
    signatures: signatures.state,
    checkPages,
    showLeaks,
    showHidden,
    showSignatures,
    showCompare,
    compare: { readWords, drawPage: drawComparePage, comparePictures, drawOverlay, saveMarkup },
  }
}
