import { useId, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'
import { cx } from './cx'

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'overlay'

// `aria-disabled:` mirrors `disabled:` for buttons that stay focusable (`inactive`).
const VARIANTS: Record<Variant, string> = {
  // The safelight: amber on the dark table, ochre by day. Hover mixes in ink,
  // which only moves it further from the text colour.
  primary:
    'bg-accent text-on-accent hover:bg-[color-mix(in_oklab,var(--c-accent),var(--c-ink)_14%)] disabled:bg-ink/25 disabled:text-ink-muted aria-disabled:bg-ink/25 aria-disabled:text-ink-muted border border-transparent',
  secondary:
    'border border-rule bg-paper text-ink hover:border-ink-faint disabled:text-ink-faint disabled:hover:border-rule aria-disabled:text-ink-faint aria-disabled:hover:border-rule',
  // Destructive actions: their own red, AA against its text in both themes;
  // hover mixes in ink (darker in light, lighter in dark), so the contrast
  // only grows.
  danger:
    'border border-transparent bg-danger text-on-danger hover:bg-[color-mix(in_oklab,var(--c-danger),var(--c-ink)_14%)] disabled:opacity-50 aria-disabled:opacity-50',
  /** Over the camera picture (#118), which is black in either theme; pressed shows. */
  overlay:
    'border border-transparent text-white hover:bg-white/10 aria-pressed:bg-white/20 disabled:opacity-40 aria-disabled:opacity-40',
  quiet:
    'border border-transparent text-ink-muted hover:text-ink hover:bg-ink/5 disabled:text-ink-faint/60 disabled:hover:bg-transparent aria-disabled:text-ink-faint/60 aria-disabled:hover:bg-transparent',
}

/*
 * Sizes are a prop rather than class overrides: two padding utilities on one
 * element resolve by stylesheet order, not by which was written last, which
 * once squeezed every icon button's glyph to 6px wide.
 */
type Size = 'sm' | 'md' | 'lg' | 'tile' | 'dock' | 'dock-primary' | 'icon' | 'icon-sm' | 'icon-lg'

// The corner radius rides with the size for the same reason: pills, except
// the tile, which is a rounded square. On touch screens (pointer: coarse)
// every size is at least a 44 px target (#121).
const SIZES: Record<Size, string> = {
  sm: 'h-8 gap-2 rounded-full px-3 text-xs pointer-coarse:h-11',
  md: 'h-9 gap-2 rounded-full px-4 text-sm pointer-coarse:h-11',
  /** Icon over label, for a row of equal actions in a narrow panel. */
  tile: 'h-16 flex-col gap-1.5 rounded-xl px-2 text-xs',
  lg: 'h-11 gap-2 rounded-full px-6 text-base',
  /** Icon over a short label, in the phone's dock along the bottom (DocumentBar). */
  dock: 'h-12 min-w-13 flex-col gap-1 rounded-2xl px-1.5 text-[0.6875rem] leading-none',
  /**
   * The dock's main action, as tall as its other buttons. Under 360 px wide it
   * drops its icon and some padding, so "Export · 5" fits whole (#121).
   */
  'dock-primary':
    'h-12 gap-2 rounded-full px-5 text-sm max-[359px]:px-3 max-[359px]:[&>svg]:hidden',
  icon: 'size-9 rounded-full pointer-coarse:size-11',
  'icon-sm': 'size-7 rounded-full pointer-coarse:size-11',
  /** A full 44 px touch target, for screens used only by touch (the scan camera). */
  'icon-lg': 'size-11 rounded-full',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  /**
   * Unavailable but still focusable: `aria-disabled`, and clicks are ignored.
   * For a button that becomes unavailable while focused (busy, or the end of
   * a list), where `disabled` would drop focus to the page.
   */
  inactive?: boolean
  ref?: Ref<HTMLButtonElement>
}

export const Button = ({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  inactive = false,
  onClick,
  ...props
}: ButtonProps) => (
  <button
    type={type}
    className={cx(
      'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-colors [&>svg]:shrink-0',
      SIZES[size],
      VARIANTS[variant],
      className,
    )}
    {...(inactive ? { 'aria-disabled': true } : {})}
    onClick={(event) => {
      if (inactive) {
        event.preventDefault()
        return
      }
      onClick?.(event)
    }}
    {...props}
  />
)

/** Square icon button; the label is required and becomes the accessible name and tooltip. */
export const IconButton = ({
  label,
  small = false,
  variant = 'quiet',
  large = false,
  ...props
}: Omit<ButtonProps, 'aria-label' | 'size'> & {
  label: string
  small?: boolean
  /** A full 44 px touch target (the phone's header). */
  large?: boolean
}) => (
  <Button
    variant={variant}
    size={small ? 'icon-sm' : large ? 'icon-lg' : 'icon'}
    aria-label={label}
    title={label}
    {...props}
  />
)

/** A labelled group of native radios that looks like a segmented control. */
export const Segmented = <T extends string>({
  legend,
  value,
  options,
  onChange,
  hideLegend = false,
  disabled = false,
  describedBy,
}: {
  legend: string
  /** Null when no option applies, such as pages that differ (#65). */
  value: T | null
  options: readonly { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  hideLegend?: boolean
  /** Disables every option (a disabled fieldset disables its radios natively). */
  disabled?: boolean
  describedBy?: string
}) => {
  const name = useId()
  return (
    <fieldset className="min-w-0" disabled={disabled} aria-describedby={describedBy}>
      <legend className={cx('label mb-2 text-ink-faint', hideLegend && 'sr-only')}>{legend}</legend>
      <div className="flex h-9 gap-0.5 rounded-[0.625rem] border border-control p-[3px] pointer-coarse:h-[3.25rem]">
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'relative flex flex-1 items-center justify-center rounded-[0.4375rem] px-3 text-sm whitespace-nowrap transition-colors pointer-coarse:min-w-11',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
              // In forced colours the fill is dropped, so the chosen one takes the system's.
              value === option.value &&
                'forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none forced-colors:has-[:focus-visible]:outline-[CanvasText]',
              disabled
                ? value === option.value
                  ? 'bg-ink/15 text-ink-muted'
                  : 'text-ink-faint'
                : value === option.value
                  ? 'bg-ink text-paper'
                  : 'text-ink-muted hover:bg-ink/[0.06] hover:text-ink',
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => {
                onChange(option.value)
              }}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Small label above a control, in the mono spec-sheet register. */
export const FieldLabel = ({ htmlFor, children }: { htmlFor: string; children: ReactNode }) => (
  <label htmlFor={htmlFor} className="label mb-2 block text-ink-faint">
    {children}
  </label>
)

/**
 * A checkbox and its words as one row. The row is the target: 44px tall on
 * touch screens (ADR 0034), with a larger box, like the Button sizes.
 */
export const checkRow =
  'flex items-start gap-2 text-sm pointer-coarse:min-h-11 pointer-coarse:items-center'
export const checkBox = 'mt-0.5 accent-[var(--c-ink)] pointer-coarse:mt-0 pointer-coarse:size-5'
