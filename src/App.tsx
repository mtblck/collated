import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Asset, Page, QuarterTurns, Settings, SheetKind, Slot } from './core/model'
import {
  SHEET_CAPACITY,
  isRedacted,
  isVector,
  pictureKey,
  picturesOf,
  sizeModel,
} from './core/model'
import {
  imageFilename,
  markupFilename,
  partFilename,
  pdfFilename,
  textFilename,
  wordFilename,
  WORD_TYPE,
  excelFilename,
  EXCEL_TYPE,
  timeLabel,
  zipFilename,
} from './core/filename'
import {
  IMAGE_TYPES,
  imageCompression,
  imagesWord,
  DOCUMENT_WORDS,
  isDocumentFormat,
  isImageFormat,
  type DocumentFormat,
  type ImageFormat,
} from './core/imageExport'
import { compressionFor, estimateBytes } from './core/compression'
import type { Skew } from './core/deskew'
import { skewOf } from './lib/skew'
import { looksBlank } from './lib/blank'
import { useStable } from './hooks/useStable'
import { useNotices } from './hooks/useNotices'
import { useDiscardWait } from './hooks/useDiscardWait'
import { type ExportRun, useExportRun } from './hooks/useExportRun'
import { ScanCamera } from './components/lazyEditors'
import { editorLoaders, preloadEditors, reportEditorFailuresTo } from './components/editorLoaders'
import { useBlankPages } from './hooks/useBlankPages'
import { paperInFrame, paperOf } from './lib/paper'
import { pageOrientation } from './lib/orientation'
import { describeAutoRotate, uprightTurns, type Osd } from './core/orientation'
import type { PaperGuess } from './core/paper'
import type { Quad } from './core/perspective'
import { OCR_EDGE, forgetPageWords, pageWords, type Drawing } from './lib/pageText'
import { forgetPageThumbs } from './hooks/usePageThumb'
import { useTouchDevice } from './hooks/useTouchDevice'
import { NARROW, PHONE, useMediaQuery } from './hooks/useMediaQuery'
import { IconButton } from './components/controls'
import { cx } from './components/cx'
import { CloseIcon } from './components/Icons'
import { forgetLayered, layeredImage, pictureOnlyPage } from './export/layered'
import type { OcrWord } from './core/textLayer'
import type { OcrLanguage } from './core/ocrLanguages'
import type { SplitPart } from './core/splitBuild'
import { buildOutline, sectionBefore, type OutlineItem } from './core/outline'
import { layoutSheet } from './core/geometry'
import { formatBytes } from './core/units'
import { describeChange } from './core/describeChange'
import { duplexGroups } from './core/order'
import { DocumentBar, type BarPart, type ExportState } from './components/DocumentBar'
import type { Arrange } from './components/MoreMenu'
import {
  DropOverlay,
  EmptyState,
  Footer,
  Header,
  LeaveConfirm,
  Notices,
  SupportPrompt,
} from './components/Chrome'
import { TipButton } from './components/TipButton'
import { Inspector, type InspectorActions } from './components/Inspector'
import { PageGrid } from './components/PageGrid'
import { GroupInspector, type GroupActions } from './components/GroupInspector'
import { SelectionBar } from './components/SelectionBar'
import { BlankPagesBar } from './components/BlankPagesBar'
import { PdfPasswordPrompt } from './components/PdfPasswordPrompt'
import { SaveImages } from './components/SaveImages'
import { ShareConfirm } from './components/ShareConfirm'
import { canScan } from './lib/camera'
import { taskFrom, type Task } from './components/tasks'
import { CHECK_READY, EXPORT_READY, SETTINGS_READY, TOOL_READY } from './state/taskReady'
import { APP_URL } from './components/links'
import { SheetInspector, type SheetActions } from './components/SheetInspector'
import { BlankInspector, type BlankActions } from './components/BlankInspector'
import {
  EMPTY_SELECTION,
  blockDropIndex,
  keepExisting,
  pick,
  selectAll,
  type PickMode,
  type Selection,
} from './core/selection'
import { DEFAULT_TRANSFORM } from './core/model'
import { imposition, type Imposition } from './core/impose'
import { localeDefaults } from './core/pageSizes'
import { DEFAULT_SPLIT, pagesUsed, planExport, type SplitOptions } from './core/split'
import { pdfToImages, zipImages, type ImageOptions } from './export/exportImages'
import { pdfToText } from './export/exportText'
import { pdfToWord } from './export/exportWord'
import { pdfToExcel } from './export/exportExcel'
import { NO_BATES, NO_HEADER_FOOTER } from './core/margins'
import {
  download as saveFile,
  ExportCancelled,
  exportPdf,
  markUpPdf,
  prepareExport,
  type Exported,
} from './export/exportPdf'
import { madeWith, trackAll, trackOnce, type Action } from './lib/track'
import { STALE_BUILD_MESSAGE, isStaleBuild } from './lib/staleBuild'
import { clearInbox, listenForIncoming, type Incoming } from './lib/incoming'
import { sentLog } from './lib/sentLog'
import { SentDialog } from './components/SentReport'
import { LeakCheck } from './components/LeakCheck'
import { HiddenData } from './components/HiddenData'
import { SignatureCheck } from './components/SignatureCheck'
import {
  PdfCompare,
  type ComparePictures,
  type DrawOverlay,
  type DrawPage,
  type ReadWords,
  type SaveMarkup,
} from './components/PdfCompare'
import type { SigningProps } from './components/SignWithId'
import type { DigitalId } from './core/digitalId'
import { FormFill } from './components/FormFill'
import type { Answers, FormField } from './core/formFields'
import {
  hiddenFiles,
  signatureFiles,
  useFileReport,
  useHiddenData,
  type HiddenFile,
  type InspectPdf,
} from './hooks/useHiddenData'
import { leakTargets, useLeakCheck, type CheckLeaks } from './hooks/useLeakCheck'
import { assetStore } from './import/assetStore'
import { ImportError, importFile, type ImportOptions, type Imported } from './import/importFile'
import {
  loadKeepWork,
  loadScanAuto,
  loadSettings,
  saveKeepWork,
  saveScanAuto,
  saveSettings,
  saveSupportPrompt,
  supportPromptDue,
} from './state/settingsStorage'
import { deviceWorkStore, type SavedSummary, type WorkStore } from './state/workStore'
import { useDocument } from './state/useDocument'
import type { DocState } from './core/model'

export interface AppDeps {
  importFile: (file: File, newId: () => string, options?: ImportOptions) => Promise<Imported>
  exportPdf: (
    doc: DocState,
    /** `drawing`: PDF pages being drawn first (PDF/A draws them all, #116). */
    onProgress: (done: number, total: number, attempt: number, drawing?: boolean) => void,
    options?: {
      password?: string
      text?: Record<string, OcrWord[]>
      readDrawn?: (assetId: string, jpeg: Uint8Array) => Promise<Record<string, OcrWord[]>>
      /** Several files, as one ZIP (#66); see exportPdf.ts. */
      parts?: SplitPart[]
      /** Bookmarks for a single file (#75); each part carries its own. */
      outline?: OutlineItem[]
      /** Cancel: the build stops and the export rejects with ExportCancelled. */
      signal?: AbortSignal
      print?: Imposition
    },
  ) => Promise<Exported>
  download: (blob: Blob, filename: string) => void
  /** Each page of an exported PDF as an image (#117). */
  pdfToImages: (
    pdf: Blob,
    options: ImageOptions,
    onProgress: (done: number, total: number) => void,
  ) => Promise<Blob[]>
  zipImages: (files: readonly { name: string; blob: Blob }[]) => Promise<Blob>
  /** An exported PDF's words as plain text (#214). */
  pdfToText: (pdf: Blob, onProgress: (done: number, total: number) => void) => Promise<string>
  /** A built PDF as a Word document (#221), or null with no words or pictures. */
  pdfToWord: (
    pdf: Blob,
    title: string,
    onProgress: (done: number, total: number) => void,
  ) => Promise<Blob | null>
  /** A built PDF's tables as an Excel workbook (#221), or null with no words. */
  pdfToExcel: (
    pdf: Blob,
    title: string,
    onProgress: (done: number, total: number) => void,
  ) => Promise<Blob | null>
  /** Whether the share sheet takes these files (Web Share Level 2). */
  canShare: (files: File[]) => boolean
  /** Opens the share sheet; rejects with AbortError when it's closed unshared. */
  share: (files: File[]) => Promise<void>
  newId: () => string
  estimateSkew: (asset: Asset) => Promise<Skew | null>
  /** Whether a page looks blank (#68); null if it can't tell. */
  detectBlank: (asset: Asset, picture: Slot) => Promise<boolean | null>
  /** The paper's corners in a photo, to suggest as its crop (null: no clear sheet). */
  findPaper: (asset: Asset) => Promise<Quad | null>
  /** Which way up a picture's text is, as displayed (null: too little text to tell). */
  detectOrientation: (asset: Asset, picture: Slot) => Promise<Osd | null>
  /**
   * Recognises a page's words in `language` (fractions of its content image); from
   * `drawn` instead for a PDF page exported as a drawing, or a picture-only one (#194).
   */
  recognizeText: (
    asset: Asset,
    page: Slot,
    language: OcrLanguage,
    drawn?: Drawing,
  ) => Promise<OcrWord[]>
  /**
   * A PDF page drawn as the preview shows it, if it hides a layer (else
   * null), or whatever it hides with `force`.
   */
  drawnPage: (asset: Asset, force?: boolean) => Promise<Uint8Array | null>
  /**
   * A PDF page with no text of its own (a picture of a page, #194), as a
   * function that draws it for OCR; null if it has text.
   */
  pictureOnlyPage: (asset: Asset) => Promise<(() => Promise<Uint8Array>) | null>
  /** A PDF's own form fields (#216). */
  readForm: (bytes: Uint8Array) => Promise<FormField[]>
  /**
   * The PDF with these answers in its form, and thumbnails of the pages
   * given (zero-based); rejects with what to tell the person if it can't.
   */
  fillForm: (
    bytes: Uint8Array,
    answers: Answers,
    pageIndexes: readonly number[],
  ) => Promise<{ bytes: Uint8Array; thumbs: Blob[] }>
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined
  locale: string
  /** Loads the export code ahead of time (see exportPdf.ts). */
  prepareExport: () => void
  /** The document kept on this device across a reload (#74). */
  work: WorkStore
  /** Deletes files shared or dropped that never made it in (#73, #185; ADR 0060). */
  clearInbox: () => Promise<void>
  /** Files shared to Collated or opened with it (#73); returns the unsubscribe. */
  incoming: (fn: (incoming: Incoming) => void) => () => void
  /** The time, for when the support note last showed. */
  now: () => number
  /** Goes to another page of the site, as following a link would. */
  leave: (href: string) => void
  /** Whether the scan camera (#118) can open here; the paper in one of its frames. */
  canScan: boolean
  paperInFrame: (frame: ImageBitmap) => Promise<PaperGuess | null>
  /** The task page (#120) this visit came from, `?task=`; null for the app itself. */
  task: Task | null
  /** Takes `?task=` out of the address once the task has its files, so a reload is the plain app. */
  forgetTask: () => void
}

const safeStorage = (): AppDeps['storage'] => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

const defaultDeps = (): AppDeps => ({
  importFile,
  exportPdf,
  download: saveFile,
  pdfToImages,
  zipImages,
  pdfToText,
  pdfToWord,
  pdfToExcel,
  canShare: (files) =>
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function' &&
    navigator.canShare({ files }),
  share: (files) => navigator.share({ files }),
  newId: () => crypto.randomUUID(),
  estimateSkew: skewOf,
  detectBlank: looksBlank,
  findPaper: paperOf,
  detectOrientation: pageOrientation,
  recognizeText: pageWords,
  drawnPage: (asset, force) => layeredImage(asset, force),
  pictureOnlyPage: (asset) => pictureOnlyPage(asset, OCR_EDGE),
  readForm: async (bytes) => (await import('./import/pdfForm')).readForm(bytes),
  fillForm: async (bytes, answers, pageIndexes) =>
    (await import('./import/pdfForm')).fillForm(bytes, answers, pageIndexes),
  storage: safeStorage(),
  locale: navigator.language,
  prepareExport,
  work: deviceWorkStore(),
  clearInbox: () => ('caches' in window ? clearInbox(window.caches) : Promise.resolve()),
  now: () => Date.now(),
  incoming: listenForIncoming,
  leave: (href) => {
    window.location.assign(href)
  },
  canScan: canScan(),
  paperInFrame,
  task: taskFrom(window.location.search),
  forgetTask: () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('task')
    window.history.replaceState(window.history.state, '', url)
  },
})

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Image files from a drop or paste; directories and non-files are skipped. */
const filesFrom = (list: FileList | null | undefined): File[] =>
  list ? Array.from(list).filter((file) => file.size > 0 || file.type !== '') : []

/**
 * Camera shots arrive as "image.jpg" every time on iOS (a number on Android),
 * so name each by when it was taken: "Photo 14.03.22.jpg". Same bytes, type
 * and date; the type is read from the bytes anyway.
 */
const namePhoto = (file: File): File => {
  const time = timeLabel(new Date(file.lastModified))
  const ext = /\.[a-z0-9]+$/i.exec(file.name)?.[0] ?? ''
  return new File([file], `Photo ${time}${ext}`, {
    type: file.type,
    lastModified: file.lastModified,
  })
}

