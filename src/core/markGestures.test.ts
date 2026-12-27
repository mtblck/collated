import { describe, expect, it } from 'vitest'
import {
  MOVE_STEP,
  MOVE_STRIDE,
  SIZE_STEP,
  TURN_STEP,
  TURN_STRIDE,
  atMaxSize,
  atMinSize,
  dragged,
  fingersOf,
  keyAction,
  markName,
  markWhere,
  pageFraction,
  pinched,
  shortTurn,
} from './markGestures'
import { newHighlight, newNote } from './comments'
import { newField, newLabel, newStamp, newText, sizeLimits, sizeOf, withSize } from './marks'

const page = { width: 612 }
const box = { left: 100, top: 50, width: 400, height: 500 }

describe('mark gestures', () => {
  it('reads a point as fractions of the page', () => {
    expect(pageFraction({ x: 300, y: 300 }, box)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('moves a mark by the drag over the page', () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    const moved = dragged(
      { kind: 'move', id: 's', from, x: 300, y: 300, moved: true },
      { x: 340, y: 250 },
      box,
    )
    expect(moved?.x).toBeCloseTo(0.6)
    expect(moved?.y).toBeCloseTo(0.4)
  })

  it('sizes a mark by how far its corner is dragged from the middle', () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    // The middle is at (300, 300); the corner starts 50 px right and goes to 100.
    const sized = dragged(
      { kind: 'size', id: 's', from, x: 350, y: 300, moved: true },
      { x: 400, y: 300 },
      box,
    )
    expect(sized && sizeOf(sized)).toBeCloseTo(sizeOf(from) * 2)
  })

  it("sizes a field's width and height apart, keeping its middle", () => {
    const from = newField('f', 'text', page, { x: 0.5, y: 0.5 })
    const sized = dragged(
      { kind: 'size', id: 'f', from, x: 350, y: 320, moved: true },
      { x: 370, y: 340 },
      box,
    )
    if (sized?.kind !== 'field') throw new Error('not a field')
    expect(sized.width).toBeCloseTo(from.width + 40 / 400)
    // Heights are fractions of the page's width too.
    expect(sized.height).toBeCloseTo(from.height + 40 / 400)
    expect(sized.x).toBe(from.x)
  })

  it("sizes a highlight's width and height apart too", () => {
    const from = newHighlight('h', page, { x: 0.5, y: 0.5 })
    const sized = dragged(
      { kind: 'size', id: 'h', from, x: 350, y: 320, moved: true },
      { x: 330, y: 340 },
      box,
    )
    if (sized?.kind !== 'highlight') throw new Error('not a highlight')
    expect(sized.width).toBeCloseTo(from.width - 40 / 400)
    expect(sized.height).toBeCloseTo(from.height + 40 / 400)
  })

  it("can't size from a corner grabbed on the middle", () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    expect(
      dragged(
        { kind: 'size', id: 's', from, x: 300, y: 300, moved: true },
        { x: 320, y: 300 },
        box,
      ),
    ).toBeNull()
  })

  it('turns a mark by the angle its knob is dragged round the middle', () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    const turned = dragged(
      { kind: 'turn', id: 's', from, x: 300, y: 250, moved: true },
      { x: 350, y: 300 },
      box,
    )
    expect(turned?.angle).toBeCloseTo(90)
  })

  it('keeps a turn the short way round', () => {
    expect(shortTurn(350)).toBeCloseTo(-10)
    expect(shortTurn(-190)).toBeCloseTo(170)
    expect(shortTurn(45)).toBeCloseTo(45)
  })

  it('pinches a mark: spread sizes it, twist turns it', () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    const start = fingersOf({ x: 0, y: 0 }, { x: 100, y: 0 })
    const now = fingersOf({ x: 0, y: 0 }, { x: 0, y: 150 })
    const next = pinched({ kind: 'pinch', id: 's', from, ...start }, now)
    expect(next && sizeOf(next)).toBeCloseTo(sizeOf(from) * 1.5)
    expect(next?.angle).toBeCloseTo(90)
    expect(pinched({ kind: 'pinch', id: 's', from, distance: 0, angle: 0 }, now)).toBeNull()
  })
})

