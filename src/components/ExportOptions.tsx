import { useId, useRef, useState } from 'react'
import type { Settings, Watermark } from '../core/model'
import {
  IMAGE_TYPES,
  imagesWord,
  isImageFormat,
  takesPageChoice,
  type ExportFormat,
} from '../core/imageExport'
import { describePlan, type Plan, type SplitMode, type SplitOptions } from '../core/split'
import { formatBytes, pagesWord } from '../core/units'
import { SignWithId, type SigningProps } from './SignWithId'
import { Button, checkBox, checkRow } from './controls'
import { cx } from './cx'
import type { ExportState } from './DocumentBar'
import { DownloadIcon, LockIcon } from './Icons'
import { MarginTextOptions } from './MarginTextOptions'
import { NumberField } from './NumberField'
import { PrintLayout } from './PrintLayout'
import { POPOVER_FRAME, POPOVER_WIDTH, closeOwnPopover, useCloseOnFocusOut } from './popover'
import { ExportProgress } from './ExportProgress'
import { TOOLBAR_ITEM } from './toolbarItem'
import { DocumentInfo } from './DocumentInfo'
import { KeepCommentsOption, KeepFormOption } from './KeepOptions'
import { OcrOption, TextLanguage } from './OcrOptions'
import { PageNumberOptions } from './PageNumberOptions'
import { ArchiveOption, PasswordOption } from './ProtectOptions'
import { QualityChoice, SizeLimit } from './QualityOptions'
import { WatermarkOptions } from './WatermarkOptions'

const FORMATS: readonly { value: ExportFormat; label: string }[] = [
  { value: 'pdf', label: 'PDF' },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'txt', label: 'TXT' },
  { value: 'docx', label: 'Word' },
  { value: 'xlsx', label: 'Excel' },
]

/** Images are one file per page and text one file in all, so only these choose their pages. */
const IMAGE_MODES: readonly SplitMode[] = ['all', 'selection']

/**
 * What the export makes, as the dock shows it on a phone: the number alone
 * ("12"), the word after it for screen readers, so the button fits beside
 * Add, Take photo and Scan on a 360 px screen. Anything else shows whole.
 */
const DockCount = ({ dock, text }: { dock: boolean; text: string }) => {
  const count = dock ? /^(\d+) (.*)$/.exec(text) : null
  return count ? (
    <>
      {count[1]} <span className="sr-only">{count[2]}</span>
    </>
  ) : (
    <>{text}</>
  )
}

const MODES: readonly { value: SplitMode; label: string }[] = [
  { value: 'all', label: 'All pages' },
  { value: 'selection', label: 'Selected pages' },
  { value: 'ranges', label: 'Split by page ranges' },
  { value: 'every', label: 'Split every few pages' },
]

/** What the export is doing, for the button while it runs. */
const progress = (exporting: ExportState) =>
  exporting.phase === 'ocr'
    ? `Reading text ${String(exporting.done + 1)}/${String(exporting.total)}…`
    : exporting.phase === 'images'
      ? `Drawing ${String(exporting.done)}/${String(exporting.total)}…`
      : (exporting.attempt ?? 1) > 1
        ? `Shrinking, try ${String(exporting.attempt)} · ${String(exporting.done)}/${String(exporting.total)}…`
        : `Building ${String(exporting.done)}/${String(exporting.total)}…`

/**
 * Export, in one place (#49): the toolbar button says what will be exported
 * and opens everything about the file — its title and name, image quality,
 * an optional size ceiling, OCR, page numbers and a password — with the
 * estimate and the Export button pinned at the foot, in view however far the
 * options scroll. A native popover (top layer, light dismiss, Escape to
 * close, focus returned to the trigger — all from the platform, no script).
 */
