import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button, IconButton } from './controls'
import { HEADER_ROW, HEADER_STICKY, WORDMARK, WORDMARK_LINK } from './brand'
import { cx } from './cx'
import { CameraIcon, CloseIcon, HeartIcon, MoonIcon, PlusIcon, ScanIcon, SunIcon } from './Icons'
import {
  APP_URL,
  CHECK_URL,
  COUNTED_URL,
  DOCS_URL,
  FOOTER,
  PRIVACY_URL,
  SOURCE_URL,
  SPONSORS_URL,
  SUPPORT_URL,
  TOOLS_URL,
} from './links'
import { savedWhen } from './format'
import { SentBadge } from './SentReport'
import { PROOF } from './proof'
import type { Task } from './tasks'
import { useTheme } from './theme'

/** The landing view's theme switch; in the workspace it lives in More. */
const ThemeToggle = () => {
  const { theme, next, toggle } = useTheme()
  return (
    <IconButton label={`Use ${next} theme`} onClick={toggle}>
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </IconButton>
  )
}

/**
 * The theme switch as static HTML carries it: the prerendered home page
 * (#180) and the docs, task and 404 pages. The build can't know the theme,
 * so both icons are there and theme.js's data-theme shows one (index.css);
 * theme.js also switches it on a tap (`data-theme-toggle`) until, on the
 * home page, the app replaces it.
 */
const StaticThemeToggle = () => (
  <IconButton label="Switch between light and dark" data-theme-toggle="">
    <span className="theme-when-light">
      <MoonIcon />
    </span>
    <span className="theme-when-dark">
      <SunIcon />
    </span>
  </IconButton>
)

const NAV_LINK =
  'inline-flex items-center rounded-full px-3 py-1.5 text-sm text-ink-muted hover:bg-ink/[0.06] hover:text-ink pointer-coarse:min-h-11 max-[359px]:px-2'

const TrustNote = ({ className }: { className?: string }) => (
  <p className={cx('label items-center gap-2 text-ink-faint', className)}>
    <span
      className="inline-block size-1.5 rounded-full bg-accent shadow-[0_0_8px_var(--c-accent)]"
      aria-hidden="true"
    />
    Files stay on this device
  </p>
)

const PROOF_LINK =
  'inline-flex min-h-11 items-center underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink'

/** The privacy proof (#198): the four facts in `proof.ts`, and how to check them. */
export const ProofStrip = ({ className }: { className?: string }) => (
  <div className={cx('flex w-full max-w-md flex-col gap-1', className)}>
    <dl
      aria-label="Privacy at a glance"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-[1.125rem] border border-rule bg-rule sm:grid-cols-4"
    >
      {PROOF.map(({ term, value }) => (
        <div key={term} className="flex flex-col gap-1 bg-paper px-4 py-3">
          <dt className="label text-ink-faint">{term}</dt>
          <dd className="text-base font-semibold tracking-tight text-ink">{value}</dd>
        </div>
      ))}
    </dl>
    <p className="flex flex-wrap items-center gap-x-4 text-sm text-ink-muted">
      <a className={PROOF_LINK} href={CHECK_URL}>
        Check it yourself
      </a>
      <a className={PROOF_LINK} href={PRIVACY_URL}>
        Privacy notice
      </a>
      <a className={PROOF_LINK} href={COUNTED_URL}>
        What we count
      </a>
      <a className={PROOF_LINK} href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
        Source code<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  </div>
)

/**
 * Tells the page how much of the top of the window the header covers once
 * it's pinned, so focus and in-page jumps scroll clear of it (WCAG 2.4.11;
 * index.css reads --header-room). A negative `top`, if one is ever set, is
 * taken off.
 */
const useHeaderRoom = (box: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const el = box.current
    if (!el) return
    const root = document.documentElement
    const measure = () => {
      const top = parseFloat(getComputedStyle(el).top) || 0
      const room = Math.max(0, Math.ceil(el.getBoundingClientRect().height + top))
      root.style.setProperty('--header-room', `${room + 8}px`)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      root.style.removeProperty('--header-room')
    }
  }, [box])
}