describe('mark keys', () => {
  it('nudges with the arrows, further with Shift', () => {
    expect(keyAction('ArrowLeft', false)).toEqual({ kind: 'move', x: -MOVE_STEP, y: 0 })
    expect(keyAction('ArrowDown', true)).toEqual({ kind: 'move', x: 0, y: MOVE_STRIDE })
  })

  it('sizes, turns and removes', () => {
    expect(keyAction('+', false)).toEqual({ kind: 'size', by: SIZE_STEP })
    expect(keyAction('_', true)).toEqual({ kind: 'size', by: SIZE_STEP ** -3 })
    expect(keyAction('{', true)).toEqual({ kind: 'turn', by: -TURN_STRIDE })
    expect(keyAction('=', false)).toEqual({ kind: 'size', by: SIZE_STEP })
    expect(keyAction(']', false)).toEqual({ kind: 'turn', by: TURN_STEP })
    expect(keyAction('ArrowUp', false)).toEqual({ kind: 'move', x: 0, y: -MOVE_STEP })
    expect(keyAction('Delete', false)).toEqual({ kind: 'remove' })
    expect(keyAction('Backspace', false)).toEqual({ kind: 'remove' })
    expect(keyAction('a', false)).toBeNull()
  })

  it('knows when a mark is as small or large as it goes', () => {
    const tick = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    const { min, max } = sizeLimits(tick)
    expect(atMinSize(withSize(tick, min))).toBe(true)
    expect(atMaxSize(withSize(tick, max))).toBe(true)
    expect(atMinSize(tick) || atMaxSize(tick)).toBe(false)
  })

  it("stops a field at its smaller side's minimum and its larger side's maximum", () => {
    const field = newField('f', 'text', page, { x: 0.5, y: 0.5 })
    const { min, max } = sizeLimits(field)
    expect(atMinSize({ ...field, width: 0.3, height: min })).toBe(true)
    expect(atMaxSize({ ...field, width: 0.3, height: min })).toBe(false)
    expect(atMaxSize({ ...field, width: max, height: min })).toBe(true)
  })
})

describe('mark names', () => {
  it('counts marks within their kind', () => {
    const marks = [
      newStamp('a', 'tick', page, { x: 0.1, y: 0.1 }),
      newText('b', page, { x: 0.2, y: 0.2 }, 'Hi'),
      newStamp('c', 'tick', page, { x: 0.3, y: 0.3 }),
    ]
    expect(markName('c', marks)).toBe('Tick 2')
    expect(markName('b', marks)).toBe('Text 1')
    expect(markName('z', marks)).toBe('')
  })

  it('names a field by what it asks, else counts it within its field kind', () => {
    const marks = [
      { ...newField('a', 'text', page, { x: 0.1, y: 0.1 }), label: 'Your.name' },
      newField('b', 'text', page, { x: 0.2, y: 0.2 }),
      newField('c', 'check', page, { x: 0.3, y: 0.3 }),
      newField('d', 'text', page, { x: 0.4, y: 0.4 }),
    ]
    expect(markName('a', marks)).toBe('Your name')
    expect(markName('d', marks)).toBe('Text box 2')
    expect(markName('c', marks)).toBe('Tick box 1')
  })

  it('describes each kind of mark', () => {
    const field = { ...newField('f', 'text', page, { x: 0.5, y: 0.5 }), label: 'Name' }
    expect(markWhere(field, page.width)).toMatch(/^text box, 50% across, 50% down, \d+ by \d+ pt$/)
    expect(markWhere({ ...field, label: '' }, page.width)).toMatch(/^50% across/)
    const stamp = newLabel('l', page, { x: 0.5, y: 0.5 }, '', '1 Jan 2027')
    expect(markWhere(stamp, page.width)).toMatch(/^“empty, 1 Jan 2027”, /)
    expect(markWhere(newNote('n', page, { x: 0.5, y: 0.5 }), page.width)).toMatch(/^“empty”, /)
    const tick = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    expect(markWhere(tick, page.width)).toMatch(/^50% across, 50% down, [\d.]+% of the page wide$/)
  })

  it('says what a text mark says, where it is and how big', () => {
    const text = { ...newText('t', page, { x: 0.25, y: 0.5 }, ' Hi '), angle: 12.4 }
    expect(markWhere(text, page.width)).toBe(
      `“Hi”, 25% across, 50% down, ${String(Math.round(text.size * page.width))} pt, turned 12°`,
    )
  })
})
