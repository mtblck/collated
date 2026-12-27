import type { NumberPosition, Settings } from '../core/model'
import type { SplitOptions } from '../core/split'
import { checkBox, checkRow } from './controls'
import { NumberField } from './NumberField'

/** Page numbers on the exported pages (Export options). */
export const PageNumberOptions = ({
  id,
  pageNumbers,
  onSettings,
  splitting,
  numbering,
  onSplit,
}: {
  id: string
  pageNumbers: Settings['pageNumbers']
  onSettings: (patch: Partial<Settings>) => void
  /** Several files: offer whether each starts again. */
  splitting: boolean
  numbering: SplitOptions['numbering']
  onSplit: (patch: Partial<SplitOptions>) => void
}) => (
  <div className="mt-4">
    <label className={checkRow}>
      <input
        type="checkbox"
        className={checkBox}
        checked={pageNumbers.show}
        onChange={(event) => {
          onSettings({
            pageNumbers: { ...pageNumbers, show: event.target.checked },
          })
        }}
      />
      Page numbers
    </label>
    {pageNumbers.show && (
      <div className="mt-3 flex items-end gap-3" role="group" aria-label="Page number options">
        <div className="flex-1">
          <label htmlFor={`${id}-numpos`} className="label mb-2 block text-ink-faint">
            Position
          </label>
          <select
            id={`${id}-numpos`}
            className="field w-full"
            value={pageNumbers.position}
            onChange={(event) => {
              onSettings({
                pageNumbers: {
                  ...pageNumbers,
                  position: event.target.value as NumberPosition,
                },
              })
            }}
          >
            <option value="bottom-center">Bottom centre</option>
            <option value="bottom-right">Bottom right</option>
            <option value="top-right">Top right</option>
          </select>
        </div>
        <div className="w-24">
          <label htmlFor={`${id}-numstart`} className="label mb-2 block text-ink-faint">
            Start at
          </label>
          <NumberField
            id={`${id}-numstart`}
            value={pageNumbers.start}
            min={0}
            max={9999}
            onCommit={(start) => {
              onSettings({
                pageNumbers: { ...pageNumbers, start: Math.round(start) },
              })
            }}
          />
        </div>
      </div>
    )}
    {pageNumbers.show && splitting && (
      <div className="mt-3">
        <label htmlFor={`${id}-numbering`} className="label mb-2 block text-ink-faint">
          In each file
        </label>
        <select
          id={`${id}-numbering`}
          className="field w-full"
          value={numbering}
          onChange={(event) => {
            onSplit({ numbering: event.target.value as SplitOptions['numbering'] })
          }}
        >
          <option value="restart">Start again</option>
          <option value="continue">Carry on from the file before</option>
        </select>
      </div>
    )}
  </div>
)