/**
 * The header over the table, no bar of its own on a wide screen. In the
 * workspace: the wordmark, a link back to the landing view (`onHome`
 * decides how to leave), the toolbar (`children`) as a floating pill in
 * the middle, and the privacy note; on the landing view, the note and
 * links. It never scrolls away: on a wide screen the panes below scroll
 * instead (see App); narrower, the window scrolls under it. On a phone it
 * stays one row in the workspace too: the name, then setup, undo, redo and
 * More, with adding and export in the dock along the bottom (DocumentBar).
 */
export const Header = ({
  children,
  onHome,
  onShowSent,
  inert = false,
  prerendered = false,
}: {
  children?: ReactNode
  onHome?: () => void
  /** In the workspace: the badge saying what the page has sent opens the report (#201). */
  onShowSent?: () => void
  /** In index.html before the app runs (LandingShell). */
  prerendered?: boolean
  /** Behind a sheet (the phone's inspector, App): out of reach until it closes. */
  inert?: boolean
}) => {
  const box = useRef<HTMLElement>(null)
  useHeaderRoom(box)
  return (
    <header
      ref={box}
      inert={inert}
      className={cx(
        HEADER_STICKY,
        'shrink-0 max-lg:shadow-[0_1px_0_var(--c-rule)] lg:bg-transparent',
      )}
    >
      {children !== undefined ? (
        <div
          className={cx(
            HEADER_ROW,
            'mx-auto flex max-w-[1600px] flex-wrap sm:grid sm:grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(0,1fr)]',
          )}
        >
          <a
            href={APP_URL}
            aria-label="Collated home"
            data-wordmark
            className={cx(
              WORDMARK,
              'justify-self-start rounded-sm max-sm:flex max-sm:h-11 max-sm:items-center',
            )}
            onClick={(event) => {
              // A new tab or window goes there as any link would.
              if (!onHome || event.button !== 0) return
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              onHome()
            }}
          >
            Collated
          </a>
          {children}
          {onShowSent ? (
            <div className="hidden justify-self-end xl:flex">
              <SentBadge onShow={onShowSent} />
            </div>
          ) : (
            <TrustNote className="hidden justify-self-end xl:flex" />
          )}
        </div>
      ) : (
        <SiteRow static={prerendered} />
      )}
    </header>
  )
}

/**
 * The landing view's header row, the one header of every page outside the
 * workspace: the wordmark, the privacy note, Tools, Docs, Source and the
 * theme switch. The docs, task and 404 pages render it to static HTML (docs-site.ts,
 * `siteHeader`), where the wordmark links home;
 * verify checks they all match the home page.
 */
export const SiteRow = ({
  static: isStatic = false,
  home = true,
  docs = false,
  tools = false,
}: {
  /** Static HTML, no React behind it: the theme switch is theme.js's. */
  static?: boolean
  /** On the home page itself, the wordmark is the page's name, not a link. */
  home?: boolean
  /** On the guide's first page (DOCS_URL), Docs is the current page. */
  docs?: boolean
  /** On the All tools page (TOOLS_URL, #203), Tools is the current page. */
  tools?: boolean
}) => (
  <div className={cx(HEADER_ROW, 'mx-auto flex max-w-6xl flex-wrap')}>
    {home ? (
      <span className={WORDMARK_LINK}>Collated</span>
    ) : (
      <a href={APP_URL} aria-label="Collated home" className={cx(WORDMARK_LINK, 'rounded-sm')}>
        Collated
      </a>
    )}
    <TrustNote className="ml-auto hidden md:flex" />
    <nav
      aria-label="About Collated"
      className="ml-auto flex items-center gap-1 max-[359px]:gap-0 md:ml-4"
    >
      <a className={NAV_LINK} href={TOOLS_URL} aria-current={tools ? 'page' : undefined}>
        Tools
      </a>
      <a className={NAV_LINK} href={DOCS_URL} aria-current={docs ? 'page' : undefined}>
        Docs
      </a>
      <a className={NAV_LINK} href={SOURCE_URL} rel="noopener noreferrer" target="_blank">
        Source<span className="sr-only"> code (opens in a new tab)</span>
      </a>
      {isStatic ? <StaticThemeToggle /> : <ThemeToggle />}
    </nav>
  </div>
)

