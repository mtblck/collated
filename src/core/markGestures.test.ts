import { describe, expect, it } from 'vitest'
import {
  MOVE_STEP,
  MOVE_STRIDE,
  SIZE_STEP,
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
import { newField, newStamp, newText, sizeLimits, sizeOf, withSize } from './marks'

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
    expect(moved.x).toBeCloseTo(0.6)
    expect(moved.y).toBeCloseTo(0.4)
  })

  it('sizes a mark by how far its corner is dragged from the middle', () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    // The middle is at (300, 300); the corner starts 50 px right and goes to 100.
    const sized = dragged(
      { kind: 'size', id: 's', from, x: 350, y: 300, moved: true },
      { x: 400, y: 300 },
      box,
    )
    expect(sizeOf(sized)).toBeCloseTo(sizeOf(from) * 2)
  })

  it("sizes a field's width and height apart, keeping its middle", () => {
    const from = newField('f', 'text', page, { x: 0.5, y: 0.5 })
    const sized = dragged(
      { kind: 'size', id: 'f', from, x: 350, y: 320, moved: true },
      { x: 370, y: 340 },
      box,
    )
    if (sized.kind !== 'field') throw new Error('not a field')
    expect(sized.width).toBeCloseTo(from.width + 40 / 400)
    // Heights are fractions of the page's width too.
    expect(sized.height).toBeCloseTo(from.height + 40 / 400)
    expect(sized.x).toBe(from.x)
  })

  it('turns a mark by the angle its knob is dragged round the middle', () => {
    const from = newStamp('s', 'tick', page, { x: 0.5, y: 0.5 })
    const turned = dragged(
      { kind: 'turn', id: 's', from, x: 300, y: 250, moved: true },
      { x: 350, y: 300 },
      box,
    )
    expect(turned.angle).toBeCloseTo(90)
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

  it('says what a text mark says, where it is and how big', () => {
    const text = { ...newText('t', page, { x: 0.25, y: 0.5 }, ' Hi '), angle: 12.4 }
    expect(markWhere(text, page.width)).toBe(
      `“Hi”, 25% across, 50% down, ${String(Math.round(text.size * page.width))} pt, turned 12°`,
    )
  })
})
