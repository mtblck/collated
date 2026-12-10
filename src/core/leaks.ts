import type { Redaction } from './model'

/**
 * The redaction check (#209, ADR 0042): text a PDF still holds where nobody
 * can see it. pdf.js draws the page and lists its text; a word whose place
 * on the drawing has no ink of its own is hidden, under a box drawn over it
 * (`covered`) or in the page's own colour, clipped away or set invisible
 * (`blended`). A word inside a redaction mark that was never applied is
 * `marked`: the mark says it's gone, but the text is still there and shows.
 * Pure helpers here; the drawing is in import/leakCheck.ts.
 */

export type LeakKind = 'covered' | 'blended' | 'marked'

export interface Leak {
  /** The words, as the PDF holds them. */
  text: string
  kind: LeakKind
  /** Where, as fractions of the upright page (like `Page.redactions`), padded a little. */
  box: Redaction
}

/** What one PDF page leaks; `pdfPage` is 0-based in its file. */
export interface PageLeaks {
  pdfPage: number
  leaks: Leak[]
}

/** A rectangle in canvas pixels. */
export interface PixelBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** How far a pixel's lightness must be from the region's usual one to be ink. */
export const INK_STEP = 32
/** Below this share of ink pixels, nothing is drawn there. Real words are 10% and more. */
export const INK_SHARE = 0.01
/** A region darker than this on average is under a box, not the page's own colour. */
export const DARK = 96
/** Smaller than this many pixels a side, a word can't be judged. */
export const MIN_PX = 4

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/**
 * The share of a region's pixels that differ from its usual lightness (the
 * median), and its mean lightness: what's drawn there, from an RGBA canvas.
 */
export const inkIn = (
  data: ArrayLike<number>,
  width: number,
  height: number,
  box: PixelBox,
): { ink: number; mean: number; pixels: number } => {
  const x0 = Math.max(0, Math.floor(box.x0))
  const y0 = Math.max(0, Math.floor(box.y0))
  const x1 = Math.min(width, Math.ceil(box.x1))
  const y1 = Math.min(height, Math.ceil(box.y1))
  const counts = new Uint32Array(256)
  let total = 0
  let sum = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4
      const l = Math.round(lum(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0))
      counts[l] = (counts[l] ?? 0) + 1
      sum += l
      total++
    }
  }
  if (total === 0) return { ink: 0, mean: 255, pixels: 0 }
  let median = 0
  for (let seen = 0; median < 256; median++) {
    seen += counts[median] ?? 0
    if (seen * 2 >= total) break
  }
  let ink = 0
  for (let l = 0; l < 256; l++) {
    if (Math.abs(l - median) > INK_STEP) ink += counts[l] ?? 0
  }
  return { ink: ink / total, mean: sum / total, pixels: total }
}

/** Whether a word's region shows nothing of it, and why; null when it shows. */
export const hiddenKind = ({ ink, mean }: { ink: number; mean: number }): LeakKind | null =>
  ink >= INK_SHARE ? null : mean < DARK ? 'covered' : 'blended'

/** A word worth judging: one with a letter or a digit. */
export const isWord = (text: string) => /[\p{L}\p{N}]/u.test(text)

/**
 * The words of a run of text, each with the share of the run it spans,
 * by length (pdf.js gives a run's width, not each glyph's).
 */
export const wordsOf = (text: string): { text: string; from: number; to: number }[] =>
  text.length === 0
    ? []
    : [...text.matchAll(/\S+/gu)].map((m) => ({
        text: m[0],
        from: m.index / text.length,
        to: (m.index + m[0].length) / text.length,
      }))

/**
 * A run of text's place on the drawing, from pdf.js's numbers: `tx` is the
 * run's transform already in canvas pixels (viewport × item), `width` its
 * length in pixels. The share `from`–`to` of the run, from a little above
 * its capitals to a little below its baseline, as an upright rectangle.
 */
