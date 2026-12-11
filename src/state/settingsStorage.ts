import type { Settings } from '../core/model'
import { PAGE_NUMBER_START_MAX } from '../core/limits'
import { defaultOcrLanguage, isOcrLanguage } from '../core/ocrLanguages'
import { PAGE_SIZES, localeDefaults } from '../core/pageSizes'
import { NO_BATES, NO_HEADER_FOOTER } from '../core/margins'
import { NO_WATERMARK, WATERMARK_OPACITY_MIN } from '../core/watermark'

const KEY = 'collated:settings'

/**
 * Fresh settings for this visitor: their locale's paper and OCR language,
 * auto orientation, no margin.
 */
export const defaultSettings = (locale: string): Settings => {
  const { size, unit } = localeDefaults(locale)
  const preset = PAGE_SIZES.find((p) => p.id === size) ?? PAGE_SIZES[0]
  return {
    size,
    unit,
    custom: { width: preset?.width ?? 612, height: preset?.height ?? 792 },
    orientation: 'auto',
    margin: 0,
    title: '',
    author: '',
    subject: '',
    keywords: '',
    quality: 'original',
    maxBytes: null,
    imageDpi: 300,
    pageNumbers: { show: false, position: 'bottom-center', start: 1 },
    headerFooter: NO_HEADER_FOOTER,
    bates: NO_BATES,
    watermark: NO_WATERMARK,
    ocr: false,
    ocrLanguage: defaultOcrLanguage(locale),
    bookmarkFiles: false,
    pdfa: false,
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const finite = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

/**
 * Remembers page setup between visits — a convenience, so anything missing,
 * malformed or unreadable (private mode) falls back to the defaults. The
 * title, author, subject, keywords, header and footer, Bates numbers and
 * whether a form stays fillable are per-document and never stored, nor is the watermark's text (it names who a
 * copy was for) or its pages: only how it looks, starting off.
 */
export const loadSettings = (
  storage: Pick<Storage, 'getItem'> | undefined,
  locale: string,
): Settings => {
  const fallback = defaultSettings(locale)
  try {
    const raw: unknown = JSON.parse(storage?.getItem(KEY) ?? 'null')
    if (!isRecord(raw)) return fallback
    const size =
      PAGE_SIZES.some((p) => p.id === raw.size) || raw.size === 'custom' || raw.size === 'image'
        ? raw.size
        : fallback.size
    const custom = isRecord(raw.custom) ? raw.custom : {}
    const mark = isRecord(raw.watermark) ? raw.watermark : {}
    return {
      size: size as Settings['size'],
      unit: raw.unit === 'in' || raw.unit === 'mm' ? raw.unit : fallback.unit,
      orientation:
        raw.orientation === 'portrait' ||
        raw.orientation === 'landscape' ||
        raw.orientation === 'auto'
          ? raw.orientation
          : fallback.orientation,
      margin: Math.max(0, finite(raw.margin, fallback.margin)),
      custom: {
        width: finite(custom.width, fallback.custom.width),
        height: finite(custom.height, fallback.custom.height),
      },
      title: '',
      author: '',
      subject: '',
      keywords: '',
      headerFooter: NO_HEADER_FOOTER,
      bates: NO_BATES,
      quality:
        raw.quality === 'high' || raw.quality === 'balanced' || raw.quality === 'small'
          ? raw.quality
          : 'original',
      maxBytes:
        typeof raw.maxBytes === 'number' && Number.isFinite(raw.maxBytes) && raw.maxBytes > 0
          ? raw.maxBytes
          : null,
      ocr: raw.ocr === true,
      ocrLanguage: isOcrLanguage(raw.ocrLanguage) ? raw.ocrLanguage : fallback.ocrLanguage,
      bookmarkFiles: raw.bookmarkFiles === true,
      pdfa: raw.pdfa === true,
      imageDpi: Math.min(1200, Math.max(36, finite(raw.imageDpi, fallback.imageDpi))),
      pageNumbers: {
        show: isRecord(raw.pageNumbers) && raw.pageNumbers.show === true,
        position:
          isRecord(raw.pageNumbers) &&
          (raw.pageNumbers.position === 'bottom-right' || raw.pageNumbers.position === 'top-right')
            ? raw.pageNumbers.position
            : 'bottom-center',
        start: Math.min(
          PAGE_NUMBER_START_MAX,
          Math.max(0, Math.round(finite(isRecord(raw.pageNumbers) ? raw.pageNumbers.start : 1, 1))),
        ),
      },
      watermark: {
        ...NO_WATERMARK,
        position: mark.position === 'footer' ? 'footer' : 'diagonal',
        size: mark.size === 'small' || mark.size === 'large' ? mark.size : 'medium',
        opacity: Math.min(
          1,
          Math.max(WATERMARK_OPACITY_MIN, finite(mark.opacity, NO_WATERMARK.opacity)),
        ),
        colour:
          typeof mark.colour === 'string' && /^#[0-9a-f]{6}$/i.test(mark.colour)
            ? mark.colour.toLowerCase()
            : NO_WATERMARK.colour,
        flatten: mark.flatten === true,
      },
    }
  } catch {
    return fallback
  }
}

export const saveSettings = (storage: Pick<Storage, 'setItem'> | undefined, settings: Settings) => {
  try {
    const {
      title,
      author,
      subject,
      keywords,
      headerFooter,
      bates,
      watermark,
      keepForm,
      keepComments,
      ...rest
    } = settings
    const { show, text, pageIds, ...look } = watermark
    storage?.setItem(KEY, JSON.stringify({ ...rest, watermark: look }))
  } catch {
    /* storage full or blocked: the setting just won't persist */
  }
}

const KEEP_WORK_KEY = 'collated:keep-work'

/** Whether the document is kept on this device between visits (#74). On unless turned off. */
export const loadKeepWork = (storage: Pick<Storage, 'getItem'> | undefined): boolean => {
  try {
    return storage?.getItem(KEEP_WORK_KEY) !== 'off'
  } catch {
    return true
  }
}

export const saveKeepWork = (storage: Pick<Storage, 'setItem'> | undefined, keep: boolean) => {
  try {
    storage?.setItem(KEEP_WORK_KEY, keep ? 'on' : 'off')
  } catch {
    /* storage blocked: the choice lasts until the tab closes */
  }
}

const SCAN_AUTO_KEY = 'collated:scan-auto'

/** Whether the scan camera takes a steady page by itself (#118). On unless turned off. */
export const loadScanAuto = (storage: Pick<Storage, 'getItem'> | undefined): boolean => {
  try {
    return storage?.getItem(SCAN_AUTO_KEY) !== 'off'
  } catch {
    return true
  }
}

export const saveScanAuto = (storage: Pick<Storage, 'setItem'> | undefined, auto: boolean) => {
  try {
    storage?.setItem(SCAN_AUTO_KEY, auto ? 'on' : 'off')
  } catch {
    /* storage blocked: the choice lasts until the tab closes */
  }
}

const SUPPORT_PROMPT_KEY = 'collated:support-prompt'

/** The support note after an export comes back at most this often. */
export const SUPPORT_PROMPT_EVERY = 30 * 24 * 60 * 60 * 1000

/**
 * Whether to show the support note after a good export: not if it was turned
 * off, nor within a month of the last time. Only a date or `off` is kept,
 * never anything about the export.
 */
export const supportPromptDue = (
  storage: Pick<Storage, 'getItem'> | undefined,
  now: number,
): boolean => {
  try {
    const kept = storage?.getItem(SUPPORT_PROMPT_KEY)
    if (kept === 'off') return false
    const shown = Number(kept)
    return !kept || !Number.isFinite(shown) || now - shown >= SUPPORT_PROMPT_EVERY
  } catch {
    return true
  }
}

/** Notes when the support note was shown, or that it never should be again. */
export const saveSupportPrompt = (
  storage: Pick<Storage, 'setItem'> | undefined,
  shown: number | 'off',
) => {
  try {
    storage?.setItem(SUPPORT_PROMPT_KEY, String(shown))
  } catch {
    /* storage blocked: once a visit is the most it can come back */
  }
}
