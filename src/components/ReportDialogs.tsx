import type { Asset, Page } from '../core/model'
import { hiddenFiles, signatureFiles } from '../hooks/useHiddenData'
import { leakTargets } from '../hooks/useLeakCheck'
import type { useReports } from '../hooks/useReports'
import { HiddenData } from './HiddenData'
import { LeakCheck, type LeakPatch } from './LeakCheck'
import { PdfCompare } from './PdfCompare'
import { SignatureCheck } from './SignatureCheck'

/** The reports' dialogs (`useReports`), each shown while its report is open. */
export const ReportDialogs = ({
  reports,
  pages,
  assets,
  onAddFiles,
  onBlackOut,
}: {
  reports: ReturnType<typeof useReports>
  pages: readonly Page[]
  assets: Readonly<Record<string, Asset>>
  /** Compare asks for the second version. */
  onAddFiles: () => void
  /** Black out what the check for hidden text found, through the export's black-out. */
  onBlackOut: (patches: LeakPatch[]) => void
}) => (
  <>
    <HiddenData
      open={reports.open.hidden}
      onClose={() => {
        reports.close('hidden')
      }}
      state={reports.hidden}
      files={hiddenFiles(pages, assets)}
    />
    <SignatureCheck
      open={reports.open.signatures}
      onClose={() => {
        reports.close('signatures')
      }}
      state={reports.signatures}
      files={signatureFiles(pages, assets)}
    />
    <PdfCompare
      open={reports.open.compare}
      onClose={() => {
        reports.close('compare')
      }}
      files={signatureFiles(pages, assets)}
      readWords={reports.compare.readWords}
      drawPage={reports.compare.drawPage}
      comparePictures={reports.compare.comparePictures}
      drawOverlay={reports.compare.drawOverlay}
      onSaveMarkup={reports.compare.saveMarkup}
      onAddFiles={onAddFiles}
    />
    <LeakCheck
      open={reports.open.leaks}
      onClose={() => {
        reports.close('leaks')
      }}
      onCheck={reports.checkPages}
      state={reports.leaks}
      targets={leakTargets(pages, assets)}
      onBlackOut={onBlackOut}
    />
  </>
)
