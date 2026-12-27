import { Button } from './controls'
import { closeOwnPopover } from './popover'

/** In Export options while an export runs: how far it's got, and Cancel export. */
export const ExportProgress = ({ text, onCancel }: { text: string; onCancel: () => void }) => (
  <div className="mt-3 flex items-center justify-between gap-3">
    <p className="text-sm text-ink-muted tabular-nums">{text}</p>
    <Button
      onClick={(event) => {
        closeOwnPopover(event.currentTarget)
        onCancel()
      }}
    >
      Cancel export
    </Button>
  </div>
)
