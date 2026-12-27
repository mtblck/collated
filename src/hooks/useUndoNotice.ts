import { useEffect, useRef } from 'react'
import type { Notice } from '../components/notice'
import { useStable } from './useStable'

/** The change's document isn't known until the render after it. */
const NOT_YET = Symbol('not yet')

/**
 * A brief notice whose Undo undoes the change just made (removing pages).
 * It notes the document that change made; any later change takes the notice
 * down, so its Undo never undoes something else.
 */
export const useUndoNotice = ({
  flash,
  drop,
  doc,
  onUndo,
}: {
  flash: (text: string, action?: Notice['action']) => number | null
  drop: (id: number) => void
  doc: unknown
  onUndo: () => void
}) => {
  const undoable = useRef<{ id: number; doc: unknown } | null>(null)
  const undoLatest = useStable(onUndo)
  const flashUndo = useStable((text: string) => {
    const id = flash(text, {
      label: 'Undo',
      run: () => {
        if (undoable.current?.id === id) undoLatest()
      },
    })
    undoable.current = id === null ? null : { id, doc: NOT_YET }
  })
  useEffect(() => {
    const u = undoable.current
    if (!u) return
    if (u.doc === NOT_YET) {
      u.doc = doc
      return
    }
    if (u.doc === doc) return
    undoable.current = null
    drop(u.id)
  }, [doc, drop])
  return flashUndo
}
