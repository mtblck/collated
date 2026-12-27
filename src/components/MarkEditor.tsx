import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { SheetLayout } from '../core/geometry'
import {
  LABEL_MAX_LENGTH,
  LABEL_WORDS,
  MARK_ANGLE_LIMIT,
  TEXT_MAX_LENGTH,
  cleanMark,
  FIELD_KIND_NAMES,
  FIELD_LABEL_MAX_LENGTH,
  asFieldKind,
  hasColour,
  isFieldMark,
  isImageMark,
  markBox,
  markReady,
  markTextProblems,
  newField,
  newLabel,
  newPicture,
  newSignature,
  newStamp,
  newText,
  placedMarks,
  sizeLimits,
  fieldName,
  sizeOf,
  todayText,
  withSize,
} from '../core/marks'
import {
  HIGHLIGHT_COLOURS,
  PEN_COLOURS,
  COMMENT_MAX_LENGTH,
  inkFrom,
  isCommentMark,
  newHighlight,
  newNote,
  type DrawnStroke,
} from '../core/comments'
import type { Asset, FieldKind, InkMark, Mark } from '../core/model'
import type { NumberMark } from '../core/pageNumbers'
import type { Quad } from '../core/perspective'
import type { WatermarkMark } from '../core/watermark'
import { assetStore } from '../import/assetStore'
import { PICTURE_TYPES, pictureFromFile, type PictureBytes } from '../import/pictureMark'
import type { SavedSignature, SignatureStore } from '../state/signatureStore'
import { Button, IconButton } from './controls'
import {
  CalendarIcon,
  CheckIcon,
  CrossMarkIcon,
  MinusIcon,
  PictureIcon,
  PlusIcon,
  RotateLeftIcon,
  RotateRightIcon,
  SignIcon,
  StampIcon,
  FieldIcon,
  HighlightIcon,
  NoteIcon,
  PenIcon,
  TextIcon,
  TrashIcon,
} from './Icons'
import { PagePreview } from './PagePreview'
import { SignatureMaker } from './SignatureMaker'
import { cx } from './cx'

/** How far (px) a press can move and still count as a tap. */
const TAP_SLOP = 8
/** Keyboard and button steps: a nudge, and with Shift a stride. */
const MOVE_STEP = 0.005
const MOVE_STRIDE = 0.05
const SIZE_STEP = 1.1
const TURN_STEP = 1
const TURN_STRIDE = 5

/** Made this page load, so placing one again reuses its bytes and preview URL. */
const made = new Map<string, Asset>()

