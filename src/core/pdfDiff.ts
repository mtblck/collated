import type { Redaction } from './model'

/**
 * Comparing two versions of a PDF word by word (#217). Pure, so it's tested
 * without pdf.js: import/pdfCompare.ts reads each file's words and where they
 * sit, and this finds what changed, as runs of words taken out of the older
 * version and put into the newer one.
 */

/** A word on a page, its box in fractions of the page as shown (like a black-out). */
export interface DiffWord {
  text: string
  /** The page it's on, from 0. */
  page: number
  box: Redaction
}

/** One place the versions differ: words taken out, words put in, or both. */
export interface Change {
  removed: DiffWord[]
  added: DiffWord[]
  /** Where it is in each version: the page of its words, or of the word before it. */
  olderPage: number
  newerPage: number
  /** The kept word just before it in each version, if any: where a side with no words of its own is shown. */
  olderNear?: Redaction
  newerNear?: Redaction
}

/** Matched as the same word: letters as typed, curly and straight quotes alike. */
export const wordKey = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—―]/g, '-')
    // "well-known" matches the "wellknown" a line-end hyphen leaves (see joinHyphens).
    .replace(/(?<=\p{L})-(?=\p{L})/gu, '')

/**
 * Joins a word split by a hyphen at the end of a line to the rest of it on
 * the next ("agree-" + "ment" is "agreement"), so text that only reflowed
 * isn't a change. `lineEnd[i]` says word i ends its line.
 */
export const joinHyphens = (
  words: readonly DiffWord[],
  lineEnd: readonly boolean[],
): DiffWord[] => {
  const out: DiffWord[] = []
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]
    if (!word) continue
    const next = words[i + 1]
    if (next && lineEnd[i] && /\p{L}[-‐\u00AD]$/u.test(word.text) && /^\p{L}/u.test(next.text)) {
      out.push({ ...word, text: word.text.slice(0, -1) + next.text })
      i += 1
    } else out.push(word)
  }
  return out
}

type Op =
  { kind: 'same'; a: number; b: number } | { kind: 'out'; a: number } | { kind: 'in'; b: number }

/**
 * The shortest way from `a` to `b` (Myers' diff), as each word kept, taken
 * out or put in, in order. Null when it takes more than `most` words taken
 * out or put in: the files are too different to say word by word.
 */
export const editScript = (
  a: readonly string[],
  b: readonly string[],
  most: number,
): Op[] | null => {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1
    endB -= 1
  }
  const n = endA - start
  const m = endB - start
  const same = (x: number, y: number) => a[start + x] === b[start + y]
  const ops: Op[] = []
  const head = () => {
    for (let i = 0; i < start; i += 1) ops.push({ kind: 'same', a: i, b: i })
  }
  const tail = () => {
    for (let i = 0; i < a.length - endA; i += 1)
      ops.push({ kind: 'same', a: endA + i, b: endB + i })
  }
  if (Math.abs(n - m) > most) return null

  // trace[d][k + d]: how far along `a` the furthest path with d edits on diagonal k gets.
  const trace: Int32Array[] = []
  let found = -1
  for (let d = 0; d <= Math.min(most, n + m); d += 1) {
    const v = new Int32Array(2 * d + 1)
    const prev = trace[d - 1]
    for (let k = -d; k <= d; k += 2) {
      let x: number
      if (d === 0) x = 0
      else if (k === -d || (k !== d && (prev?.[k - 1 + d - 1] ?? 0) < (prev?.[k + 1 + d - 1] ?? 0)))
        x = prev?.[k + 1 + d - 1] ?? 0
      else x = (prev?.[k - 1 + d - 1] ?? 0) + 1
      let y = x - k
      while (x < n && y < m && same(x, y)) {
        x += 1
        y += 1
      }
      v[k + d] = x
      if (x >= n && y >= m) found = d
    }
    trace.push(v)
    if (found >= 0) break
  }
  if (found < 0) return null

  // Walk back from the end, then put the steps in order.
  const middle: Op[] = []
  let x = n
  let y = m
  for (let d = found; d > 0; d -= 1) {
    const prev = trace[d - 1] ?? new Int32Array(0)
    const k = x - y
    const down = k === -d || (k !== d && (prev[k - 1 + d - 1] ?? 0) < (prev[k + 1 + d - 1] ?? 0))
    const pk = down ? k + 1 : k - 1
    const px = prev[pk + d - 1] ?? 0
    const py = px - pk
    while (x > px && y > py) {
      x -= 1
      y -= 1
      middle.push({ kind: 'same', a: start + x, b: start + y })
    }
    if (down) middle.push({ kind: 'in', b: start + py })
    else middle.push({ kind: 'out', a: start + px })
    x = px
    y = py
  }
  while (x > 0 && y > 0) {
    x -= 1
    y -= 1
    middle.push({ kind: 'same', a: start + x, b: start + y })
  }
  head()
  ops.push(...middle.reverse())
  tail()
  return ops
}