/**
 * Asked before the wordmark leaves a document that won't all be there on
 * the landing view: not kept on this device, or something still under way.
 * Stay comes first, so Enter or a stray tap keeps the work.
 */
export const LeaveConfirm = ({
  dialog,
  why,
  onLeave,
}: {
  dialog: RefObject<HTMLDialogElement | null>
  why: string
  onLeave: () => void
}) => {
  const id = useId()
  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          Leave this document?
        </h2>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          {why}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => {
              dialog.current?.close()
            }}
          >
            Stay
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              dialog.current?.close()
              onLeave()
            }}
          >
            Leave
          </Button>
        </div>
      </div>
    </dialog>
  )
}

/** A page lying on the table, drawn in CSS: lines of text and a margin. */
const Sheet = ({ className, lines = 11 }: { className: string; lines?: number }) => (
  <div className={cx('sheet absolute flex flex-col gap-[6%] overflow-hidden p-[11%]', className)}>
    {Array.from({ length: lines }, (_, i) => (
      <span
        key={i}
        className="h-[3%] min-h-1 rounded-full bg-[#2a2c31]/55"
        style={{ width: `${[92, 100, 86, 97, 74, 100, 90, 95, 62, 100, 88, 79, 96, 54][i % 14]}%` }}
      />
    ))}
  </div>
)

export interface RestoreOfferProps {
  pages: number
  savedAt: number
  /** Restoring is under way (reading the bytes back). */
  busy: boolean
  onRestore: () => void
  onDiscard: () => void
}

/**
 * The document kept on this device from last time (#74), offered before
 * anything else on the landing view. A region, so it can be found by
 * landmark; Restore comes first, as the likely choice.
 */
export const RestoreOffer = ({ pages, savedAt, busy, onRestore, onDiscard }: RestoreOfferProps) => (
  <section
    aria-labelledby="restore-title"
    className="flex flex-col gap-4 rounded-[1.125rem] bg-paper p-5 shadow-panel sm:flex-row sm:items-center sm:justify-between sm:p-6"
  >
    <div className="flex flex-col gap-1">
      <h2 id="restore-title" className="text-lg font-semibold tracking-tight text-ink">
        Restore your last document?
      </h2>
      <p className="text-sm text-ink-muted">
        {pages} {pages === 1 ? 'page' : 'pages'}, saved on this device {savedWhen(savedAt)}. Undo
        history comes back too; the password doesn’t.
      </p>
    </div>
    <div className="flex shrink-0 gap-2">
      <Button variant="primary" onClick={onRestore} inactive={busy} data-restore>
        {busy ? 'Restoring…' : 'Restore'}
      </Button>
      <Button onClick={onDiscard} inactive={busy}>
        Discard
      </Button>
    </div>
  </section>
)

/** Guide pages the landing view's advanced features point to. */
const GUIDE = {
  adding: { href: `${DOCS_URL}adding-pages/`, label: 'Adding pages' },
  arranging: { href: `${DOCS_URL}arranging-pages/`, label: 'Arranging pages' },
  signing: { href: `${DOCS_URL}signing/`, label: 'Filling in and signing' },
  exporting: { href: `${DOCS_URL}exporting/`, label: 'Exporting' },
} as const

/**
 * The landing view's second act: what Collated does past add, arrange and
 * export, which people otherwise only find in the panels. Keep each line
 * true to the app (and to the guide page it links).
 */
