import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { layoutPage, singleSheet, visiblePart } from '../core/geometry'
import { marginFacts, marginMarks, usesFoot } from '../core/margins'
import { watermarkMark } from '../core/watermark'
import type { Asset, Filter, FitMode, Mark, Page, PageTransform, Settings } from '../core/model'
import type { Quad } from '../core/perspective'
import { ANGLE_LIMIT, SCALE_MAX, SCALE_MIN, isVector } from '../core/model'
import { formatBytes, formatLength } from '../core/units'
import { Button, IconButton, Segmented } from './controls'
import {
  CropIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CopyIcon,
  ResetIcon,
  RotateLeftIcon,
  RotateRightIcon,
  TrashIcon,
  ExpandIcon,
  RedactIcon,
} from './Icons'
import { usePageThumb } from '../hooks/usePageThumb'
import { pageCovers } from '../core/redact'
import { placedMarks } from '../core/marks'
import { SignSection } from './SignSection'
import { detailImage } from '../lib/detailImage'
import { PagePreview } from './PagePreview'
import { SectionField } from './SectionField'
import { pageNumber } from './format'

// Loaded when first opened: most visits never open them.
const CropEditor = lazy(() => import('./CropEditor').then((m) => ({ default: m.CropEditor })))
const RedactEditor = lazy(() => import('./RedactEditor').then((m) => ({ default: m.RedactEditor })))
const PageViewer = lazy(() => import('./PageViewer').then((m) => ({ default: m.PageViewer })))

/** Below this a scan starts to look soft on paper. */
const LOW_DPI = 150

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: 'grey', label: 'Greyscale' },
  { value: 'enhance', label: 'Enhance' },
  { value: 'bw', label: 'B&W' },
]

const FITS: readonly { value: FitMode; label: string }[] = [
  { value: 'contain', label: 'Fit' },
  { value: 'cover', label: 'Fill' },
]

export interface InspectorActions {
  onTransform: (patch: Partial<PageTransform>, gesture?: string) => void
  onGestureEnd: () => void
  onRotate: (by: -1 | 1) => void
  onMove: (by: -1 | 1) => void
  onDuplicate: () => void
  onReset: () => void
  onApplyToAll: () => void
  onRemove: () => void
  onAutoStraighten: (scope: 'page' | 'all') => void
  /** The paper's corners in this page's photo, if there's a clear sheet. */
  onFindPaper: () => Promise<Quad | null>
  onAutoCropAll: () => void
  /** Names the section that starts at this page; blank removes it. */
  onSection: (title: string) => void
  /** Puts these signatures on the page (#111), with any pictures new to the document. */
  onMarks: (marks: Mark[], added: Asset[]) => void
  /** Opens Fill in the form for this page's PDF (#216). */
  onFillForm: () => void
}