/** A PNG as a picture the document holds, its bytes kept like an imported image's. */
const pngAsset = (id: string, name: string, picture: PictureBytes): Asset => {
  const known = made.get(id)
  // Start over empties the asset store (revoking its URLs): make it again then.
  if (known && assetStore.has(id) && assetStore.thumbBlob(known.thumbUrl)) return known
  assetStore.putBytes(id, picture.png)
  const asset: Asset = {
    id,
    name,
    width: picture.width,
    height: picture.height,
    format: 'png',
    bytesId: id,
    storedTurns: 0,
    thumbUrl: assetStore.thumbUrl(
      new Blob([picture.png as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
    ),
    byteLength: picture.png.byteLength,
  }
  made.set(id, asset)
  return asset
}

/** A saved signature as a picture the document holds. */
const signatureAsset = (signature: SavedSignature): Asset =>
  pngAsset(`signature-${signature.id}`, 'Signature', signature)

type Gesture =
  | { kind: 'move' | 'size' | 'turn'; id: string; from: Mark; x: number; y: number; moved: boolean }
  | { kind: 'pinch'; id: string; from: Mark; distance: number; angle: number }
  | { kind: 'tap'; x: number; y: number; moved: boolean }
  /** A pen stroke being drawn (#218): its points, as fractions of the page. */
  | { kind: 'draw'; points: { x: number; y: number }[] }

/** The words menu's choice for typing your own. */
const OWN = ''
const isLabelWord = (text: string) => (LABEL_WORDS as readonly string[]).includes(text)

const percent = (n: number) => `${String(Math.round(n * 1000) / 10)}%`

const KIND_NAMES: Record<Mark['kind'], string> = {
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

/** Marks sized by a width and a height apart, from their corner: fields and highlights. */
const twoSided = (mark: Mark) => isFieldMark(mark) || mark.kind === 'highlight'
/** Marks that can be turned: not fields, highlights or notes, which PDF readers keep level. */
const turnable = (mark: Mark) => !twoSided(mark) && mark.kind !== 'note'
/** The colours a mark can take: highlighter colours for highlights and notes, pen colours for the rest. */
const coloursFor = (mark: Mark) =>
  mark.kind === 'highlight' || mark.kind === 'note' ? HIGHLIGHT_COLOURS : PEN_COLOURS

/**
 * The part of the screen the page can use: on a phone, the on-screen
 * keyboard covers the bottom of the layout viewport without shrinking it
 * (iOS, and Android Chrome by default), so the dialog follows the visual
 * viewport instead and the text being typed stays above the keyboard.
 */
const useVisibleHeight = () => {
  const [view, setView] = useState<{ height: number; top: number; keyboard: boolean } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const read = () => {
      // Zoomed in, the visual viewport is a magnifier, not what's left of the screen.
      if (Math.abs(vv.scale - 1) > 0.01) {
        setView(null)
        return
      }
      const keyboard = window.innerHeight - vv.height > 120
      setView(keyboard ? { height: vv.height, top: vv.offsetTop, keyboard } : null)
    }
    read()
    vv.addEventListener('resize', read)
    vv.addEventListener('scroll', read)
    return () => {
      vv.removeEventListener('resize', read)
      vv.removeEventListener('scroll', read)
    }
  }, [])
  return view
}

/**
 * Puts signatures (#111), text, dates, ticks and crosses (#112) on a page:
 * the page as it will print, with each mark drawn where the export puts it.
 * A native modal dialog that fills a phone's screen; nothing changes until
 * Apply, so the whole visit is one undo step.
 *
 * Every gesture has a one-finger or keyboard way too (WCAG 2.5.1, 2.5.7):
 * drag a mark to move it, its corner to size it, the knob above it to turn
 * it, or pinch with two fingers to do both; or tap the page to move the
 * selected one there, and use Smaller, Larger and the turn buttons; or the
 * arrow keys, + and −, [ and ] (Shift for bigger steps), Delete to remove.
 * Text is typed in a box under the page, which stays above a phone's
 * on-screen keyboard (`useVisibleHeight`).
 */
export const MarkEditor = ({
  title,
  sheet,
  thumbUrls,
  covers,
  watermark = null,
  margins = [],
  initial,
  start = 'sign',
  assets,
  store,
  onApply,
  onClose,
}: {
  title: string
  sheet: SheetLayout
  thumbUrls: readonly string[]
  covers?: readonly (readonly Quad[])[]
  watermark?: WatermarkMark | null
  margins?: readonly NumberMark[]
  initial: readonly Mark[]
  /** With nothing on the page yet: open the signature pad (`sign`), or the page itself (`fill`). */
  start?: 'sign' | 'fill'
  /** The document's assets: the pictures existing marks show. */
  assets: Readonly<Record<string, Asset>>
  store: SignatureStore
  /** The page's marks, and pictures they show that the document doesn't hold yet. */
  onApply: (marks: Mark[], added: Asset[]) => void
  onClose: () => void
}) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const textBox = useRef<HTMLTextAreaElement>(null)
  const pictureInput = useRef<HTMLInputElement>(null)
  const pictureButton = useRef<HTMLButtonElement>(null)
  const labelBox = useRef<HTMLInputElement>(null)
  const fieldLabel = useRef<HTMLInputElement>(null)
  const commentBox = useRef<HTMLTextAreaElement>(null)
  const penButton = useRef<HTMLButtonElement>(null)
  /** The pen (#218): while it's down, drawing on the page adds strokes to `penMark`. */
  const [pen, setPen] = useState(false)
  const penMark = useRef<string | null>(null)
  /** The stroke being drawn, shown as it's drawn. */
  const [stroke, setStroke] = useState<DrawnStroke | null>(null)
  /** The stamp whose words are being typed rather than picked. */
  const [ownWords, setOwnWords] = useState<string | null>(null)
  /** A list's choices as typed (blank lines and all), by field; its mark keeps the cleaned list. */
  const [optionsText, setOptionsText] = useState<Record<string, string>>({})
  const [pictureProblem, setPictureProblem] = useState<string | null>(null)
  /** A picture is being read: nothing else is added meanwhile, so it goes in its own spot. */
  const [reading, setReading] = useState(false)
  /** False once the editor has closed, so a picture read after that is dropped. */
  const open = useRef(true)
  const markRefs = useRef(new Map<string, HTMLButtonElement>())
  const [marks, setMarks] = useState<Mark[]>(() => [...initial])
  const [added, setAdded] = useState<Record<string, Asset>>({})
  const [selected, setSelected] = useState<string | null>(initial[0]?.id ?? null)
  // Signing an empty page starts by making or picking a signature.
  const [making, setMaking] = useState(start === 'sign' && initial.length === 0)
  const visible = useVisibleHeight()
  const [announcement, setAnnouncement] = useState('')
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<Gesture | null>(null)
  const focusNext = useRef<string | null>(null)
  /** The signature just placed from the maker, focused once it closes. */
  const placed = useRef<string | null>(null)
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const all = { ...assets, ...added }
  const { page } = sheet
  const current = marks.find((m) => m.id === selected)

  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
    open.current = true
    return () => {
      open.current = false
      clearTimeout(settle.current)
    }
  }, [])

  useEffect(() => {
    const key = focusNext.current
    focusNext.current = null
    if (key === 'add') addButton.current?.focus()
    else if (key === 'text') textBox.current?.focus()
    else if (key === 'label') labelBox.current?.focus()
    else if (key === 'picture') pictureButton.current?.focus()
    else if (key === 'field') fieldLabel.current?.focus()
    else if (key === 'comment') commentBox.current?.focus()
    else if (key === 'pen') penButton.current?.focus()
    else if (key) markRefs.current.get(key)?.focus()
  })

  const announce = (text: string, delay = 0) => {
    clearTimeout(settle.current)
    if (delay === 0) setAnnouncement(text)
    else
      settle.current = setTimeout(() => {
        setAnnouncement(text)
      }, delay)
  }

  /** "Signature 1", "Tick 2": counted within its kind, in the order they were added. */
  const nameOf = (markId: string, list: readonly Mark[] = marks) => {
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
  const where = (mark: Mark) => {
    const size =
      mark.kind === 'text' || mark.kind === 'label'
        ? `${String(Math.round(mark.size * page.width))} pt`
        : mark.kind === 'field' || mark.kind === 'highlight'
          ? `${String(Math.round(mark.width * page.width))} by ${String(Math.round(mark.height * page.width))} pt`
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

  const update = (markId: string, fn: (mark: Mark) => Mark, say = true) => {
    const mark = marks.find((m) => m.id === markId)
    if (!mark) return
    const next = cleanMark(fn(mark))
    setMarks((list) => list.map((m) => (m.id === markId ? next : m)))
    if (say) announce(`${nameOf(markId)}, ${where(next)}.`, 300)
  }

  const remove = (markId: string) => {
    const index = marks.findIndex((m) => m.id === markId)
    const rest = marks.filter((m) => m.id !== markId)
    setMarks(rest)
    const next = rest[Math.min(index, rest.length - 1)]
    setSelected(next?.id ?? null)
    focusNext.current = next?.id ?? 'add'
    announce(
      `${nameOf(markId)} removed. ${rest.length ? `${String(rest.length)} left` : 'Nothing on the page'}.`,
    )
  }

  /**
   * Where a new mark goes: the middle of the page, each one a little lower,
   * far enough apart on screen that their targets don't touch (WCAG 2.5.8).
   */
  const spot = () => {
    // Apart on screen: a target is 24 px tall at its smallest.
    // 40 px leaves room for the page to shrink a little as a field's settings open.
    const step = Math.max(0.06, 40 / Math.max(1, overlay.current?.clientHeight ?? 0))
    const steps = Math.max(1, Math.floor(0.5 / step))
    return { x: 0.5, y: Math.min(0.95, 0.4 + (marks.length % (steps + 1)) * step) }
  }

  const add = (mark: Mark, focus: 'mark' | 'text' | 'field' | 'comment') => {
    putPenDown(false)
    setPictureProblem(null)
    setMarks((list) => [...list, mark])
    setSelected(mark.id)
    focusNext.current = focus === 'mark' ? mark.id : focus
    const name = nameOf(mark.id, [...marks, mark])
    const first =
      focus === 'text' || focus === 'comment'
        ? 'Type it, then tap'
        : focus === 'field'
          ? 'Say what it asks, then tap'
          : 'Tap'
    announce(
      `${name} added in the middle of the page. ${first} the page where it goes, or drag it; arrow keys move it.`,
    )
  }
  const colourNow = () => (current && hasColour(current) ? current.colour : undefined)
  /** The colour a new comment of `kind` takes: the selected mark's, if it's from the same palette. */
  const commentColour = (kind: 'highlight' | 'note' | 'ink') => {
    if (!current || !(isCommentMark(current) || hasColour(current))) return undefined
    const same = coloursFor({ ...current, kind } as Mark).some((c) => c.hex === current.colour)
    return same ? current.colour : undefined
  }

  /**
   * Picks the pen up or puts it down (#218). While it's down, each stroke
   * drawn on the page joins one pen drawing; putting it down selects that.
   */
  function putPenDown(down: boolean) {
    if (down === pen) return
    setPen(down)
    setStroke(null)
    if (gesture.current?.kind === 'draw') gesture.current = null
    if (down) {
      penMark.current = null
      announce(
        'Pen ready: draw on the page with a finger or the mouse. Choose Pen again when you’re done.',
      )
      return
    }
    const drawn = penMark.current
    penMark.current = null
    if (drawn) {
      setSelected(drawn)
      announce(`${nameOf(drawn)} drawn. Drag it to move it, or its corner to size it.`)
    }
  }

  /** A finished stroke, added to the pen drawing (a new one for the first). */
  const addStroke = (points: DrawnStroke) => {
    if (points.length === 0) return
    const onto = marks.find((m): m is InkMark => m.id === penMark.current && m.kind === 'ink')
    const ink = inkFrom(
      onto?.id ?? crypto.randomUUID(),
      page,
      [points],
      commentColour('ink') ?? PEN_COLOURS[0].hex,
      onto,
    )
    if (!ink) return
    penMark.current = ink.id
    setMarks((list) => (onto ? list.map((m) => (m.id === ink.id ? ink : m)) : [...list, ink]))
  }

  /** A picture from the device (#213), made into a PNG of its pixels and put in the middle. */
  const addPicture = async (file: File) => {
    setPictureProblem(null)
    setReading(true)
    try {
      const picture = await pictureFromFile(file)
      if (!open.current) return
      const asset = pngAsset(`picture-${crypto.randomUUID()}`, 'Picture', picture)
      setAdded((list) => ({ ...list, [asset.id]: asset }))
      add(newPicture(crypto.randomUUID(), asset.id, page, spot(), picture), 'mark')
    } catch (error) {
      if (!open.current) return
      const said = error instanceof Error ? error.message : 'The picture couldn’t be added.'
      setPictureProblem(said)
      announce(said)
      // The Add row was disabled while reading, so focus fell out of it: put it back.
      focusNext.current = 'picture'
    } finally {
      if (open.current) setReading(false)
    }
  }

  const place = (signature: SavedSignature) => {
    const asset = all[`signature-${signature.id}`] ?? signatureAsset(signature)
    if (!(asset.id in assets)) setAdded((list) => ({ ...list, [asset.id]: asset }))
    // A second one goes a little lower than the first, not on top of it.
    const y = Math.min(0.92, 0.75 + marks.length * 0.06)
    const mark = newSignature(crypto.randomUUID(), asset.id, page, { x: 0.5, y })
    setMarks((list) => [...list, mark])
    setSelected(mark.id)
    placed.current = mark.id
    announce(
      'Signature added low on the page. Drag it into place, or tap where it goes; arrow keys move it.',
    )
  }

  /** A point of the page under the pointer, as fractions; and the overlay's box. */
  const frame = () => overlay.current?.getBoundingClientRect() ?? null
  const centreOf = (mark: Mark, rect: DOMRect) => ({
    x: rect.left + mark.x * rect.width,
    y: rect.top + mark.y * rect.height,
  })
  const twoFingers = () => {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return null
    return {
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    }
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pen) {
      // One finger draws; a second one means it wasn't a stroke.
      const rect = frame()
      if (pointers.current.size === 1 && rect && rect.width > 0) {
        const point = {
          x: (event.clientX - rect.left) / rect.width,
          y: (event.clientY - rect.top) / rect.height,
        }
        gesture.current = { kind: 'draw', points: [point] }
        setStroke([point])
      } else {
        gesture.current = null
        setStroke(null)
      }
      return
    }
    const target = event.target instanceof Element ? event.target.closest('[data-handle]') : null
    const markId = target?.getAttribute('data-mark-id') ?? null
    const handle = target?.getAttribute('data-handle') as 'move' | 'size' | 'turn' | null
    if (pointers.current.size === 2) {
      // A second finger: pinch the selected mark (or the one being dragged).
      const pinched = gesture.current && 'id' in gesture.current ? gesture.current.id : selected
      const from = marks.find((m) => m.id === pinched)
      const fingers = twoFingers()
      gesture.current = from && fingers ? { kind: 'pinch', id: from.id, from, ...fingers } : null
      return
    }
    if (pointers.current.size > 2) return
    const from = markId ? marks.find((m) => m.id === markId) : undefined
    if (from && handle) {
      setSelected(from.id)
      gesture.current = {
        kind: handle,
        id: from.id,
        from,
        x: event.clientX,
        y: event.clientY,
        moved: false,
      }
    } else {
      gesture.current = { kind: 'tap', x: event.clientX, y: event.clientY, moved: false }
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const g = gesture.current
    const rect = frame()
    if (!g || !rect || rect.width === 0) return
    if (g.kind === 'draw') {
      // Every point the pointer passed, coalesced ones included, so a quick stroke stays smooth.
      const events =
        typeof event.nativeEvent.getCoalescedEvents === 'function'
          ? event.nativeEvent.getCoalescedEvents()
          : []
      for (const e of events.length ? events : [event.nativeEvent])
        g.points.push({
          x: (e.clientX - rect.left) / rect.width,
          y: (e.clientY - rect.top) / rect.height,
        })
      setStroke([...g.points])
      return
    }
    if (g.kind === 'pinch') {
      const fingers = twoFingers()
      if (!fingers || g.distance === 0) return
      update(
        g.id,
        () => ({
          ...g.from,
          ...withSize(g.from, sizeOf(g.from) * (fingers.distance / g.distance)),
          angle: g.from.angle + fingers.angle - g.angle,
        }),
        false,
      )
      return
    }
    if (!g.moved && Math.hypot(event.clientX - g.x, event.clientY - g.y) > TAP_SLOP) g.moved = true
    if (!g.moved || g.kind === 'tap') return
    const { from } = g
    if (g.kind === 'move') {
      update(
        g.id,
        () => ({
          ...from,
          x: from.x + (event.clientX - g.x) / rect.width,
          y: from.y + (event.clientY - g.y) / rect.height,
        }),
        false,
      )
      return
    }
    const c = centreOf(from, rect)
    if (g.kind === 'size' && (isFieldMark(from) || from.kind === 'highlight')) {
      // A field's or highlight's corner sizes its width and height apart; its middle stays put.
      update(
        g.id,
        () => ({
          ...from,
          width: from.width + (2 * (event.clientX - g.x)) / rect.width,
          height: from.height + (2 * (event.clientY - g.y)) / rect.width,
        }),
        false,
      )
      return
    }
    if (g.kind === 'size') {
      const start = Math.hypot(g.x - c.x, g.y - c.y)
      const now = Math.hypot(event.clientX - c.x, event.clientY - c.y)
      if (start > 0) update(g.id, () => withSize(from, (sizeOf(from) * now) / start), false)
      return
    }
    const turned =
      (Math.atan2(event.clientY - c.y, event.clientX - c.x) - Math.atan2(g.y - c.y, g.x - c.x)) *
      (180 / Math.PI)
    // Past ±180° the difference wraps; keep the short way round.
    const delta = ((((turned + 180) % 360) + 360) % 360) - 180
    update(g.id, () => ({ ...from, angle: from.angle + delta }), false)
  }

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return
    const g = gesture.current
    if (event.type === 'pointercancel') {
      gesture.current = null
      setStroke(null)
      return
    }
    if (g?.kind === 'draw') {
      gesture.current = null
      setStroke(null)
      addStroke(g.points)
      return
    }
    if (g?.kind === 'pinch') {
      // Lifting one finger ends the pinch; the other doesn't start a drag.
      gesture.current = null
      const mark = marks.find((m) => m.id === g.id)
      if (mark) announce(`${nameOf(g.id)}, ${where(mark)}.`)
      return
    }
    gesture.current = null
    if (!g) return
    if (g.kind !== 'tap') {
      const mark = marks.find((m) => m.id === g.id)
      if (g.moved && mark) announce(`${nameOf(g.id)}, ${where(mark)}.`)
      return
    }
    // A tap on the page puts the selected mark there.
    const rect = frame()
    const mark = marks.find((m) => m.id === selected)
    if (g.moved || !rect || !mark) return
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    update(mark.id, (m) => ({ ...m, x, y }), false)
    announce(`${nameOf(mark.id)} moved, ${where(cleanMark({ ...mark, x, y }))}.`)
  }

  const resize = (markId: string, factor: number) => {
    update(markId, (m) => withSize(m, sizeOf(m) * factor))
  }
  const turn = (markId: string, by: number) => {
    update(markId, (m) => ({ ...m, angle: m.angle + by }))
  }

  const onKeyDown = (markId: string) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const stride = event.shiftKey
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    const move = moves[event.key]
    if (move) {
      event.preventDefault()
      const step = stride ? MOVE_STRIDE : MOVE_STEP
      update(markId, (m) => ({ ...m, x: m.x + move[0] * step, y: m.y + move[1] * step }))
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      resize(markId, stride ? SIZE_STEP ** 3 : SIZE_STEP)
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      resize(markId, stride ? SIZE_STEP ** -3 : 1 / SIZE_STEP)
    } else if (event.key === '[' || event.key === '{') {
      event.preventDefault()
      turn(markId, -(stride ? TURN_STRIDE : TURN_STEP))
    } else if (event.key === ']' || event.key === '}') {
      event.preventDefault()
      turn(markId, stride ? TURN_STRIDE : TURN_STEP)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      remove(markId)
    }
  }

  // A field's smaller side stops it shrinking, its larger side growing.
  const atMin = (mark: Mark) =>
    (isFieldMark(mark) || mark.kind === 'highlight'
      ? Math.min(mark.width, mark.height)
      : sizeOf(mark)) <=
    sizeLimits(mark).min + 1e-9
  const atMax = (mark: Mark) =>
    (isFieldMark(mark) || mark.kind === 'highlight'
      ? Math.max(mark.width, mark.height)
      : sizeOf(mark)) >=
    sizeLimits(mark).max - 1e-9
  const boxOf = (mark: Mark) =>
    markBox(mark, page, isImageMark(mark) ? all[mark.assetId] : undefined)
  const problems = [...new Set(marks.flatMap(markTextProblems))]

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className={cx(
        'm-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-paper safe-insets text-ink backdrop:bg-black/50',
        'sm:m-auto sm:h-[calc(100dvh-2rem)] sm:w-[min(60rem,calc(100vw-2rem))] sm:rounded-2xl sm:shadow-panel',
      )}
      // Above a phone's keyboard while text is typed (see useVisibleHeight).
      style={
        visible
          ? {
              height: `${String(visible.height)}px`,
              top: `${String(visible.top)}px`,
              bottom: 'auto',
              marginTop: 0,
              marginBottom: 0,
            }
          : undefined
      }
      data-keyboard={visible ? '' : undefined}
      onClose={(event) => {
        // React passes the signature maker's close up to here; only ours counts.
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {/* On a short, wide screen: the page on the left, the tools and Apply beside it. */}
      <div className="flex h-full flex-col gap-3 p-4 sm:gap-4 sm:p-6 short-wide:grid short-wide:grid-cols-[1fr_min(22rem,45%)] short-wide:grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="short-wide:col-span-2">
          <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
            {title}
          </h2>
          {/* On a phone on its side the page needs the room: the help is still read out. */}
          <p
            id={`${id}-help`}
            className={cx(
              'mt-1 text-sm text-ink-muted short-wide:sr-only [@media(max-height:30rem)]:sr-only',
              visible && 'sr-only',
            )}
          >
            Add a signature, text, today’s date, a stamp, a field for others to fill in, a picture,
            a tick or a cross, or a comment: a highlight, a note or a pen drawing. Drag it into
            place or tap the page where it goes. Pinch, or drag its corner, to size it; drag the
            knob above it to turn it.{' '}
            {/* Read out everywhere, shown only where there's likely a keyboard. */}
            <span className="[@media(pointer:coarse)]:sr-only">
              Keys: arrows move, + and − size, [ and ] turn, Delete removes.
            </span>
          </p>
        </div>

        {/* On a short screen (or zoomed in) the page keeps its height and this part scrolls. */}
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-1 sm:gap-4 short-wide:contents">
          <div
            className={cx(
              'relative flex-1 rounded-xl bg-paper-sunk p-3 sm:p-5 short-wide:row-span-2 short-wide:min-h-0',
              // Above a phone's keyboard the text box needs the room.
              visible ? 'min-h-0' : 'min-h-[max(10rem,45dvh)]',
            )}
          >
            <PagePreview
              sheet={sheet}
              thumbUrls={thumbUrls}
              {...(covers ? { covers } : {})}
              marks={placedMarks({ marks }, page, all)}
              margins={margins}
              watermark={watermark}
            >
              <div
                ref={overlay}
                data-mark-stage
                data-pen={pen ? '' : undefined}
                className={cx('absolute inset-0 touch-none select-none', pen && 'cursor-crosshair')}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
              >
                {/* The marks themselves are drawn by the preview, under the
                  watermark and page number as printed; these are their handles. */}
                {marks.map((mark) => {
                  const box = boxOf(mark)
                  if (!box) return null
                  const isSelected = mark.id === selected
                  return (
                    <div
                      key={mark.id}
                      className="absolute"
                      style={{
                        left: percent(box.cx / page.width),
                        top: percent(box.cy / page.height),
                        width: percent(box.width / page.width),
                        height: percent(box.height / page.height),
                        transform: `translate(-50%, -50%) rotate(${String(box.rotation)}deg)`,
                      }}
                    >
                      <button
                        ref={(el) => {
                          if (el) markRefs.current.set(mark.id, el)
                          else markRefs.current.delete(mark.id)
                        }}
                        type="button"
                        data-handle="move"
                        data-mark-id={mark.id}
                        aria-label={nameOf(mark.id)}
                        aria-describedby={`${id}-where-${mark.id}`}
                        aria-pressed={isSelected}
                        className={cx(
                          // Small marks (a tick) still get a finger-sized target.
                          'absolute top-1/2 left-1/2 h-full min-h-6 w-full min-w-6 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-sm',
                          isSelected
                            ? 'outline-2 outline-offset-2 outline-accent'
                            : 'outline-1 outline-accent/50 outline-dashed',
                        )}
                        onFocus={() => {
                          setSelected(mark.id)
                        }}
                        onKeyDown={onKeyDown(mark.id)}
                      />
                      <span id={`${id}-where-${mark.id}`} className="sr-only">
                        {where(mark)}
                      </span>
                      {isSelected && (
                        <>
                          {/* Pointer-only: the buttons below and the keys do the same. */}
                          <span
                            aria-hidden="true"
                            data-handle="size"
                            data-mark-id={mark.id}
                            className="absolute right-0 bottom-0 flex size-11 translate-x-1/2 translate-y-1/2 cursor-nwse-resize items-center justify-center"
                          >
                            <span className="pointer-events-none block size-4 rounded-[3px] border-2 border-paper bg-accent shadow" />
                          </span>
                          {/* A form field, highlight or note is never turned. */}
                          {turnable(mark) && (
                            <span
                              aria-hidden="true"
                              data-handle="turn"
                              data-mark-id={mark.id}
                              className="absolute bottom-full left-1/2 flex size-11 -translate-x-1/2 cursor-grab items-center justify-center"
                            >
                              <span className="pointer-events-none block size-4 rounded-full border-2 border-paper bg-accent shadow" />
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
                {stroke && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 1 1"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 size-full overflow-visible"
                  >
                    <polyline
                      points={stroke.map((p) => `${String(p.x)},${String(p.y)}`).join(' ')}
                      fill="none"
                      stroke={commentColour('ink') ?? PEN_COLOURS[0].hex}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}
              </div>
            </PagePreview>
          </div>
          <div
            data-mark-tools
            className="flex flex-col gap-3 sm:gap-4 short-wide:-m-1 short-wide:min-h-0 short-wide:overflow-y-auto short-wide:overscroll-contain short-wide:p-1"
          >
            <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {announcement}
            </p>

            {current?.kind === 'text' && (
              <div>
                <label htmlFor={`${id}-text`} className="sr-only">
                  {`${nameOf(current.id)}: what it says`}
                </label>
                <textarea
                  ref={textBox}
                  id={`${id}-text`}
                  data-mark-text
                  rows={Math.min(4, current.text.split('\n').length)}
                  maxLength={TEXT_MAX_LENGTH}
                  placeholder="Type here"
                  value={current.text}
                  aria-invalid={problems.length > 0}
                  aria-describedby={problems.length ? `${id}-problem` : undefined}
                  // 16px, or iOS zooms the page in when it's focused.
                  className="border-line block w-full resize-none rounded-lg border bg-paper px-3 py-2 text-base"
                  onChange={(event) => {
                    const text = event.target.value
                    update(current.id, (m) => ({ ...m, text }), false)
                  }}
                />
              </div>
            )}
            {(current?.kind === 'note' || current?.kind === 'highlight') && (
              <div>
                <label htmlFor={`${id}-comment`} className="mb-1 block text-xs text-ink-muted">
                  {current.kind === 'note' ? 'What the note says' : 'A comment on it (optional)'}
                </label>
                <textarea
                  ref={commentBox}
                  id={`${id}-comment`}
                  data-comment-text
                  rows={2}
                  maxLength={COMMENT_MAX_LENGTH}
                  placeholder={current.kind === 'note' ? 'Type your note' : 'Why it matters'}
                  value={current.text}
                  // 16px, or iOS zooms the page in when it's focused.
                  className="border-line block w-full resize-none rounded-lg border bg-paper px-3 py-2 text-base"
                  onChange={(event) => {
                    const text = event.target.value
                    update(current.id, (m) => ({ ...m, text }), false)
                  }}
                />
              </div>
            )}
            {current?.kind === 'label' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-40">
                    <label htmlFor={`${id}-label-words`} className="sr-only">
                      {`${nameOf(current.id)}: words`}
                    </label>
                    <select
                      id={`${id}-label-words`}
                      className="border-line block min-h-11 w-full rounded-lg border bg-paper px-3 py-2 text-base"
                      value={
                        ownWords === current.id || !isLabelWord(current.text) ? OWN : current.text
                      }
                      onChange={(event) => {
                        const word = event.target.value
                        if (word === OWN) {
                          setOwnWords(current.id)
                          focusNext.current = 'label'
                          return
                        }
                        setOwnWords(null)
                        update(current.id, (m) => ({ ...m, text: word }), false)
                        announce(`${nameOf(current.id)} says ${word}.`)
                      }}
                    >
                      {LABEL_WORDS.map((word) => (
                        <option key={word} value={word}>
                          {word}
                        </option>
                      ))}
                      <option value={OWN}>Your own words…</option>
                    </select>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-[var(--c-ink)]"
                      checked={current.date !== ''}
                      onChange={(event) => {
                        const date = event.target.checked ? todayText() : ''
                        update(current.id, (m) => ({ ...m, date }), false)
                        announce(
                          date
                            ? `${nameOf(current.id)} dated ${date}.`
                            : `${nameOf(current.id)} without a date.`,
                        )
                      }}
                    />
                    With today’s date
                  </label>
                </div>
                {(ownWords === current.id || !isLabelWord(current.text)) && (
                  <div>
                    <label htmlFor={`${id}-label`} className="sr-only">
                      {`${nameOf(current.id)}: its own words`}
                    </label>
                    <input
                      ref={labelBox}
                      id={`${id}-label`}
                      data-mark-text
                      maxLength={LABEL_MAX_LENGTH}
                      placeholder="Your own words"
                      value={current.text}
                      autoComplete="off"
                      aria-invalid={problems.length > 0}
                      aria-describedby={problems.length ? `${id}-problem` : undefined}
                      // 16px, or iOS zooms the page in when it's focused.
                      className="border-line block min-h-11 w-full rounded-lg border bg-paper px-3 py-2 text-base"
                      onChange={(event) => {
                        const text = event.target.value
                        update(current.id, (m) => ({ ...m, text }), false)
                      }}
                    />
                  </div>
                )}
              </div>
            )}
            {current?.kind === 'field' && (
              <div className="flex flex-col gap-2" data-field-panel>
                <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-32">
                    <label
                      htmlFor={`${id}-field-kind`}
                      className="mb-1 block text-xs text-ink-muted"
                    >
                      Kind
                    </label>
                    <select
                      id={`${id}-field-kind`}
                      className="border-line block min-h-11 w-full rounded-lg border bg-paper px-3 py-2 text-base"
                      value={current.field}
                      onChange={(event) => {
                        const kind = event.target.value as FieldKind
                        update(
                          current.id,
                          (m) => (isFieldMark(m) ? asFieldKind(m, kind, page) : m),
                          false,
                        )
                        announce(
                          `${nameOf(current.id)} is a ${FIELD_KIND_NAMES[kind].toLowerCase()}.`,
                        )
                      }}
                    >
                      {(Object.keys(FIELD_KIND_NAMES) as FieldKind[]).map((kind) => (
                        <option key={kind} value={kind}>
                          {FIELD_KIND_NAMES[kind]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-0 flex-[2] basis-48">
                    <label
                      htmlFor={`${id}-field-label`}
                      className="mb-1 block text-xs text-ink-muted"
                    >
                      What it asks
                    </label>
                    <input
                      ref={fieldLabel}
                      id={`${id}-field-label`}
                      data-field-label
                      maxLength={FIELD_LABEL_MAX_LENGTH}
                      placeholder="Your name"
                      value={current.label}
                      autoComplete="off"
                      aria-describedby={`${id}-field-label-hint`}
                      // 16px, or iOS zooms the page in when it's focused.
                      className="border-line block min-h-11 w-full rounded-lg border bg-paper px-3 py-2 text-base"
                      onChange={(event) => {
                        const label = event.target.value
                        update(current.id, (m) => ({ ...m, label }), false)
                      }}
                    />
                  </div>
                  {current.field === 'text' && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="accent-[var(--c-ink)]"
                        checked={current.multiline}
                        onChange={(event) => {
                          const multiline = event.target.checked
                          update(current.id, (m) => ({ ...m, multiline }), false)
                        }}
                      />
                      Several lines
                    </label>
                  )}
                  {current.field === 'choice' && (
                    <div className="min-w-0 flex-[2] basis-48">
                      <label
                        htmlFor={`${id}-field-options`}
                        className="mb-1 block text-xs text-ink-muted"
                      >
                        Choices, one per line
                      </label>
                      <textarea
                        id={`${id}-field-options`}
                        data-field-options
                        rows={2}
                        value={optionsText[current.id] ?? current.options.join('\n')}
                        className="border-line block w-full resize-none rounded-lg border bg-paper px-3 py-2 text-base"
                        onChange={(event) => {
                          const text = event.target.value
                          setOptionsText((all) => ({ ...all, [current.id]: text }))
                          update(current.id, (m) => ({ ...m, options: text.split('\n') }), false)
                        }}
                      />
                    </div>
                  )}
                </div>
                <p id={`${id}-field-label-hint`} className="text-xs text-ink-muted max-sm:sr-only">
                  Its name in the PDF, which readers show and read out to whoever fills it in.
                </p>
              </div>
            )}
            {pictureProblem && (
              <p role="alert" className="text-sm text-danger">
                {pictureProblem}
              </p>
            )}
            {problems.length > 0 && (
              <p id={`${id}-problem`} role="alert" className="text-sm text-danger">
                {`The text’s font can’t write ${problems.join(' ')}. Use Latin letters.`}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <fieldset
                disabled={reading}
                aria-busy={reading}
                className="flex min-w-0 flex-wrap gap-1.5"
                aria-label="Add"
              >
                <Button
                  ref={addButton}
                  size="sm"
                  onClick={() => {
                    setMaking(true)
                  }}
                >
                  <SignIcon width={16} height={16} />
                  Signature
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    add(newText(crypto.randomUUID(), page, spot(), '', colourNow()), 'text')
                  }}
                >
                  <TextIcon width={16} height={16} />
                  Text
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    add(
                      newText(crypto.randomUUID(), page, spot(), todayText(), colourNow()),
                      'mark',
                    )
                  }}
                >
                  <CalendarIcon width={16} height={16} />
                  Date
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const colour = current?.kind === 'label' ? current.colour : undefined
                    add(newLabel(crypto.randomUUID(), page, spot(), 'Approved', '', colour), 'mark')
                  }}
                >
                  <StampIcon width={16} height={16} />
                  Stamp
                </Button>
                <Button
                  size="sm"
                  data-add-field
                  onClick={() => {
                    add(newField(crypto.randomUUID(), 'text', page, spot()), 'field')
                  }}
                >
                  <FieldIcon width={16} height={16} />
                  Field
                </Button>
                <Button
                  ref={pictureButton}
                  size="sm"
                  onClick={() => {
                    pictureInput.current?.click()
                  }}
                >
                  <PictureIcon width={16} height={16} />
                  Picture
                </Button>
                <input
                  ref={pictureInput}
                  type="file"
                  accept={PICTURE_TYPES}
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void addPicture(file)
                  }}
                />
                <IconButton
                  label="Tick"
                  variant="secondary"
                  onClick={() => {
                    add(newStamp(crypto.randomUUID(), 'tick', page, spot(), colourNow()), 'mark')
                  }}
                >
                  <CheckIcon width={16} height={16} />
                </IconButton>
                <IconButton
                  label="Cross"
                  variant="secondary"
                  onClick={() => {
                    add(newStamp(crypto.randomUUID(), 'cross', page, spot(), colourNow()), 'mark')
                  }}
                >
                  <CrossMarkIcon width={16} height={16} />
                </IconButton>
              </fieldset>
              <fieldset
                disabled={reading}
                className="flex min-w-0 flex-wrap gap-1.5"
                aria-label="Comment"
              >
                <Button
                  size="sm"
                  data-add-highlight
                  onClick={() => {
                    add(
                      newHighlight(crypto.randomUUID(), page, spot(), commentColour('highlight')),
                      'mark',
                    )
                  }}
                >
                  <HighlightIcon width={16} height={16} />
                  Highlight
                </Button>
                <Button
                  size="sm"
                  data-add-note
                  onClick={() => {
                    add(
                      newNote(crypto.randomUUID(), page, spot(), commentColour('note')),
                      'comment',
                    )
                  }}
                >
                  <NoteIcon width={16} height={16} />
                  Note
                </Button>
                <Button
                  ref={penButton}
                  size="sm"
                  data-pen-toggle
                  aria-pressed={pen}
                  onClick={() => {
                    putPenDown(!pen)
                  }}
                >
                  <PenIcon width={16} height={16} />
                  Pen
                </Button>
              </fieldset>
            </div>
          </div>
        </div>
        {/* Outside the scrolling part, so Cancel and Apply are always in view. */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label={current ? nameOf(current.id) : 'Selected'}
          >
            <IconButton
              label="Smaller"
              disabled={!current || atMin(current)}
              onClick={() => {
                if (current) resize(current.id, 1 / SIZE_STEP)
              }}
            >
              <MinusIcon width={16} height={16} />
            </IconButton>
            <IconButton
              label="Larger"
              disabled={!current || atMax(current)}
              onClick={() => {
                if (current) resize(current.id, SIZE_STEP)
              }}
            >
              <PlusIcon width={16} height={16} />
            </IconButton>
            <IconButton
              label="Turn left"
              disabled={!current || !turnable(current) || current.angle <= -MARK_ANGLE_LIMIT}
              onClick={() => {
                if (current) turn(current.id, -TURN_STEP)
              }}
            >
              <RotateLeftIcon width={16} height={16} />
            </IconButton>
            <IconButton
              label="Turn right"
              disabled={!current || !turnable(current) || current.angle >= MARK_ANGLE_LIMIT}
              onClick={() => {
                if (current) turn(current.id, TURN_STEP)
              }}
            >
              <RotateRightIcon width={16} height={16} />
            </IconButton>
            <IconButton
              label={current ? `Remove ${nameOf(current.id).toLowerCase()}` : 'Remove'}
              disabled={!current}
              onClick={() => {
                if (current) remove(current.id)
              }}
            >
              <TrashIcon width={16} height={16} />
            </IconButton>
          </div>
          {current && (hasColour(current) || isCommentMark(current)) && (
            <div className="flex gap-1" role="radiogroup" aria-label="Colour">
              {coloursFor(current).map((colour) => (
                <button
                  key={colour.hex}
                  type="button"
                  role="radio"
                  aria-checked={current.colour === colour.hex}
                  aria-label={colour.name}
                  title={colour.name}
                  className={cx(
                    'flex size-9 items-center justify-center rounded-full',
                    current.colour === colour.hex && 'ring-2 ring-accent',
                  )}
                  onClick={() => {
                    update(current.id, (m) => ({ ...m, colour: colour.hex }), false)
                    announce(`${nameOf(current.id)} in ${colour.name.toLowerCase()}.`)
                  }}
                >
                  <span
                    className="block size-5 rounded-full border border-paper"
                    style={{ background: colour.hex }}
                  />
                </button>
              ))}
            </div>
          )}
          <div className="ml-auto flex gap-2">
            <Button
              onClick={() => {
                dialog.current?.close()
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              inactive={problems.length > 0}
              {...(problems.length ? { 'aria-describedby': `${id}-problem` } : {})}
              onClick={() => {
                const kept = marks.filter((m) => markReady(m, all))
                const used = new Set(kept.flatMap((m) => (isImageMark(m) ? [m.assetId] : [])))
                onApply(
                  kept,
                  Object.values(added).filter((a) => used.has(a.id)),
                )
                dialog.current?.close()
              }}
            >
              Apply
            </Button>
          </div>
        </div>
      </div>
      {making && (
        <SignatureMaker
          store={store}
          onChoose={place}
          onClose={() => {
            setMaking(false)
            focusNext.current = placed.current ?? 'add'
            placed.current = null
          }}
        />
      )}
    </dialog>
  )
}
