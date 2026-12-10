import type { Bates, HeaderFooter, MarginPosition, Settings } from './model'
import { pdfFilename } from './filename'
import { NUMBER_SIZE, bandInset, numberMark, type NumberMark } from './pageNumbers'
import { textWidth } from './watermark'

/** The smallest margin text shrinks to before it is left as it is. */
export const MARGIN_MIN_SIZE = 6
/** Room kept between two lines side by side in one margin. */
const GAP = 8
/** Between pieces that share one position, such as a footer and the page number. */
export const JOIN = '  ·  '

export const MARGIN_POSITIONS: readonly MarginPosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
]

export const NO_HEADER_FOOTER: HeaderFooter = {
  show: false,
  text: {
    'top-left': '',
    'top-center': '',
    'top-right': '',
    'bottom-left': '',
    'bottom-center': '',
    'bottom-right': '',
  },
}

export const BATES_DIGITS_MAX = 10
export const BATES_START_MAX = 999_999_999

export const NO_BATES: Bates = {
  show: false,
  prefix: '',
  suffix: '',
  digits: 6,
  start: 1,
  position: 'bottom-right',
}

/** "ABC000042": a page's Bates number. */
export const batesText = (bates: Bates, index: number) =>
  `${bates.prefix}${String(bates.start + index).padStart(bates.digits, '0')}${bates.suffix}`

/** What the header and footer's placeholders stand for in one file. */
export interface MarginFacts {
  /** How many pages the file has. */
  count: number
  /** The file's name without `.pdf`. */
  file: string
  /** The day of the export, "2026-12-10". */
  date: string
}

/** "2026-12-10": the local day, as `{date}` writes it. */
export const isoDay = (at: Date) =>
  [at.getFullYear(), at.getMonth() + 1, at.getDate()]
    .map((n, i) => String(n).padStart(i ? 2 : 4, '0'))
    .join('-')

/** A header or footer's text with its placeholders filled in. */
export const fillPlaceholders = (
  text: string,
  values: { page: number; pages: number; date: string; file: string },
) =>
  text.replace(/\{(page|pages|date|file)\}/g, (_, key: keyof typeof values) => String(values[key]))

/**
 * The text, cut short with an ellipsis if it's still wider than `room` at
 * `size`, so it doesn't run into its neighbours. Left whole when that would
 * leave less than three characters (a page number on a tiny page).
 */
const fitWithin = (text: string, size: number, room: number) => {
  if (textWidth(text, size) <= room) return text
  const chars = Array.from(text)
  while (chars.length && textWidth(`${chars.join('').trimEnd()}…`, size) > room) chars.pop()
  return chars.length < 3 ? text : `${chars.join('').trimEnd()}…`
}

/**
 * Everything printed in a page's margins (#212): the header and footer's
 * text, the Bates number and the page number, in that order where they share
 * a position. Each line sits in the margin band like page numbers do, and
 * shrinks to fit its share of the width (a third when the row has more than
 * one), down to `MARGIN_MIN_SIZE`; past that, a line sharing its row is
 * cut short with an ellipsis. The preview and the export both draw
 * exactly these.
 */
export const marginMarks = (
  settings: Pick<Settings, 'pageNumbers' | 'headerFooter' | 'bates'>,
  index: number,
  facts: MarginFacts,
  page: { width: number; height: number },
  margin: number,
): NumberMark[] => {
  const { pageNumbers, headerFooter, bates } = settings
  const pieces = new Map<MarginPosition, string[]>()
  const add = (at: MarginPosition, given: string) => {
    // One line, composed: control characters (a pasted tab or line break)
    // go, and accents join their letters as the font has them.
    const text = given
      .normalize('NFC')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .trim()
    if (text) pieces.set(at, [...(pieces.get(at) ?? []), text])
  }
  if (headerFooter.show) {
    const values = {
      page: pageNumbers.start + index,
      pages: pageNumbers.start + facts.count - 1,
      date: facts.date,
      file: facts.file,
    }
    for (const at of MARGIN_POSITIONS) add(at, fillPlaceholders(headerFooter.text[at], values))
  }
  if (bates.show) add(bates.position, batesText(bates, index))
  const number = numberMark(pageNumbers, index, page, margin)
  if (number) add(pageNumbers.position, number.text)

  const inset = bandInset(margin)
  const across = page.width - 2 * inset
  const marks: NumberMark[] = []
  for (const at of MARGIN_POSITIONS) {
    const said = pieces.get(at)
    if (!said) continue
    const joined = said.join(JOIN)
    const [row, side] = at.split('-') as ['top' | 'bottom', 'left' | 'center' | 'right']
    const shared = MARGIN_POSITIONS.filter((p) => p.startsWith(row) && pieces.has(p)).length > 1
    const room = shared ? (across - 2 * GAP) / 3 : across
    const width = textWidth(joined, NUMBER_SIZE)
    const size =
      width > room ? Math.max(MARGIN_MIN_SIZE, (NUMBER_SIZE * room) / width) : NUMBER_SIZE
    const text = shared ? fitWithin(joined, size, room) : joined
    const baseline = row === 'top' ? inset + size / 3 : page.height - inset + size / 3
    const x = side === 'left' ? inset : side === 'right' ? page.width - inset : page.width / 2
    marks.push({ text, x, baseline, align: side, size })
  }
  return marks
}

/** Whether any margin line sits along the foot (the footer watermark moves up a line). */
export const usesFoot = (marks: readonly NumberMark[], page: { height: number }) =>
  marks.some((mark) => mark.baseline > page.height / 2)

/** The placeholders' values for the preview: the file is named as the export will name it. */
export const marginFacts = (title: string, count: number, now = new Date()): MarginFacts => ({
  count,
  file: pdfFilename(title, now).replace(/\.pdf$/i, ''),
  date: isoDay(now),
})

/** "Bottom right": a position as the menus say it. */
export const positionName = (at: MarginPosition) => {
  const [row, side] = at.split('-') as [string, string]
  const name = `${row} ${side === 'center' ? 'centre' : side}`
  return name.charAt(0).toUpperCase() + name.slice(1)
}
