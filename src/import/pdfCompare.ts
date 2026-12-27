import { joinHyphens, type DiffWord } from '../core/pdfDiff'
import { runBox, toFractions, wordsOf } from '../core/leaks'
import type { PicturePage } from '../core/markupNotes'
import { greyOf, type Grey } from '../core/pictureDiff'
import { pictureJobs } from './pictureJobs'
import { openPdf } from '../lib/pdfjs'

/** What comparing needs from one file (#217): its words in reading order, and how many pages. */
export interface PdfWords {
  pages: number
  words: DiffWord[]
}

/** Opens a PDF to keep open across steps; destroy `task` when done. */
const open = async (bytes: Uint8Array) => {
  const { pdfjs, task } = await openPdf(bytes)
  try {
    return { pdfjs, task, pdf: await task.promise }
  } catch (error) {
    void task.destroy()
    throw error
  }
}

/**
 * A PDF's words and where each sits, as pdf.js reads them for search and
 * copy (the same reading as text export, #214), on the device. Boxes are
 * fractions of the page as shown, its /Rotate included.
 */
export const readPdfWords = async (bytes: Uint8Array): Promise<PdfWords> => {
  const { pdfjs, task, pdf } = await open(bytes)
  try {
    const words: DiffWord[] = []
    /** Whether each word ends its line, for words a hyphen split across two. */
    const lineEnd: boolean[] = []
    for (let index = 0; index < pdf.numPages; index += 1) {
      const page = await pdf.getPage(index + 1)
      try {
        const viewport = page.getViewport({ scale: 1 })
        const content = await page.getTextContent()
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) {
            // pdf.js often marks a line's end on an empty item of its own.
            if ('hasEOL' in item && item.hasEOL && lineEnd.length > 0)
              lineEnd[lineEnd.length - 1] = true
            continue
          }
          const tx = pdfjs.Util.transform(viewport.transform, item.transform)
          const found = wordsOf(item.str)
          found.forEach((word, i) => {
            const box = runBox(tx, item.width, word.from, word.to)
            words.push({
              text: word.text,
              page: index,
              box: toFractions(box, viewport.width, viewport.height, 0.1),
            })
            lineEnd.push(i === found.length - 1 && item.hasEOL)
          })
        }
        // A page's last word ends its line too.
        if (lineEnd.length > 0) lineEnd[lineEnd.length - 1] = true
      } finally {
        page.cleanup()
      }
    }
    return { pages: pdf.numPages, words: joinHyphens(words, lineEnd) }
  } finally {
    void task.destroy()
  }
}

/** A page drawn for the comparison: a picture of it, and its shape. */
export interface DrawnPage {
  blob: Blob
  width: number
  height: number
}

/**
 * Draws one page, its long edge `edge` pixels, as the preview does (annotations included).
 * Each call opens the file afresh: the dialog draws at most two pages per change chosen, so
 * keeping documents open between calls (and closing them right) isn't worth it yet.
 */
export const drawPdfPage = async (
  bytes: Uint8Array,
  index: number,
  edge: number,
): Promise<DrawnPage> => {
  const { task, pdf } = await open(bytes)
  try {
    const page = await pdf.getPage(index + 1)
    const upright = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({
      scale: Math.min(3, edge / Math.max(upright.width, upright.height)),
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    try {
      await page.render({ canvas, viewport, background: '#ffffff' }).promise
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png')
      })
      if (!blob) throw new Error('The browser could not draw this PDF page.')
      return { blob, width: canvas.width, height: canvas.height }
    } finally {
      // Give the memory back now: Safari caps what all canvases may hold.
      canvas.width = 0
      canvas.height = 0
      page.cleanup()
    }
  } finally {
    void task.destroy()
  }
}

/** How wide pages are drawn to compare as pictures: fine enough for a word, quick enough for a long scan. */
export const PICTURE_WIDTH = 1000
/** Pages compared as pictures at most; the rest are left out, and the summary says so. */
export const MOST_PICTURE_PAGES = 60

type Doc = Awaited<ReturnType<typeof open>>['pdf']

/**
 * A page drawn in grey, `width` pixels wide and, if given, stretched to
 * `height` (so a newer page a little off in size still lines up).
 */