const ADVANCED: readonly { title: string; body: string; guide: keyof typeof GUIDE }[] = [
  {
    title: 'Scan with your phone',
    body: 'The camera outlines each page live and takes it once it’s steady, already cropped. Fronts and backs interleave in one step.',
    guide: 'adding',
  },
  {
    title: 'Tidy up a pile',
    body: 'Crop every photo to its paper, turn upside-down pages the right way up, and find the blank backs, all at once.',
    guide: 'arranging',
  },
  {
    title: 'Fill in and sign',
    body: 'Draw, type or photograph your signature, and add text, dates, ticks and crosses to forms that have no fields.',
    guide: 'signing',
  },
  {
    title: 'Black out for real',
    body: 'Boxes over account and ID numbers remove what’s under them, not just cover it, searchable text included.',
    guide: 'arranging',
  },
  {
    title: 'Make it searchable',
    body: 'Text recognition in 23 languages, on this device, so the PDF can be searched and copied from.',
    guide: 'exporting',
  },
  {
    title: 'Shrink to fit',
    body: 'Small quality and a size limit bring heavy scans and PDFs down until they fit an upload form.',
    guide: 'exporting',
  },
  {
    title: 'Print it your way',
    body: 'A booklet that folds in order, a poster across several sheets, 2 or 4 pages per sheet, or an ID card at real size.',
    guide: 'exporting',
  },
  {
    title: 'Ready to send or keep',
    body: 'Watermarks, an AES-256 password, bookmarks, splitting into several files, and PDF/A for archiving.',
    guide: 'exporting',
  },
]

const Advanced = () => (
  <section aria-labelledby="advanced-heading" className="flex flex-col gap-6">
    <div className="flex flex-col gap-2">
      <p className="label text-accent">Beyond one PDF</p>
      <h2
        id="advanced-heading"
        className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
      >
        The tools you’d usually pay for
      </h2>
      <p className="max-w-xl text-ink-muted">
        All free, all in your browser, and none of it needs an account.
      </p>
    </div>
    {/* On phones a row to swipe along, the next card peeking in from the
      edge, edge to edge past the page gutter; a grid from sm up. The padding
      keeps the cards' shadows from being clipped by the scroller. */}
    <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto overscroll-x-contain px-4 pt-2 pb-6 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:overflow-visible sm:p-0 lg:grid-cols-4">
      {ADVANCED.map((feature) => {
        const guide = GUIDE[feature.guide]
        return (
          <li
            key={feature.title}
            className="relative flex w-[82%] shrink-0 snap-start flex-col rounded-[1.125rem] bg-paper p-6 shadow-panel sm:w-auto"
          >
            <h3 className="text-base font-semibold tracking-tight text-ink">{feature.title}</h3>
            <p className="mt-1.5 grow text-sm leading-relaxed text-ink-muted">{feature.body}</p>
            <a
              className="mt-4 inline-block py-1 text-sm text-accent hover:underline"
              href={guide.href}
            >
              {guide.label}
              <span className="sr-only"> in the guide</span>
            </a>
          </li>
        )
      })}
    </ul>
  </section>
)

/**
 * The landing view's ways in on a phone, in a dock along the bottom like
 * the workspace's (DocumentBar): take a photo, scan, choose files (the
 * main action, unless the task is scanning), and the Support heart, which
 * stands in for tipjar's floating button there (index.css hides that).
 */
const LandingDock = ({
  choose,
  onChoose,
  onTakePhoto,
  onScan,
  scanFirst,
}: {
  choose: string
  onChoose: () => void
  onTakePhoto?: () => void
  onScan?: () => void
  scanFirst: boolean
}) => (
  <div
    role="group"
    aria-label="Add pages"
    className="dock fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-30 flex items-center gap-1 rounded-full bg-paper p-1.5 text-left shadow-panel"
  >
    {/* Each name starts with or holds its visible word (WCAG 2.5.3). */}
    {onTakePhoto && (
      <Button size="dock" variant="quiet" onClick={onTakePhoto} aria-label="Take photo">
        <CameraIcon />
        Photo
      </Button>
    )}
    {onScan && !scanFirst && (
      <Button size="dock" variant="quiet" onClick={onScan} aria-label="Scan pages">
        <ScanIcon />
        Scan
      </Button>
    )}
    {scanFirst && (
      // The name holds its visible word ("Choose photos"), and focus with
      // nowhere to go comes here, as in the wider layout.
      <Button
        size="dock"
        variant="quiet"
        onClick={onChoose}
        aria-label={choose}
        data-focus-fallback
      >
        <PlusIcon />
        Choose
      </Button>
    )}
    {/* Where focus goes when the last page is removed. A task's longer
        words ("Choose a PDF to compress") take two lines rather than more room. */}
    <span className="flex min-w-0 flex-1 justify-end">
      <Button
        variant="primary"
        size="dock-primary"
        className="max-w-full"
        onClick={scanFirst ? onScan : onChoose}
        {...(!scanFirst && { 'data-focus-fallback': true })}
      >
        {scanFirst ? <ScanIcon width={18} height={18} /> : <PlusIcon width={18} height={18} />}
        <span className="min-w-0 text-left leading-tight whitespace-normal">
          {scanFirst ? 'Scan pages' : choose}
        </span>
      </Button>
    </span>
    <a
      href={SUPPORT_URL}
      target="_blank"
      rel="noopener noreferrer"
      title="Support Collated"
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full text-accent hover:bg-ink/5"
    >
      <HeartIcon />
      <span className="sr-only">Support Collated (opens in a new tab)</span>
    </a>
  </div>
)

