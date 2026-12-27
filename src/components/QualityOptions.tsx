import { QUALITY_PRESETS } from '../core/compression'
import type { Quality } from '../core/model'
import { cx } from './cx'
import { NumberField } from './NumberField'

const MB = 1024 * 1024

const OPTIONS: readonly { value: Quality; label: string; hint: string }[] = [
  {
    value: 'original',
    label: 'Original',
    hint: 'Images go in as they are, unless a filter, crop or Fill changes them — best quality, largest file',
  },
  ...(['high', 'balanced', 'small'] as const).map((value) => ({
    value,
    label: QUALITY_PRESETS[value].label,
    hint: QUALITY_PRESETS[value].hint,
  })),
]

/** How hard pictures are compressed (Export options). */
export const QualityChoice = ({
  id,
  quality,
  images,
  onQuality,
}: {
  id: string
  quality: Quality
  /** Exporting pages as images: the quality is the resolution they're drawn at. */
  images: boolean
  onQuality: (quality: Quality) => void
}) => (
  <fieldset className="mt-4" aria-describedby={`${id}-quality-hint`}>
    <legend className="label mb-2 text-ink-faint">Image quality</legend>
    <div className="flex flex-col gap-1">
      {OPTIONS.map((option) => (
        <label
          key={option.value}
          className={cx(
            'flex cursor-pointer gap-3 rounded-xl border px-3 py-2 pointer-coarse:min-h-11',
            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
            quality === option.value
              ? 'border-ink bg-ink/[0.04]'
              : 'border-transparent hover:bg-ink/[0.03]',
          )}
        >
          <input
            type="radio"
            name={`${id}-quality`}
            className="mt-1 accent-[var(--c-ink)]"
            value={option.value}
            checked={quality === option.value}
            onChange={() => {
              onQuality(option.value)
            }}
          />
          <span>
            <span className="block text-sm font-medium">{option.label}</span>
            <span className="block text-xs text-ink-muted">
              {images && option.value === 'original'
                ? '300 dpi — least compression, largest files'
                : option.hint}
            </span>
          </span>
        </label>
      ))}
    </div>
    <p id={`${id}-quality-hint`} className="mt-1.5 text-xs text-ink-muted">
      {images
        ? 'The resolution each page is drawn at, text included.'
        : 'Photos, scans and the pictures inside PDF pages. Text in PDF pages stays sharp.'}
    </p>
  </fieldset>
)

/** The most each PDF may weigh (Export options); lower quality is tried until it fits. */
export const SizeLimit = ({
  id,
  maxBytes,
  splitting,
  onMaxBytes,
}: {
  id: string
  maxBytes: number | null
  /** Several files: the limit is for each. */
  splitting: boolean
  onMaxBytes: (maxBytes: number | null) => void
}) => (
  <div className="mt-4">
    <label htmlFor={`${id}-max`} className="label mb-2 block text-ink-faint">
      Keep the file under <span className="sr-only">(megabytes)</span>
    </label>
    <div className="flex items-center gap-3">
      <NumberField
        id={`${id}-max`}
        className="w-28"
        value={maxBytes === null ? null : Math.round((maxBytes / MB) * 10) / 10}
        min={0}
        max={2000}
        step={0.5}
        suffix="MB"
        aria-describedby={`${id}-max-hint`}
        onCommit={(value) => {
          onMaxBytes(value > 0 ? Math.round(value * MB) : null)
        }}
        onClear={() => {
          onMaxBytes(null)
        }}
      />
      <p id={`${id}-max-hint`} className="text-xs text-ink-muted">
        Optional. Leave empty for no limit; lower quality is tried until it fits
        {splitting ? ' (each file on its own)' : ''}.
      </p>
    </div>
  </div>
)
