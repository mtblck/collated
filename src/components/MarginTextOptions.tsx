import {
  BATES_DIGITS_MAX,
  BATES_START_MAX,
  MARGIN_POSITIONS,
  batesText,
  positionName,
} from '../core/margins'
import type { Bates, HeaderFooter, MarginPosition, Settings } from '../core/model'
import { unsupportedCharacters } from '../core/watermark'
import { NumberField } from './NumberField'

const ROWS = [
  { row: 'top', legend: 'Header' },
  { row: 'bottom', legend: 'Footer' },
] as const

const SIDES = [
  { side: 'left', label: 'Left' },
  { side: 'center', label: 'Centre' },
  { side: 'right', label: 'Right' },
] as const

/**
 * Export options' header and footer and Bates numbers (#212): text at any of
 * six positions with placeholders, and a prefixed, padded number on every
 * page. Both belong to this document only.
 */
export const MarginTextOptions = ({
  id,
  settings,
  splitting,
  onSettings,
}: {
  id: string
  settings: Pick<Settings, 'headerFooter' | 'bates'>
  /** The export makes several files: Bates numbers count on across them. */
  splitting: boolean
  onSettings: (patch: Partial<Settings>, coalesce?: string) => void
}) => {
  const { headerFooter, bates } = settings
  const setHeaderFooter = (patch: Partial<HeaderFooter>, coalesce?: string) => {
    onSettings({ headerFooter: { ...headerFooter, ...patch } }, coalesce)
  }
  const setBates = (patch: Partial<Bates>, coalesce?: string) => {
    onSettings({ bates: { ...bates, ...patch } }, coalesce)
  }
  const missing = unsupportedCharacters(
    [
      ...(headerFooter.show ? MARGIN_POSITIONS.map((at) => headerFooter.text[at]) : []),
      ...(bates.show ? [bates.prefix, bates.suffix] : []),
    ].join(''),
  )
  const problem = missing.length
    ? `The PDF’s font has no ${missing.join(' ')}: use Latin letters.`
    : null

  return (
    <>
      <div className="mt-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-[var(--c-ink)]"
            checked={headerFooter.show}
            onChange={(event) => {
              setHeaderFooter({ show: event.target.checked })
            }}
          />
          Header and footer
        </label>
        {headerFooter.show && (
          <div className="mt-3 flex flex-col gap-3">
            {ROWS.map(({ row, legend }) => (
              <fieldset key={row}>
                <legend className="label mb-2 text-ink-faint">{legend}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {SIDES.map(({ side, label }) => {
                    const at: MarginPosition = `${row}-${side}`
                    return (
                      <div key={side} className="min-w-0">
                        <label
                          htmlFor={`${id}-margin-${at}`}
                          className="mb-1 block text-xs text-ink-muted"
                        >
                          {label}
                        </label>
                        <input
                          id={`${id}-margin-${at}`}
                          className="field w-full min-w-0"
                          value={headerFooter.text[at]}
                          maxLength={120}
                          autoComplete="off"
                          spellCheck={false}
                          aria-describedby={`${id}-margin-hint`}
                          onChange={(event) => {
                            setHeaderFooter(
                              { text: { ...headerFooter.text, [at]: event.target.value } },
                              `margin-${at}`,
                            )
                          }}
                        />
                      </div>
                    )
                  })}
                </div>
              </fieldset>
            ))}
            <p id={`${id}-margin-hint`} className="text-xs text-ink-muted">
              Type <code>{'{page}'}</code>, <code>{'{pages}'}</code>, <code>{'{date}'}</code> or{' '}
              <code>{'{file}'}</code> for the page’s number, the last page’s number, the day you
              export and the PDF’s file name. Not kept for your next document.
            </p>
          </div>
        )}
      </div>

      <div className="mt-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-[var(--c-ink)]"
            checked={bates.show}
            onChange={(event) => {
              setBates({ show: event.target.checked })
            }}
          />
          Bates numbers
        </label>
        {bates.show && (
          <div className="mt-3 flex flex-col gap-3" role="group" aria-label="Bates number options">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${id}-bates-prefix`} className="label mb-2 block text-ink-faint">
                  Prefix
                </label>
                <input
                  id={`${id}-bates-prefix`}
                  className="field w-full"
                  placeholder="ABC"
                  value={bates.prefix}
                  maxLength={40}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    setBates({ prefix: event.target.value }, 'bates-prefix')
                  }}
                />
              </div>
              <div>
                <label htmlFor={`${id}-bates-suffix`} className="label mb-2 block text-ink-faint">
                  Suffix
                </label>
                <input
                  id={`${id}-bates-suffix`}
                  className="field w-full"
                  value={bates.suffix}
                  maxLength={40}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    setBates({ suffix: event.target.value }, 'bates-suffix')
                  }}
                />
              </div>
              <div>
                <label htmlFor={`${id}-bates-start`} className="label mb-2 block text-ink-faint">
                  Start at
                </label>
                <NumberField
                  id={`${id}-bates-start`}
                  value={bates.start}
                  min={0}
                  max={BATES_START_MAX}
                  onCommit={(start) => {
                    setBates({ start: Math.round(start) })
                  }}
                />
              </div>
              <div>
                <label htmlFor={`${id}-bates-digits`} className="label mb-2 block text-ink-faint">
                  Digits
                </label>
                <NumberField
                  id={`${id}-bates-digits`}
                  value={bates.digits}
                  min={1}
                  max={BATES_DIGITS_MAX}
                  onCommit={(digits) => {
                    setBates({ digits: Math.round(digits) })
                  }}
                />
              </div>
            </div>
            <div>
              <label htmlFor={`${id}-bates-pos`} className="label mb-2 block text-ink-faint">
                Position
              </label>
              <select
                id={`${id}-bates-pos`}
                className="field w-full"
                value={bates.position}
                onChange={(event) => {
                  setBates({ position: event.target.value as MarginPosition })
                }}
              >
                {MARGIN_POSITIONS.map((at) => (
                  <option key={at} value={at}>
                    {positionName(at)}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-ink-muted">
              First page: <span className="font-medium text-ink">{batesText(bates, 0)}</span>.
              {splitting ? ' The numbers carry on across the files.' : ''} Not kept for your next
              document.
            </p>
          </div>
        )}
      </div>
      {/* Always there, so a problem that appears is announced. */}
      <p className={problem ? 'mt-2 text-xs text-accent' : 'sr-only'} role="status">
        {problem}
      </p>
    </>
  )
}
