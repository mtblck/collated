import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { LAYERED_EDGE, MAX_PDF_PAGES } from '../core/limits'
import type { Asset, QuarterTurns } from '../core/model'
import { formFields, type WidgetData } from '../core/formFields'
import { KEPT_COMMENTS } from '../core/comments'
import type { PdfImageInfo } from '../core/pdfImages'
import { assetStore } from './assetStore'
import { ImportError, THUMB_EDGE, fit, type Imported } from './importImage'

/**
 * pdf.js loads only when a PDF is dropped (~150 KB gzipped, plus its worker).
 * The legacy build, because pdf.js 6's modern build calls brand-new built-ins
 * (Map.prototype.getOrInsertComputed) that current Chromium and Safari
 * releases don't all have; the legacy build polyfills them.
 */
export const loadPdfJs = async () => {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

const toTurns = (degrees: number): QuarterTurns =>
  (((Math.round(degrees / 90) % 4) + 4) % 4) as QuarterTurns

const renderThumb = async (page: PDFPageProxy, width: number, height: number): Promise<Blob> => {
  const size = fit(width, height, THUMB_EDGE)
  const viewport = page.getViewport({ scale: size.width / width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  // White behind transparent pages, as they print.
  await page.render({ canvas, viewport, background: '#ffffff' }).promise
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new ImportError('The browser could not draw this PDF page.'))
      },
      'image/jpeg',
      0.85,
    )
  })
}

/**
 * One page drawn larger (long edge `maxEdge` px), for the page viewer. pdf.js
 * is already loaded if the PDF is in the document.
 */
export const renderPdfPage = async (bytes: Uint8Array, pageIndex: number, maxEdge: number) => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  const pdf = await task.promise
  try {
    const page = await pdf.getPage(pageIndex + 1)
    const upright = page.getViewport({ scale: 1 })
    const size = fit(upright.width * 4, upright.height * 4, maxEdge)
    const viewport = page.getViewport({ scale: size.width / upright.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('The browser could not draw this PDF page.'))
      }, 'image/png')
    })
  } finally {
    void task.destroy()
  }
}

/** Thumbnails of some of a PDF's pages (zero-based), as import makes them: after a form is filled in (#216). */
export const pdfThumbs = async (bytes: Uint8Array, pageIndexes: readonly number[]) => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  const pdf = await task.promise
  try {
    const thumbs: Blob[] = []
    for (const index of pageIndexes) {
      const page = await pdf.getPage(index + 1)
      const upright = page.getViewport({ scale: 1 })
      thumbs.push(await renderThumb(page, upright.width, upright.height))
      page.cleanup()
    }
    return thumbs
  } finally {
    void task.destroy()
  }
}

/**
 * Whether the preview hides anything on this page: content, an image, a
 * form or an annotation in a layer that's off by default. pdf.js marks each
 * of those in the page's operator list with the layer it belongs to, and
 * the canvas skips what `isVisible` says is off, so this is exactly what the
 * preview leaves out.
 */
const hidesContent = async (
  pdfjs: Awaited<ReturnType<typeof loadPdfJs>>,
  pdf: PDFDocumentProxy,
  page: PDFPageProxy,
) => {
  const config = await pdf.getOptionalContentConfig()
  // No layers: nothing can be off (pdf.js shows everything), so skip the scan.
  if ([...config].length === 0) return false
  const list = await page.getOperatorList()
  const seen = new Set<unknown>()
  const isList = (v: unknown): v is { fnArray: number[]; argsArray: unknown[] } =>
    typeof v === 'object' &&
    v !== null &&
    Array.isArray((v as { fnArray?: unknown }).fnArray) &&
    Array.isArray((v as { argsArray?: unknown }).argsArray)
  // Operator lists nested in arguments: tiling patterns carry their own.
  const nested = (value: unknown, depth: number): boolean => {
    if (depth > 6 || typeof value !== 'object' || value === null) return false
    if (isList(value)) return hides(value)
    if (Array.isArray(value)) return value.some((v) => nested(v, depth + 1))
    return false
  }
  const fontHides = (id: unknown) => {
    if (typeof id !== 'string' || !page.commonObjs.has(id)) return false
    const font = page.commonObjs.get(id) as { charProcOperatorList?: unknown } | null
    const procs = font?.charProcOperatorList
    if (!procs || typeof procs !== 'object') return false
    const lists = procs instanceof Map ? [...procs.values()] : Object.values(procs)
    return lists.some((l) => isList(l) && hides(l))
  }
  const hides = (ir: { fnArray: number[]; argsArray: unknown[] }): boolean => {
    if (seen.has(ir)) return false
    seen.add(ir)
    return ir.fnArray.some((fn, i) => {
      const args = (ir.argsArray[i] ?? []) as unknown[]
      if (fn === pdfjs.OPS.beginMarkedContentProps) {
        return args[0] === 'OC' && !config.isVisible(args[1])
      }
      // Type 3 glyphs are drawn from the font's own operator lists.
      if (fn === pdfjs.OPS.setFont && fontHides(args[0])) return true
      return nested(args, 0)
    })
  }
  return hides(list)
}

