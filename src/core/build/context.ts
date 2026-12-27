import { PDFDocument, StandardFonts, type PDFFont } from '@cantoo/pdf-lib'
import { compressionFor, type Compression } from '../compression'
import { GlyphlessFont } from '../glyphless'
import { embedArchiveFont } from '../pdfa'
import { isoDay, type MarginFacts } from '../margins'
import { pdfFilename } from '../filename'
import type { BuildInput, BuildOptions } from './types'

/** What every step of one build shares: the document, its fonts and its sources. */
export interface BuildContext {
  input: BuildInput
  options: BuildOptions
  doc: PDFDocument
  compression: Compression | null
  /** PDF/A (#116): every font embedded, nothing encrypted, no PDF page copied. */
  pdfa: boolean
  /** What a header, footer or Bates number can say (#212). */
  facts: MarginFacts
  /**
   * One Helvetica for marks, the watermark, page numbers and the text layer;
   * for PDF/A, the embedded Arimo in its place (OCR words go in the glyphless font).
   */
  standardFont: () => Promise<PDFFont>
  /** The glyphless font for words Helvetica can't write (#94), made on first use. */
  glyphless: () => GlyphlessFont
  /** The glyphless font if any word needed it. */
  glyphlessMade: () => GlyphlessFont | undefined
  /** Each source PDF, parsed once however many of its pages are used. */
  source: (bytesId: string) => Promise<PDFDocument>
}

export const buildContext = (
  input: BuildInput,
  options: BuildOptions,
  doc: PDFDocument,
  now: Date,
): BuildContext => {
  const { settings } = input
  const pdfa = settings.pdfa
  if (pdfa && input.password) throw new Error('A PDF/A file can’t have a password.')
  let helvetica: Promise<PDFFont> | undefined
  let glyphless: GlyphlessFont | undefined
  const sources = new Map<string, Promise<PDFDocument>>()
  return {
    input,
    options,
    doc,
    compression:
      input.compression === undefined ? compressionFor(settings.quality) : input.compression,
    pdfa,
    facts: {
      count: input.pages.length,
      file: (input.fileName ?? pdfFilename(settings.title, now)).replace(/\.pdf$/i, ''),
      date: isoDay(now),
    },
    standardFont: () =>
      (helvetica ??= pdfa ? embedArchiveFont(doc) : doc.embedFont(StandardFonts.Helvetica)),
    glyphless: () => (glyphless ??= new GlyphlessFont(doc)),
    glyphlessMade: () => glyphless,
    source: (bytesId) => {
      let loaded = sources.get(bytesId)
      if (!loaded) {
        // An empty password opens the common "owner password only" PDFs, which
        // restrict editing but anyone may view.
        loaded = Promise.resolve(options.getBytes(bytesId)).then((bytes) =>
          PDFDocument.load(bytes, { password: '', updateMetadata: false }),
        )
        sources.set(bytesId, loaded)
      }
      return loaded
    },
  }
}
