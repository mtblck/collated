/**
 * What the mark editor's gestures and keys do to a mark, and how it names
 * and describes marks out loud: pure, so the maths is tested without a
 * browser. The editor (components/MarkEditor.tsx) only reads the pointer,
 * calls these and keeps the result.
 */
import { FIELD_KIND_NAMES, fieldName, isFieldMark, sizeLimits, sizeOf, withSize } from './marks'
import type { Mark } from './model'

/** How far (px) a press can move and still count as a tap. */
export const TAP_SLOP = 8
/** Keyboard and button steps: a nudge, and with Shift a stride. */
export const MOVE_STEP = 0.005
export const MOVE_STRIDE = 0.05
export const SIZE_STEP = 1.1
export const TURN_STEP = 1
export const TURN_STRIDE = 5

export type Gesture =
  | { kind: 'move' | 'size' | 'turn'; id: string; from: Mark; x: number; y: number; moved: boolean }
  | { kind: 'pinch'; id: string; from: Mark; distance: number; angle: number }
  | { kind: 'tap'; x: number; y: number; moved: boolean }
  /** A pen stroke being drawn (#218): its points, as fractions of the page. */
  | { kind: 'draw'; points: { x: number; y: number }[] }

/** A point on screen, in px. */
export interface ScreenPoint {
  x: number
  y: number
}

/** The page's box on screen, in px. */
export interface ScreenBox {
  left: number
  top: number
  width: number
  height: number
}

/** Two fingers on screen: how far apart, and the line between them in degrees. */
export interface Fingers {
  distance: number
  angle: number
}

export const fingersOf = (a: ScreenPoint, b: ScreenPoint): Fingers => ({
  distance: Math.hypot(b.x - a.x, b.y - a.y),
  angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
})

/** A point on screen as fractions of the page. */
export const pageFraction = (point: ScreenPoint, box: ScreenBox): ScreenPoint => ({
  x: (point.x - box.left) / box.width,
  y: (point.y - box.top) / box.height,
})

/** An angle in degrees brought within ±180°, the short way round. */
export const shortTurn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180

/** A field's and a highlight's corner sizes their width and height apart. */
const sizedApart = (mark: Mark) => isFieldMark(mark) || mark.kind === 'highlight'

/**
 * The mark as a drag of its body (`move`), corner (`size`) or knob (`turn`)
 * from the gesture's start to `point` leaves it; not cleaned (`cleanMark`).
 * Null when it can't tell: a corner grabbed right on the mark's middle.
 */
export const dragged = (
  g: Extract<Gesture, { kind: 'move' | 'size' | 'turn' }>,
  point: ScreenPoint,
  box: ScreenBox,
): Mark | null => {
  const { from } = g
  if (g.kind === 'move')
    return {
      ...from,
      x: from.x + (point.x - g.x) / box.width,
      y: from.y + (point.y - g.y) / box.height,
    }
  const c = { x: box.left + from.x * box.width, y: box.top + from.y * box.height }
  if (g.kind === 'size' && sizedApart(from))
    // Its middle stays put, so the corner moves twice as far as the size grows.
    return {
      ...from,
      width: from.width + (2 * (point.x - g.x)) / box.width,
      height: from.height + (2 * (point.y - g.y)) / box.width,
    }
  if (g.kind === 'size') {
    const start = Math.hypot(g.x - c.x, g.y - c.y)
    const now = Math.hypot(point.x - c.x, point.y - c.y)
    return start > 0 ? withSize(from, (sizeOf(from) * now) / start) : null
  }
  const turned =
    (Math.atan2(point.y - c.y, point.x - c.x) - Math.atan2(g.y - c.y, g.x - c.x)) * (180 / Math.PI)
  return { ...from, angle: from.angle + shortTurn(turned) }
}

/** The mark as two fingers now leave it: sized by their spread, turned with them. */
export const pinched = (g: Extract<Gesture, { kind: 'pinch' }>, fingers: Fingers): Mark | null =>
  g.distance === 0
    ? null
    : {
        ...g.from,
        ...withSize(g.from, sizeOf(g.from) * (fingers.distance / g.distance)),
        angle: g.from.angle + fingers.angle - g.angle,
      }