const Stat = ({ term, children }: { term: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5">
    <dt className="label text-ink-faint">{term}</dt>
    <dd className="text-right text-sm text-ink tabular-nums">{children}</dd>
  </div>
)

/** Edits the selected page: rotation, straightening, scale, fit, order. */
export const Inspector = ({
  page,
  asset,
  assets,
  index,
  count,
  settings,
  actions,
  straightening = false,
  autoCropping = false,
}: {
  page: Page
  asset: Asset
  /** The document's assets, for the signatures on the page. */
  assets: Readonly<Record<string, Asset>>
  index: number
  count: number
  settings: Settings
  actions: InspectorActions
  /** An auto-straighten is running. */
  straightening?: boolean
  /** Auto-crop all pages is running. */
  autoCropping?: boolean
}) => {
  const id = useId()
  const layout = useMemo(() => layoutPage(settings, asset, page), [settings, asset, page])
  const margins = marginMarks(
    settings,
    index,
    marginFacts(settings.title, count),
    layout.page,
    layout.content.x,
  )
  const watermark = watermarkMark(
    settings.watermark,
    page.id,
    layout.page,
    layout.content.x,
    usesFoot(margins, layout.page),
  )
  const vector = isVector(asset)
  const thumbUrl = usePageThumb(asset, page)
  const [cropping, setCropping] = useState(false)
  /** Looking for the paper before the crop editor opens; then what was found. */
  const [finding, setFinding] = useState(false)
  const [suggested, setSuggested] = useState<Quad | null>(null)
  const pageId = useRef(page.id)
  useEffect(() => {
    pageId.current = page.id
  }, [page.id])
  const openCropEditor = async () => {
    // A page already cropped opens with its own corners.
    if (page.corners) {
      setSuggested(null)
      setCropping(true)
      return
    }
    const asking = page.id
    setFinding(true)
    try {
      const found = await actions.onFindPaper()
      // Another page was selected meanwhile: don't open this one's editor.
      if (pageId.current !== asking) return
      setSuggested(found)
      setCropping(true)
    } finally {
      setFinding(false)
    }
  }
  const [viewing, setViewing] = useState(false)
  const [redacting, setRedacting] = useState(false)
  const redactButton = useRef<HTMLButtonElement>(null)
  const boxes = page.redactions ?? []
  const covers = useMemo(() => pageCovers(page, { [asset.id]: asset }), [page, asset])
  const marks = useMemo(() => placedMarks(page, layout.page, assets), [page, layout.page, assets])
  // The whole image, sharp enough to find a number on.
  const loadWhole = useCallback(
    () => detailImage(asset, { filter: 'original', corners: null }),
    [asset],
  )
  // Stable per image and look, so the viewer loads it once.
  const { filter, corners } = page
  const loadDetail = useCallback(
    () => detailImage(asset, { filter, corners }),
    [asset, filter, corners],
  )
  const cropButton = useRef<HTMLButtonElement>(null)
  const earlier = useRef<HTMLButtonElement>(null)
  const later = useRef<HTMLButtonElement>(null)
  // Moving to an end disables that button; focus goes to its sibling.
  const focusAfterMove = useRef<'earlier' | 'later' | null>(null)
  useEffect(() => {
    const target = focusAfterMove.current
    focusAfterMove.current = null
    if (target === 'earlier') earlier.current?.focus()
    if (target === 'later') later.current?.focus()
  }, [index])
  const move = (by: -1 | 1) => {
    if (by < 0 && index - 1 === 0) focusAfterMove.current = 'later'
    if (by > 0 && index + 1 === count - 1) focusAfterMove.current = 'earlier'
    actions.onMove(by)
  }
  const lowRes = !vector && layout.dpi < LOW_DPI
  // Fill or a scale past 100% hides part of the image; the export drops it.
  const cropsHidden = !vector && visiblePart(layout) !== null
  // Hug landscape pages; give tall pages a 3:4 box so the panel stays short.
  const boxRatio = Math.max(layout.page.width / layout.page.height, 3 / 4)
  const percent = Math.round(page.scale * 100)
  const changed =
    page.turns !== 0 ||
    page.angle !== 0 ||
    page.scale !== 1 ||
    page.fit !== 'contain' ||
    page.filter !== 'original' ||
    page.corners !== null

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-6">
      <header>
        <p className="label text-ink-faint">
          Page {pageNumber(index)} <span aria-hidden="true">/</span>
          <span className="sr-only">of</span> {pageNumber(count - 1)}
        </p>
        <h2
          id={`${id}-heading`}
          className="mt-2 truncate text-xl leading-tight font-semibold tracking-tight text-ink"
          title={asset.name}
        >
          {asset.name}
        </h2>
      </header>

      <div
        // Below lg, in the sheet (App): short enough that the tools start on screen.
        className="relative mx-auto w-full rounded-xl bg-paper-sunk p-5 max-lg:h-[min(36dvh,24rem)] max-lg:w-auto max-lg:max-w-full"
        style={{ aspectRatio: boxRatio }}
      >
        <PagePreview
          sheet={singleSheet(layout)}
          thumbUrls={[thumbUrl]}
          covers={covers}
          marks={marks}
          showMargins
          margins={margins}
          watermark={watermark}
        />
        {/* Over the preview rather than around it: a button can't hold the
            preview's blocks, and this keeps one clear name. */}
        <button
          type="button"
          className="group absolute inset-0 cursor-zoom-in rounded-xl focus-visible:outline-offset-2"
          aria-label={`View page ${String(index + 1)} larger`}
          onClick={() => {
            setViewing(true)
          }}
        >
          <span
            className="absolute right-2 bottom-2 inline-flex size-8 items-center justify-center rounded-full bg-paper/90 text-ink opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            aria-hidden="true"
          >
            <ExpandIcon width={16} height={16} />
          </span>
        </button>
      </div>
      {viewing && (
        <Suspense fallback={null}>
          <PageViewer
            title={`Page ${String(index + 1)}: ${asset.name}`}
            layout={layout}
            thumbUrl={thumbUrl}
            margins={margins}
            watermark={watermark}
            covers={covers[0] ?? []}
            marks={marks}
            loadDetail={loadDetail}
            onClose={() => {
              setViewing(false)
            }}
          />
        </Suspense>
      )}

      <div>
        <p className="label mb-2 text-ink-faint" id={`${id}-crop`}>
          Crop
        </p>
        {vector ? (
          <p className="text-xs text-ink-muted">
            PDF pages are copied in as they are, with their text and anything else on the page, and
            can’t be cropped.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${id}-crop`}>
            {/* Inactive while looking (here or for all pages), rather than disabled,
                so focus stays put; a crop made mid-run would be overwritten. */}
            <Button
              ref={cropButton}
              className="flex-1"
              inactive={finding || autoCropping}
              onClick={() => {
                void openCropEditor()
              }}
            >
              <CropIcon width={16} height={16} />
              {finding
                ? 'Finding the paper…'
                : page.corners
                  ? 'Adjust corners…'
                  : 'Crop to the page…'}
            </Button>
            {page.corners && (
              <Button
                onClick={() => {
                  // This button goes away; keep focus on the crop control.
                  cropButton.current?.focus()
                  actions.onTransform({ corners: null })
                }}
              >
                Remove crop
              </Button>
            )}
            <Button
              size="sm"
              className="basis-full"
              disabled={count < 2}
              inactive={autoCropping}
              onClick={actions.onAutoCropAll}
            >
              {autoCropping ? 'Looking for the paper…' : 'Auto-crop all pages'}
            </Button>
          </div>
        )}
        {cropping && (
          <Suspense fallback={null}>
            <CropEditor
              asset={asset}
              turns={page.turns}
              initial={page.corners}
              suggested={suggested}
              onApply={(corners) => {
                actions.onTransform({ corners })
              }}
              onClose={() => {
                setCropping(false)
              }}
            />
          </Suspense>
        )}
      </div>

      {asset.form && (
        <div>
          <p className="label mb-2 text-ink-faint" id={`${id}-form`}>
            Form
          </p>
          <Button
            className="w-full"
            aria-describedby={`${id}-form-hint`}
            data-form-start
            onClick={actions.onFillForm}
          >
            Fill in the form…
          </Button>
          <p id={`${id}-form-hint`} className="mt-2 text-xs text-ink-muted">
            This PDF has a form. Type your answers into its own fields.
          </p>
        </div>
      )}

      <div>
        <p className="label mb-2 text-ink-faint" id={`${id}-redact`}>
          Black out
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${id}-redact`}>
          <Button
            ref={redactButton}
            data-redact-start
            className="flex-1"
            onClick={() => {
              setRedacting(true)
            }}
          >
            <RedactIcon width={16} height={16} />
            {boxes.length
              ? `Edit ${String(boxes.length)} blacked-out ${boxes.length === 1 ? 'area' : 'areas'}…`
              : 'Black out part of the page…'}
          </Button>
          {boxes.length > 0 && (
            <Button
              onClick={() => {
                redactButton.current?.focus()
                actions.onTransform({ redactions: [] })
              }}
            >
              Remove all
            </Button>
          )}
        </div>
        {boxes.length > 0 && (
          <p className="mt-2 text-xs text-ink-muted">
            {vector
              ? 'This PDF page will be exported as a picture, so nothing under a box stays in the file. Its text can’t be selected or searched unless “Make text searchable” is on when you export.'
              : 'What’s under each box is painted over in the exported image, and its text is left out of the searchable layer.'}
          </p>
        )}
        {redacting && (
          <Suspense fallback={null}>
            <RedactEditor
              asset={asset}
              turns={page.turns}
              initial={boxes}
              loadDetail={loadWhole}
              onApply={(redactions) => {
                actions.onTransform({ redactions })
              }}
              onClose={() => {
                setRedacting(false)
              }}
            />
          </Suspense>
        )}
      </div>

      <SignSection
        pageLabel={`page ${String(index + 1)}`}
        page={page}
        sheet={singleSheet(layout)}
        thumbUrls={[thumbUrl]}
        covers={covers}
        watermark={watermark}
        margins={margins}
        assets={assets}
        onMarks={actions.onMarks}
      />

      <div>
        <p className="label mb-2 text-ink-faint" id={`${id}-rotate`}>
          Rotate
        </p>
        <div className="flex gap-2" role="group" aria-labelledby={`${id}-rotate`}>
          <Button
            className="flex-1"
            onClick={() => {
              actions.onRotate(-1)
            }}
          >
            <RotateLeftIcon width={16} height={16} /> Left
          </Button>
          <Button
            className="flex-1"
            onClick={() => {
              actions.onRotate(1)
            }}
          >
            <RotateRightIcon width={16} height={16} /> Right
          </Button>
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <label htmlFor={`${id}-angle`} className="label text-ink-faint">
            Straighten
          </label>
          <output htmlFor={`${id}-angle`} className="text-sm text-ink tabular-nums">
            {`${page.angle > 0 ? '+' : ''}${page.angle.toFixed(1)}°`}
          </output>
        </div>
        <input
          id={`${id}-angle`}
          type="range"
          className="range"
          min={-ANGLE_LIMIT}
          max={ANGLE_LIMIT}
          step={0.5}
          value={page.angle}
          aria-valuetext={`${page.angle.toFixed(1)} degrees`}
          onChange={(event) => {
            actions.onTransform({ angle: Number(event.target.value) }, `angle:${page.id}`)
          }}
          onPointerUp={actions.onGestureEnd}
          onBlur={actions.onGestureEnd}
        />
        <div className="mt-2 flex gap-2">
          {/* Inactive while running, rather than disabled, so focus stays put. */}
          <Button
            size="sm"
            className="flex-1"
            inactive={straightening}
            onClick={() => {
              actions.onAutoStraighten('page')
            }}
          >
            {straightening ? 'Looking for lines…' : 'Auto-straighten'}
          </Button>
          <Button
            size="sm"
            disabled={count < 2}
            inactive={straightening}
            onClick={() => {
              actions.onAutoStraighten('all')
            }}
          >
            All pages
          </Button>
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <label htmlFor={`${id}-scale`} className="label text-ink-faint">
            Scale
          </label>
          <output htmlFor={`${id}-scale`} className="text-sm text-ink tabular-nums">
            {percent}%
          </output>
        </div>
        <input
          id={`${id}-scale`}
          type="range"
          className="range"
          min={SCALE_MIN * 100}
          max={SCALE_MAX * 100}
          step={1}
          value={percent}
          aria-valuetext={`${percent} percent`}
          onChange={(event) => {
            actions.onTransform({ scale: Number(event.target.value) / 100 }, `scale:${page.id}`)
          }}
          onPointerUp={actions.onGestureEnd}
          onBlur={actions.onGestureEnd}
        />
        <div className="mt-3">
          <Segmented
            legend="Placement"
            value={page.fit}
            options={FITS}
            onChange={(fit) => {
              actions.onTransform({ fit })
            }}
          />
        </div>
      </div>

      <div>
        <Segmented
          legend="Filter"
          value={vector ? 'original' : page.filter}
          options={FILTERS}
          disabled={vector}
          describedBy={`${id}-filter-note`}
          onChange={(filter) => {
            actions.onTransform({ filter })
          }}
        />
        <p id={`${id}-filter-note`} className="mt-2 text-xs leading-relaxed text-ink-muted">
          {vector
            ? 'PDF pages keep their original vector content.'
            : page.filter === 'original'
              ? 'Greyscale, Enhance and B&W clean up photographed paper.'
              : 'This page’s image is re-encoded for the filter (greyscale and Enhance as JPEG, B&W as lossless PNG).'}
          {cropsHidden &&
            ' Part of the image is off the page, so the PDF keeps only the part that shows (re-encoded once, to leave the rest out of the file).'}
        </p>
      </div>

      <SectionField
        value={page.section ?? ''}
        onChange={actions.onSection}
        onDone={actions.onGestureEnd}
      />

      <dl className="divide-y divide-rule-soft border-y border-rule">
        {vector ? (
          <Stat term="Source">
            PDF page {(asset.pdfPage ?? 0) + 1} · {formatLength(asset.width, settings.unit)} ×{' '}
            {formatLength(asset.height, settings.unit)}
          </Stat>
        ) : (
          <Stat term="Image">
            {asset.width} × {asset.height} px · {asset.format.toUpperCase()}
          </Stat>
        )}
        <Stat term="Page">
          {formatLength(layout.page.width, settings.unit)} ×{' '}
          {formatLength(layout.page.height, settings.unit)}
        </Stat>
        <Stat term="Prints at">
          {vector ? (
            'Vector, any size'
          ) : (
            <span className={lowRes ? 'text-accent' : undefined}>
              {Math.round(layout.dpi)} dpi
              {lowRes && <span className="ml-1 text-xs">· may look soft</span>}
            </span>
          )}
        </Stat>
        <Stat term={vector ? 'Source file' : 'Stored'}>{formatBytes(asset.byteLength)}</Stat>
      </dl>

      {/* The page's actions: order and copy-to-all, then a row of equal tiles
          (#50), with Remove marked as the one that takes something away. */}
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <div className="flex" role="group" aria-label="Reorder">
            <IconButton
              ref={earlier}
              variant="secondary"
              label="Move page earlier"
              disabled={index === 0}
              onClick={() => {
                move(-1)
              }}
            >
              <ArrowLeftIcon width={16} height={16} />
            </IconButton>
            <IconButton
              variant="secondary"
              className="-ml-px"
              ref={later}
              label="Move page later"
              disabled={index === count - 1}
              onClick={() => {
                move(1)
              }}
            >
              <ArrowRightIcon width={16} height={16} />
            </IconButton>
          </div>
          <Button className="flex-1" disabled={count < 2} onClick={actions.onApplyToAll}>
            Apply to all pages
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button size="tile" onClick={actions.onDuplicate}>
            <CopyIcon width={16} height={16} /> Duplicate
          </Button>
          <Button size="tile" inactive={!changed} onClick={actions.onReset}>
            <ResetIcon width={16} height={16} /> Reset
          </Button>
          <Button size="tile" variant="danger" onClick={actions.onRemove}>
            <TrashIcon width={16} height={16} /> Remove
          </Button>
        </div>
      </div>
    </section>
  )
}
