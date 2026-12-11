/**
 * A PDF page's words as a document (#221, ADR 0058): headings, paragraphs,
 * lists, tables and pictures, worked out from where each piece of text sits,
 * its size and its font, for Word and Excel. Pure, so it's tested without
 * pdf.js: `export/pdfDocument.ts` reads the pages and hands their text runs
 * and picture boxes here.
 *
 * Everything is in page points, y down from the top. The rules are simple
 * and stated where they're applied; a page they don't fit still gives every
 * word, in reading order, as paragraphs.
 */

/** A piece of text as pdf.js reads it: one font, one baseline. */
export interface TextRun {
  text: string
  /** Left edge and baseline. */
  x: number
  y: number
  width: number
  /** Font size. */
  size: number
  bold: boolean
  italic: boolean
}

/** Where a picture is drawn on the page, and a key to its pixels. */
export interface PictureBox {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export interface LayoutPage {
  width: number
  height: number
  runs: readonly TextRun[]
  pictures: readonly PictureBox[]
}

/** Text of one style within a paragraph. */
export interface Span {
  text: string
  bold: boolean
  italic: boolean
}

export type Block =
  | {
      kind: 'paragraph'
      style: 'normal' | 'h1' | 'h2' | 'h3'
      spans: Span[]
      size: number
      /** Each line's text as the PDF set it (columns apart by tabs), for Excel. */
      lines?: string[]
    }
  | {
      kind: 'item'
      ordered: boolean
      spans: Span[]
      size: number
      list: number
      /** The number the PDF gave it (1 for a bullet or a letter it can't read). */
      start: number
      lines?: string[]
    }
  | { kind: 'table'; rows: string[][]; widths: number[] }
  | { kind: 'picture'; id: string; width: number; height: number }

export interface LayoutDocument {
  pages: Block[][]
  /** The size most of the words are set in. */
  bodySize: number
  /** The first page's size, for the document's paper. */
  paper: { width: number; height: number }
  /** The first page's text margins, for the document's margins. */
  margins: { left: number; right: number; top: number; bottom: number }
}

/** A line's pieces of text, split where a wide gap (a column or a table cell) falls. */
interface Segment {
  x0: number
  x1: number
  runs: TextRun[]
}

interface Line {
  y: number
  size: number
  x0: number
  x1: number
  segments: Segment[]
}

/** Runs on baselines this close (a share of the font size) are one line. */
const SAME_LINE = 0.4
/** A gap wider than this many font sizes splits a line into segments (columns or cells). */
const SEGMENT_GAP = 1.8
/** A gap wider than this share of the font size gets a space when runs are joined. */
const WORD_GAP = 0.12

const BULLET = /^[•◦▪▫‣⁃●○■□►▸–—\-*·•-]\s*/u
const NUMBERED = /^(\(?(\d{1,3}|[a-zA-Z]|[ivxlcIVXLC]{1,5})[.)])\s+/u

const isBlank = (s: string) => s.trim() === ''

/** Joins runs into text, with a space where the gap between them is a word gap. */
const joinRuns = (runs: readonly TextRun[]): Span[] => {
  const spans: Span[] = []
  let last: TextRun | undefined
  for (const run of runs) {
    let text = run.text
    if (last) {
      const gap = run.x - (last.x + last.width)
      const spaced = /\s$/u.test(last.text) || /^\s/u.test(text)
      if (!spaced && gap > WORD_GAP * Math.min(run.size, last.size)) text = ` ${text}`
    }
    const span = spans.at(-1)
    if (span?.bold === run.bold && span.italic === run.italic) span.text += text
    else spans.push({ text, bold: run.bold, italic: run.italic })
    last = run
  }
  return spans
}

const spanText = (spans: readonly Span[]) => spans.map((s) => s.text).join('')

/** Horizontal runs grouped into lines, top to bottom, each split into segments. */
export const linesOf = (runs: readonly TextRun[]): Line[] => {
  const kept = runs.filter((r) => !isBlank(r.text) && r.size > 0 && Number.isFinite(r.x + r.y))
  const sorted = [...kept].sort((a, b) => a.y - b.y || a.x - b.x)
  const groups: TextRun[][] = []
  for (const run of sorted) {
    const group = groups.at(-1)
    const first = group?.[0]
    if (group && first && Math.abs(run.y - first.y) <= SAME_LINE * Math.min(run.size, first.size))
      group.push(run)
    else groups.push([run])
  }
  return groups.map((group) => {
    group.sort((a, b) => a.x - b.x)
    const size = Math.max(...group.map((r) => r.size))
    const segments: Segment[] = []
    for (const run of group) {
      const segment = segments.at(-1)
      if (segment && run.x - segment.x1 <= SEGMENT_GAP * size) {
        segment.runs.push(run)
        segment.x1 = Math.max(segment.x1, run.x + run.width)
      } else segments.push({ x0: run.x, x1: run.x + run.width, runs: [run] })
    }
    const y = group.reduce((sum, r) => sum + r.y, 0) / group.length
    const x0 = segments[0]?.x0 ?? 0
    const x1 = Math.max(...segments.map((s) => s.x1))
    return { y, size, x0, x1, segments }
  })
}

/** Intervals that overlap (or nearly) merged: a table's columns from its cells. */
const columnsOf = (segments: readonly { x0: number; x1: number }[], slack: number) => {
  const sorted = [...segments].sort((a, b) => a.x0 - b.x0)
  const out: { x0: number; x1: number }[] = []
  for (const s of sorted) {
    const last = out.at(-1)
    if (last && s.x0 <= last.x1 + slack) last.x1 = Math.max(last.x1, s.x1)
    else out.push({ x0: s.x0, x1: s.x1 })
  }
  return out
}

/** A text flow: lines in reading order, or a table, with where it starts. */
type Piece =
  { kind: 'lines'; lines: Line[]; y: number } | { kind: 'table'; table: Block; y: number }

/**
 * Splits a page's lines into flows of text and tables. A run of two or more
 * lines that each have two or more segments is a table, unless it's two
 * columns of running text (long segments in exactly two columns, five lines
 * or more), which is read as the left column, then the right.
 */
const piecesOf = (lines: readonly Line[]): Piece[] => {
  const pieces: Piece[] = []
  let flow: Line[] = []
  const flush = () => {
    if (flow.length) pieces.push({ kind: 'lines', lines: flow, y: flow[0]?.y ?? 0 })
    flow = []
  }
  for (let i = 0; i < lines.length;) {
    const line = lines[i]
    if (!line) break
    if (line.segments.length < 2) {
      flow.push(line)
      i += 1
      continue
    }
    // The run of multi-segment lines from here, with short wrapped lines between them.
    let j = i
    const region: Line[] = []
    while (j < lines.length) {
      const next = lines[j]
      if (!next) break
      if (next.segments.length >= 2) {
        region.push(next)
        j += 1
        continue
      }
      const after = lines[j + 1]
      const before = region.at(-1)
      // A cell's text wrapped onto a second line: close under the row, with a row after it.
      if (
        before &&
        after &&
        after.segments.length >= 2 &&
        next.y - before.y <= 1.4 * next.size &&
        next.x0 > before.x0 + next.size
      ) {
        region.push(next)
        j += 1
        continue
      }
      break
    }
    const multi = region.filter((l) => l.segments.length >= 2)
    if (multi.length < 2) {
      // One line with gaps: text with tabs, kept in the flow.
      flow.push(...region)
      i = j
      continue
    }
    const size = Math.max(...region.map((l) => l.size))
    const columns = columnsOf(
      region.flatMap((l) => l.segments),
      0.5 * size,
    )
    const chars = (s: Segment) => spanText(joinRuns(s.runs)).length
    const prose =
      columns.length === 2 &&
      multi.length >= 5 &&
      multi.every((l) => l.segments.length === 2 && l.segments.every((s) => chars(s) >= 25))
    flush()
    if (prose) {
      const side = (k: number) =>
        region.map((l) => {
          const segments = l.segments.filter((s) => {
            const column = columns[k]
            return column !== undefined && s.x0 >= column.x0 - 1 && s.x1 <= column.x1 + 1
          })
          return { ...l, segments, x0: segments[0]?.x0 ?? l.x0 }
        })
      for (const k of [0, 1]) {
        const lines = side(k).filter((l) => l.segments.length)
        if (lines.length) pieces.push({ kind: 'lines', lines, y: lines[0]?.y ?? 0 })
      }
    } else {
      const rows: string[][] = []
      let last: Line | undefined
      for (const l of region) {
        const wrapped = last && l.segments.length < 2 && l.y - last.y <= 1.4 * l.size
        const row = wrapped ? rows.at(-1) : undefined
        const cells = row ?? columns.map(() => '')
        for (const s of l.segments) {
          const k = columns.findIndex((c) => s.x0 < c.x1 && s.x1 > c.x0)
          if (k < 0) continue
          const text = spanText(joinRuns(s.runs)).trim()
          cells[k] = cells[k] ? `${cells[k] ?? ''} ${text}` : text
        }
        if (!row) rows.push(cells)
        last = l
      }
      // Each column runs to the next one's start, so the gaps count too; the
      // last is as wide as its text, but not much narrower than the others.
      const raw = columns.map((c, k) => {
        const next = columns[k + 1]
        return next ? next.x0 - c.x0 : c.x1 - c.x0
      })
      const others = raw.slice(0, -1)
      const average = others.length ? others.reduce((a, b) => a + b, 0) / others.length : 1
      const end = raw.length - 1
      raw[end] = Math.max(raw[end] ?? 0, 0.6 * average)
      const total = raw.reduce((a, b) => a + b, 0) || 1
      pieces.push({
        kind: 'table',
        table: { kind: 'table', rows, widths: raw.map((w) => w / total) },
        y: region[0]?.y ?? 0,
      })
    }
    i = j
  }
  flush()
  return pieces
}

/** A paragraph or list item while it's being built. */
interface Draft {
  kind: 'paragraph' | 'item'
  ordered: boolean
  lines: Line[]
  /** Where an item's text starts, after its marker, so its next lines line up there. */
  indent: number
  /** An item's own number. */
  start: number
  spans: Span[]
}

/** The text of a line's segments, joined by tabs where they're apart. */
const lineSpans = (line: Line): Span[] => {
  const out: Span[] = []
  for (const [k, s] of line.segments.entries()) {
    const spans = joinRuns(s.runs)
    if (k > 0 && spans[0]) spans[0] = { ...spans[0], text: `\t${spans[0].text}` }
    out.push(...spans)
  }
  return out
}

const appendSpans = (to: Span[], spans: readonly Span[], joiner: string) => {
  const [first, ...rest] = spans
  if (!first) return
  const last = to.at(-1)
  const text = joiner + first.text
  if (last?.bold === first.bold && last.italic === first.italic) last.text += text
  else to.push({ ...first, text })
  to.push(...rest.map((s) => ({ ...s })))
}

/** Drops a list marker from the start of the spans. */
const unmark = (spans: Span[], marker: string) => {
  let left = marker.length
  while (left > 0 && spans[0]) {
    const first = spans[0]
    if (first.text.length <= left) {
      left -= first.text.length
      spans.shift()
    } else {
      spans[0] = { ...first, text: first.text.slice(left) }
      left = 0
    }
  }
  if (spans[0]) spans[0] = { ...spans[0], text: spans[0].text.replace(/^\s+/u, '') }
}

/** A list marker's number: 3 for "3." or "(c)", 1 when there's none or it's roman. */
const numberOf = (marker: string | undefined) => {
  if (!marker) return 1
  if (/^\d+$/u.test(marker)) return Math.max(1, Number(marker))
  if (/^[a-z]$/iu.test(marker) && !/^[ivxlc]$/iu.test(marker))
    return marker.toLowerCase().charCodeAt(0) - 96
  return 1
}

/**
 * Where a list item's words start after its marker: the next run when the
 * marker is a run of its own, otherwise the marker's share of its run.
 */
const wordsStart = (line: Line, markerLength: number) => {
  const runs = line.segments.flatMap((s) => s.runs)
  let left = markerLength
  for (const [k, run] of runs.entries()) {
    const length = run.text.length
    if (left < length) {
      // The words start inside this run (after any spaces).
      const skip = left + (/^\s*/u.exec(run.text.slice(left))?.[0].length ?? 0)
      if (skip >= length) return runs[k + 1]?.x ?? line.x0
      return run.x + (run.width * skip) / Math.max(length, 1)
    }
    left -= length
  }
  return line.x0
}

/** The lines of a text flow as paragraphs and list items. */
const draftsOf = (lines: readonly Line[]): Draft[] => {
  const drafts: Draft[] = []
  const widest = Math.max(...lines.map((l) => l.x1 - l.x0), 1)
  for (const line of lines) {
    const spans = lineSpans(line)
    const text = spanText(spans)
    const bullet = BULLET.exec(text)
    const number = bullet ? null : NUMBERED.exec(text)
    const marker = bullet ?? number
    const last = drafts.at(-1)
    const prev = last?.lines.at(-1)
    const step = prev ? line.y - prev.y : Infinity
    const close = prev !== undefined && step > 0 && step <= 1.6 * Math.max(line.size, prev.size)
    const sameSize = prev !== undefined && Math.abs(line.size - prev.size) <= 0.6
    // A line that stops well short of the others ends its paragraph.
    const prevText = prev ? spanText(lineSpans(prev)) : ''
    const ended =
      prev !== undefined && prev.x1 - prev.x0 < 0.7 * widest && /[.!?:;"”’)]$/u.test(prevText)
    // A line that carries on a paragraph from the same left edge isn't an
    // item, even if it starts like one ("…in Section" / "4. The tenant…").
    const carriesOn =
      last?.kind === 'paragraph' &&
      close &&
      sameSize &&
      !ended &&
      !prevText.endsWith(':') &&
      Math.abs(line.x0 - prev.x0) <= 0.5 * line.size
    if (marker && text.length > marker[0].length && !carriesOn) {
      const item: Draft = {
        kind: 'item',
        ordered: number !== null,
        lines: [line],
        indent: line.x0,
        start: numberOf(number?.[2]),
        spans,
      }
      unmark(item.spans, marker[0])
      item.indent = wordsStart(line, marker[0].length)
      drafts.push(item)
      continue
    }
    if (last && close && sameSize && !ended) {
      const fits =
        last.kind === 'item'
          ? Math.abs(line.x0 - last.indent) <= line.size
          : Math.abs(line.x0 - (last.lines[1]?.x0 ?? last.lines[0]?.x0 ?? line.x0)) <= 3 * line.size
      if (fits) {
        const joiner =
          /[A-Za-zÀ-ÿ]-$/u.test(spanText(last.spans)) && /^[a-zà-ÿ]/u.test(text) ? '' : ' '
        if (joiner === '') {
          const tail = last.spans.at(-1)
          if (tail) tail.text = tail.text.slice(0, -1)
        }
        appendSpans(last.spans, spans, joiner)
        last.lines.push(line)
        continue
      }
    }
    drafts.push({
      kind: 'paragraph',
      ordered: false,
      lines: [line],
      indent: line.x0,
      start: 1,
      spans,
    })
  }
  return drafts
}

/** Characters a page needs to be measured against its own body size. */
const OWN_BODY = 200
/** The most characters a heading has. */
const HEADING_LENGTH = 150

/** Counts characters per font size, to find the body size and the heading sizes. */
const sizeCounts = (pages: readonly LayoutPage[]) => {
  const counts = new Map<number, number>()
  for (const page of pages)
    for (const run of page.runs) {
      const size = Math.round(run.size * 2) / 2
      counts.set(size, (counts.get(size) ?? 0) + run.text.trim().length)
    }
  return counts
}

/** Running headers and footers: the same text (numbers aside) at the same height on most pages. */
const repeatedLines = (pages: readonly Line[][], heights: readonly number[]) => {
  const key = (line: Line, height: number) => {
    // Only near the top or bottom of the page.
    const edge = line.y < 0.12 * height || line.y > 0.88 * height
    return edge ? spanText(lineSpans(line)).replace(/\d+/gu, '#').trim() : null
  }
  // Each text's heights, a page apiece; it repeats where most pages have it
  // within 2pt of one height.
  const seen = new Map<string, number[][]>()
  pages.forEach((lines, p) => {
    for (const line of lines) {
      const k = key(line, heights[p] ?? 0)
      if (k === null) continue
      const ys = seen.get(k) ?? []
      ;(ys[p] ??= []).push(line.y)
      seen.set(k, ys)
    }
  })
  const need = Math.max(2, pages.length / 2)
  const at = new Map<string, number[]>()
  if (pages.length >= 2)
    for (const [k, ys] of seen) {
      const all = ys.flatMap((y) => y)
      const heightsSeen = all.filter(
        (y) => ys.filter((page) => page.some((v) => Math.abs(v - y) <= 2)).length >= need,
      )
      if (heightsSeen.length) at.set(k, heightsSeen)
    }
  return (line: Line, height: number) => {
    const k = key(line, height)
    return k !== null && (at.get(k) ?? []).some((y) => Math.abs(y - line.y) <= 2)
  }
}

/** Pictures worth keeping: not a scan under the page's words, not a speck. */
const keptPictures = (page: LayoutPage) =>
  page.pictures.filter((p) => {
    const area = p.width * p.height
    if (p.width < 16 || p.height < 16) return false
    // A picture over most of the page is the page itself (a scan with its text read).
    return area < 0.8 * page.width * page.height
  })

/**
 * The document the pages make: each page's blocks in reading order, with
 * headings told apart by size (the biggest sizes above the body size are
 * headings 1, 2 and 3; a short bold paragraph at body size is a heading 3),
 * running headers and footers left out, and lists numbered on.
 */
export const layoutDocument = (pages: readonly LayoutPage[]): LayoutDocument => {
  const counts = sizeCounts(pages)
  const commonest = (c: Map<number, number>) => [...c].sort((a, b) => b[1] - a[1])[0]?.[0]
  const bodySize = commonest(counts) ?? 11
  const sizes = [...counts.keys()].sort((a, b) => b - a)
  // Text inside a kept picture (a chart's labels) is in the picture already.
  const lineSets = pages.map((page) => {
    const pictures = keptPictures(page)
    return linesOf(
      page.runs.filter(
        (r) =>
          !pictures.some(
            (p) =>
              r.y > p.y &&
              r.y < p.y + p.height &&
              r.x >= p.x - 1 &&
              r.x + r.width <= p.x + p.width + 1,
          ),
      ),
    )
  })
  const isRepeated = repeatedLines(
    lineSets,
    pages.map((p) => p.height),
  )
  let list = 0
  let lastOrdered: boolean | null = null
  let previous: Block | undefined
  const out = pages.map((page, p) => {
    const lines = (lineSets[p] ?? []).filter((l) => !isRepeated(l, page.height))
    // A page with plenty of words of its own (a scan read by OCR, say) is
    // measured against its own body size, so its text isn't all headings.
    const own = sizeCounts([page])
    const pageBody =
      [...own.values()].reduce((a, b) => a + b, 0) >= OWN_BODY
        ? (commonest(own) ?? bodySize)
        : bodySize
    const headingSizes = sizes.filter((s) => s >= pageBody * 1.15)
    const pieces = piecesOf(lines)
    const placed: { y: number; block: Block }[] = []
    for (const piece of pieces) {
      if (piece.kind === 'table') {
        placed.push({ y: piece.y, block: piece.table })
        continue
      }
      for (const draft of draftsOf(piece.lines)) {
        const y = draft.lines[0]?.y ?? piece.y
        const size = Math.max(...draft.lines.map((l) => l.size))
        const lines = draft.lines.map((l) => spanText(lineSpans(l)))
        if (draft.kind === 'item') {
          placed.push({
            y,
            block: {
              kind: 'item',
              ordered: draft.ordered,
              spans: draft.spans,
              size,
              list: 0,
              start: draft.start,
              lines,
            },
          })
          continue
        }
        const rounded = Math.round(size * 2) / 2
        const text = spanText(draft.spans).trim()
        // A heading is short: a long block in big type is just big text.
        const level =
          draft.lines.length <= 3 && text.length <= HEADING_LENGTH
            ? headingSizes.indexOf(rounded)
            : -1
        const allBold = draft.spans.every((s) => s.bold || s.text.trim() === '')
        const style =
          level === 0
            ? 'h1'
            : level === 1
              ? 'h2'
              : level >= 2 ||
                  (allBold &&
                    draft.lines.length <= 2 &&
                    text.length <= 100 &&
                    !/[.,;]$/u.test(text))
                ? 'h3'
                : 'normal'
        placed.push({ y, block: { kind: 'paragraph', style, spans: draft.spans, size, lines } })
      }
    }
    // Text keeps its reading order (two columns included); each picture goes
    // before the first text below its top.
    for (const picture of [...keptPictures(page)].sort((a, b) => a.y - b.y)) {
      const at = placed.findIndex((b) => b.block.kind !== 'picture' && b.y > picture.y)
      placed.splice(at < 0 ? placed.length : at, 0, {
        y: picture.y,
        block: { kind: 'picture', id: picture.id, width: picture.width, height: picture.height },
      })
    }
    const blocks = placed.map((b) => b.block)
    // Consecutive items of one kind are one list, across a page break too;
    // anything between ends it.
    for (const block of blocks) {
      if (block.kind === 'item') {
        if (previous?.kind !== 'item' || lastOrdered !== block.ordered) list += 1
        block.list = list
        lastOrdered = block.ordered
      } else lastOrdered = null
      previous = block
    }
    return blocks
  })
  const first = pages[0]
  const firstLines = (lineSets[0] ?? []).filter((l) => first && !isRepeated(l, first.height))
  const paper = { width: first?.width ?? 612, height: first?.height ?? 792 }
  const margin = (n: number) => Math.min(Math.max(n, 36), 108)
  const margins =
    firstLines.length && first
      ? {
          left: margin(Math.min(...firstLines.map((l) => l.x0))),
          right: margin(first.width - Math.max(...firstLines.map((l) => l.x1))),
          top: margin(Math.min(...firstLines.map((l) => l.y - l.size))),
          bottom: margin(first.height - Math.max(...firstLines.map((l) => l.y))),
        }
      : { left: 72, right: 72, top: 72, bottom: 72 }
  return { pages: out, bodySize, paper, margins }
}