/** More than this many words taken out or put in, and the files are called too different. */
export const MOST_EDITS = 2000

/**
 * What changed from `older` to `newer`, in the newer version's order. Null
 * when they're too different to compare word by word.
 */
export const compareWords = (
  older: readonly DiffWord[],
  newer: readonly DiffWord[],
  most = MOST_EDITS,
): Change[] | null => {
  const ops = editScript(
    older.map((w) => wordKey(w.text)),
    newer.map((w) => wordKey(w.text)),
    most,
  )
  if (!ops) return null
  const changes: Change[] = []
  let olderPage = 0
  let newerPage = 0
  let olderNear: Redaction | undefined
  let newerNear: Redaction | undefined
  let open: Change | null = null
  for (const op of ops) {
    if (op.kind === 'same') {
      open = null
      olderPage = older[op.a]?.page ?? olderPage
      newerPage = newer[op.b]?.page ?? newerPage
      olderNear = older[op.a]?.box
      newerNear = newer[op.b]?.box
      continue
    }
    if (!open) {
      open = {
        removed: [],
        added: [],
        olderPage,
        newerPage,
        ...(olderNear && { olderNear }),
        ...(newerNear && { newerNear }),
      }
      changes.push(open)
    }
    if (op.kind === 'out') {
      const word = older[op.a]
      if (word) {
        if (open.removed.length === 0) open.olderPage = word.page
        open.removed.push(word)
      }
    } else {
      const word = newer[op.b]
      if (word) {
        if (open.added.length === 0) open.newerPage = word.page
        open.added.push(word)
      }
    }
  }
  return changes
}

/** A change's words as one line, shortened past `most` characters. */
export const wordsText = (words: readonly DiffWord[], most = 160) => {
  const text = words.map((w) => w.text).join(' ')
  return text.length > most ? `${text.slice(0, most - 1)}…` : text
}

/** The pages with changes, in the newer version, from 0. */
export const changedPages = (changes: readonly Change[]) => [
  ...new Set(changes.map((c) => c.newerPage)),
]

/**
 * Where a change is on one version's page `page`: its own words there, or
 * when it has none on that side, the kept word before it. Empty when
 * neither is known (the change starts the document).
 */
export const changeBoxes = (change: Change, side: 'older' | 'newer'): Redaction[] => {
  const words = side === 'older' ? change.removed : change.added
  const page = side === 'older' ? change.olderPage : change.newerPage
  const near = side === 'older' ? change.olderNear : change.newerNear
  const own = words.filter((w) => w.page === page).map((w) => w.box)
  return own.length > 0 ? own : near ? [near] : []
}

/** The strip of a page shown round a change: from `top` to `bottom`, fractions of its height. */
export interface Band {
  top: number
  bottom: number
}

/**
 * The strip of the page round some words, with room above and below, at
 * least `least` of the page tall, inside the page. Null when there are none.
 */
export const bandAround = (boxes: readonly Redaction[], least = 0.22, room = 0.06): Band | null => {
  if (boxes.length === 0) return null
  let top = Math.min(...boxes.map((b) => b.y0)) - room
  let bottom = Math.max(...boxes.map((b) => b.y1)) + room
  const grow = least - (bottom - top)
  if (grow > 0) {
    top -= grow / 2
    bottom += grow / 2
  }
  if (top < 0) {
    bottom = Math.min(1, bottom - top)
    top = 0
  }
  if (bottom > 1) {
    top = Math.max(0, top - (bottom - 1))
    bottom = 1
  }
  return { top, bottom }
}