export const EmptyState = ({
  task = null,
  onChoose,
  onTakePhoto,
  onScan,
  restore,
  dock = false,
}: {
  /** The task page this visit came from (#120): its words on the drop target. */
  task?: Pick<Task, 'heading' | 'action' | 'drop' | 'ready'> | null
  onChoose: () => void
  /** Opens the camera; only on touch devices (#72). */
  onTakePhoto?: () => void
  /** Opens the scan camera; touch devices that allow the camera (#118). */
  onScan?: () => void
  restore?: RestoreOfferProps | null
  /**
   * On a phone the ways in sit in a dock along the bottom, under the thumb.
   * `'both'` is the prerendered page (#180), which can't know the width yet:
   * CSS shows the dock below `sm` and the buttons from `sm` up.
   */
  dock?: boolean | 'both'
}) => {
  const scanFirst = task?.ready === 'scan' && onScan !== undefined
  const choose = task ? (task.ready === 'scan' ? 'Choose photos' : task.action) : 'Choose files'
  const dockEl = (
    <LandingDock
      choose={choose}
      onChoose={onChoose}
      {...(onTakePhoto && { onTakePhoto })}
      {...(onScan && { onScan })}
      scanFirst={scanFirst}
    />
  )
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 pt-10 pb-20 sm:px-6 sm:pt-16">
      {restore && <RestoreOffer {...restore} />}
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
        <div className="flex flex-col gap-6">
          <h1 className="text-display font-semibold text-ink">
            Many pages in.
            <br />
            <span className="text-ink-faint">One PDF out.</span>
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-ink-muted">
            Lay scans, phone photos and PDFs out on the table, put them in order, and take one tidy
            PDF away. It all happens in your browser.
          </p>
          <ProofStrip />
        </div>

        {/* The drop target: an empty patch of the light table. */}
        <div className="relative flex flex-col items-center gap-5 overflow-hidden rounded-[1.75rem] border border-dashed border-control/70 bg-[radial-gradient(ellipse_at_50%_35%,var(--c-glow),transparent_70%)] px-6 pt-10 pb-12 text-center sm:pt-12">
          <div className="relative h-44 w-64 sm:h-52 sm:w-72" aria-hidden="true">
            <Sheet className="top-4 left-3 aspect-[17/22] h-[82%] -rotate-[9deg]" />
            <Sheet className="top-6 right-2 aspect-[17/22] h-[82%] rotate-[8deg]" lines={8} />
            <Sheet className="top-0 left-1/2 aspect-[17/22] h-[92%] -translate-x-1/2" />
          </div>
          {task && <p className="label text-accent">{task.heading}</p>}
          <p className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {task?.drop ?? 'Drop scans, photos or PDFs here'}
          </p>
          {/* Where focus goes when the last page is removed. Scan to PDF puts
            Scan pages first, where it can open. */}
          {dock === true && dockEl}
          {/* The prerendered page: display: none holds the fixed dock too. */}
          {dock === 'both' && <div className="contents sm:hidden">{dockEl}</div>}
          {dock !== true && (
            <div
              className={cx(
                'flex flex-wrap justify-center gap-3',
                dock === 'both' && 'max-sm:hidden',
              )}
            >
              {scanFirst && (
                <Button variant="primary" size="lg" onClick={onScan}>
                  <ScanIcon />
                  Scan pages
                </Button>
              )}
              <Button
                variant={scanFirst ? 'secondary' : 'primary'}
                size="lg"
                onClick={onChoose}
                data-focus-fallback
              >
                {choose}
              </Button>
              {onTakePhoto && (
                <Button size="lg" onClick={onTakePhoto}>
                  <CameraIcon />
                  Take photo
                </Button>
              )}
              {onScan && !scanFirst && (
                <Button size="lg" onClick={onScan}>
                  <ScanIcon />
                  Scan pages
                </Button>
              )}
            </div>
          )}
          {task?.ready === 'scan' && !onScan && (
            <p className="max-w-sm text-sm text-ink-muted">
              Scanning needs a phone or tablet with a camera: open this page there, or choose photos
              you’ve already taken.
            </p>
          )}
          {dock !== true && (
            <p className={cx('text-sm text-ink-muted', dock === 'both' && 'max-sm:hidden')}>
              or paste them from the clipboard
            </p>
          )}
          <p className="label text-ink-faint">PDF · JPEG · PNG · HEIC · TIFF · WebP · AVIF · GIF</p>
        </div>
      </div>

      <ol className="grid gap-4 sm:grid-cols-3">
        {[
          [
            'Add',
            'Drop in every page at once, images or whole PDFs. Phone photos come in the right way up.',
          ],
          [
            'Arrange',
            'Drag to reorder. Rotate, straighten and scale each page; pick the paper size.',
          ],
          [
            'Export',
            'One PDF, built in your browser. Scanned JPEGs go in as they are, not recompressed.',
          ],
        ].map(([title, body], i) => (
          <li key={title} className="rounded-[1.125rem] bg-paper p-6 shadow-panel">
            <p className="label text-accent">{String(i + 1).padStart(2, '0')}</p>
            <h2 className="mt-3 text-lg font-semibold tracking-tight text-ink">{title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
          </li>
        ))}
      </ol>
      <Advanced />
      <p className="text-sm text-ink-muted">
        Nothing is uploaded: there is no server, no account and no cookies, only daily totals of
        visits and a few things done here, such as saving a PDF, with nothing about you. Open source
        under the MIT licence, made by Matt Black.
      </p>
    </div>
  )
}

