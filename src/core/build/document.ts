import { PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib'
import { PASSWORD_MAX_BYTES } from '../limits'
import type { Settings } from '../model'
import { makeArchival, xmlSafe } from '../pdfa'
import { ocrLanguageInfo } from '../ocrLanguages'
import type { BuildContext } from './context'

export const PRODUCER = 'Collated'

/** What the document says about itself: only what the person typed. */
export interface DocumentInfo {
  title: string
  author: string
  subject: string
  keywords: string
  /** The day it was made, with no time of day. */
  day: Date
}

/**
 * A new document with its information set: only what the person chose to
 * say, no default title and no tool URL, and the date without the time of
 * day. For PDF/A, only what its XMP can hold too.
 */
export const startDocument = async (settings: Settings, now: Date) => {
  const doc = await PDFDocument.create()
  const said = (value: string) => (settings.pdfa ? xmlSafe(value) : value).trim()
  const info: DocumentInfo = {
    title: said(settings.title),
    author: said(settings.author),
    subject: said(settings.subject),
    keywords: said(settings.keywords),
    day: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
  }
  if (info.title) doc.setTitle(info.title, { showInWindowTitleBar: true })
  if (info.author) doc.setAuthor(info.author)
  if (info.subject) doc.setSubject(info.subject)
  // As typed, in one string: pdf-lib would join a list with spaces.
  if (info.keywords) doc.setKeywords([info.keywords])
  doc.setCreator(PRODUCER)
  doc.setProducer(PRODUCER)
  doc.setCreationDate(info.day)
  doc.setModificationDate(info.day)
  return { doc, info }
}

/**
 * The password as PDF readers will compare it. The spec has readers prepare
 * passwords with SASLprep, which (for anything a person types) amounts to
 * NFKC; without it "café" typed on a Mac (e + combining accent) opens nothing
 * typed elsewhere. pdf-lib truncates silently past 127 bytes, so refuse that.
 */
export const pdfPassword = (password: string) => {
  const prepared = password.normalize('NFKC')
  if (new TextEncoder().encode(prepared).length > PASSWORD_MAX_BYTES) {
    throw new Error(
      'That password is too long for a PDF: use at most 127 bytes (about 60–120 characters).',
    )
  }
  return prepared
}

/**
 * Everything written once the pages are: the glyphless font's maps, the
 * document's language, PDF/A's XMP and intent, the password; then the bytes.
 */
export const finishDocument = async (
  ctx: BuildContext,
  info: DocumentInfo,
  wordsWritten: number,
) => {
  const { doc, input, pdfa } = ctx
  // Its maps list the characters written, so only now are they complete.
  ctx.glyphlessMade()?.finish()
  // Screen readers pick a voice by the document's language: the language OCR
  // read the text layer in, else English.
  const lang = wordsWritten ? ocrLanguageInfo(input.settings.ocrLanguage).tags[0] : 'en'
  doc.catalog.set(PDFName.of('Lang'), PDFString.of(lang))
  if (pdfa) {
    const { title, author, subject, keywords, day } = info
    makeArchival(doc, { title, author, subject, keywords, tool: PRODUCER, date: day })
  }

  if (input.password) {
    const password = pdfPassword(input.password)
    // Opening needs the password; once open, nothing is restricted (it's a
    // lock on the file, not DRM). The owner password is random and discarded.
    const owner = new Uint8Array(24)
    crypto.getRandomValues(owner)
    doc.encrypt({
      userPassword: password,
      ownerPassword: Array.from(owner, (b) => b.toString(16).padStart(2, '0')).join(''),
      permissions: {
        printing: 'highResolution',
        modifying: true,
        copying: true,
        annotating: true,
        fillingForms: true,
        contentAccessibility: true,
        documentAssembly: true,
      },
    })
  }

  return doc.save({ useObjectStreams: true })
}