const greyPage = async (pdf: Doc, index: number, width: number, height?: number) => {
  const page = await pdf.getPage(index + 1)
  const upright = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: width / upright.width })
  const drawn = document.createElement('canvas')
  drawn.width = width
  drawn.height = Math.round(viewport.height)
  const out = document.createElement('canvas')
  try {
    await page.render({ canvas: drawn, viewport, background: '#ffffff' }).promise
    out.width = width
    out.height = height ?? drawn.height
    const context = out.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('The browser could not draw this PDF page.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, out.width, out.height)
    context.drawImage(drawn, 0, 0, out.width, out.height)
    const { data } = context.getImageData(0, 0, out.width, out.height)
    return greyOf(data, out.width, out.height)
  } finally {
    // Give the memory back now: Safari caps what all canvases may hold.
    for (const c of [drawn, out]) {
      c.width = 0
      c.height = 0
    }
    page.cleanup()
  }
}

const blank = (width: number, height: number): Grey => ({
  width,
  height,
  data: new Uint8Array(width * height).fill(255),
})

/** Both versions' page `older`/`newer` in grey, the same size; a page one hasn't is blank. */
const greyPair = async (a: Doc, b: Doc, older: number | null, newer: number | null) => {
  const first = older === null ? null : await greyPage(a, older, PICTURE_WIDTH)
  const second =
    newer === null ? null : await greyPage(b, newer, PICTURE_WIDTH, first?.height ?? undefined)
  const height = first?.height ?? second?.height ?? PICTURE_WIDTH
  return {
    a: first ?? blank(PICTURE_WIDTH, height),
    b: second ?? blank(PICTURE_WIDTH, height),
  }
}

export interface PictureCompare {
  pages: PicturePage[]
  /** Pages past `MOST_PICTURE_PAGES` were left out. */
  cut: boolean
}

/**
 * Two versions compared as pictures, page by page (#217): each pair drawn
 * the same size in grey, lined up, and the places whose ink differs found
 * (core/pictureDiff.ts). For scans, whose words can't be compared.
 */
export const comparePdfPictures = async (
  older: Uint8Array,
  newer: Uint8Array,
  onPage?: (done: number, total: number) => void,
): Promise<PictureCompare> => {
  const jobs = pictureJobs()
  const a = await open(older)
  try {
    const b = await open(newer)
    try {
      const all = Math.max(a.pdf.numPages, b.pdf.numPages)
      const total = Math.min(all, MOST_PICTURE_PAGES)
      const pages: PicturePage[] = []
      for (let i = 0; i < total; i += 1) {
        onPage?.(i, total)
        const olderPage = i < a.pdf.numPages ? i : null
        const newerPage = i < b.pdf.numPages ? i : null
        const pair = await greyPair(a.pdf, b.pdf, olderPage, newerPage)
        const { shift, areas } =
          olderPage !== null && newerPage !== null
            ? await jobs.diff(pair.a, pair.b, 30)
            : { shift: { dx: 0, dy: 0 }, areas: [] }
        pages.push({
          older: olderPage,
          newer: newerPage,
          areas,
          shift,
          width: pair.a.width,
          height: pair.a.height,
        })
      }
      return { pages, cut: all > total }
    } finally {
      void b.task.destroy()
    }
  } finally {
    void a.task.destroy()
    jobs.close()
  }
}

/**
 * One page of a comparison by pictures, the two versions laid over each
 * other (ink in both black, only in the older red, only in the newer blue).
 */
export const drawPictureOverlay = async (
  older: Uint8Array,
  newer: Uint8Array,
  page: PicturePage,
): Promise<DrawnPage> => {
  const jobs = pictureJobs()
  const a = await open(older)
  try {
    const b = await open(newer)
    try {
      const pair = await greyPair(a.pdf, b.pdf, page.older, page.newer)
      const rgba = await jobs.overlay(pair.a, pair.b, page.shift)
      const canvas = document.createElement('canvas')
      canvas.width = pair.a.width
      canvas.height = pair.a.height
      try {
        const context = canvas.getContext('2d')
        if (!context) throw new Error('The browser could not draw this PDF page.')
        context.putImageData(new ImageData(rgba, canvas.width, canvas.height), 0, 0)
        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/png')
        })
        if (!blob) throw new Error('The browser could not draw this PDF page.')
        return { blob, width: canvas.width, height: canvas.height }
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    } finally {
      void b.task.destroy()
    }
  } finally {
    void a.task.destroy()
    jobs.close()
  }
}
