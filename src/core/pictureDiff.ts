import type { Redaction } from './model'

/**
 * Comparing two versions of a page as pictures (#217), for scans and other
 * pages with no words to compare. Pure, so it's tested without a canvas:
 * import/pdfCompare.ts draws both pages the same size in grey, and this lines
 * them up, finds the places whose ink differs and lays one over the other.
 */

/** A page drawn in grey: one byte a pixel, 0 black to 255 white, row by row. */
export interface Grey {
  width: number
  height: number
  data: Uint8Array
}

/** How far the newer page sits from the older one, in pixels: newer (x + dx, y + dy) is older (x, y). */
export interface Shift {
  dx: number
  dy: number
}

/** Darker than this is ink. */
export const INK = 160

/** A canvas's RGBA pixels in grey (by how bright each looks). */
export const greyOf = (rgba: Uint8ClampedArray, width: number, height: number): Grey => {
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i += 1) {
    const r = rgba[i * 4] ?? 255
    const g = rgba[i * 4 + 1] ?? 255
    const b = rgba[i * 4 + 2] ?? 255
    data[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b)
  }
  return { width, height, data }
}

/** `grey` made `by` times smaller each way, each pixel the mean of those it covers. */
export const shrink = (grey: Grey, by: number): Grey => {
  const width = Math.max(1, Math.floor(grey.width / by))
  const height = Math.max(1, Math.floor(grey.height / by))
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let sum = 0
      for (let j = 0; j < by; j += 1)
        for (let i = 0; i < by; i += 1)
          sum += grey.data[(y * by + j) * grey.width + x * by + i] ?? 255
      data[y * width + x] = Math.round(sum / (by * by))
    }
  return { width, height, data }
}

const at = (g: Grey, x: number, y: number) =>
  x < 0 || y < 0 || x >= g.width || y >= g.height ? 255 : (g.data[y * g.width + x] ?? 255)

/** How unlike `a` is `b` moved by `shift`, as the mean difference over `a`, every `step`th pixel. */
const unlike = (a: Grey, b: Grey, { dx, dy }: Shift, step: number) => {
  let sum = 0
  let n = 0
  for (let y = 0; y < a.height; y += step)
    for (let x = 0; x < a.width; x += step) {
      sum += Math.abs(at(a, x, y) - at(b, x + dx, y + dy))
      n += 1
    }
  return n === 0 ? 0 : sum / n
}

/**
 * Where `b` lines up best with `a`, within `reach` pixels each way: a scan
 * fed in a little higher or to one side still compares page with page.
 * Searched coarse to fine, so a reach of 40 costs about what 10 would.
 */
export const bestShift = (a: Grey, b: Grey, reach: number): Shift => {
  const by = reach >= 8 ? 4 : 1
  const small = by === 1 ? { a, b } : { a: shrink(a, by), b: shrink(b, by) }
  const r = Math.ceil(reach / by)
  let best: Shift = { dx: 0, dy: 0 }
  let least = unlike(small.a, small.b, best, 1)
  for (let dy = -r; dy <= r; dy += 1)
    for (let dx = -r; dx <= r; dx += 1) {
      const score = unlike(small.a, small.b, { dx, dy }, 1)
      // Ties keep the smaller move.
      if (score < least - 1e-9) {
        least = score
        best = { dx, dy }
      }
    }
  if (by === 1) return best
  // Then to the pixel, round the coarse answer.
  const coarse = { dx: best.dx * by, dy: best.dy * by }
  best = coarse
  least = unlike(a, b, coarse, 1)
  // A coarse step is `by` pixels, so the best is at most half that from the coarse answer.
  const near = by / 2
  for (let dy = coarse.dy - near; dy <= coarse.dy + near; dy += 1)
    for (let dx = coarse.dx - near; dx <= coarse.dx + near; dx += 1) {
      const score = unlike(a, b, { dx, dy }, 1)
      if (score < least - 1e-9) {
        least = score
        best = { dx, dy }
      }
    }
  return best
}