const noop = () => undefined

/**
 * The landing view as index.html carries it before any script runs (#180),
 * so search engines, link previews and slow phones see the real page, its
 * heading and its links, not an empty root. Rendered to static HTML at build
 * time (docs-site.ts) and replaced by App as soon as it mounts, so it must
 * match App's landing tree; App.test.tsx checks they say the same.
 */
export const LandingShell = () => (
  <div className="relative flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2"
    >
      Skip to content
    </a>
    <Header prerendered />
    <main id="main" className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-pane lg:overflow-y-auto">
        <EmptyState dock="both" onChoose={noop} />
        <Footer />
      </div>
    </main>
  </div>
)

/** Landing-view footer; the docs pages render the same columns (docs-site.ts). */
export const Footer = () => (
  <footer className="border-t border-rule">
    <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-4">
      {FOOTER.map((column) => (
        <div key={column.title}>
          <h2 className="label mb-3 text-ink-faint">{column.title}</h2>
          <ul className="flex flex-col gap-1">
            {column.links.map((link) => (
              <li key={link.href}>
                <a
                  className="inline-block py-1 text-sm text-ink-muted hover:text-ink"
                  href={link.href}
                  {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  {link.label}
                  {link.external && <span className="sr-only"> (opens in a new tab)</span>}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  </footer>
)

export const DropOverlay = ({ active }: { active: boolean }) =>
  active ? (
    <div
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ground/80 p-6 backdrop-blur-sm"
      aria-hidden="true"
    >
      <div className="flex size-full items-center justify-center rounded-[1.75rem] border-2 border-dashed border-accent bg-accent-dim">
        <p className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          Drop to add pages
        </p>
      </div>
    </div>
  ) : null

/**
 * Keeps room below the page for a card fixed in the bottom corner, so the
 * last row can scroll clear of it, and notes where focus came from before
 * it entered the card. Runs again whenever `key` changes.
 */
const useBottomCard = (box: RefObject<HTMLElement | null>, key: unknown) => {
  const returnTo = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const el = box.current
    const root = document.documentElement
    if (!el) return
    const reserve = () => {
      // Above the phone's dock, if there is one (index.css).
      const room = `calc(${String(Math.ceil(el.getBoundingClientRect().height) + 24)}px + var(--dock-room, 0px))`
      root.style.scrollPaddingBottom = room
      document.body.style.paddingBottom = room
      // The scrolling panes (index.css .scroll-pane) keep the same room.
      root.style.setProperty('--notice-room', room)
    }
    reserve()
    // Remember where focus came from, to give it back on dismissal.
    const onFocusIn = (event: FocusEvent) => {
      const from = event.relatedTarget
      if (from instanceof HTMLElement && !el.contains(from)) returnTo.current = from
    }
    el.addEventListener('focusin', onFocusIn)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserve)
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      el.removeEventListener('focusin', onFocusIn)
      root.style.scrollPaddingBottom = ''
      document.body.style.paddingBottom = ''
      root.style.removeProperty('--notice-room')
    }
  }, [box, key])
  return returnTo
}

export interface Notice {
  id: number
  text: string
  /**
   * A short word on something just done (a page removed, a file saved), for
   * people who don't hear the status line: it goes by itself after a while,
   * though not while the pointer or focus is on it, and isn't an alert, as
   * the status line has said it. The next brief one replaces it.
   */
  brief?: boolean
  /** One button beside the words, such as Undo. Using it dismisses the notice. */
  action?: { label: string; run: () => void }
}

/** How long a brief notice stays up when nothing is on it (WCAG 2.2.1: long enough to reach). */
export const BRIEF_MS = 10_000

/**
 * Messages that need reading (failed imports, export problems). They stay
 * until dismissed — by button, or Escape (handled by the app) — and only the
 * latest is shown, with a count of the rest, so a burst of failures doesn't
 * stack up over the page on a phone. While one is up, the page reserves room
 * below its content and scrolls focused controls clear of it (WCAG 2.4.11).
 */
export const Notices = ({
  items,
  onDismiss,
  onDismissAll,
}: {
  items: Notice[]
  onDismiss: (id: number) => void
  onDismissAll: () => void
}) => {
  const box = useRef<HTMLDivElement>(null)
  const latest = items.at(-1)
  const more = items.length - 1
  const returnTo = useBottomCard(box, latest)
  // A brief notice stays while the pointer or focus is on it (WCAG 2.2.1).
  const [pointerIn, setPointerIn] = useState(false)
  const [focusIn, setFocusIn] = useState(false)
  const shown = latest !== undefined
  useEffect(() => {
    const el = box.current
    if (!el) return
    const on = (set: (v: boolean) => void, v: boolean) => () => {
      set(v)
    }
    const enter = on(setPointerIn, true)
    const exit = on(setPointerIn, false)
    const focus = on(setFocusIn, true)
    const blur = (event: FocusEvent) => {
      const to = event.relatedTarget
      if (!(to instanceof Node && el.contains(to))) setFocusIn(false)
    }
    el.addEventListener('pointerenter', enter)
    el.addEventListener('pointerleave', exit)
    el.addEventListener('focusin', focus)
    el.addEventListener('focusout', blur)
    return () => {
      el.removeEventListener('pointerenter', enter)
      el.removeEventListener('pointerleave', exit)
      el.removeEventListener('focusin', focus)
      el.removeEventListener('focusout', blur)
      setPointerIn(false)
      setFocusIn(false)
    }
  }, [shown])
  // Kept in a ref, so the app's re-renders don't start the wait again.
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  }, [onDismiss])
  const briefId = latest?.brief ? latest.id : null
  const held = pointerIn || focusIn
  useEffect(() => {
    if (briefId === null || held) return
    const timer = setTimeout(() => {
      dismiss.current(briefId)
    }, BRIEF_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [briefId, held])

  if (!latest) return null
  // Dismissing the last message removes the box; give focus back to where it
  // came from rather than dropping it to the page.
  const leave = (then: () => void) => {
    const back = returnTo.current
    if (items.length === 1 || then === onDismissAll) {
      if (back?.isConnected) back.focus()
      else document.querySelector<HTMLElement>('[data-focus-fallback]')?.focus()
    }
    then()
  }
  return (
    <div
      ref={box}
      className={cx(
        'fixed right-4 bottom-[calc(1rem+var(--dock-room,0px))] z-40 w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border-l-4 bg-paper text-sm text-ink shadow-panel',
        latest.brief ? 'border-l-rule' : 'border-l-accent',
      )}
    >
      <div className="flex items-start gap-3 py-2 pr-2 pl-4">
        {/* Keyed so each new message is a new alert, and announced. */}
        <p key={latest.id} role={latest.brief ? undefined : 'alert'} className="flex-1 pt-2">
          {latest.text}
        </p>
        {latest.action && (
          <Button
            variant="quiet"
            onClick={() => {
              latest.action?.run()
              leave(() => {
                onDismiss(latest.id)
              })
            }}
          >
            {latest.action.label}
          </Button>
        )}
        <IconButton
          label={more > 0 ? 'Dismiss this message' : 'Dismiss'}
          onClick={() => {
            leave(() => {
              onDismiss(latest.id)
            })
          }}
        >
          <CloseIcon width={16} height={16} />
        </IconButton>
      </div>
      {more > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-rule-soft py-1 pr-2 pl-4">
          <p className="text-xs text-ink-muted">
            and {more} earlier {more === 1 ? 'message' : 'messages'}
          </p>
          <Button
            variant="quiet"
            onClick={() => {
              leave(onDismissAll)
            }}
          >
            Dismiss all
          </Button>
        </div>
      )}
    </div>
  )
}

/**
 * A quiet word after a good export: what Collated is, and where to support
 * it. Not an alert and it takes no focus; the status line has already said
 * the file was saved. App decides when it shows (see supportPromptDue).
 */
export const SupportPrompt = ({
  onDismiss,
  onNever,
  onSupport,
}: {
  /** Closed: it may come back in a month. */
  onDismiss: () => void
  /** Don't ask again. */
  onNever: () => void
  /** A support link was followed: no need to ask again either. */
  onSupport: () => void
}) => {
  const box = useRef<HTMLElement>(null)
  const returnTo = useBottomCard(box, true)
  // Closing it removes the card; give focus back rather than dropping it.
  const leave = (then: () => void) => {
    if (box.current?.contains(document.activeElement)) {
      const back = returnTo.current
      if (back?.isConnected) back.focus()
      else document.querySelector<HTMLElement>('[data-focus-fallback]')?.focus()
    }
    then()
  }
  const link =
    'font-medium text-ink underline decoration-rule underline-offset-2 hover:decoration-ink'
  return (
    <section
      ref={box}
      aria-labelledby="support-title"
      className="fixed right-4 bottom-[calc(1rem+var(--dock-room,0px))] z-40 w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-paper text-sm text-ink shadow-panel"
    >
      <div className="flex items-start gap-3 py-2 pr-2 pl-4">
        <div className="flex flex-1 flex-col gap-1 pt-2">
          <h2 id="support-title" className="font-medium">
            Thanks for using Collated
          </h2>
          <p className="text-ink-muted">
            Collated is free, with no ads and no cookies. If it saved you some time, you can support
            it on{' '}
            <a
              className={link}
              href={SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                leave(onSupport)
              }}
            >
              Ko-fi<span className="sr-only"> (opens in a new tab)</span>
            </a>{' '}
            or{' '}
            <a
              className={link}
              href={SPONSORS_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                leave(onSupport)
              }}
            >
              GitHub Sponsors<span className="sr-only"> (opens in a new tab)</span>
            </a>
            .
          </p>
        </div>
        <IconButton
          label="Close"
          onClick={() => {
            leave(onDismiss)
          }}
        >
          <CloseIcon width={16} height={16} />
        </IconButton>
      </div>
      <div className="flex justify-end border-t border-rule-soft py-1 pr-2 pl-4">
        <Button
          variant="quiet"
          onClick={() => {
            leave(onNever)
          }}
        >
          Don’t ask again
        </Button>
      </div>
    </section>
  )
}