/** What a key does to the focused mark, with Shift (`stride`) for bigger steps. */
export type KeyAction =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'size'; by: number }
  | { kind: 'turn'; by: number }
  | { kind: 'remove' }

const MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

export const keyAction = (key: string, stride: boolean): KeyAction | null => {
  const move = MOVES[key]
  if (move) {
    const step = stride ? MOVE_STRIDE : MOVE_STEP
    return { kind: 'move', x: move[0] * step, y: move[1] * step }
  }
  if (key === '+' || key === '=') return { kind: 'size', by: stride ? SIZE_STEP ** 3 : SIZE_STEP }
  if (key === '-' || key === '_')
    return { kind: 'size', by: stride ? SIZE_STEP ** -3 : 1 / SIZE_STEP }
  if (key === '[' || key === '{') return { kind: 'turn', by: -(stride ? TURN_STRIDE : TURN_STEP) }
  if (key === ']' || key === '}') return { kind: 'turn', by: stride ? TURN_STRIDE : TURN_STEP }
  if (key === 'Delete' || key === 'Backspace') return { kind: 'remove' }
  return null
}

/** A field's or highlight's smaller side stops it shrinking, its larger side growing. */
export const atMinSize = (mark: Mark) =>
  (sizedApart(mark) ? Math.min(mark.width, mark.height) : sizeOf(mark)) <=
  sizeLimits(mark).min + 1e-9
export const atMaxSize = (mark: Mark) =>
  (sizedApart(mark) ? Math.max(mark.width, mark.height) : sizeOf(mark)) >=
  sizeLimits(mark).max - 1e-9

export const KIND_NAMES: Record<Mark['kind'], string> = {
  signature: 'Signature',
  picture: 'Picture',
  label: 'Stamp',
  text: 'Text',
  tick: 'Tick',
  cross: 'Cross',
  field: 'Field',
  highlight: 'Highlight',
  note: 'Note',
  ink: 'Pen drawing',
}

/** "Signature 1", "Tick 2": counted within its kind, in the order they were added. */
export const markName = (markId: string, list: readonly Mark[]) => {
  const mark = list.find((m) => m.id === markId)
  if (!mark) return ''
  // A form field by what it asks, else by its kind ("Text box 2").
  if (isFieldMark(mark)) {
    const label = fieldName(mark)
    if (label) return label
    const same = list.filter((m) => isFieldMark(m) && m.field === mark.field && !fieldName(m))
    return `${FIELD_KIND_NAMES[mark.field]} ${String(same.indexOf(mark) + 1)}`
  }
  const same = list.filter((m) => m.kind === mark.kind)
  return `${KIND_NAMES[mark.kind]} ${String(same.indexOf(mark) + 1)}`
}

/** A fraction as a percentage to one decimal place: "12.5%". */
export const percent = (n: number) => `${String(Math.round(n * 1000) / 10)}%`

/** What a mark says, where it is, its size and turn, as read out after each change. */
export const markWhere = (mark: Mark, pageWidth: number) => {
  const size =
    mark.kind === 'text' || mark.kind === 'label'
      ? `${String(Math.round(mark.size * pageWidth))} pt`
      : mark.kind === 'field' || mark.kind === 'highlight'
        ? `${String(Math.round(mark.width * pageWidth))} by ${String(Math.round(mark.height * pageWidth))} pt`
        : `${percent(mark.width)} of the page wide`
  const turned = mark.angle ? `, turned ${String(Math.round(mark.angle))}°` : ''
  const says =
    mark.kind === 'field'
      ? mark.label
        ? `${FIELD_KIND_NAMES[mark.field].toLowerCase()}, `
        : ''
      : mark.kind === 'text'
        ? `“${mark.text.trim() || 'empty'}”, `
        : mark.kind === 'label'
          ? `“${[mark.text.trim() || 'empty', mark.date].filter(Boolean).join(', ')}”, `
          : (mark.kind === 'note' || mark.kind === 'highlight') && mark.text.trim()
            ? `“${mark.text.trim()}”, `
            : mark.kind === 'note'
              ? '“empty”, '
              : ''
  return `${says}${percent(mark.x)} across, ${percent(mark.y)} down, ${size}${turned}`
}