/** Each pixel of `g` that is ink, or has ink within `reach` pixels (so edges a pixel apart still match). */
const inkNear = (g: Grey, reach: number, shift: Shift = { dx: 0, dy: 0 }) => {
  const { width, height } = g
  const ink = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (at(g, x + shift.dx, y + shift.dy) < INK) ink[y * width + x] = 1
  if (reach === 0) return ink
  // Spread across, then down.
  const across = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let hit = 0
      for (let i = Math.max(0, x - reach); i <= Math.min(width - 1, x + reach) && !hit; i += 1)
        hit = ink[y * width + i] ?? 0
      across[y * width + x] = hit
    }
  const near = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let hit = 0
      for (let j = Math.max(0, y - reach); j <= Math.min(height - 1, y + reach) && !hit; j += 1)
        hit = across[j * width + x] ?? 0
      near[y * width + x] = hit
    }
  return near
}

export interface AreaOptions {
  /** The side of the squares counted, in pixels. */
  cell?: number
  /** The share of a square's pixels that must differ for it to count. */
  least?: number
  /** How far apart, in pixels, ink in the two may be and still match. */
  slack?: number
}

/**
 * The places where `b` (moved by `shift`) has ink `a` hasn't, or `a` has ink
 * `b` hasn't, as boxes in fractions of `a`. Counted in squares so the speckle
 * of a scan doesn't count, and squares that touch make one place.
 */
export const changedAreas = (
  a: Grey,
  b: Grey,
  shift: Shift,
  { cell = 16, least = 0.015, slack = 1 }: AreaOptions = {},
): Redaction[] => {
  const { width, height } = a
  const inkA = inkNear(a, 0)
  const inkB = inkNear(b, 0, shift)
  const nearA = inkNear(a, slack)
  const nearB = inkNear(b, slack, shift)
  const cols = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const counts = new Uint32Array(cols * rows)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      if ((inkA[i] && !nearB[i]) || (inkB[i] && !nearA[i])) {
        const c = Math.floor(y / cell) * cols + Math.floor(x / cell)
        counts[c] = (counts[c] ?? 0) + 1
      }
    }
  const most = cell * cell * least
  const changed = new Uint8Array(cols * rows)
  counts.forEach((n, i) => {
    if (n > most) changed[i] = 1
  })
  // Squares that touch, or nearly, are one place.
  const seen = new Uint8Array(cols * rows)
  const areas: Redaction[] = []
  for (let start = 0; start < changed.length; start += 1) {
    if (!changed[start] || seen[start]) continue
    seen[start] = 1
    const queue = [start]
    let [c0, r0, c1, r1] = [cols, rows, 0, 0]
    while (queue.length > 0) {
      const i = queue.pop() ?? 0
      const c = i % cols
      const r = Math.floor(i / cols)
      c0 = Math.min(c0, c)
      r0 = Math.min(r0, r)
      c1 = Math.max(c1, c)
      r1 = Math.max(r1, r)
      // Along a line further than across: a changed word and the rest of its line it pushed along are one place.
      for (let dr = -1; dr <= 1; dr += 1)
        for (let dc = -3; dc <= 3; dc += 1) {
          const nc = c + dc
          const nr = r + dr
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
          const n = nr * cols + nc
          if (changed[n] && !seen[n]) {
            seen[n] = 1
            queue.push(n)
          }
        }
    }
    areas.push({
      x0: (c0 * cell) / width,
      y0: (r0 * cell) / height,
      x1: Math.min(1, ((c1 + 1) * cell) / width),
      y1: Math.min(1, ((r1 + 1) * cell) / height),
    })
  }
  // Top to bottom, as a page is read.
  return areas.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0)
}

/** `area` (fractions of the older page) where it sits on the newer one, which is `shift` pixels off. */
export const onNewer = (area: Redaction, shift: Shift, width: number, height: number) => ({
  x0: Math.max(0, area.x0 + shift.dx / width),
  y0: Math.max(0, area.y0 + shift.dy / height),
  x1: Math.min(1, area.x1 + shift.dx / width),
  y1: Math.min(1, area.y1 + shift.dy / height),
})

/**
 * The two pages laid over each other, as RGBA: ink in both is black, ink only
 * in the older is red and ink only in the newer is blue.
 */
export const overlay = (a: Grey, b: Grey, shift: Shift): Uint8ClampedArray<ArrayBuffer> => {
  const out = new Uint8ClampedArray(a.width * a.height * 4)
  for (let y = 0; y < a.height; y += 1)
    for (let x = 0; x < a.width; x += 1) {
      const older = at(a, x, y)
      const newer = at(b, x + shift.dx, y + shift.dy)
      const i = (y * a.width + x) * 4
      out[i] = newer
      out[i + 1] = Math.min(older, newer)
      out[i + 2] = older
      out[i + 3] = 255
    }
  return out
}