/**
 * A page that hides something, drawn as the preview shows it (a JPEG, long
 * edge `maxEdge`), so what's hidden can't reach the exported file; null if
 * it hides nothing and can be exported as it is. `hidden` alone answers
 * without drawing.
 */
export const layeredPage = async (
  bytes: Uint8Array,
  pageIndex: number,
  {
    maxEdge = LAYERED_EDGE,
    draw = true,
    force = false,
    annotations = true,
  }: {
    maxEdge?: number
    draw?: boolean
    force?: boolean
    /**
     * Off to draw only the page's content: what the export copies of a page
     * it embeds as vectors (#194), which leaves annotations and form fields out.
     */
    annotations?: boolean
  } = {},
): Promise<{ hidden: boolean; jpeg: Uint8Array | null }> => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  const pdf = await task.promise
  try {
    const page = await pdf.getPage(pageIndex + 1)
    if (!force && !(await hidesContent(pdfjs, pdf, page))) return { hidden: false, jpeg: null }
    if (!draw) return { hidden: true, jpeg: null }
    const upright = page.getViewport({ scale: 1 })
    const size = fit(upright.width * 5, upright.height * 5, maxEdge)
    const viewport = page.getViewport({ scale: size.width / upright.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    try {
      await page.render({
        canvas,
        viewport,
        background: '#ffffff',
        ...(annotations ? {} : { annotationMode: pdfjs.AnnotationMode.DISABLE }),
      }).promise
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b)
            else
              reject(
                new Error(`The browser could not draw page ${String(pageIndex + 1)} of a PDF.`),
              )
          },
          'image/jpeg',
          0.92,
        )
      })
      return { hidden: true, jpeg: new Uint8Array(await blob.arrayBuffer()) }
    } finally {
      // Give the memory back now: Safari caps what all canvases may hold.
      canvas.width = 0
      canvas.height = 0
    }
  } finally {
    void task.destroy()
  }
}

/**
 * Which pages of a PDF have any text of their own (#194), in one pass: a
 * character pdf.js can extract, visible or not, so a scanner's invisible OCR
 * layer counts. A page without any is a picture of a page, which OCR can read.
 */
export const pagesWithText = async (bytes: Uint8Array) => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  const pdf = await task.promise
  try {
    const found: boolean[] = []
    for (let index = 0; index < pdf.numPages; index++) {
      const page = await pdf.getPage(index + 1)
      const content = await page.getTextContent()
      found.push(content.items.some((item) => 'str' in item && item.str.trim() !== ''))
      page.cleanup()
    }
    return found
  } finally {
    void task.destroy()
  }
}

/**
 * Asks for the password of a PDF that needs one to open (#114): `wrong` when
 * the last one given didn't open it. Resolves with the password, or null to
 * skip the file.
 */
export type AskPassword = (wrong: boolean) => Promise<string | null>

export interface ImportPdfOptions {
  onPage?: (done: number, total: number) => void
  /** Without it, a PDF that needs a password is refused. */
  askPassword?: AskPassword
  /** A copy of the PDF that opens without the password (see `unlockPdf`). */
  unlock?: (bytes: Uint8Array, password: string) => Promise<Uint8Array>
  /** The pictures each page draws that the export can shrink, for the size estimate (#115). */
  inspect?: (bytes: Uint8Array) => Promise<PdfImageInfo[][]>
}

/** Turned down in the password prompt: the file isn't added. */
export const SKIPPED_LOCKED = 'Not added: it needs a password to open.'

/** The page as it shows, as a JPEG (long edge `LAYERED_EDGE`), for a PDF that couldn't be unlocked. */
const drawnPage = async (page: PDFPageProxy, width: number, height: number) => {
  const size = fit(width * 5, height * 5, LAYERED_EDGE)
  const viewport = page.getViewport({ scale: size.width / width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  try {
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b)
          else reject(new ImportError('The browser could not draw this PDF page.'))
        },
        'image/jpeg',
        0.92,
      )
    })
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/**
 * Reads a PDF into one asset per page. All pages share the file's bytes (kept
 * as they are: the export embeds the pages as vectors, so nothing is
 * rasterised). pdf.js renders the thumbnails with each page's /Rotate applied,
 * and the export applies the same rotation through `storedTurns`.
 *
 * A PDF that needs a password to open asks for it (`askPassword`) and keeps
 * an unlocked copy instead (`unlock`), so the export, the page viewer and
 * restored work never need the password again; it's never stored. If that
 * copy can't be made, each page comes in as a drawing of itself instead.
 */