/** A modal dialog (the crop editor) is open: page-level shortcuts stand down. */
const modalOpen = () => [...document.querySelectorAll('dialog')].some((d) => d.open)

/** A popover (export options) is open; it handles its own Escape. */
const popoverOpen = () =>
  [...document.querySelectorAll('[popover]')].some((el) => {
    try {
      return el.matches(':popover-open')
    } catch {
      return false // no popover support (jsdom)
    }
  })

/** PDF AES-256 uses at most 127 bytes of the password and drops the rest silently. */
export const PASSWORD_MAX_BYTES = 127

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) &&
  !(
    target instanceof HTMLInputElement &&
    ['range', 'radio', 'checkbox', 'button'].includes(target.type)
  )

export const App = ({ deps: injected }: { deps?: Partial<AppDeps> } = {}) => {
  const deps = useMemo(() => ({ ...defaultDeps(), ...injected }), [injected])
  const {
    doc,
    history,
    previous,
    next,
    act,
    undo,
    redo,
    canUndo,
    canRedo,
    endGesture,
    reset,
    restore,
  } = useDocument(() => loadSettings(deps.storage, deps.locale))
  // Not part of the document: selecting isn't an edit, and undo leaves it be.
  const [rawSelection, setSelection] = useState<Selection>(EMPTY_SELECTION)
  /** Select mode (#65): taps toggle pages, for touch. */
  const [selecting, setSelecting] = useState(false)
  const selectOnly = useCallback((id: string | null) => {
    setSelection(id ? { ids: [id], anchor: id } : EMPTY_SELECTION)
  }, [])
  const [importing, setImporting] = useState<{
    file: number
    files: number
    /** Pages read so far of a multi-page PDF. */
    pages?: { done: number; total: number }
  } | null>(null)
  const [exporting, setExporting] = useState<ExportState>({ busy: false, done: 0, total: 0 })
  const { start: startExport, cancel: cancelExport } = useExportRun()
  // In memory only: never in settings, storage or undo history.
  const [password, setPassword] = useState('')
  /**
   * A PDF being added that needs its password (#114). What's typed goes
   * straight to pdf.js and is forgotten once the file is open.
   */
  const [locked, setLocked] = useState<{
    name: string
    wrong: boolean
    /** Counts the asks, so a retry opens a fresh, empty prompt. */
    ask: number
    answer: (password: string | null) => void
  } | null>(null)
  /** Which pages to export, and into how many files (#66). Per document, so not saved. */
  const [split, setSplit] = useState<SplitOptions>(DEFAULT_SPLIT)
  /** Images (#117) or text (#214) exported on a phone, waiting for a tap to share or download them. */
  const [savedImages, setSavedImages] = useState<{
    files: File[]
    format: ImageFormat | DocumentFormat
    /** The ZIP to download instead, when there are several. */
    zip: { blob: Blob; name: string } | null
    /** Sharing failed once: offer Download, with a fresh tap (a late download may be blocked). */
    shareFailed?: boolean
    /** What saving them counts (lib/track), once they're shared or downloaded. */
    counts: readonly Action[]
  } | null>(null)
  /** Downloads exported images: the ZIP when there are several, else the one image. */
  const saveImages = useCallback(
    ({ files, zip }: { files: readonly File[]; zip: { blob: Blob; name: string } | null }) => {
      const [one] = files
      const saved = zip ?? (one ? { blob: one, name: one.name } : null)
      if (saved) deps.download(saved.blob, saved.name)
      return saved?.name ?? null
    },
    [deps],
  )
  const [lastExport, setLastExport] = useState<{
    size: string
    used: string
    fits: boolean
  } | null>(null)
  const [status, setStatus] = useState('')
  // Repeating a message (undo, undo) must still be heard: a live region only
  // speaks when its text changes, so alternate a trailing no-break space.
  const announce = useCallback((text: string) => {
    setStatus((current) => (current === text ? `${text}\u00a0` : text))
  }, [])
  /** The support note after an export; once a visit at most, and see supportPromptDue. */
  const [supportNote, setSupportNote] = useState(false)
  const supportAsked = useRef(false)
  const {
    notices,
    notify,
    flash,
    dismiss,
    drop,
    dismissAll,
    dismissLatest: hideLatest,
    problemUp,
  } = useNotices(() => {
    setSupportNote(false)
  })
  const [keepWork, setKeepWork] = useState(() => loadKeepWork(deps.storage))
  /**
   * The task page this visit came from (#120): it shapes the landing view,
   * and readies its part of the workspace once the first files are in. Then
   * it's done with, so later files and a reload are the plain app.
   */
  const [task, setTask] = useState(deps.task)
  const taskRef = useRef(task)
  /** The task has its files, or restored work took its place: the plain app from now on. */
  const forgetTask = useCallback(() => {
    if (!taskRef.current) return
    taskRef.current = null
    setTask(null)
    deps.forgetTask()
  }, [deps])
  /**
   * Sign or black out (#120, #186): the first page's button for it, brought
   * into view once it's drawn.
   */
  const toolNext = useRef<string | null>(null)
  /** A task page's report, opened once its pages are in (#209, #210, #220). */
  const reportNext = useRef<'leaks' | 'hidden' | 'signatures' | 'compare' | null>(null)
  /**
   * Last visit's document, offered until it's restored or discarded; `pending`
   * until we've looked. Nothing is saved meanwhile, so the empty document
   * this page starts with can't overwrite it.
   */
  const [offer, setOffer] = useState<SavedSummary | null | 'pending'>(() =>
    keepWork ? 'pending' : null,
  )
  const {
    discarding,
    onDiscard,
    end: endDiscardWait,
  } = useDiscardWait({
    flash,
    drop,
    announce,
    discard: useCallback(() => {
      setOffer(null)
      void deps.work.clear()
    }, [deps.work]),
  })
  const [restoring, setRestoring] = useState(false)
  /** The browser refused to store this document (quota): stop trying until Start over. */
  const tooBig = useRef(false)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const touch = useTouchDevice()
  /** A phone: the workspace's add and export controls sit in a dock along the bottom. */
  const phone = useMediaQuery(PHONE)
  /**
   * Below lg the inspector has no column of its own: it opens as a sheet over
   * the pages when one is tapped, for that page (or the selection it
   * anchors), and closes with its page.
   */
  const narrow = useMediaQuery(NARROW)
  const [sheetFor, setSheetFor] = useState<string | null>(null)
  // The inspector scrolls on its own; a newly selected page starts at its top.
  const rail = useRef<HTMLElement>(null)
  const { pages, assets, settings } = doc
  /** Read when files come in for a task (#120, #186), without remaking addFiles. */
  const settingsNow = useRef(settings)
  /** Settings a task page set, with the value each had before (#186). */
  const taskSet = useRef(new Map<string, { was: unknown; set: unknown }>())
  useEffect(() => {
    settingsNow.current = settings
  }, [settings])
  // Undo can remove selected pages; those simply drop out of the selection.
  const selection = useMemo(() => keepExisting(pages, rawSelection), [pages, rawSelection])
  const group = selection.ids.length > 1
  const plan = useMemo(
    () => planExport(pages, selection.ids, split, settings.pageNumbers.start),
    [pages, selection.ids, split, settings.pageNumbers.start],
  )
  /** The pages the export takes, each once, in document order. */
  const exportPages = useMemo(() => {
    if ('error' in plan) return []
    const used = new Set(pagesUsed(plan))
    return pages.filter((p) => used.has(p.id))
  }, [pages, plan])
  const selectedId = group ? null : (selection.ids[0] ?? null)
  const railKey = group ? 'group' : selectedId
  useLayoutEffect(() => {
    // Not while focus is in the inspector (Duplicate selects the copy, and its
    // button must stay in view; WCAG 2.4.11).
    const el = rail.current
    if (el && !el.contains(document.activeElement)) el.scrollTop = 0
  }, [railKey])
  /** Bumped by Start over, so work started before it doesn't land after it. */
  const generation = useRef(0)
  /**
   * Where focus goes after a change that may remove the focused control:
   * a page's select button (else the add/choose button). `always` moves it
   * regardless; otherwise only if focus was lost to the page. Set in the
   * same batch as the change, so the effect below sees both.
   */
  const [focusRequest, setFocusRequest] = useState<{
    pageId: string | null
    always: boolean
    n: number
  } | null>(null)
  const handledFocus = useRef(0)
  const requestFocus = useCallback((pageId: string | null, always: boolean) => {
    setFocusRequest((last) => ({ pageId, always, n: (last?.n ?? 0) + 1 }))
  }, [])

  const selectedIndex = pages.findIndex((p) => p.id === selectedId)
  // The sheet follows the selection made in it (Duplicate selects the copy),
  // and closes for good with its page (removed, even if undone), with the
  // selection, or once the inspector has its own column again.
  const sheetAnchor = selection.anchor ?? selection.ids[0] ?? null
  if (sheetFor !== null) {
    if (!narrow || sheetAnchor === null || !pages.some((p) => p.id === sheetFor)) setSheetFor(null)
    else if (!selection.ids.includes(sheetFor)) setSheetFor(sheetAnchor)
  }
  const sheet = narrow && sheetFor !== null && pages.some((p) => p.id === sheetFor)
  const sheetClose = useRef<HTMLButtonElement>(null)
  /** A control to focus when the sheet opens, in place of its Close button. */
  const sheetFocus = useRef<string | null>(null)
  /** Closes the inspector's sheet, giving focus back to the page it was for. */
  const closeSheet = useCallback(() => {
    setSheetFor(null)
    requestFocus(selection.anchor ?? sheetFor, true)
  }, [requestFocus, selection.anchor, sheetFor])
  // A tablet turned upright while someone works in the inspector's column:
  // it becomes the sheet, rather than vanishing from under their focus.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(NARROW)
    const onChange = () => {
      if (media.matches && sheetAnchor && rail.current?.contains(document.activeElement)) {
        setSheetFor(sheetAnchor)
      }
    }
    media.addEventListener('change', onChange)
    return () => {
      media.removeEventListener('change', onChange)
    }
  }, [sheetAnchor])
  useLayoutEffect(() => {
    if (!sheet) return
    const target = sheetFocus.current
      ? rail.current?.querySelector<HTMLElement>(sheetFocus.current)
      : null
    sheetFocus.current = null
    if (target) {
      target.scrollIntoView({ block: 'center' })
      target.focus({ preventScroll: true })
    } else sheetClose.current?.focus()
  }, [sheet])
  const selected = pages[selectedIndex]

  // A task page's settings (#186) are for this visit's work: what was stored
  // before is what's remembered, until the person changes the setting.
  useEffect(() => {
    const stored: Record<string, unknown> = { ...settings }
    for (const [key, { was, set }] of taskSet.current) {
      if (stored[key] === set) stored[key] = was
      else taskSet.current.delete(key)
    }
    saveSettings(deps.storage, stored as unknown as Settings)
  }, [deps.storage, settings])

  // Once there's something to export, load the export code, so a deploy while
  // working can't leave Export without it (#42).
  const hasPages = pages.length > 0
  // Restored work counts from when its pages come back (#201).
  useEffect(() => {
    if (hasPages) sentLog.start(performance.now())
  }, [hasPages])
  useEffect(() => {
    if (hasPages) deps.prepareExport()
    if (hasPages) preloadEditors()
    // The camera can open from the landing page, before there are pages.
    else if (touch && deps.canScan) void editorLoaders.camera().catch(() => undefined)
  }, [deps, hasPages, touch])

  useLayoutEffect(() => {
    const pending = focusRequest
    if (!pending || pending.n === handledFocus.current) return
    handledFocus.current = pending.n
    const active = document.activeElement
    if (!pending.always && active && active !== document.body && active.isConnected) return
    const card = pending.pageId
      ? document.querySelector<HTMLElement>(
          `[data-page-id="${CSS.escape(pending.pageId)}"] [data-page-select]`,
        )
      : null
    // Behind the page tools' sheet the pages are inert: stay in the sheet.
    if (card?.closest('[inert]')) {
      sheetClose.current?.focus()
      return
    }
    ;(card ?? document.querySelector<HTMLElement>('[data-focus-fallback]'))?.focus()
  }, [focusRequest])

  useEffect(() => reportEditorFailuresTo(notify), [notify])

  // Is there a document from last time to offer?
  useEffect(() => {
    if (!keepWork) return
    let live = true
    void deps.work.peek().then((saved) => {
      if (live) setOffer((current) => (current === 'pending' ? saved : current))
    })
    return () => {
      live = false
    }
    // Turning the setting on later finds `offer` already settled: it saves instead.
  }, [deps.work, keepWork])

  // Keep the document on this device as it changes: shortly after each
  // change, and straight away when the tab is hidden (a phone switching apps
  // may never bring it back).
  const saving = offer === null && keepWork
  /** The page selected when saved, selected again on restore (one page is enough). */
  const keptSelection = selection.anchor ?? selection.ids[0] ?? null
  useEffect(() => {
    if (!saving || tooBig.current) return
    let pending = true
    const save = () => {
      if (!pending) return
      pending = false
      void deps.work.save(history, keptSelection).then((result) => {
        if (result !== 'too-big' || tooBig.current) return
        tooBig.current = true
        notify(
          'This document is too large for this browser to keep on this device, so it won’t come back after a reload. Export it before you close the tab.',
        )
      })
    }
    const timer = setTimeout(save, 400)
    const onHide = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', save)
    }
  }, [deps.work, history, keptSelection, notify, saving])

  const addFiles = useCallback(
    /**
     * `corners[i]` crops file i's page as it comes in, and `batch` puts the
     * pages in a pile of earlier ones for Interleave (the scan camera, #118).
     */
    async (
      files: File[],
      { corners, batch: pile }: { corners?: readonly (Quad | null)[]; batch?: string } = {},
    ) => {
      if (files.length === 0) return
      // What the page sends is counted from here (#201): decoders fetched
      // for these files included.
      sentLog.start(performance.now())
      // Adding files instead of restoring starts a new document; it replaces
      // the saved one once it's saved. Also before we've looked: a late answer
      // then finds the offer settled and is dropped. A discard waiting behind
      // its Undo ends here too: the new document replaces the saved one.
      setOffer(null)
      endDiscardWait()
      setImporting({ file: 1, files: files.length })
      setStatus(`Reading ${plural(files.length, 'file')}…`)
      const added: Asset[] = []
      const cropped: Record<string, Quad> = {}
      const failed: string[] = []
      const started = generation.current
      // One at a time: decoding several 12-megapixel photos at once can
      // exhaust memory on a phone.
      for (const [i, file] of files.entries()) {
        try {
          setImporting({ file: i + 1, files: files.length })
          let asks = 0
          const imported = await deps.importFile(file, deps.newId, {
            onPage: (done, total) => {
              setImporting({ file: i + 1, files: files.length, pages: { done, total } })
            },
            askPassword: (wrong) =>
              new Promise((resolve) => {
                setLocked({
                  name: file.name || 'this PDF',
                  wrong,
                  ask: ++asks,
                  answer: (given) => {
                    setLocked(null)
                    resolve(given)
                  },
                })
              }),
          })
          if (generation.current !== started) break
          for (const { id, bytes } of imported.files) assetStore.putBytes(id, bytes)
          added.push(...imported.assets)
          const crop = corners?.[i]
          const only = imported.assets.length === 1 ? imported.assets[0] : undefined
          if (crop && only) cropped[only.id] = crop
        } catch (error) {
          // Expected failures (unsupported file, password) are ImportErrors
          // with a message for the person; anything else is a bug, so keep
          // its details in the console for reports.
          if (!(error instanceof ImportError)) console.error(error)
          const reason =
            error instanceof ImportError
              ? error.message
              : isStaleBuild(error)
                ? STALE_BUILD_MESSAGE
                : 'It could not be read as an image or PDF.'
          failed.push(`${file.name || 'A file'}: ${reason}`)
        }
      }
      setImporting(null)
      if (generation.current !== started) return
      let ready: Task['ready']
      /** The form task's PDF has no fields (#216): said instead of its button. */
      let noForm = false
      if (added.length > 0) {
        trackOnce('files_added')
        const pageIds = added.map(() => deps.newId())
        // Images added together are one pile for Interleave (a PDF is its
        // own); the first one's id names the batch.
        const batch = pile ?? added.find((a) => a.format !== 'pdf')?.id
        // A multi-page TIFF is its own pile, like a PDF.
        const tagged = added.map((a) =>
          a.format === 'pdf' || !batch ? a : { ...a, source: a.fileId ?? batch },
        )
        // The task page's part, once (#120). Small goes first, so undoing
        // the add doesn't leave it half undone.
        ready = taskRef.current?.ready
        forgetTask()
        const patch = ready && SETTINGS_READY[ready]
        if (
          patch &&
          Object.entries(patch.patch).some(
            ([k, v]) => settingsNow.current[k as keyof Settings] !== v,
          )
        ) {
          for (const [key, set] of Object.entries(patch.patch)) {
            taskSet.current.set(key, {
              was: taskSet.current.get(key)?.was ?? settingsNow.current[key as keyof Settings],
              set,
            })
          }
          act({ type: 'setSettings', patch: patch.patch })
          notify(patch.note)
        }
        const exportPatch = ready && EXPORT_READY[ready]
        if (exportPatch) {
          setSplit((was) => exportPatch.patch(was))
          notify(exportPatch.note)
        }
        act({ type: 'addPages', assets: tagged, pageIds, corners: cropped })
        // The form task (#216) starts on the first page with a form.
        const formAt = ready === 'form' ? tagged.findIndex((a) => a.form) : -1
        noForm = ready === 'form' && formAt < 0
        const lead = pageIds[Math.max(0, formAt)]
        setSelection((current) => {
          const first = formAt >= 0 ? lead : pageIds[0]
          return (current.ids.length > 0 && formAt < 0) || !first
            ? current
            : { ids: [first], anchor: first }
        })
        reportNext.current = (ready && CHECK_READY[ready]?.report) ?? null
        const tool = ready && !noForm ? TOOL_READY[ready] : undefined
        if (tool) {
          toolNext.current = tool.button
          // Read now: the import may have taken a while (a turned tablet).
          if (
            lead &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia(NARROW).matches
          ) {
            sheetFocus.current = tool.button
            setSheetFor(lead)
          }
        }
      }
      for (const message of failed) notify(message)
      setStatus(
        [
          added.length > 0 && `Added ${plural(added.length, 'page')}.`,
          noForm
            ? 'These pages have no form fields. Choose Sign this page to type on them instead.'
            : ready && TOOL_READY[ready]?.status,
          ready && CHECK_READY[ready]?.status,
          failed.length > 0 && `${plural(failed.length, 'file')} could not be added.`,
        ]
          .filter(Boolean)
          .join(' '),
      )
    },
    [act, deps, endDiscardWait, forgetTask, notify],
  )

  // Drop anywhere, paste anywhere, and keyboard undo/redo.
  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth += 1
      setDragging(true)
    }
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      // Not into a dialog (Start over's confirmation, the crop editor).
      if (modalOpen()) return
      void addFiles(filesFrom(event.dataTransfer?.files))
    }
    const onPaste = (event: ClipboardEvent) => {
      const files = filesFrom(event.clipboardData?.files)
      if (files.length === 0 || modalOpen()) return
      event.preventDefault()
      void addFiles(files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
    }
  }, [addFiles])

  /** The page index focus should return to after `to` replaces the document. */
  const keepFocusThrough = useCallback(
    (to: DocState | undefined) => {
      if (!to) return
      const from = document.activeElement?.closest('[data-page-id]')?.getAttribute('data-page-id')
      const index = pages.findIndex((p) => p.id === (from ?? selection.anchor))
      const target = to.pages[Math.min(Math.max(index, 0), to.pages.length - 1)]
      requestFocus(target?.id ?? null, false)
      // If every selected page is going away, select the one taking its place.
      if (selection.ids.length > 0 && keepExisting(to.pages, selection).ids.length === 0) {
        selectOnly(target?.id ?? null)
      }
    },
    [pages, requestFocus, selectOnly, selection],
  )

  const onUndo = useCallback(() => {
    if (!previous) return
    const what = describeChange(previous, doc)
    keepFocusThrough(previous)
    undo()
    announce(what ? `Undone: ${what}.` : 'Undone.')
  }, [announce, doc, keepFocusThrough, previous, undo])
  /**
   * The brief notice whose Undo undoes the change just made, and the document
   * that change made. Any later change takes the notice down, so its Undo
   * never undoes something else.
   */
  const undoable = useRef<{ id: number; doc: typeof doc | null } | null>(null)
  const undoLatest = useStable(onUndo)
  const flashUndo = useStable((text: string) => {
    const id = flash(text, {
      label: 'Undo',
      run: () => {
        if (undoable.current?.id === id) undoLatest()
      },
    })
    undoable.current = id === null ? null : { id, doc: null }
  })
  useEffect(() => {
    const u = undoable.current
    if (!u) return
    if (u.doc === null) {
      u.doc = doc
      return
    }
    if (u.doc === doc) return
    undoable.current = null
    drop(u.id)
  }, [doc, drop])
  const onRedo = useCallback(() => {
    if (!next) return
    const what = describeChange(doc, next)
    keepFocusThrough(next)
    redo()
    announce(what ? `Redone: ${what}.` : 'Redone.')
  }, [announce, doc, keepFocusThrough, next, redo])

  const dismissLatest = useCallback(() => {
    hideLatest()
    setSupportNote(false)
  }, [hideLatest])

  const announceSelection = useCallback(
    (next: Selection) => {
      const n = next.ids.length
      announce(
        n === 0
          ? 'No pages selected.'
          : n === pages.length && n > 1
            ? `All ${n} pages selected.`
            : `${plural(n, 'page')} selected.`,
      )
    },
    [announce, pages.length],
  )
  const onSelect = useStable((id: string, mode: PickMode) => {
    const next = pick(pages, selection, id, mode)
    setSelection(next)
    // A plain click shows the page in the inspector, which says enough;
    // below lg that opens the inspector's sheet.
    if (mode !== 'only') announceSelection(next)
    else if (narrow) setSheetFor(id)
  })
  const clearGroup = useCallback(() => {
    // Back to the page last picked, so the inspector (and focus in it) stays.
    const keep = selection.anchor ?? selection.ids[0] ?? null
    selectOnly(keep)
    setSelecting(false)
    announce('Selection cleared.')
  }, [announce, selectOnly, selection])
  /** A page is being dragged; Escape is the drag's (it cancels it). */
  const draggingPage = useRef(false)

  // Keyboard undo/redo, Alt+T to the toolbar, select all, and Escape for the
  // selection or the latest notice.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The crop editor is modal: nothing behind it may change.
      if (modalOpen()) return
      // By key position, not character: Option+T on a Mac types "†".
      if (event.altKey && !event.metaKey && !event.ctrlKey && event.code === 'KeyT') {
        // Behind the page tools' sheet the toolbar is out of reach.
        if (sheet) return
        const stop = document.querySelector<HTMLElement>('[role="toolbar"] [data-toolbar-stop]')
        if (stop) {
          event.preventDefault()
          stop.focus()
        }
        return
      }
      if (event.key === 'Escape') {
        if (
          event.defaultPrevented ||
          popoverOpen() ||
          isEditable(event.target) ||
          draggingPage.current
        ) {
          return
        }
        if (sheet) closeSheet()
        else if (group || selecting) clearGroup()
        else dismissLatest()
        return
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isEditable(event.target)) return
      const key = event.key.toLowerCase()
      if (key === 'a' && !event.shiftKey) {
        // Everywhere but text: the page has nothing else worth selecting.
        if (pages.length === 0) return
        const next = selectAll(pages, selection)
        setSelection(next)
        announceSelection(next)
      } else if (key === 'z' && !event.shiftKey) onUndo()
      else if ((key === 'z' && event.shiftKey) || key === 'y') onRedo()
      else return
      event.preventDefault()
    }
    // Capture, so a popover's own Escape hasn't closed it yet when we look.
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [
    announceSelection,
    clearGroup,
    closeSheet,
    dismissLatest,
    group,
    onUndo,
    onRedo,
    pages,
    selecting,
    selection,
    sheet,
  ])

  const chooseFiles = useCallback(() => {
    fileInput.current?.click()
  }, [])
  const takePhoto = useCallback(() => {
    cameraInput.current?.click()
  }, [])
  /** Scan mode (#118): open while true. */
  const [scanning, setScanning] = useState(false)
  const [scanAuto, setScanAuto] = useState(() => loadScanAuto(deps.storage))
  /** One scanning session's pages are one pile for Interleave, like files added together. */
  const scanBatch = useRef('')
  const scan = useCallback(() => {
    scanBatch.current = deps.newId()
    setScanning(true)
  }, [deps])
  /** Shots are added one after another, as they're taken, each with its outline. */
  const shots = useRef<Promise<void>>(Promise.resolve())
  const addShot = useCallback(
    (file: File, corners: Quad | null) => {
      shots.current = shots.current
        .then(() => {
          trackOnce('scanned')
          return addFiles([file], { corners: [corners], batch: scanBatch.current })
        })
        .catch((error: unknown) => {
          console.error(error) // a bug; the next shot still goes in
        })
    },
    [addFiles],
  )

  // Normalised so the same password typed on another keyboard or system
  // (composed vs decomposed accents, full-width forms) opens the file.
  // PDF/A files can't be locked (#116): what's typed is kept, not used.
  // Signing with a digital ID (#220, ADR 0053): the ID lives only here, in
  // this tab's memory, its key non-extractable; Start over forgets it.
  const [digitalId, setDigitalId] = useState<DigitalId | null>(null)
  const [idOpening, setIdOpening] = useState(false)
  const [idError, setIdError] = useState<string | null>(null)
  const [signReason, setSignReason] = useState('')
  const [signPlace, setSignPlace] = useState('')
  // Bumped by Remove ID and Start over, so an open still running then is dropped.
  const idTicket = useRef(0)
  const openId = useCallback(async (file: File, secret: string) => {
    idTicket.current += 1
    const ticket = idTicket.current
    const started = generation.current
    const stale = () => idTicket.current !== ticket || generation.current !== started
    setIdOpening(true)
    setIdError(null)
    try {
      // An ID is a few kilobytes; anything much bigger isn't one.
      if (file.size > 1_000_000) throw new Error('That file is too big to be a digital ID.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const { openDigitalId } = await import('./core/digitalId')
      const opened = await openDigitalId(bytes, secret)
      if (stale()) return
      setDigitalId(opened)
    } catch (error) {
      if (stale()) return
      setIdError(
        error instanceof Error && error.name === 'DigitalIdError'
          ? error.message
          : error instanceof Error && error.message.startsWith('That file')
            ? error.message
            : 'That ID couldn’t be opened.',
      )
    } finally {
      if (!stale()) setIdOpening(false)
    }
  }, [])
  const forgetId = useCallback(() => {
    idTicket.current += 1
    setDigitalId(null)
    setIdOpening(false)
    setIdError(null)
  }, [])
  const signing: SigningProps = {
    id: digitalId,
    opening: idOpening,
    error: idError,
    onOpen: (file, secret) => void openId(file, secret),
    onRemove: forgetId,
    reason: signReason,
    onReason: setSignReason,
    place: signPlace,
    onPlace: setSignPlace,
  }
  const lockPassword = settings.pdfa || digitalId ? '' : password.normalize('NFKC')
  const passwordError =
    new TextEncoder().encode(lockPassword).length > PASSWORD_MAX_BYTES
      ? `Too long: a PDF password can use at most ${PASSWORD_MAX_BYTES} bytes (about ${PASSWORD_MAX_BYTES} plain letters, fewer with accents or other scripts), and anything after that would be silently ignored.`
      : null

  /**
   * Reads text before a build, page by page, so progress is visible. Vector
   * PDF pages with text are skipped (their text is real); one that hides a
   * layer, or any for PDF/A, is exported as a drawing, so it's read from that
   * drawing (#52); one that's only a picture is read from a drawing too, but
   * goes in as it is (#194). `readDrawn` reads pages the build finds it must
   * draw after all, then says `building` again.
   */
  const readPages = useCallback(
    async (
      chosen: readonly Page[],
      language: OcrLanguage,
      pdfa: boolean,
      total: number,
      building: string,
      run: ExportRun,
    ) => {
      const { going } = run
      // A cancelled export's late reports change nothing.
      const progress = run.only(setExporting)
      const say = run.only(setStatus)
      const text: Record<string, OcrWord[]> = {}
      // Each picture of a combined page is read on its own (#76).
      const readable: {
        key: string
        slot: Slot
        asset: Asset
        drawn?: Drawing
        /** Read only to add words (#194): if that fails, it goes in without. */
        optional?: boolean
      }[] = []
      // PDF/A draws every PDF page first (#116): count them, so the wait shows.
      const pdfSlots = pdfa
        ? chosen.flatMap(picturesOf).filter((s) => assets[s.assetId]?.format === 'pdf').length
        : 0
      let drawnCount = 0
      for (const page of chosen) {
        for (const [i, slot] of picturesOf(page).entries()) {
          going()
          const asset = assets[slot.assetId]
          if (!asset) continue
          const key = pictureKey(page, i)
          if (asset.format !== 'pdf') readable.push({ key, slot, asset })
          else {
            if (pdfSlots) {
              progress({ busy: true, done: drawnCount++, total: pdfSlots, phase: 'images' })
            }
            // One with something blacked out goes as a drawing whatever it hides (#77).
            // PDF/A draws every PDF page (#116).
            const drawn = await deps.drawnPage(asset, pdfa || isRedacted(slot))
            if (drawn) readable.push({ key, slot, asset, drawn })
            else {
              if (!pdfSlots) say('Looking for PDF pages with no text…')
              const picture = await deps.pictureOnlyPage(asset)
              if (picture) readable.push({ key, slot, asset, drawn: picture, optional: true })
            }
          }
        }
      }
      for (const [i, { key, slot, asset, drawn, optional }] of readable.entries()) {
        going()
        say(`Reading text on picture ${i + 1} of ${readable.length}…`)
        progress({ busy: true, done: i, total: readable.length, phase: 'ocr' })
        const reading = deps.recognizeText(asset, slot, language, drawn)
        text[key] = await (optional ? reading.catch(() => []) : reading)
      }
      // Pages the export finds it must draw after all are read then.
      const readDrawn = async (assetId: string, jpeg: Uint8Array) => {
        const words: Record<string, OcrWord[]> = {}
        const asset = assets[assetId]
        if (!asset) return words
        const reading = chosen.flatMap((page) =>
          picturesOf(page).flatMap((slot, i) =>
            slot.assetId === assetId ? [{ key: pictureKey(page, i), slot }] : [],
          ),
        )
        for (const [i, { key, slot }] of reading.entries()) {
          going()
          say(`Reading text on drawn page ${i + 1} of ${reading.length}…`)
          progress({ busy: true, done: i, total: reading.length, phase: 'ocr' })
          words[key] = await deps.recognizeText(asset, slot, language, jpeg)
        }
        going()
        // The build runs again next.
        say(building)
        progress({ busy: true, done: 0, total })
        return words
      }
      return { text, readDrawn }
    },
    [assets, deps],
  )

  /**
   * Pages as images (#117): the PDF is built as usual from the chosen pages
   * (no OCR, password, size limit or bookmarks, which images can't carry;
   * pictures kept as they are, so they're compressed once, as images), then
   * each page drawn at the quality's resolution.
   */
  const onExportImages = useCallback(
    async (format: ImageFormat) => {
      if ('error' in plan) return
      const [part] = plan.parts
      if (!part) return
      const byId = new Map(pages.map((p) => [p.id, p]))
      const chosen = part.pageIds.flatMap((id) => byId.get(id) ?? [])
      const { label, ext, mime } = IMAGE_TYPES[format]
      const compression = imageCompression(settings.quality)
      const total = chosen.length
      const started = generation.current
      const run = startExport()
      setExporting({ busy: true, done: 0, total })
      setStatus(`Building ${label} images…`)
      setSupportNote(false)
      try {
        const pdf = await deps.exportPdf(
          {
            ...doc,
            pages: chosen,
            settings: {
              ...settings,
              quality: 'original',
              maxBytes: null,
              // Images can't be PDF/A, and their PDF pages stay sharp as vectors.
              pdfa: false,
              // Pictures have no fields: the answers are drawn on.
              keepForm: false,
              keepComments: false,
              pageNumbers: { ...settings.pageNumbers, start: part.start },
            },
          },
          run.only((done, total) => {
            setExporting({ busy: true, done, total })
          }),
          { signal: run.signal },
        )
        run.going()
        const blobs = await deps.pdfToImages(
          pdf.blob,
          { format, dpi: compression.dpi, quality: compression.quality },
          run.only((done, total) => {
            setExporting({ busy: true, done, total, phase: 'images' })
          }),
        )
        run.going()
        const files = blobs.map(
          (blob, i) =>
            new File([blob], imageFilename(settings.title, i, blobs.length, ext), { type: mime }),
        )
        const zip =
          files.length > 1
            ? {
                blob: await deps.zipImages(files.map((file) => ({ name: file.name, blob: file }))),
                name: zipFilename(settings.title),
              }
            : null
        // Started over meanwhile: these pages are gone, so are their images. Or cancelled.
        if (generation.current !== started || !run.live()) return
        const what = imagesWord(files.length, format)
        const size = formatBytes((zip?.blob ?? files[0])?.size ?? 0)
        const used = `${String(compression.dpi)} dpi`
        setLastExport({ size, used, fits: true })
        const counts: Action[] = ['images_saved', ...madeWith(chosen)]
        if (touch && deps.canShare(files)) {
          // The share sheet needs a fresh tap: ask for one. Counted once saved.
          setSavedImages({ files, format, zip, counts })
          setStatus(`${what} ready to share or download.`)
        } else {
          const name = saveImages({ files, zip })
          trackAll(counts)
          setStatus(`Saved ${name ?? what} (${zip ? `${what}, ` : ''}${size}, ${used}).`)
          flash(`Saved ${name ?? what} (${size}).`)
        }
      } catch (error) {
        if (!run.live() || error instanceof ExportCancelled) return
        notify(
          isStaleBuild(error)
            ? STALE_BUILD_MESSAGE
            : `The images couldn’t be made: ${error instanceof Error ? error.message : String(error)}`,
        )
        setStatus('Export failed.')
      } finally {
        if (run.live()) setExporting({ busy: false, done: 0, total: 0 })
      }
    },
    [deps, doc, startExport, flash, notify, pages, plan, saveImages, settings, touch],
  )

  /**
   * The words alone, as one text file (#214): the PDF is built from the chosen
   * pages with OCR for every page that has no text of its own, whatever the
   * OCR switch says, and without the watermark, page numbers, header, footer
   * or Bates numbers (marks added to the pages, not their words); then its
   * text is read back with pdf.js. Black-outs are removed by the build first,
   * so nothing under one reaches the file.
   */
  const onExportText = useCallback(
    async (kind: DocumentFormat) => {
      if ('error' in plan) return
      const [part] = plan.parts
      if (!part) return
      const byId = new Map(pages.map((p) => [p.id, p]))
      const chosen = part.pageIds.flatMap((id) => byId.get(id) ?? [])
      const total = chosen.length
      const started = generation.current
      const run = startExport()
      setExporting({ busy: true, done: 0, total })
      setStatus('Getting the text…')
      setSupportNote(false)
      try {
        const { text, readDrawn } = await readPages(
          chosen,
          settings.ocrLanguage,
          false,
          total,
          'Getting the text…',
          run,
        )
        setStatus('Getting the text…')
        const pdf = await deps.exportPdf(
          {
            ...doc,
            pages: chosen,
            settings: {
              ...settings,
              quality: 'original',
              maxBytes: null,
              pdfa: false,
              keepForm: false,
              keepComments: false,
              ocr: true,
              watermark: { ...settings.watermark, show: false },
              pageNumbers: { ...settings.pageNumbers, show: false },
              headerFooter: NO_HEADER_FOOTER,
              bates: NO_BATES,
            },
          },
          run.only((done, total) => {
            setExporting({ busy: true, done, total })
          }),
          { text, readDrawn, signal: run.signal },
        )
        run.going()
        const progress = run.only((done: number, total: number) => {
          setExporting({ busy: true, done, total })
        })
        const words =
          kind === 'docx'
            ? await deps.pdfToWord(pdf.blob, settings.title, progress)
            : kind === 'xlsx'
              ? await deps.pdfToExcel(pdf.blob, settings.title, progress)
              : await deps.pdfToText(pdf.blob, progress)
        // Started over meanwhile: these pages are gone, so is their text.
        if (generation.current !== started || !run.live()) return
        if (!words) {
          notify(
            `No text was found on ${total === 1 ? 'this page' : `these ${String(total)} pages`}, so no file was saved. If the words are in another language, choose it under Language of the text.`,
          )
          setStatus('No text found.')
          return
        }
        const file =
          kind === 'docx'
            ? new File([words], wordFilename(settings.title), { type: WORD_TYPE })
            : kind === 'xlsx'
              ? new File([words], excelFilename(settings.title), { type: EXCEL_TYPE })
              : new File([words], textFilename(settings.title), {
                  type: 'text/plain;charset=utf-8',
                })
        const size = formatBytes(file.size)
        setLastExport({ size, used: DOCUMENT_WORDS[kind].used, fits: true })
        if (touch && deps.canShare([file])) {
          // The share sheet needs a fresh tap: ask for one.
          setSavedImages({ files: [file], format: kind, zip: null, counts: [] })
          setStatus(`${DOCUMENT_WORDS[kind].what} ready to share or download.`)
        } else {
          deps.download(file, file.name)
          setStatus(`Saved ${file.name} (${size}).`)
          flash(`Saved ${file.name} (${size}).`)
        }
      } catch (error) {
        if (!run.live() || error instanceof ExportCancelled) return
        notify(
          isStaleBuild(error)
            ? STALE_BUILD_MESSAGE
            : `${DOCUMENT_WORDS[kind].failed}: ${error instanceof Error ? error.message : String(error)}`,
        )
        setStatus('Export failed.')
      } finally {
        if (run.live()) setExporting({ busy: false, done: 0, total: 0 })
      }
    },
    [deps, doc, startExport, flash, notify, pages, plan, readPages, settings, touch],
  )

  /** Cancel in Export options: the build ends now, OCR stops after the page it's on. */
  const onCancelExport = useCallback(() => {
    cancelExport()
    setExporting({ busy: false, done: 0, total: 0 })
    announce('Export cancelled. Nothing was saved.')
    flash('Export cancelled. Nothing was saved.')
  }, [announce, cancelExport, flash])

  const onExport = useCallback(async () => {
    if (isDocumentFormat(split.format)) {
      await onExportText(split.format)
      return
    }
    if (isImageFormat(split.format)) {
      await onExportImages(split.format)
      return
    }
    if (passwordError || 'error' in plan) return
    const total = plan.parts.reduce((n, part) => n + part.pageIds.length, 0)
    const byId = new Map(pages.map((p) => [p.id, p]))
    /** A file's bookmarks: it opens under the section its first page is in. */
    const outlineOf = (pageIds: readonly string[]) => {
      const [first] = pageIds
      return buildOutline(
        pageIds.flatMap((id) => byId.get(id) ?? []),
        assets,
        {
          files: settings.bookmarkFiles,
          carried: first === undefined ? null : sectionBefore(pages, first),
        },
      )
    }
    // One file is built as before, from just its pages; several go to the
    // worker as parts and come back as one ZIP.
    const [single] = plan.parts.length === 1 ? plan.parts : []
    const outline = single ? outlineOf(single.pageIds) : []
    const parts = single
      ? undefined
      : plan.parts.map((part, i) => {
          const own = outlineOf(part.pageIds)
          return {
            name: partFilename(settings.title, i, plan.parts.length),
            pageIds: part.pageIds,
            start: part.start,
            ...(own.length ? { outline: own } : {}),
          }
        })
    const exportDoc = single
      ? {
          ...doc,
          pages: single.pageIds.flatMap((id) => byId.get(id) ?? []),
          settings: {
            ...settings,
            pageNumbers: { ...settings.pageNumbers, start: single.start },
          },
        }
      : { ...doc, pages: exportPages }
    const print = imposition(
      split.print,
      settings,
      localeDefaults(deps.locale).size === 'letter' ? 'letter' : 'a4',
    )
    const run = startExport()
    setExporting({ busy: true, done: 0, total })
    setStatus('Building PDF…')
    setSupportNote(false)
    try {
      // OCR first, page by page, so progress is visible. Vector PDF pages
      // with text are skipped (their text is real); one that hides a layer, or
      // any for PDF/A, is exported as a drawing, so it's read from that
      // drawing (#52); one that's only a picture is read from a drawing too,
      // but goes in as it is (#194).
      const read = settings.ocr
        ? await readPages(
            exportPages,
            settings.ocrLanguage,
            settings.pdfa,
            total,
            'Building PDF…',
            run,
          )
        : undefined
      const text = read?.text
      const readDrawn = read?.readDrawn
      setStatus('Building PDF…')
      const result = await deps.exportPdf(
        exportDoc,
        run.only((done, total, attempt, drawing) => {
          setExporting({ busy: true, done, total, attempt, ...(drawing && { phase: 'images' }) })
        }),
        {
          signal: run.signal,
          ...(lockPassword ? { password: lockPassword } : {}),
          ...(digitalId
            ? {
                sign: {
                  id: { key: digitalId.key, chain: digitalId.chain },
                  details: { reason: signReason.trim(), location: signPlace.trim() },
                },
              }
            : {}),
          ...(text ? { text } : {}),
          ...(readDrawn ? { readDrawn } : {}),
          ...(parts ? { parts } : {}),
          ...(outline.length ? { outline } : {}),
          ...(print ? { print } : {}),
        },
      )
      if (!run.live()) return
      const filename = parts ? zipFilename(settings.title) : pdfFilename(settings.title)
      deps.download(result.blob, filename)
      const counts: Action[] = ['exported', ...madeWith(exportDoc.pages)]
      if (text) counts.push('searchable')
      if (print) counts.push('booklet')
      trackAll(counts)
      const size = formatBytes(result.blob.size)
      const used = result.compression ? `${result.compression.dpi} dpi` : 'original images'
      setLastExport({ size, used, fits: result.fits })
      setStatus(
        `Saved ${filename} (${parts ? `${String(parts.length)} PDFs, ` : ''}${print ? `as a ${print.kind}, ` : ''}${size}, ${used}${text ? ', searchable' : ''}${settings.pdfa ? ', PDF/A' : ''}${lockPassword ? ', password-protected' : ''}${digitalId ? (digitalId.signer ? `, signed as ${digitalId.signer}` : ', signed with your digital ID') : ''}).`,
      )
      if (!result.fits && settings.maxBytes !== null) {
        notify(
          parts
            ? `Couldn’t get every file under ${formatBytes(settings.maxBytes)}, even at ${used}. They were saved anyway.`
            : `Couldn’t get under ${formatBytes(settings.maxBytes)}: the smallest version is ${size} at ${used}. It was saved anyway.`,
        )
      } else if (
        !supportAsked.current &&
        !problemUp() &&
        supportPromptDue(deps.storage, deps.now())
      ) {
        // Only after an export that went as asked, and never with a problem showing.
        supportAsked.current = true
        saveSupportPrompt(deps.storage, deps.now())
        setSupportNote(true)
      } else {
        // The support note, when it shows, sits where this would: it's enough.
        flash(`Saved ${filename} (${size}).`)
      }
    } catch (error) {
      if (!run.live() || error instanceof ExportCancelled) return
      notify(
        isStaleBuild(error)
          ? STALE_BUILD_MESSAGE
          : `The PDF couldn’t be built: ${error instanceof Error ? error.message : String(error)}`,
      )
      setStatus('Export failed.')
    } finally {
      if (run.live()) setExporting({ busy: false, done: 0, total: 0 })
    }
  }, [
    deps,
    doc,
    flash,
    notify,
    problemUp,
    startExport,
    pages,
    assets,
    readPages,
    settings,
    plan,
    exportPages,
    lockPassword,
    passwordError,
    digitalId,
    signReason,
    signPlace,
    split.format,
    split.print,
    onExportImages,
    onExportText,
  ])

  const onRotate = useCallback(
    (id: string, by: -1 | 1) => {
      act({ type: 'rotatePage', id, by })
    },
    [act],
  )
  const onRemove = useStable((id: string) => {
    const index = pages.findIndex((p) => p.id === id)
    const rest = pages.filter((p) => p.id !== id)
    // The next page takes its place (else the previous); focus goes to it,
    // and so does the selection if the removed page had it.
    const neighbour = rest[Math.min(index, rest.length - 1)]
    act({ type: 'removePage', id })
    if (selection.ids.length === 1 && selection.ids[0] === id) selectOnly(neighbour?.id ?? null)
    requestFocus(neighbour?.id ?? null, true)
    announce(`Removed page ${index + 1}. Undo to bring it back.`)
    flashUndo(`Removed page ${index + 1}.`)
  })
  const onMove = useCallback(
    (from: number, to: number) => {
      act({ type: 'movePage', from, to })
    },
    [act],
  )
  const onMoveSelected = useStable((from: number, to: number) => {
    const at = blockDropIndex(pages, selection.ids, from, to)
    act({ type: 'movePages', ids: selection.ids, at })
  })
  const onSettings = useCallback(
    (patch: Partial<Settings>, coalesce?: string) => {
      // Typing a title shouldn't create an undo step per keystroke.
      act({ type: 'setSettings', patch }, coalesce ?? ('title' in patch ? 'title' : undefined))
    },
    [act],
  )

  const { blankIds, checking: checkingBlank } = useBlankPages(pages, assets, deps.detectBlank)
  // Said once a check settles, when it finds pages not flagged before (so
  // undoing their removal doesn't say it again over the undo).
  const saidBlank = useRef(new Set<string>())
  useEffect(() => {
    if (checkingBlank) return
    if (blankIds.every((id) => saidBlank.current.has(id))) return
    for (const id of blankIds) saidBlank.current.add(id)
    const n = blankIds.length
    announce(
      `${n === 1 ? '1 page looks' : `${n} pages look`} blank. You can remove ${n === 1 ? 'it' : 'them'} from above the pages.`,
    )
  }, [announce, blankIds, checkingBlank])
  const onRemoveBlank = useCallback(() => {
    const ids = blankIds
    const gone = new Set(ids)
    const first = pages.findIndex((p) => gone.has(p.id))
    const rest = pages.filter((p) => !gone.has(p.id))
    const neighbour = rest[Math.min(first, rest.length - 1)]
    act({ type: 'removePages', ids })
    // Selected blank pages drop out of the selection; if that empties it,
    // the page that took the first one's place is selected instead.
    if (selection.ids.every((id) => gone.has(id))) selectOnly(neighbour?.id ?? null)
    requestFocus(neighbour?.id ?? null, true)
    announce(
      `Removed ${ids.length === 1 ? '1 blank page' : `${ids.length} blank pages`}. Undo to bring ${ids.length === 1 ? 'it' : 'them'} back.`,
    )
  }, [act, announce, blankIds, pages, requestFocus, selectOnly, selection.ids])
  const selectedAsset = selected ? assets[selected.assetId] : undefined

  const [straightening, setStraightening] = useState(false)
  /**
   * Estimates each page's skew from its thumbnail and sets Straighten to
   * level it, as one undo step. Pages with no clear lines are left alone and
   * counted in the status.
   */
  const autoStraighten = useCallback(
    async (ids: string[]) => {
      setStraightening(true)
      setStatus('Looking for lines…')
      const started = generation.current
      try {
        const patches: { id: string; patch: { angle: number } }[] = []
        let unclear = 0
        for (const id of ids) {
          const page = pages.find((p) => p.id === id)
          // A combined page's pictures are straightened before combining.
          const asset = page && !page.sheet ? assets[page.assetId] : undefined
          if (!asset) continue
          const skew = await deps.estimateSkew(asset)
          if (skew) patches.push({ id, patch: { angle: skew.angle } })
          else unclear += 1
          // Let the page paint between pages of a long document.
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
        if (generation.current !== started) return
        act({ type: 'transformPages', patches })
        const one = ids.length === 1
        // One page with no lines gets a visible notice, which is announced
        // itself; the status is cleared so it isn't said twice.
        setStatus(
          one
            ? patches[0]
              ? `Straightened by ${patches[0].patch.angle > 0 ? '+' : ''}${patches[0].patch.angle.toFixed(1)}°.`
              : ''
            : `Straightened ${patches.length} of ${ids.length} pages.${
                unclear === 1
                  ? ' 1 page had no clear lines and was left as it is.'
                  : unclear > 1
                    ? ` ${unclear} pages had no clear lines and were left as they are.`
                    : ''
              }`,
        )
        if (one && !patches[0])
          notify('No clear lines found on this page, so it was left as it is.')
      } finally {
        setStraightening(false)
      }
    },
    [act, assets, deps, notify, pages],
  )

  const [autoCropping, setAutoCropping] = useState(false)
  /**
   * Finds the paper in every photo not yet cropped and crops to it, as one
   * undo step. Pages already cropped keep their corners; pages with no clear
   * sheet are left alone and counted in the status. PDF pages can't be
   * cropped and aren't counted.
   */
  const autoCropAll = useCallback(async () => {
    setAutoCropping(true)
    setStatus('Looking for the paper…')
    const started = generation.current
    try {
      // Combined pages are skipped: their pictures are cropped before combining.
      const photos = pages.filter((p) => {
        const asset = p.sheet ? undefined : assets[p.assetId]
        return asset && !isVector(asset)
      })
      const todo = photos.filter((p) => p.corners === null)
      if (todo.length === 0) {
        setStatus('Every page is already cropped.')
        return
      }
      const patches: { id: string; patch: { corners: Quad } }[] = []
      for (const page of todo) {
        const asset = assets[page.assetId]
        if (!asset) continue
        const corners = await deps.findPaper(asset)
        if (corners) patches.push({ id: page.id, patch: { corners } })
      }
      if (generation.current !== started) return
      act({ type: 'transformPages', patches })
      const unclear = todo.length - patches.length
      const kept = photos.length - todo.length
      setStatus(
        [
          `Cropped ${patches.length} of ${plural(todo.length, 'page')} to the paper.`,
          unclear === 1
            ? '1 page had no clear edges and was left as it is.'
            : unclear > 1
              ? `${unclear} pages had no clear edges and were left as they are.`
              : '',
          kept === 1
            ? '1 page you had already cropped was kept.'
            : kept > 1
              ? `${kept} pages you had already cropped were kept.`
              : '',
        ]
          .filter(Boolean)
          .join(' '),
      )
    } finally {
      setAutoCropping(false)
    }
  }, [act, assets, deps, pages])

  const [rotating, setRotating] = useState(false)
  /** The pages as they are now, for work that outlasts a render (auto-rotate). */
  const pagesRef = useRef(pages)
  useLayoutEffect(() => {
    pagesRef.current = pages
  }, [pages])
  /**
   * Reads which way up each page's text is and adds the quarter turns that
   * bring it upright, as one undo step. Pages with too little text are left
   * alone; the status names the pages it turned. Opt-in: the first run
   * downloads the orientation engine.
   */
  const autoRotate = useCallback(
    async (ids: string[]) => {
      setRotating(true)
      setStatus('Finding which way up each page is…')
      const started = generation.current
      try {
        // A combined page's pictures are read one by one: an ID card's back
        // can be upside down when its front isn't.
        const found: { id: string; from: readonly QuarterTurns[]; by: (QuarterTurns | null)[] }[] =
          []
        let upright = 0
        let unclear = 0
        for (const id of ids) {
          const page = pages.find((p) => p.id === id)
          if (!page) continue
          const pictures = picturesOf(page)
          const by: (QuarterTurns | null)[] = []
          for (const picture of pictures) {
            const asset = assets[picture.assetId]
            by.push(asset ? uprightTurns(await deps.detectOrientation(asset, picture)) : null)
            if (generation.current !== started) return
          }
          if (by.some((t) => t !== null && t !== 0))
            found.push({ id, from: pictures.map((p) => p.turns), by })
          else if (by.every((t) => t === null)) unclear += 1
          else upright += 1
        }
        // Reading takes seconds a page: a page turned, moved or removed by
        // hand meanwhile keeps what was done to it.
        const now = pagesRef.current
        const patches: { id: string; slot?: number; patch: { turns: QuarterTurns } }[] = []
        const turned: number[] = []
        let kept = 0
        for (const { id, from, by } of found) {
          const index = now.findIndex((p) => p.id === id)
          const page = now[index]
          if (!page) continue
          const pictures = picturesOf(page)
          if (pictures.length !== from.length || pictures.some((p, i) => p.turns !== from[i])) {
            kept += 1
            continue
          }
          from.forEach((turns, slot) => {
            const add = by[slot]
            if (!add) return
            const patch = { turns: ((turns + add) % 4) as QuarterTurns }
            patches.push(page.sheet ? { id, slot, patch } : { id, patch })
          })
          turned.push(index + 1)
        }
        turned.sort((a, b) => a - b)
        act({ type: 'transformPages', patches })
        setStatus(describeAutoRotate({ turned, upright, unclear, kept }))
      } catch (error) {
        if (generation.current !== started) return
        notify(
          isStaleBuild(error)
            ? STALE_BUILD_MESSAGE
            : error instanceof Error
              ? error.message
              : String(error),
        )
        setStatus('')
      } finally {
        setRotating(false)
      }
    },
    [act, assets, deps, notify, pages],
  )

  // A PDF's own form (#216): its fields on the pages in the document, filled
  // in a dialog; applying swaps the file's pages for ones from the filled PDF.
  const [form, setForm] = useState<{
    bytesId: string
    name: string
    fields: FormField[] | null
    failed: boolean
  } | null>(null)
  /** Counts each closing, so a fill that finishes after its dialog closed changes nothing. */
  const formGenRef = useRef(0)
  const closeForm = useCallback(() => {
    formGenRef.current++
    setForm(null)
  }, [])
  /** The file's pages in the document, as asset ids by zero-based page. */
  const formPages = useCallback(
    (bytesId: string) => {
      const used = new Map<number, string[]>()
      for (const page of pages) {
        for (const slot of picturesOf(page)) {
          const asset = assets[slot.assetId]
          if (asset?.bytesId !== bytesId || asset.pdfPage === undefined) continue
          const ids = used.get(asset.pdfPage) ?? []
          if (!ids.includes(asset.id)) ids.push(asset.id)
          used.set(asset.pdfPage, ids)
        }
      }
      return used
    },
    [assets, pages],
  )
  const openForm = useCallback(
    (asset: Asset) => {
      const bytesId = asset.bytesId
      const name = asset.name.replace(/ · p\d+$/, '')
      setForm({ bytesId, name, fields: null, failed: false })
      const on = new Set(formPages(bytesId).keys())
      deps.readForm(assetStore.get(bytesId)).then(
        (fields) => {
          const shown = fields.filter((f) => f.pages.some((p) => on.has(p)))
          setForm((f) => (f?.bytesId === bytesId ? { ...f, fields: shown } : f))
        },
        () => {
          setForm((f) => (f?.bytesId === bytesId ? { ...f, failed: true } : f))
        },
      )
    },
    [deps, formPages],
  )
  const fillForm = useCallback(
    async (answers: Answers) => {
      if (!form) return
      const used = formPages(form.bytesId)
      const indexes = [...used.keys()]
      const gen = formGenRef.current
      const filled = await deps.fillForm(assetStore.get(form.bytesId), answers, indexes)
      // Closed meanwhile (the dialog waits, but the page may have gone): nothing changes.
      if (formGenRef.current !== gen) return
      const bytesId = deps.newId()
      assetStore.putBytes(bytesId, filled.bytes)
      const replace: Record<string, Asset> = {}
      indexes.forEach((pdfPage, i) => {
        const thumb = filled.thumbs[i]
        const thumbUrl = thumb ? assetStore.thumbUrl(thumb) : undefined
        for (const id of used.get(pdfPage) ?? []) {
          const old = assets[id]
          if (!old) continue
          replace[id] = {
            ...old,
            id: deps.newId(),
            bytesId,
            byteLength: filled.bytes.byteLength,
            ...(thumbUrl ? { thumbUrl } : {}),
          }
        }
      })
      act({ type: 'replaceAssets', replace })
      setStatus(`Filled in the form in ${form.name}. Undo puts it back as it was.`)
    },
    [act, assets, deps, form, formPages],
  )
  /** Each of the file's pages in the document named by its place there. */
  const formPageNames = useMemo(() => {
    const names = new Map<number, string>()
    if (!form) return names
    pages.forEach((page, i) => {
      for (const slot of picturesOf(page)) {
        const asset = assets[slot.assetId]
        if (asset?.bytesId === form.bytesId && asset.pdfPage !== undefined) {
          if (!names.has(asset.pdfPage)) names.set(asset.pdfPage, `Page ${String(i + 1)}`)
        }
      }
    })
    return names
  }, [assets, form, pages])

  const inspectorActions = useMemo<InspectorActions | null>(() => {
    if (!selected) return null
    const id = selected.id
    return {
      onTransform: (patch, gesture) => {
        act({ type: 'transformPage', id, patch }, gesture)
      },
      onGestureEnd: endGesture,
      onRotate: (by) => {
        act({ type: 'rotatePage', id, by })
      },
      onMove: (by) => {
        act({ type: 'movePage', from: selectedIndex, to: selectedIndex + by })
        announce(`Moved to position ${selectedIndex + by + 1} of ${pages.length}.`)
      },
      onDuplicate: () => {
        const newId = deps.newId()
        act({ type: 'duplicatePage', id, newId })
        selectOnly(newId)
      },
      onReset: () => {
        act({ type: 'resetPage', id })
      },
      onApplyToAll: () => {
        act({ type: 'applyToAll', id })
        setStatus(`Applied this page’s rotation, scale and filter to all ${pages.length} pages.`)
      },
      onRemove: () => {
        onRemove(id)
      },
      onAutoStraighten: (scope) => {
        void autoStraighten(scope === 'all' ? pages.map((p) => p.id) : [id])
      },
      onFindPaper: () => (selectedAsset ? deps.findPaper(selectedAsset) : Promise.resolve(null)),
      onAutoCropAll: () => {
        void autoCropAll()
      },
      onSection: (title) => {
        act({ type: 'setSection', id, title }, `section:${id}`)
      },
      onMarks: (marks, added) => {
        act({ type: 'setMarks', id, marks, assets: added })
      },
      onFillForm: () => {
        if (selectedAsset) openForm(selectedAsset)
      },
    }
  }, [
    act,
    announce,
    autoCropAll,
    autoStraighten,
    deps,
    endGesture,
    onRemove,
    openForm,
    pages,
    selectOnly,
    selected,
    selectedAsset,
    selectedIndex,
  ])

  const groupActions = useMemo<GroupActions | null>(() => {
    if (!group) return null
    const ids = selection.ids
    // Only PDF content: a combined page with a photo on it takes the filter
    // (the reducer keeps it off its PDF pictures).
    const vector = (id: string) => {
      const page = pages.find((p) => p.id === id)
      return page ? picturesOf(page).every((slot) => assets[slot.assetId]?.format === 'pdf') : false
    }
    const n = ids.length
    return {
      onTransform: (patch, gesture) => {
        // Filters are for images; PDF pages keep their vector content.
        const targets = 'filter' in patch ? ids.filter((id) => !vector(id)) : ids
        act({ type: 'transformPages', patches: targets.map((id) => ({ id, patch })) }, gesture)
      },
      onGestureEnd: endGesture,
      onRotate: (by) => {
        act({ type: 'rotatePages', ids, by })
      },
      onShift: (by) => {
        act({ type: 'shiftPages', ids, by })
        announce(`Moved ${plural(n, 'page')} ${by < 0 ? 'earlier' : 'later'}.`)
      },
      onAutoStraighten: () => {
        void autoStraighten(ids)
      },
      onDuplicate: () => {
        const newIds = ids.map(() => deps.newId())
        act({ type: 'duplicatePages', ids, newIds })
        // The copies are selected, as with one page.
        setSelection({ ids: newIds, anchor: newIds[0] ?? null })
        announce(`Duplicated ${plural(n, 'page')}.`)
      },
      onReset: () => {
        act({
          type: 'transformPages',
          patches: ids.map((id) => ({ id, patch: DEFAULT_TRANSFORM })),
        })
      },
      onRemove: () => {
        const gone = new Set(ids)
        const first = pages.findIndex((p) => gone.has(p.id))
        const rest = pages.filter((p) => !gone.has(p.id))
        const neighbour = rest[Math.min(first, rest.length - 1)]
        act({ type: 'removePages', ids })
        selectOnly(neighbour?.id ?? null)
        setSelecting(false)
        requestFocus(neighbour?.id ?? null, true)
        announce(`Removed ${plural(n, 'page')}. Undo to bring them back.`)
        flashUndo(`Removed ${plural(n, 'page')}.`)
      },
      onClear: () => {
        clearGroup()
        requestFocus(selection.anchor, true)
      },
      onCombine: (kind) => {
        const chosen = pages.filter((p) => ids.includes(p.id))
        const pictures = chosen.reduce((sum, p) => sum + picturesOf(p).length, 0)
        const made = Math.ceil(pictures / SHEET_CAPACITY[kind])
        const newIds = Array.from({ length: made }, () => deps.newId())
        act({ type: 'combinePages', ids, kind, newIds })
        // The new pages are selected: one shows in the inspector.
        setSelection({ ids: newIds, anchor: newIds[0] ?? null })
        setSelecting(false)
        requestFocus(newIds[0] ?? null, true)
        announce(
          `Combined ${plural(pictures, 'picture')} onto ${made === 1 ? 'one page' : `${String(made)} pages`}.`,
        )
      },
    }
  }, [
    act,
    announce,
    assets,
    autoStraighten,
    clearGroup,
    deps,
    endGesture,
    flashUndo,
    group,
    pages,
    requestFocus,
    selectOnly,
    selection,
  ])

  const sheetActions = useMemo<SheetActions | null>(() => {
    if (!selected?.sheet) return null
    const id = selected.id
    const { slots } = selected.sheet
    return {
      onKind: (kind: SheetKind) => {
        act({ type: 'setSheetKind', id, kind })
      },
      onRotate: (by) => {
        act({ type: 'rotatePage', id, by })
      },
      onMove: (by) => {
        act({ type: 'movePage', from: selectedIndex, to: selectedIndex + by })
        announce(`Moved to position ${selectedIndex + by + 1} of ${pages.length}.`)
      },
      onDuplicate: () => {
        const newId = deps.newId()
        act({ type: 'duplicatePage', id, newId })
        selectOnly(newId)
      },
      onSplit: () => {
        const newIds = slots.map(() => deps.newId())
        act({ type: 'splitPage', id, newIds })
        // The pictures, back as pages, stay selected together.
        setSelection({ ids: newIds, anchor: newIds[0] ?? null })
        requestFocus(newIds[0] ?? null, true)
        announce(`Split page ${selectedIndex + 1} into ${plural(newIds.length, 'page')}.`)
      },
      onRemove: () => {
        onRemove(id)
      },
      onSection: (title) => {
        act({ type: 'setSection', id, title }, `section:${id}`)
      },
      onMarks: (marks, added) => {
        act({ type: 'setMarks', id, marks, assets: added })
      },
      onGestureEnd: endGesture,
    }
  }, [
    act,
    announce,
    deps,
    endGesture,
    onRemove,
    pages.length,
    requestFocus,
    selectOnly,
    selected,
    selectedIndex,
  ])

  const blankActions = useMemo<BlankActions | null>(() => {
    if (!selected?.blank) return null
    const id = selected.id
    return {
      onLandscape: (landscape) => {
        act({ type: 'transformPage', id, patch: { turns: landscape ? 1 : 0 } })
      },
      onMove: (by) => {
        act({ type: 'movePage', from: selectedIndex, to: selectedIndex + by })
        announce(`Moved to position ${selectedIndex + by + 1} of ${pages.length}.`)
      },
      onDuplicate: () => {
        const newId = deps.newId()
        act({ type: 'duplicatePage', id, newId })
        selectOnly(newId)
      },
      onRemove: () => {
        onRemove(id)
      },
      onSection: (title) => {
        act({ type: 'setSection', id, title }, `section:${id}`)
      },
      onMarks: (marks, added) => {
        act({ type: 'setMarks', id, marks, assets: added })
      },
      onGestureEnd: endGesture,
    }
  }, [act, announce, deps, endGesture, onRemove, pages.length, selectOnly, selected, selectedIndex])

  /**
   * Where Insert blank page (#80) puts it: after the selected page (the last
   * of several), else at the end.
   */
  const blankAfter = useMemo(() => {
    const ids = new Set(selection.ids)
    return pages.findLastIndex((p) => ids.has(p.id))
  }, [pages, selection.ids])
  const onInsertBlank = useCallback(() => {
    const newId = deps.newId()
    const after = pages[blankAfter]?.id
    act({ type: 'insertBlank', id: newId, ...(after ? { after } : {}) })
    selectOnly(newId)
    setSelecting(false)
    requestFocus(newId, true)
    announce(`Inserted a blank page at position ${after ? blankAfter + 2 : pages.length + 1}.`)
  }, [act, announce, blankAfter, deps, pages, requestFocus, selectOnly])

  const estimate = useMemo(
    () =>
      estimateBytes(
        exportPages.flatMap((page) => {
          const pictures = picturesOf(page)
          if (pictures.some((slot) => !assets[slot.assetId])) return []
          const sheet = layoutSheet(settings, assets, page)
          return pictures.flatMap((slot, i) => {
            const asset = assets[slot.assetId]
            const layout = sheet.pictures[i]
            return asset && layout ? [{ asset, drawnWidthPt: layout.image.width }] : []
          })
        }),
        compressionFor(settings.quality),
        { drawPdfPages: settings.pdfa },
      ),
    [assets, exportPages, settings],
  )

  /**
   * Start over (#29): an empty document with no undo history, and nothing
   * kept for the old one: bytes, thumbnails, previews, recognised text, the
   * password. Page setup is a preference and stays; the title is per
   * document, so it goes back to the default with everything else unsaved.
   */
  const onStartOver = useCallback(() => {
    const count = pages.length
    generation.current += 1
    // The next document's report starts with its own files (#201).
    sentLog.reset()
    reset(loadSettings(deps.storage, deps.locale))
    tooBig.current = false
    void deps.work.clear()
    assetStore.clear()
    forgetPageThumbs()
    forgetPageWords()
    forgetLayered()
    selectOnly(null)
    setSelecting(false)
    setPassword('')
    forgetId()
    setSignReason('')
    setSignPlace('')
    setSplit(DEFAULT_SPLIT)
    setSavedImages(null)
    setLastExport(null)
    dismissAll()
    setSupportNote(false)
    requestFocus(null, true)
    announce(
      `Started over: removed ${plural(count, 'page')} and the undo history. Add files to begin again.`,
    )
    // Last, and never in the way of the rest: files shared or dropped that never made it in.
    const clearInboxNow = deps.clearInbox
    void Promise.resolve().then(clearInboxNow).catch(console.error)
  }, [
    announce,
    dismissAll,
    deps.clearInbox,
    deps.locale,
    deps.storage,
    deps.work,
    forgetId,
    pages.length,
    requestFocus,
    reset,
    selectOnly,
  ])

  const onRestore = useCallback(async () => {
    if (restoring) return
    setRestoring(true)
    const saved = await deps.work.restore()
    setRestoring(false)
    setOffer(null)
    if (!saved) {
      void deps.work.clear()
      notify('The document saved on this device couldn’t be read back, so it was discarded.')
      return
    }
    forgetTask()
    const restored = saved.history.present.pages
    const select = restored.some((p) => p.id === saved.selectedId)
      ? saved.selectedId
      : (restored[0]?.id ?? null)
    restore(saved.history)
    selectOnly(select)
    requestFocus(select, true)
    announce(`Restored ${plural(restored.length, 'page')}.`)
  }, [announce, deps.work, forgetTask, notify, requestFocus, restore, restoring, selectOnly])

  // Files shared to Collated or opened with it (#73) join the work in
  // progress: a document kept from last time is restored first, never
  // replaced by files the person may not have known would replace it. Until
  // we know whether there is one, they wait in lib/incoming. Shared files
  // wait again, for the person to say they shared them (ShareConfirm).
  const settled = offer !== 'pending' && !restoring
  const [shared, setShared] = useState<File[]>([])
  const addIncoming = useCallback(
    async (files: File[], from: 'share' | 'launch' | 'page') => {
      if (from !== 'page') trackOnce('shared_in')
      // Restoring forgets the task; files from its page still get it readied.
      const task = from === 'page' ? taskRef.current : null
      if (offer && !discarding) await onRestore()
      if (task) taskRef.current = task
      await addFiles(files)
    },
    [addFiles, discarding, offer, onRestore],
  )
  useEffect(() => {
    if (!settled) return
    return deps.incoming((incoming) => {
      if (!('files' in incoming)) {
        notify(
          incoming.empty === 'share'
            ? 'Nothing was shared that Collated could add.'
            : 'The files you chose didn’t come through. Choose them again here.',
        )
        return
      }
      if (incoming.from === 'share') setShared((list) => [...list, ...incoming.files])
      // Opened with Collated, or chosen on a task page (#185), which isn't
      // counted as arriving from another app. Either joins kept work, which
      // the person hasn't been offered yet, rather than replacing it.
      else void addIncoming(incoming.files, incoming.from)
    })
  }, [addIncoming, deps, notify, settled])

  const onKeepWork = useCallback(
    (keep: boolean) => {
      setKeepWork(keep)
      saveKeepWork(deps.storage, keep)
      tooBig.current = false
      if (!keep) void deps.work.clear()
      announce(
        keep
          ? 'Work is kept on this device, so a reload won’t lose it.'
          : 'Work is no longer kept on this device; the saved copy was deleted.',
      )
    },
    [announce, deps.storage, deps.work],
  )

  // The wordmark goes back to the landing view by loading it afresh, which
  // then offers this document back (#74). It's saved first, not 400 ms from
  // now; when it can't all come back, the person is asked.
  const leaveDialog = useRef<HTMLDialogElement>(null)
  const sentDialog = useRef<HTMLDialogElement>(null)
  const showSent = useCallback(() => {
    sentDialog.current?.showModal()
  }, [])
  const [leaveWhy, setLeaveWhy] = useState('')
  const leaving = useRef(false)
  const leave = useCallback(async () => {
    if (leaving.current) return
    leaving.current = true
    if (saving && !tooBig.current) await deps.work.save(history, keptSelection)
    deps.leave(APP_URL)
  }, [deps, history, keptSelection, saving])
  const onHome = useCallback(async () => {
    if (leaving.current) return
    const busy = importing !== null || exporting.busy
    if (saving && !tooBig.current && !busy) {
      const result = await deps.work.save(history, keptSelection)
      if (result === 'saved') {
        void leave()
        return
      }
      if (result === 'too-big') tooBig.current = true
    }
    const kept = saving && !tooBig.current
    const why = [
      exporting.busy && 'The export under way will stop.',
      importing && 'Files still being read won’t be added.',
      pages.length > 0 &&
        (!keepWork
          ? `Keep work after a reload is off, so ${plural(pages.length, 'page')} won’t be here when you come back.`
          : kept && busy
            ? 'The pages so far are kept on this device.'
            : 'This document couldn’t be kept on this device, so it won’t be here when you come back.'),
    ]
    // Described before it opens, so the reason is read out with it.
    flushSync(() => {
      setLeaveWhy(why.filter(Boolean).join(' '))
    })
    leaveDialog.current?.showModal()
  }, [
    deps,
    exporting.busy,
    history,
    importing,
    keepWork,
    keptSelection,
    leave,
    pages.length,
    saving,
  ])

  // With several pages selected, page order works on those alone.
  const orderScope = useMemo(() => (group ? selection.ids : undefined), [group, selection.ids])
  const duplex = useMemo(() => duplexGroups(doc, orderScope), [doc, orderScope])
  const onArrange = useCallback(
    (arrange: Arrange) => {
      if (arrange.type === 'interleave') {
        if (!duplex) return
        const { fronts, backs } = duplex
        act({ type: 'interleavePages', fronts, backs, backsReversed: arrange.backsReversed })
        const extra = Math.abs(fronts.length - backs.length)
        if (extra > 0) {
          const side = fronts.length > backs.length ? 'front' : 'back'
          notify(
            `There were ${plural(fronts.length, 'front')} and ${plural(backs.length, 'back')}: the extra ${extra === 1 ? `${side} is` : `${plural(extra, side)} are`} at the end.`,
          )
        }
        announce(
          `Interleaved ${plural(fronts.length + backs.length, 'page')}. Undo to put them back.`,
        )
      } else if (arrange.type === 'reverse') {
        act({ type: 'reversePages', ...(orderScope ? { ids: orderScope } : {}) })
        announce(orderScope ? 'Reversed the selected pages.' : 'Reversed the page order.')
      } else {
        act({ type: 'sortPages', by: arrange.by, ...(orderScope ? { ids: orderScope } : {}) })
        const what = orderScope ? 'Sorted the selected pages' : 'Sorted'
        announce(`${what} by ${arrange.by === 'name' ? 'file name' : 'date taken'}.`)
      }
    },
    [act, announce, duplex, notify, orderScope],
  )

  // Sign or black out (#120, #186): the first page is selected as it comes
  // in; its button for the tool is brought into view and focused (below lg,
  // in the page tools' sheet, which opens for it as the pages come in).
  useEffect(() => {
    // Once, with the pages just added: when the panel shows no such button
    // (several pages selected), nothing moves.
    const selector = toolNext.current
    if (!selector) return
    toolNext.current = null
    const button = rail.current?.querySelector<HTMLElement>(selector)
    if (!button) return
    button.scrollIntoView({ block: 'center' })
    button.focus({ preventScroll: true })
  }, [pages])

  // The check for hidden text (#209): opened from the More menu, or by its
  // task page once the pages are in.
  const [leakOpen, setLeakOpen] = useState(false)
  const checkLeaks = useCallback<CheckLeaks>(async (bytesId, pdfPages, onPage) => {
    const { checkPdfLeaks } = await import('./import/leakCheck')
    return checkPdfLeaks(assetStore.get(bytesId), pdfPages, onPage)
  }, [])
  const leaks = useLeakCheck(checkLeaks)
  const startLeaks = leaks.start
  const checkPages = useCallback(() => {
    startLeaks(leakTargets(pages, assets))
  }, [assets, pages, startLeaks])
  const showLeaks = useCallback(() => {
    checkPages()
    setLeakOpen(true)
  }, [checkPages])
  // What the files carry besides what shows (#210): from the More menu, or
  // the remove-metadata task page.
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const inspectPdf = useCallback<InspectPdf>(async (bytesId) => {
    const { inspectPdf: inspect } = await import('./import/hiddenData')
    return inspect(assetStore.get(bytesId))
  }, [])
  const bytesOf = useCallback((bytesId: string) => assetStore.get(bytesId), [])
  const hidden = useHiddenData(inspectPdf, bytesOf)
  const startHidden = hidden.start
  const showHidden = useCallback(() => {
    startHidden(hiddenFiles(pages, assets))
    setHiddenOpen(true)
  }, [assets, pages, startHidden])
  // Who signed the PDFs, and whether they changed since (#220): from the
  // More menu, or the check-signatures task page.
  const [signaturesOpen, setSignaturesOpen] = useState(false)
  const readSignatures = useCallback(async (file: HiddenFile) => {
    // An unlocked copy isn't the file that was signed (the dialog says so).
    if (file.format !== 'pdf' || file.converted || file.unlocked) return []
    const { checkPdfSignatures } = await import('./import/pdfSignatures')
    return checkPdfSignatures(assetStore.get(file.bytesId))
  }, [])
  const signatures = useFileReport(readSignatures)
  const startSignatures = signatures.start
  const showSignatures = useCallback(() => {
    startSignatures(signatureFiles(pages, assets))
    setSignaturesOpen(true)
  }, [assets, pages, startSignatures])
  // Two versions of a document, word by word (#217): from the More menu, or
  // the compare-pdf task page.
  const [compareOpen, setCompareOpen] = useState(false)
  const readWords = useCallback<ReadWords>(async (bytesId) => {
    const { readPdfWords } = await import('./import/pdfCompare')
    return readPdfWords(assetStore.get(bytesId))
  }, [])
  const drawComparePage = useCallback<DrawPage>(async (bytesId, page) => {
    const { drawPdfPage } = await import('./import/pdfCompare')
    return drawPdfPage(assetStore.get(bytesId), page, 1200)
  }, [])
  const comparePictures = useCallback<ComparePictures>(async (older, newer, onPage) => {
    const { comparePdfPictures } = await import('./import/pdfCompare')
    return comparePdfPictures(assetStore.get(older), assetStore.get(newer), onPage)
  }, [])
  const drawOverlay = useCallback<DrawOverlay>(async (older, newer, page) => {
    const { drawPictureOverlay } = await import('./import/pdfCompare')
    return drawPictureOverlay(assetStore.get(older), assetStore.get(newer), page)
  }, [])
  const saveMarkup = useCallback<SaveMarkup>(
    async (bytesId, notes, name) => {
      const file = await markUpPdf(assetStore.get(bytesId), notes)
      deps.download(
        new Blob([file as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        markupFilename(name),
      )
    },
    [deps],
  )
  const showCompare = useCallback(() => {
    setCompareOpen(true)
  }, [])
  useEffect(() => {
    const report = reportNext.current
    if (!report || pages.length === 0) return
    reportNext.current = null
    if (report === 'leaks') showLeaks()
    else if (report === 'signatures') showSignatures()
    else if (report === 'compare') showCompare()
    else showHidden()
  }, [pages, showCompare, showHidden, showLeaks, showSignatures])

  const workspace = pages.length > 0 || importing !== null

  /** Some page shows a PDF page with form fields: the export can keep them fillable. */
  const hasForm = pages.some((p) => picturesOf(p).some((slot) => assets[slot.assetId]?.form))
  const hasComments = pages.some((p) =>
    picturesOf(p).some((slot) => assets[slot.assetId]?.comments),
  )
  /**
   * The workspace toolbar: one bar in the header wider than a phone; on a
   * phone, its top part there and the dock along the bottom (DocumentBar).
   */
  const documentBar = (part: BarPart) => (
    <DocumentBar
      part={part}
      settings={settings}
      pageCount={pages.length}
      canUndo={canUndo}
      canRedo={canRedo}
      exporting={exporting}
      onSettings={onSettings}
      onUndo={onUndo}
      onRedo={onRedo}
      onRotateAll={(by) => {
        act({ type: 'rotateAll', by })
      }}
      onAutoRotate={() => {
        void autoRotate(orderScope ?? pages.map((p) => p.id))
      }}
      rotating={rotating}
      duplex={duplex}
      orderScope={orderScope?.length ?? null}
      onArrange={onArrange}
      blankAfter={blankAfter < 0 ? null : blankAfter + 1}
      onInsertBlank={onInsertBlank}
      onStartOver={onStartOver}
      keepWork={keepWork}
      onKeepWork={onKeepWork}
      onShowSent={showSent}
      onCheckLeaks={showLeaks}
      onShowHidden={showHidden}
      onCheckSignatures={showSignatures}
      onCompare={showCompare}
      busy={importing !== null || straightening || autoCropping || rotating}
      onAdd={chooseFiles}
      {...(touch && { onTakePhoto: takePhoto })}
      {...(touch && deps.canScan && { onScan: scan })}
      onExport={() => void onExport()}
      onCancelExport={onCancelExport}
      estimate={estimate}
      lastExport={lastExport}
      password={password}
      onPassword={setPassword}
      passwordError={passwordError}
      signing={signing}
      hasForm={hasForm}
      hasComments={hasComments}
      split={split}
      onSplit={(patch) => {
        setSplit((current) => ({ ...current, ...patch }))
      }}
      selectedCount={selection.ids.length}
      selectedIds={selection.ids}
      plan={plan}
    />
  )

  return (
    // On a wide screen the window never scrolls: the header stays put and the
    // page grid and the inspector scroll on their own. On narrower screens the
    // page scrolls as usual, under the header pinned to the top (Chrome.tsx).
    <div className="relative flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <a
        href="#main"
        inert={sheet}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <Header
        {...(workspace && { onHome: () => void onHome(), onShowSent: showSent })}
        inert={sheet}
      >
        {workspace ? documentBar(phone ? 'top' : 'bar') : undefined}
      </Header>
      <LeaveConfirm dialog={leaveDialog} why={leaveWhy} onLeave={() => void leave()} />
      <SentDialog dialog={sentDialog} />
      <FormFill
        open={form !== null}
        fileName={form?.name ?? ''}
        fields={form?.fields ?? null}
        pageNames={formPageNames}
        failed={form?.failed ?? false}
        onApply={fillForm}
        onClose={closeForm}
      />
      <HiddenData
        open={hiddenOpen}
        onClose={() => {
          setHiddenOpen(false)
        }}
        state={hidden.state}
        files={hiddenFiles(pages, assets)}
      />
      <SignatureCheck
        open={signaturesOpen}
        onClose={() => {
          setSignaturesOpen(false)
        }}
        state={signatures.state}
        files={signatureFiles(pages, assets)}
      />
      <PdfCompare
        open={compareOpen}
        onClose={() => {
          setCompareOpen(false)
        }}
        files={signatureFiles(pages, assets)}
        readWords={readWords}
        drawPage={drawComparePage}
        comparePictures={comparePictures}
        drawOverlay={drawOverlay}
        onSaveMarkup={saveMarkup}
        onAddFiles={chooseFiles}
      />
      <LeakCheck
        open={leakOpen}
        onClose={() => {
          setLeakOpen(false)
        }}
        onCheck={checkPages}
        state={leaks.state}
        targets={leakTargets(pages, assets)}
        onBlackOut={(patches) => {
          act({ type: 'transformPages', patches })
        }}
      />
      <main id="main" className="flex min-h-0 flex-1 flex-col">
        {!workspace ? (
          <div className="scroll-pane lg:overflow-y-auto">
            <EmptyState
              task={task}
              dock={phone}
              onChoose={chooseFiles}
              {...(touch && { onTakePhoto: takePhoto })}
              {...(touch && deps.canScan && { onScan: scan })}
              restore={
                offer && offer !== 'pending' && !discarding
                  ? {
                      ...offer,
                      busy: restoring,
                      onRestore: () => void onRestore(),
                      onDiscard,
                    }
                  : null
              }
            />
            <Footer />
            <TipButton />
          </div>
        ) : (
          <>
            <h1 className="sr-only">Collated: arrange pages and export a PDF</h1>
            <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col lg:flex-row">
              <section
                inert={sheet}
                aria-label="Pages"
                className="scroll-pane min-w-0 flex-1 px-4 py-6 sm:px-6 lg:overflow-y-auto lg:overscroll-contain lg:px-8"
              >
                {importing && (
                  <p className="label mb-4 text-ink-faint" aria-hidden="true">
                    Reading file {importing.file} of {importing.files}
                    {importing.pages &&
                      ` · page ${importing.pages.done} of ${importing.pages.total}`}
                    …
                  </p>
                )}
                {pages.length > 0 && (
                  <SelectionBar
                    count={pages.length}
                    selected={selection.ids.length}
                    selecting={selecting}
                    onSelecting={(on) => {
                      setSelecting(on)
                      announce(
                        on ? 'Select mode: tap pages to add or remove them.' : 'Select mode off.',
                      )
                    }}
                    onSelectAll={() => {
                      const next = selectAll(pages, selection)
                      setSelection(next)
                      announceSelection(next)
                    }}
                    onClear={() => {
                      setSelection(EMPTY_SELECTION)
                      announceSelection(EMPTY_SELECTION)
                    }}
                    {...(narrow && {
                      onOpen: () => {
                        setSheetFor(selection.anchor ?? selection.ids[0] ?? null)
                      },
                    })}
                  />
                )}
                {blankIds.length > 0 && (
                  <BlankPagesBar
                    count={blankIds.length}
                    busy={importing !== null}
                    onSelect={() => {
                      const next = { ids: blankIds, anchor: blankIds[0] ?? null }
                      setSelection(next)
                      if (blankIds.length > 1) announceSelection(next)
                      // Below lg their tools are a sheet: open it on them.
                      if (narrow) setSheetFor(blankIds[0] ?? null)
                    }}
                    onRemove={onRemoveBlank}
                  />
                )}
                <PageGrid
                  pages={pages}
                  assets={assets}
                  settings={settings}
                  selectedIds={selection.ids}
                  blankIds={blankIds}
                  selecting={selecting}
                  onSelect={onSelect}
                  onRotate={onRotate}
                  onRemove={onRemove}
                  onMove={onMove}
                  onMoveSelected={onMoveSelected}
                  onDragging={(on) => {
                    draggingPage.current = on
                  }}
                />
              </section>
              {/* Below lg: the inspector is a sheet over the pages, behind which
                  the rest of the workspace is dimmed and inert until it closes
                  (its button, Escape, or a tap on the dimmed pages). */}
              {sheet && (
                <div
                  className="fixed inset-0 z-40 bg-black/40 lg:hidden"
                  aria-hidden="true"
                  onClick={closeSheet}
                />
              )}
              <aside
                ref={rail}
                aria-label="Selected page"
                {...(sheet && { role: 'dialog', 'aria-modal': true })}
                className={cx(
                  'scroll-pane px-4 py-6 sm:px-6 lg:mr-4 lg:mb-4 lg:w-[23rem] lg:shrink-0 lg:overflow-y-auto lg:overscroll-contain lg:rounded-[1.125rem] lg:bg-paper lg:px-6 lg:shadow-panel',
                  sheet
                    ? 'sheet-up max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:mx-auto max-lg:max-h-[85dvh] max-lg:max-w-2xl max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:rounded-t-[1.375rem] max-lg:bg-paper max-lg:pt-0 max-lg:pb-[max(1.5rem,env(safe-area-inset-bottom))] max-lg:shadow-panel'
                    : 'max-lg:hidden',
                )}
              >
                {sheet && (
                  <div className="sticky top-0 z-10 -mx-4 flex h-12 items-end justify-end bg-paper px-2 sm:-mx-6 sm:px-4 lg:hidden">
                    <span
                      className="absolute top-2 left-1/2 h-1.5 w-9 -translate-x-1/2 rounded-full bg-control/60"
                      aria-hidden="true"
                    />
                    <IconButton
                      label="Close page tools"
                      large
                      onClick={closeSheet}
                      ref={sheetClose}
                      // Ahead of the dock's in the page: while the sheet is
                      // open, focus that has nowhere to go comes here.
                      data-focus-fallback
                    >
                      <CloseIcon />
                    </IconButton>
                  </div>
                )}
                {groupActions ? (
                  <GroupInspector
                    pages={pages.filter((p) => selection.ids.includes(p.id))}
                    assets={assets}
                    indices={pages.flatMap((p, i) => (selection.ids.includes(p.id) ? [i] : []))}
                    count={pages.length}
                    actions={groupActions}
                    straightening={straightening}
                  />
                ) : selected?.blank && blankActions ? (
                  <BlankInspector
                    page={selected}
                    like={sizeModel(pages, selectedIndex)}
                    assets={assets}
                    index={selectedIndex}
                    count={pages.length}
                    settings={settings}
                    actions={blankActions}
                  />
                ) : selected?.sheet && sheetActions ? (
                  <SheetInspector
                    page={{ ...selected, sheet: selected.sheet }}
                    assets={assets}
                    index={selectedIndex}
                    count={pages.length}
                    settings={settings}
                    actions={sheetActions}
                  />
                ) : selected && selectedAsset && inspectorActions ? (
                  <Inspector
                    page={selected}
                    asset={selectedAsset}
                    assets={assets}
                    index={selectedIndex}
                    count={pages.length}
                    settings={settings}
                    actions={inspectorActions}
                    straightening={straightening}
                    autoCropping={autoCropping}
                  />
                ) : (
                  <p className="text-sm text-ink-muted">
                    Select a page to rotate, straighten or scale it. Shift-click or ⌘/Ctrl-click to
                    select several.
                  </p>
                )}
              </aside>
            </div>
          </>
        )}
      </main>
      {workspace && phone && <div inert={sheet}>{documentBar('dock')}</div>}

      <input
        ref={fileInput}
        type="file"
        accept="image/*,.heic,.heif,.tif,.tiff,application/pdf,.pdf"
        multiple
        hidden
        data-testid="file-input"
        onChange={(event) => {
          const files = filesFrom(event.target.files)
          event.target.value = ''
          void addFiles(files)
        }}
      />
      {/* Take photo (#72): `capture` hands off to the system camera, so it
          needs no camera permission (only Scan pages, #118, asks for it).
          One shot per press; the button stays for the next page. */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="camera-input"
        onChange={(event) => {
          const files = filesFrom(event.target.files).map(namePhoto)
          event.target.value = ''
          void addFiles(files)
        }}
      />
      {scanning && (
        <ScanCamera
          auto={scanAuto}
          onAuto={(auto) => {
            setScanAuto(auto)
            saveScanAuto(deps.storage, auto)
          }}
          onShot={addShot}
          onTakePhoto={takePhoto}
          onClose={() => {
            setScanning(false)
          }}
          findPaper={deps.paperInFrame}
        />
      )}
      <p id="status" className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {locked && (
        <PdfPasswordPrompt
          key={locked.ask}
          name={locked.name}
          wrong={locked.wrong}
          onAnswer={locked.answer}
        />
      )}
      {shared.length > 0 && (
        <ShareConfirm
          files={shared}
          onAdd={() => {
            setShared([])
            void addIncoming(shared, 'share')
          }}
          onDismiss={() => {
            setShared([])
            announce('The shared files were not added.')
          }}
        />
      )}
      {savedImages && (
        <SaveImages
          key={savedImages.shareFailed ? 'retry' : 'first'}
          what={
            isDocumentFormat(savedImages.format)
              ? DOCUMENT_WORDS[savedImages.format].what
              : imagesWord(savedImages.files.length, savedImages.format)
          }
          text={isDocumentFormat(savedImages.format)}
          downloadLabel={savedImages.zip ? 'Download ZIP' : 'Download'}
          shareFailed={savedImages.shareFailed ?? false}
          onShare={() => {
            const ready = savedImages
            setSavedImages(null)
            deps.share(ready.files).then(
              () => {
                trackAll(ready.counts)
                announce('Shared.')
              },
              (error: unknown) => {
                // Closed without sharing: nothing to do.
                if (error instanceof DOMException && error.name === 'AbortError') return
                // A download now, long after the tap, may be blocked: ask again.
                setSavedImages({ ...ready, shareFailed: true })
              },
            )
          }}
          onDownload={() => {
            const name = saveImages(savedImages)
            setSavedImages(null)
            trackAll(savedImages.counts)
            announce(`Saved ${name ?? 'the images'}.`)
            flash(`Saved ${name ?? 'the images'}.`)
          }}
          onDismiss={() => {
            setSavedImages(null)
            announce(
              isDocumentFormat(savedImages.format)
                ? DOCUMENT_WORDS[savedImages.format].dismissed
                : 'The images were not saved.',
            )
          }}
        />
      )}
      <DropOverlay active={dragging} />
      {supportNote && notices.length === 0 && (
        <SupportPrompt
          onDismiss={() => {
            setSupportNote(false)
          }}
          onNever={() => {
            saveSupportPrompt(deps.storage, 'off')
            setSupportNote(false)
          }}
          onSupport={() => {
            saveSupportPrompt(deps.storage, 'off')
            setSupportNote(false)
          }}
        />
      )}
      <Notices items={notices} onDismiss={dismiss} onDismissAll={dismissAll} />
    </div>
  )
}
