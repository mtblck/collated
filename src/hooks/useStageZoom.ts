import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { FIT, clampView, stepFrom, zoomAt, type View } from '../core/zoom'

/** The editors stop here: the 720 px thumbnail goes soft beyond it. */
export const EDITOR_MAX_ZOOM = 4

interface Pinch {
  distance: number
  mid: { x: number; y: number }
  view: View
}

/**
 * Zoom for an editor's image (#121): two fingers pinch and move it,
 * Ctrl+wheel (a trackpad pinch) zooms about the pointer, a plain wheel moves
 * it once zoomed, and `step` and `fit` are for the buttons. One finger is left
 * to the editor: it drags handles and draws boxes as before.
 *
 * The handlers go on a box around the stage, in the capture phase, so they see
 * every finger before the editor does; presses that start on a button (a
 * handle) are the editor's alone. The stage takes `transform`; the editors
 * read positions from the stage's bounding box, which includes it, so a drag
 * lands where the finger is at any zoom. Handles counter-scale by `1 / scale`
 * to stay 44 px.
 */
export const useStageZoom = (onPinchStart: () => void) => {
  const viewport = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>(FIT)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<Pinch | null>(null)

  const box = () => {
    const rect = viewport.current?.getBoundingClientRect()
    return rect ?? { left: 0, top: 0, width: 1, height: 1 }
  }
  /** A point in viewport pixels from its centre, as `zoomAt` takes it. */
  const fromCentre = (x: number, y: number) => {
    const b = box()
    return { x: x - b.left - b.width / 2, y: y - b.top - b.height / 2 }
  }
  const limit = (next: View) =>
    clampView({ ...next, scale: Math.min(next.scale, EDITOR_MAX_ZOOM) }, box())
  const zoom = (from: View, scale: number, at: { x: number; y: number }) =>
    limit(zoomAt(from, Math.min(scale, EDITOR_MAX_ZOOM), at, box()))

  const pair = () => {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return null
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2),
    }
  }

  const onPointerDown = (event: PointerEvent) => {
    // A mouse never pinches; tracking it could leave a press that ended
    // outside the box behind, to pair with a later touch.
    if (event.pointerType === 'mouse') return
    if (event.target instanceof Element && event.target.closest('button')) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size !== 2) return
    const p = pair()
    if (!p) return
    pinch.current = { ...p, view }
    onPinchStart()
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const start = pinch.current
    const p = pair()
    if (!start || !p) return
    const zoomed = zoom(start.view, (start.view.scale * p.distance) / start.distance, start.mid)
    // And moved with the fingers' midpoint.
    setView(
      limit({
        ...zoomed,
        x: zoomed.x + p.mid.x - start.mid.x,
        y: zoomed.y + p.mid.y - start.mid.y,
      }),
    )
  }
  const onPointerEnd = (event: PointerEvent) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  // Native and not passive: the editor, not the page, zooms on a trackpad pinch.
  const wheel = useRef<(event: WheelEvent) => void>(() => undefined)
  useEffect(() => {
    wheel.current = (event) => {
      if (event.ctrlKey) {
        event.preventDefault()
        setView(
          zoom(
            view,
            view.scale * Math.exp(-event.deltaY / 100),
            fromCentre(event.clientX, event.clientY),
          ),
        )
      } else if (view.scale > 1) {
        event.preventDefault()
        setView(limit({ ...view, x: view.x - event.deltaX, y: view.y - event.deltaY }))
      }
    }
  })
  useEffect(() => {
    const v = viewport.current
    const listener = (event: WheelEvent) => {
      wheel.current(event)
    }
    v?.addEventListener('wheel', listener, { passive: false })
    return () => {
      v?.removeEventListener('wheel', listener)
    }
  }, [])

  return {
    view,
    viewport,
    /** For the box around the stage. */
    handlers: {
      onPointerDownCapture: onPointerDown,
      onPointerMoveCapture: onPointerMove,
      onPointerUpCapture: onPointerEnd,
      onPointerCancelCapture: onPointerEnd,
    },
    /** Two fingers are down: the editor should ignore them. */
    pinching: () => pointers.current.size > 1,
    /** The stage's transform. */
    transform: `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.scale)})`,
    /** A handle's transform: centred on its point, the same size at any zoom. */
    handleTransform: `translate(-50%, -50%) scale(${String(1 / view.scale)})`,
    /**
     * Moves the view the least that shows a point of the image (fractions of
     * it) with `margin` px around it: for a handle that takes keyboard focus
     * or is moved by the arrow keys while zoomed.
     */
    reveal: (point: { x: number; y: number }, margin = 28) => {
      setView((current) => {
        if (current.scale <= 1) return current
        const b = box()
        const half = { x: b.width / 2 - margin, y: b.height / 2 - margin }
        const shown = (k: 'x' | 'y', size: number) =>
          (point[k] - 0.5) * size * current.scale + current[k]
        const nudge = (k: 'x' | 'y', size: number) => {
          const at = shown(k, size)
          return current[k] + Math.min(0, half[k] - at) + Math.max(0, -half[k] - at)
        }
        return limit({ ...current, x: nudge('x', b.width), y: nudge('y', b.height) })
      })
    },
    step: (direction: 1 | -1) => {
      setView(zoom(view, stepFrom(view.scale, direction), { x: 0, y: 0 }))
    },
    fit: () => {
      setView(FIT)
    },
  }
}