export const importPdf = async (
  file: File,
  bytes: Uint8Array,
  newId: () => string,
  { onPage, askPassword, unlock, inspect }: ImportPdfOptions = {},
): Promise<Imported> => {
  const pdfjs = await loadPdfJs()
  const bytesId = newId()
  // pdf.js transfers (detaches) the buffer it's given, so hand it a copy.
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  /** The password that opened it, once one did; or that it was skipped. */
  const asked: { password: string | null; skipped: boolean } = { password: null, skipped: false }
  // Owner-password-only PDFs (print or copy restrictions) open without this.
  task.onPassword = (update: (password: string) => void, reason: number) => {
    if (!askPassword) {
      void task.destroy()
      return
    }
    askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD).then(
      (given) => {
        if (given === null) {
          asked.skipped = true
          void task.destroy()
          return
        }
        asked.password = given
        update(given)
      },
      () => {
        void task.destroy()
      },
    )
  }
  let pdf
  try {
    pdf = await task.promise
  } catch (error) {
    if (asked.skipped) throw new ImportError(SKIPPED_LOCKED)
    const name = error instanceof Error ? error.name : ''
    if (name === 'PasswordException' || task.destroyed) {
      throw new ImportError('This PDF needs a password to open. Remove the password and try again.')
    }
    throw new ImportError('This PDF couldn’t be read; it may be damaged.')
  }

  const assets: Asset[] = []
  const files: Imported['files'] = []
  try {
    // Checked before rendering anything: each page costs a thumbnail.
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new ImportError(
        `This PDF has ${pdf.numPages.toLocaleString('en-US')} pages; up to ${MAX_PDF_PAGES} can be added from one file. Split it and add the parts.`,
      )
    }
    let kept: Uint8Array | null = bytes
    const unlocked = asked.password !== null
    if (asked.password !== null) {
      kept = unlock ? await unlock(bytes, asked.password).catch(() => null) : null
      asked.password = null
    }
    if (kept) files.push({ id: bytesId, bytes: kept })
    // Read alongside the thumbnails; without it the estimate counts the whole file.
    const listing = kept && inspect ? inspect(kept).catch(() => null) : Promise.resolve(null)
    const base = file.name.replace(/\.pdf$/i, '') || 'PDF'
    for (let index = 0; index < pdf.numPages; index++) {
      const page = await pdf.getPage(index + 1)
      // getViewport applies /Rotate and the crop box: the page as it shows.
      const upright = page.getViewport({ scale: 1 })
      const thumb = await renderThumb(page, upright.width, upright.height)
      const name = pdf.numPages === 1 ? file.name : `${base} · p${index + 1}`
      // A page whose annotations can't be read just offers no form.
      const widgets = (await page
        .getAnnotations({ intent: 'display' })
        .catch(() => [])) as WidgetData[]
      const form = formFields([widgets]).length > 0
      const comments = widgets.some((a) => KEPT_COMMENTS.has(a.subtype ?? ''))
      const thumbUrl = assetStore.thumbUrl(thumb)
      if (kept) {
        assets.push({
          id: newId(),
          bytesId,
          pdfPage: index,
          name,
          width: upright.width,
          height: upright.height,
          format: 'pdf',
          storedTurns: toTurns(page.rotate),
          thumbUrl,
          byteLength: kept.byteLength,
          capturedAt: file.lastModified,
          ...(form ? { form: true as const } : {}),
          ...(comments ? { comments: true as const } : {}),
          ...(unlocked ? { unlocked: true as const } : {}),
        })
      } else {
        // Locked, and pdf-lib couldn't copy it: keep what pdf.js draws.
        const drawn = await drawnPage(page, upright.width, upright.height)
        const id = newId()
        files.push({ id, bytes: drawn.bytes })
        assets.push({
          id,
          bytesId: id,
          name,
          width: drawn.width,
          height: drawn.height,
          format: 'jpeg',
          storedTurns: 0,
          thumbUrl,
          byteLength: drawn.bytes.byteLength,
          capturedAt: file.lastModified,
        })
      }
      page.cleanup()
      onPage?.(index + 1, pdf.numPages)
    }
    const images = await listing
    if (images?.length === pdf.numPages) {
      for (const asset of assets) {
        const found = asset.pdfPage === undefined ? undefined : images[asset.pdfPage]
        if (found) asset.images = found
      }
    }
  } finally {
    await task.destroy()
  }
  if (assets.length === 0) throw new ImportError('This PDF has no pages.')
  return { assets, files }
}
