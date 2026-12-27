import { useCallback, useEffect, useRef, useState } from 'react'
import type { Notice } from '../components/notice'

/**
 * Discard waits behind an Undo: the offer is hidden, and the saved document
 * is deleted only when the notice goes (dismissed, timed out or pushed out),
 * or when the page is left. Until then nothing saves, because the
 * offer is still there. Adding files instead ends the wait without deleting:
 * the new document replaces the saved one once it's saved (`end`).
 */
export const useDiscardWait = ({
  flash,
  drop,
  announce,
  discard,
}: {
  flash: (text: string, action?: Notice['action'], onGone?: () => void) => number | null
  drop: (id: number) => void
  announce: (text: string) => void
  /** Deletes the saved document and takes the offer away. */
  discard: () => void
}) => {
  const [waiting, setWaiting] = useState<number | null>(null)
  const waitingRef = useRef<number | null>(null)
  const stop = useCallback(() => {
    waitingRef.current = null
    setWaiting(null)
  }, [])
  const commit = useCallback(() => {
    const id = waitingRef.current
    if (id === null) return
    stop()
    drop(id)
    discard()
  }, [discard, drop, stop])
  const onDiscard = useCallback(() => {
    const id = flash(
      'Discarded the saved document.',
      {
        label: 'Undo',
        run: () => {
          stop()
          announce('The saved document is offered again.')
          // The Discard button it came from is gone: Restore is the way on.
          requestAnimationFrame(() => {
            document.querySelector<HTMLElement>('[data-restore]')?.focus()
          })
        },
      },
      commit,
    )
    if (id === null) {
      // A message is up, so no Undo to wait behind: discard now.
      announce('Discarded the saved document.')
      discard()
      return
    }
    announce('Discarded the saved document. Undo to bring back the offer.')
    waitingRef.current = id
    setWaiting(id)
  }, [announce, commit, discard, flash, stop])
  /** Files were added instead: the wait ends, and nothing is deleted. */
  const end = useCallback(() => {
    const id = waitingRef.current
    if (id === null) return
    stop()
    drop(id)
  }, [drop, stop])
  // Leaving while it waits: the discard stands. Switching away keeps the Undo;
  // if the page is ended meanwhile, the document is simply offered again.
  useEffect(() => {
    if (waiting === null) return
    window.addEventListener('pagehide', commit)
    return () => {
      window.removeEventListener('pagehide', commit)
    }
  }, [commit, waiting])
  return { discarding: waiting !== null, onDiscard, end }
}
