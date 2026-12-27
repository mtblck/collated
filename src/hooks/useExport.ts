import { useCallback, useState, type RefObject } from 'react'
import type { AppDeps } from '../App'
import type { ExportState } from '../components/DocumentBar'
import type { DigitalId } from '../core/digitalId'
import type { DocState, Settings } from '../core/model'
import type { planExport, SplitOptions } from '../core/split'
import {
  EXCEL_TYPE,
  WORD_TYPE,
  excelFilename,
  imageFilename,
  partFilename,
  pdfFilename,
  textFilename,
  wordFilename,
  zipFilename,
} from '../core/filename'
import {
  DOCUMENT_WORDS,
  IMAGE_TYPES,
  type DocumentFormat,
  imageCompression,
  type ImageFormat,
  imagesWord,
  isDocumentFormat,
  isImageFormat,
} from '../core/imageExport'
import { imposition } from '../core/impose'
import { type Asset, isRedacted, type Page, pictureKey, picturesOf, type Slot } from '../core/model'
import { type OcrLanguage } from '../core/ocrLanguages'
import { buildOutline, sectionBefore } from '../core/outline'
import { NO_BATES, NO_HEADER_FOOTER } from '../core/margins'
import { localeDefaults } from '../core/pageSizes'
import { type OcrWord } from '../core/textLayer'
import { formatBytes } from '../core/units'
import { ExportCancelled } from '../export/exportPdf'
import { type Drawing } from '../lib/pageText'
import { isStaleBuild, STALE_BUILD_MESSAGE } from '../lib/staleBuild'
import { type Action, madeWith, trackAll } from '../lib/track'
import { saveSupportPrompt, supportPromptDue } from '../state/settingsStorage'
import { type ExportRun, useExportRun } from './useExportRun'
import type { useNotices } from './useNotices'

type Notices = ReturnType<typeof useNotices>

/**
 * Export (#49): the PDF, pages as images (#117, ADR 0024), and text, Word or
 * Excel (#214, #221; ADR 0047, 0058), each built in the export worker from
 * the plan, with progress in `exporting`, Cancel, and what was saved said in
 * the status line. Images and documents made on a phone wait in
 * `savedImages` for a tap to share or download them. Nothing changes if the
 * document starts over meanwhile (`generation` moved).
 */
export const useExport = ({
  deps,
  doc,
  pages,
  assets,
  settings,
  plan,
  exportPages,
  split,
  touch,
  lockPassword,
  passwordError,
  digitalId,
  signReason,
  signPlace,
  generation,
  flash,
  notify,
  problemUp,
  announce,
  setStatus,
  setSupportNote,
  supportAskedRef,
}: {
  deps: AppDeps
  doc: DocState
  pages: DocState['pages']
  assets: DocState['assets']
  settings: Settings
  plan: ReturnType<typeof planExport>
  /** The pages the export takes, each once, in document order. */
  exportPages: DocState['pages']
  split: SplitOptions
  /** A touch screen: images and documents wait for a tap to share them. */
  touch: boolean
  /** The password the PDF is locked with, or '' for none. */
  lockPassword: string
  /** Why that password can't be used; the export stops on it. */
  passwordError: string | null
  digitalId: DigitalId | null
  signReason: string
  signPlace: string
  generation: RefObject<number>
  flash: Notices['flash']
  notify: Notices['notify']
  problemUp: Notices['problemUp']
  announce: (text: string) => void
  setStatus: (text: string) => void
  /** The support note after an export, once a visit at most. */
  setSupportNote: (shown: boolean) => void
  supportAskedRef: RefObject<boolean>
}) => {
  const [exporting, setExporting] = useState<ExportState>({ busy: false, done: 0, total: 0 })
  const { start: startExport, cancel: cancelExport } = useExportRun()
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

  /** Start over: nothing waiting to be saved, and no last export to report on. */
  const forgetExport = useCallback(() => {
    setSavedImages(null)
    setLastExport(null)
  }, [])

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
    [assets, deps, setStatus],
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
    [
      deps,
      doc,
      startExport,
      flash,
      notify,
      pages,
      plan,
      saveImages,
      settings,
      touch,
      generation,
      setStatus,
      setSupportNote,
    ],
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
    [
      deps,
      doc,
      startExport,
      flash,
      notify,
      pages,
      plan,
      readPages,
      settings,
      touch,
      generation,
      setStatus,
      setSupportNote,
    ],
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
        !supportAskedRef.current &&
        !problemUp() &&
        supportPromptDue(deps.storage, deps.now())
      ) {
        // Only after an export that went as asked, and never with a problem showing.
        supportAskedRef.current = true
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
    setStatus,
    setSupportNote,
    supportAskedRef,
  ])

  return {
    exporting,
    savedImages,
    setSavedImages,
    saveImages,
    lastExport,
    forgetExport,
    onExport,
    onCancelExport,
  }
}
