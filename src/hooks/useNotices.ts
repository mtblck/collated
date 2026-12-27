import { useCallback, useRef, useState } from 'react'
import type { Notice } from '../components/Chrome'
import { useStable } from './useStable'

/** A notice, and what happens when it goes by any way but its own button. */
export type Shown = Notice & { onGone?: () => void }

/**
 * The messages in the corner (`Notices`): problems that stay until dismissed,
 * and brief notices of what was just done, which go by themselves. Every
 * change goes through `show`, so a notice's `onGone` runs however it goes:
 * dismissed, timed out, or pushed out by a newer message.
 */
export const useNotices = (onProblem: () => void) => {
  const [notices, setNotices] = useState<Shown[]>([])
  const shown = useRef<Shown[]>([])
  const nextId = useRef(0)
  const problem = useStable(onProblem)
  /** `quiet`: the notice whose `onGone` mustn't run (its own button, or work that ends it another way). */
  const show = useCallback((next: Shown[], quiet?: number) => {
    const gone = shown.current.filter((n) => !next.includes(n) && n.id !== quiet)
    shown.current = next
    setNotices(next)
    for (const n of gone) n.onGone?.()
  }, [])
  const notify = useCallback(
    (text: string) => {
      nextId.current += 1
      show([...shown.current.filter((n) => !n.brief).slice(-3), { id: nextId.current, text }])
      // A problem outranks asking for support.
      problem()
    },
    [problem, show],
  )
  /**
   * A brief, visible word on what was just done; the status line says it too.
   * Not over a message that needs reading: then nothing shows, and it returns null.
   */
  const flash = useCallback(
    (text: string, action?: Notice['action'], onGone?: () => void) => {
      if (shown.current.some((n) => !n.brief)) return null
      nextId.current += 1
      const id = nextId.current
      const button = action && {
        label: action.label,
        run: () => {
          show(
            shown.current.filter((n) => n.id !== id),
            id,
          )
          action.run()
        },
      }
      show([
        ...shown.current.filter((n) => !n.brief),
        { id, text, brief: true, ...(button && { action: button }), ...(onGone && { onGone }) },
      ])
      return id
    },
    [show],
  )
  const dismiss = useCallback(
    (id: number) => {
      show(shown.current.filter((n) => n.id !== id))
    },
    [show],
  )
  /** Takes a notice down without its `onGone`: what it waited on ended another way. */
  const drop = useCallback(
    (id: number) => {
      show(
        shown.current.filter((n) => n.id !== id),
        id,
      )
    },
    [show],
  )
  const dismissAll = useCallback(() => {
    show([])
  }, [show])
  const dismissLatest = useCallback(() => {
    show(shown.current.slice(0, -1))
  }, [show])
  /** A message that needs reading is up (so no support note after an export). */
  const problemUp = useCallback(() => shown.current.some((n) => !n.brief), [])
  return { notices, notify, flash, dismiss, drop, dismissAll, dismissLatest, problemUp }
}