export const ExportOptions = ({
  settings,
  pageCount,
  exporting,
  estimate,
  lastExport,
  onSettings,
  onExport,
  onCancel,
  canExport,
  password,
  onPassword,
  passwordError = null,
  hasForm = false,
  hasComments = false,
  signing,
  split,
  onSplit,
  selectedCount,
  selectedIds = [],
  plan,
  panelId: givenPanelId,
  dock = false,
}: {
  settings: Pick<
    Settings,
    | 'title'
    | 'author'
    | 'subject'
    | 'keywords'
    | 'quality'
    | 'maxBytes'
    | 'pageNumbers'
    | 'headerFooter'
    | 'bates'
    | 'watermark'
    | 'ocr'
    | 'ocrLanguage'
    | 'bookmarkFiles'
    | 'unit'
    | 'pdfa'
    | 'keepForm'
    | 'keepComments'
  >
  pageCount: number
  exporting: ExportState
  /** Estimated bytes for the current pages and quality. */
  estimate: number
  lastExport: { size: string; used: string; fits: boolean } | null
  /** `coalesce` makes a run of changes (typing, a slider) one undo step. */
  onSettings: (patch: Partial<Settings>, coalesce?: string) => void
  onExport: () => void
  /** Stops the export under way; offered in the panel while it runs. */
  onCancel: () => void
  canExport: boolean
  /** Held in memory for this visit only — never saved. */
  password: string
  onPassword: (password: string) => void
  /** Why the password can't be used, shown under the field. */
  passwordError?: string | null
  /** Some page comes from a PDF with its own form (#216): offer to keep it fillable. */
  hasForm?: boolean
  /** Some page comes from a PDF with comments of its own (#218): offer to keep them. */
  hasComments?: boolean
  /** Signing with a digital ID (#220); left out, the panel doesn't offer it. */
  signing?: SigningProps
  /** Which pages, into how many files (#66). */
  split: SplitOptions
  onSplit: (patch: Partial<SplitOptions>) => void
  selectedCount: number
  /** The selected pages, for a watermark on just those. */
  selectedIds?: readonly string[]
  /** The files the export will make, or why it can't. */
  plan: Plan
  /** The panel's id; `${panelId}-password` is the password field's. */
  panelId?: string
  /** In the phone's dock: as tall as the dock's other buttons (48 px). */
  dock?: boolean
}) => {
  const id = useId()
  const panelId = givenPanelId ?? `${id}-export-options`
  const passwordId = `${panelId}-password`
  const [showPassword, setShowPassword] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  useCloseOnFocusOut(panel, panelId)
  /** PDF/A can't be locked (#116): a typed password is kept but not used. */
  const archive = settings.pdfa
  const keepForm = settings.keepForm === true
  const keepComments = settings.keepComments === true
  /** A signed PDF isn't locked (#220): a typed password is kept but not used. */
  const signed = signing?.id != null
  const locked = password !== '' && !archive && !signed
  const planId = `${panelId}-plan`
  const planError = 'error' in plan ? plan.error : null
  const format = split.format
  const images = isImageFormat(format)
  /** The pages as a Word document (#221). */
  const word = format === 'docx'
  /** The pages' tables as an Excel workbook (#221). */
  const excel = format === 'xlsx'
  /** The words alone, as one text file (#214), Word document or Excel workbook (#221). */
  const text = format === 'txt' || word || excel
  /** Not a PDF: no split, print layout, size limit, PDF/A or password. */
  const paged = takesPageChoice(format)
  const summary = describePlan(plan, split.mode, format)
  const files = 'parts' in plan ? plan.parts.length : 1
  const [only] = 'parts' in plan && files === 1 ? plan.parts : []
  /** How many images an image export makes. */
  const imageCount = only?.pageIds.length ?? pageCount
  /** Images can't be locked: a password typed for the PDF doesn't stop them. */
  const blockedBy = paged || archive || signed ? null : passwordError
  const splitting = split.mode === 'ranges' || split.mode === 'every'
  const watermark = settings.watermark
  const setWatermark = (patch: Partial<Watermark>, coalesce?: string) => {
    onSettings({ watermark: { ...watermark, ...patch } }, coalesce)
  }
  /** The field to fix when the plan can't be made. */
  const planField = () =>
    document.getElementById(
      split.mode === 'ranges'
        ? `${id}-ranges`
        : split.mode === 'every'
          ? `${id}-every`
          : `${id}-mode-${split.mode}`,
    )

  const what = word
    ? 'Word document'
    : excel
      ? 'Excel workbook'
      : text
        ? 'text file'
        : images
          ? imagesWord(imageCount, format)
          : files > 1
            ? `${String(files)} files`
            : pagesWord(only?.pageIds.length ?? pageCount)

  return (
    <>
      {/* Stays a working button while busy (it only opens the options), so
          focus isn't dropped mid-export; the progress shows here, and the
          status line announces it. */}
      <Button
        variant="primary"
        size={dock ? 'dock-primary' : 'md'}
        popoverTarget={panelId}
        {...TOOLBAR_ITEM}
        className={cx('anchor-export', dock && 'max-w-full')}
      >
        {locked && !paged ? (
          <LockIcon width={16} height={16} />
        ) : (
          <DownloadIcon width={16} height={16} />
        )}
        {/* The accessible name starts with the visible text (WCAG 2.5.3). */}
        {exporting.busy ? (
          <>
            <span className="hidden tabular-nums sm:inline">{progress(exporting)}</span>
            {/* Phones: just the count, so the dock keeps its one row. */}
            <span className="tabular-nums sm:hidden">
              {String(exporting.done)}/{String(exporting.total)}…
            </span>
          </>
        ) : (
          <span className={cx(dock && 'min-w-0 truncate')}>
            Export · <DockCount dock={dock} text={what} />
          </span>
        )}
        <span className="sr-only">
          {locked && !paged ? ', locked with a password' : ''}, options
        </span>
      </Button>
      <div
        id={panelId}
        popover="auto"
        role="dialog"
        aria-labelledby={`${id}-title`}
        ref={panel}
        className={cx(POPOVER_FRAME, POPOVER_WIDTH, 'popover-end from-export')}
      >
        {/* The panel's height limit, passed down (with the border, so the
            two match exactly): only the options scroll, the foot stays put. */}
        <div className="flex max-h-[inherit] flex-col border border-rule">
          <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
            <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
              Export options
            </h2>

            <DocumentInfo id={id} settings={settings} onSettings={onSettings} paged={paged} />

            <fieldset className="mt-4">
              <legend className="label mb-2 text-ink-faint">Save as</legend>
              {/* Big enough to hit with a thumb (44px), side by side. */}
              <div className="grid grid-cols-4 gap-1">
                {FORMATS.map((option) => (
                  <label
                    key={option.value}
                    className={cx(
                      'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                      format === option.value
                        ? 'border-ink bg-ink/[0.04] font-medium'
                        : 'border-rule hover:bg-ink/[0.03]',
                    )}
                  >
                    <input
                      type="radio"
                      id={`${id}-format-${option.value}`}
                      name={`${id}-format`}
                      className="accent-[var(--c-ink)]"
                      value={option.value}
                      checked={format === option.value}
                      onChange={() => {
                        // Images take all or the selected pages, never a split.
                        const keep =
                          !takesPageChoice(option.value) || IMAGE_MODES.includes(split.mode)
                        onSplit({ format: option.value, ...(keep ? {} : { mode: 'all' }) })
                      }}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">
                {excel
                  ? 'The tables on the pages as one Excel workbook, a sheet per table, with figures as numbers you can add up. A table that runs onto the next page stays one sheet; with no tables, every line is a row. Pages that are pictures are read on this device (OCR); nothing is uploaded. Black-outs stay out. Check the figures before you rely on them.'
                  : word
                    ? 'The pages as one Word document: headings, paragraphs, lists, tables and pictures, worked out from where the words sit. Pages that are pictures are read on this device (OCR); nothing is uploaded. Black-outs stay out. Check the layout before you send it on.'
                    : text
                      ? 'The words of the pages as one plain text file. Pages that are pictures are read on this device (OCR); nothing is uploaded. Black-outs stay out.'
                      : images
                        ? `Each page as its own ${IMAGE_TYPES[format].label} image, as the PDF would show it${format === 'png' ? ' (PNG: sharp text, larger files)' : ''}. Several come in one ZIP.`
                        : 'One document, the usual choice.'}
              </p>
            </fieldset>

            <fieldset className="mt-4" aria-describedby={summary ? planId : undefined}>
              <legend className="label mb-2 text-ink-faint">Pages</legend>
              <div className="flex flex-col gap-1">
                {MODES.filter((mode) => !paged || IMAGE_MODES.includes(mode.value)).map((mode) => (
                  <label
                    key={mode.value}
                    className={cx(
                      'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-1.5 text-sm pointer-coarse:min-h-11',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                      split.mode === mode.value
                        ? 'border-ink bg-ink/[0.04]'
                        : 'border-transparent hover:bg-ink/[0.03]',
                    )}
                  >
                    <input
                      type="radio"
                      id={`${id}-mode-${mode.value}`}
                      name={`${id}-mode`}
                      className="accent-[var(--c-ink)]"
                      value={mode.value}
                      checked={split.mode === mode.value}
                      onChange={() => {
                        onSplit({ mode: mode.value })
                      }}
                    />
                    <span>
                      {mode.label}
                      {mode.value === 'selection' && (
                        <span className="text-ink-muted"> ({String(selectedCount)})</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              {split.mode === 'ranges' && (
                <div className="mt-2">
                  <label htmlFor={`${id}-ranges`} className="sr-only">
                    Page ranges
                  </label>
                  <input
                    id={`${id}-ranges`}
                    className="field w-full"
                    placeholder="1-3, 4-10, 11-"
                    value={split.ranges}
                    autoComplete="off"
                    spellCheck={false}
                    inputMode="text"
                    aria-invalid={planError ? true : undefined}
                    aria-describedby={planId}
                    onChange={(event) => {
                      onSplit({ ranges: event.target.value })
                    }}
                  />
                </div>
              )}
              {split.mode === 'every' && (
                <div className="mt-2 flex items-center gap-3">
                  <label htmlFor={`${id}-every`} className="text-sm">
                    Every
                  </label>
                  <NumberField
                    id={`${id}-every`}
                    className="w-24"
                    value={split.every}
                    min={1}
                    max={Math.max(1, pageCount)}
                    suffix={split.every === 1 ? 'page' : 'pages'}
                    aria-describedby={planId}
                    onCommit={(every) => {
                      onSplit({ every: Math.round(every) })
                    }}
                  />
                </div>
              )}
              {/* Always there, so changes are announced as the ranges are typed. */}
              <p
                id={planId}
                role="status"
                className={cx(
                  'text-xs',
                  summary && 'mt-1.5',
                  planError ? 'text-accent' : 'text-ink-muted',
                )}
              >
                {summary}
              </p>
            </fieldset>

            {!paged && (
              <PrintLayout
                id={id}
                print={split.print}
                onPrint={(patch) => {
                  onSplit({ print: { ...split.print, ...patch } })
                }}
                pageCounts={
                  'parts' in plan ? plan.parts.map((part) => part.pageIds.length) : [pageCount]
                }
                unit={settings.unit}
              />
            )}

            {!text && (
              <QualityChoice
                id={id}
                quality={settings.quality}
                images={images}
                onQuality={(quality) => {
                  onSettings({ quality })
                }}
              />
            )}

            {!paged && (
              <SizeLimit
                id={id}
                maxBytes={settings.maxBytes}
                splitting={splitting}
                onMaxBytes={(maxBytes) => {
                  onSettings({ maxBytes })
                }}
              />
            )}

            {text && (
              <TextLanguage
                id={id}
                ocrLanguage={settings.ocrLanguage}
                onLanguage={(ocrLanguage) => {
                  onSettings({ ocrLanguage })
                }}
              />
            )}

            {!paged && (
              <OcrOption
                id={id}
                ocr={settings.ocr}
                ocrLanguage={settings.ocrLanguage}
                onOcr={(ocr) => {
                  onSettings({ ocr })
                }}
                onLanguage={(ocrLanguage) => {
                  onSettings({ ocrLanguage })
                }}
              />
            )}

            {!text && (
              <>
                <PageNumberOptions
                  id={id}
                  pageNumbers={settings.pageNumbers}
                  onSettings={onSettings}
                  splitting={splitting}
                  numbering={split.numbering}
                  onSplit={onSplit}
                />

                <MarginTextOptions
                  id={id}
                  settings={settings}
                  splitting={splitting}
                  onSettings={onSettings}
                />
              </>
            )}

            {!paged && (
              <div className="mt-4">
                <label className={checkRow}>
                  <input
                    type="checkbox"
                    className={checkBox}
                    checked={settings.bookmarkFiles}
                    aria-describedby={`${id}-bookmarks-hint`}
                    onChange={(event) => {
                      onSettings({ bookmarkFiles: event.target.checked })
                    }}
                  />
                  Bookmark each imported file
                </label>
                <p
                  id={`${id}-bookmarks-hint`}
                  className="mt-1 ml-6 text-xs text-ink-muted pointer-coarse:ml-7"
                >
                  Named after the file, at its first page. Sections you name in a page’s settings
                  are always bookmarked
                  {splitting ? ', and each file opens under the section it starts in' : ''}.
                </p>
              </div>
            )}

            {!text && (
              <WatermarkOptions
                id={id}
                watermark={watermark}
                onWatermark={setWatermark}
                selectedIds={selectedIds}
              />
            )}

            {!paged && hasForm && (
              <KeepFormOption
                id={id}
                keepForm={keepForm}
                onKeepForm={(keep) => {
                  onSettings({ keepForm: keep })
                }}
                archive={archive}
                imposed={split.print.kind !== 'pages'}
              />
            )}

            {!paged && hasComments && (
              <KeepCommentsOption
                id={id}
                keepComments={keepComments}
                onKeepComments={(keep) => {
                  onSettings({ keepComments: keep })
                }}
                archive={archive}
                imposed={split.print.kind !== 'pages'}
              />
            )}

            {!paged && (
              <ArchiveOption
                id={id}
                archive={archive}
                ocr={settings.ocr}
                onArchive={(pdfa) => {
                  onSettings({ pdfa })
                }}
              />
            )}

            {!paged && (
              <PasswordOption
                passwordId={passwordId}
                archive={archive}
                signed={signed}
                password={password}
                onPassword={onPassword}
                passwordError={passwordError}
                showPassword={showPassword}
                onShowPassword={setShowPassword}
              />
            )}
            {!paged && signing && <SignWithId {...signing} />}
          </div>
          <div className="border-t border-rule bg-paper px-5 pt-3 pb-4">
            <dl className="text-sm">
              {/* The estimate models the PDF; images are drawn afresh, text read afresh. */}
              {!paged && (
                <div className="flex justify-between gap-4 py-0.5">
                  <dt className="text-ink-muted">Estimated size</dt>
                  <dd className="tabular-nums">≈ {formatBytes(estimate)}</dd>
                </div>
              )}
              {lastExport && (
                <div className="flex justify-between gap-4 py-0.5">
                  <dt className="text-ink-muted">Last export</dt>
                  <dd className={cx('tabular-nums', !lastExport.fits && 'text-accent')}>
                    {lastExport.size} · {lastExport.used}
                  </dd>
                </div>
              )}
            </dl>
            {exporting.busy && <ExportProgress text={progress(exporting)} onCancel={onCancel} />}
            <Button
              variant="primary"
              className={cx('mt-3 w-full', exporting.busy && 'hidden')}
              // Inactive, not disabled: it stays reachable, and with a password
              // problem it says why and takes you to the field.
              inactive={!canExport}
              {...(planError
                ? { 'aria-describedby': planId }
                : blockedBy
                  ? { 'aria-describedby': `${passwordId}-error` }
                  : {})}
              onClick={(event) => {
                if (planError) {
                  planField()?.focus()
                  return
                }
                if (blockedBy) {
                  document.getElementById(passwordId)?.focus()
                  return
                }
                closeOwnPopover(event.currentTarget)
                onExport()
              }}
            >
              {locked && !paged ? (
                <LockIcon width={16} height={16} />
              ) : (
                <DownloadIcon width={16} height={16} />
              )}
              {excel
                ? 'Export Excel workbook'
                : word
                  ? 'Export Word document'
                  : text
                    ? 'Export text'
                    : images
                      ? `Export ${imageCount === 1 ? IMAGE_TYPES[format].label : imagesWord(imageCount, format)}`
                      : files > 1
                        ? `Export ${String(files)} ${locked ? 'locked PDFs' : archive ? 'PDF/A files' : 'PDFs'}`
                        : locked
                          ? 'Export locked PDF'
                          : archive
                            ? 'Export PDF/A'
                            : 'Export PDF'}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