export const runBox = (
  tx: readonly number[],
  width: number,
  from: number,
  to: number,
): PixelBox => {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = tx
  const size = Math.hypot(c, d)
  const angle = Math.atan2(b, a)
  const dir = { x: Math.cos(angle), y: Math.sin(angle) }
  const up = { x: Math.sin(angle), y: -Math.cos(angle) }
  const points = [from, to].flatMap((t) => {
    const px = e + dir.x * width * t
    const py = f + dir.y * width * t
    return [
      { x: px + up.x * size * 0.85, y: py + up.y * size * 0.85 },
      { x: px - up.x * size * 0.25, y: py - up.y * size * 0.25 },
    ]
  })
  return {
    x0: Math.min(...points.map((p) => p.x)),
    y0: Math.min(...points.map((p) => p.y)),
    x1: Math.max(...points.map((p) => p.x)),
    y1: Math.max(...points.map((p) => p.y)),
  }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Pixels → fractions of the page, padded by `pad` of the box's height each way. */
export const toFractions = (
  box: PixelBox,
  width: number,
  height: number,
  pad = 0.15,
): Redaction => {
  const p = (box.y1 - box.y0) * pad
  return {
    x0: clamp01((box.x0 - p) / width),
    y0: clamp01((box.y0 - p) / height),
    x1: clamp01((box.x1 + p) / width),
    y1: clamp01((box.y1 + p) / height),
  }
}

const area = (b: Redaction) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0)

const overlap = (a: Redaction, b: Redaction) =>
  area({
    x0: Math.max(a.x0, b.x0),
    y0: Math.max(a.y0, b.y0),
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
  })

/**
 * Neighbouring hidden words of one kind on one line become one finding, in
 * reading order as pdf.js gave them: same line when they overlap by half
 * their height, neighbours when the gap is under a line's height.
 */
export const mergeLeaks = (leaks: readonly Leak[]): Leak[] => {
  const out: Leak[] = []
  for (const leak of leaks) {
    const last = out.at(-1)
    if (last?.kind === leak.kind) {
      const a = last.box
      const b = leak.box
      const h = Math.min(a.y1 - a.y0, b.y1 - b.y0)
      const sameLine = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= h / 2
      const gap = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1)
      if (sameLine && gap < Math.max(a.y1 - a.y0, b.y1 - b.y0)) {
        out[out.length - 1] = {
          kind: last.kind,
          text: `${last.text} ${leak.text}`,
          box: {
            x0: Math.min(a.x0, b.x0),
            y0: Math.min(a.y0, b.y0),
            x1: Math.max(a.x1, b.x1),
            y1: Math.max(a.y1, b.y1),
          },
        }
        continue
      }
    }
    out.push(leak)
  }
  return out
}

/** Whether boxes on the page already cover nine tenths of a finding. */
export const isCoveredBy = (box: Redaction, redactions: readonly Redaction[]) => {
  const whole = area(box)
  if (whole === 0) return true
  const covered = redactions.reduce((sum, r) => sum + overlap(box, r), 0)
  return covered / whole >= 0.9
}

/**
 * Whether a finding is dealt with in what Collated will export. A page with
 * any black-out box goes in as a picture (ADR 0009), which keeps only what
 * shows: text under a box or in the page's colour doesn't. An unapplied
 * mark's words still show, so they need a box of their own.
 */
export const isDealtWith = (leak: Leak, redactions: readonly Redaction[] = []) =>
  isCoveredBy(leak.box, redactions) || (redactions.length > 0 && leak.kind !== 'marked')

/** The boxes that would deal with every finding not yet dealt with. */
export const boxesFor = (leaks: readonly Leak[], redactions: readonly Redaction[] = []) =>
  leaks.filter((l) => !isDealtWith(l, redactions)).map((l) => l.box)

/** Whether a word's middle lies in a rectangle (pixels). */
export const centreIn = (word: PixelBox, rect: PixelBox) => {
  const x = (word.x0 + word.x1) / 2
  const y = (word.y0 + word.y1) / 2
  return x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1
}
