import { useEffect, useRef, useState } from 'react'
import { Button, IconButton } from './controls'
import { cx } from './cx'
import { CloseIcon } from './Icons'
import { useBottomCard } from './bottomCard'
import { BRIEF_MS, type Notice } from './notice'

/**
 * Messages that need reading (failed imports, export problems). They stay
 * until dismissed — by button, or Escape (handled by the app) — and only the
 * latest is shown, with a count of the rest, so a burst of failures doesn't
 * stack up over the page on a phone. While one is up, the page reserves room
 * below its content and scrolls focused controls clear of it (WCAG 2.4.11).
 */
export const Notices = ({
  items,
  onDismiss,
  onDismissAll,
}: {
  items: Notice[]
  onDismiss: (id: number) => void
  onDismissAll: () => void
}) => {
  const box = useRef<HTMLDivElement>(null)
  const latest = items.at(-1)
  const more = items.length - 1
  const returnTo = useBottomCard(box, latest)
  // A brief notice stays while the pointer or focus is on it (WCAG 2.2.1).
  const [pointerIn, setPointerIn] = useState(false)
  const [focusIn, setFocusIn] = useState(false)
  const shown = latest !== undefined
  useEffect(() => {
    const el = box.current
    if (!el) return
    const on = (set: (v: boolean) => void, v: boolean) => () => {
      set(v)
    }
    const enter = on(setPointerIn, true)
    const exit = on(setPointerIn, false)
    const focus = on(setFocusIn, true)
    const blur = (event: FocusEvent) => {
      const to = event.relatedTarget
      if (!(to instanceof Node && el.contains(to))) setFocusIn(false)
    }
    el.addEventListener('pointerenter', enter)
    el.addEventListener('pointerleave', exit)
    el.addEventListener('focusin', focus)
    el.addEventListener('focusout', blur)
    return () => {
      el.removeEventListener('pointerenter', enter)
      el.removeEventListener('pointerleave', exit)
      el.removeEventListener('focusin', focus)
      el.removeEventListener('focusout', blur)
      setPointerIn(false)
      setFocusIn(false)
    }
  }, [shown])
  // Kept in a ref, so the app's re-renders don't start the wait again.
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  }, [onDismiss])
  const briefId = latest?.brief ? latest.id : null
  const held = pointerIn || focusIn
  useEffect(() => {
    if (briefId === null || held) return
    const timer = setTimeout(() => {
      dismiss.current(briefId)
    }, BRIEF_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [briefId, held])

  if (!latest) return null
  // Dismissing the last message removes the box; give focus back to where it
  // came from rather than dropping it to the page.
  const leave = (then: () => void) => {
    const back = returnTo.current
    if (items.length === 1 || then === onDismissAll) {
      if (back?.isConnected) back.focus()
      else document.querySelector<HTMLElement>('[data-focus-fallback]')?.focus()
    }
    then()
  }
  return (
    <div
      ref={box}
      className={cx(
        'fixed right-4 bottom-[calc(1rem+var(--dock-room,0px))] z-40 w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border-l-4 bg-paper text-sm text-ink shadow-panel',
        latest.brief ? 'border-l-rule' : 'border-l-accent',
      )}
    >
      <div className="flex items-start gap-3 py-2 pr-2 pl-4">
        {/* Keyed so each new message is a new alert, and announced. */}
        <p key={latest.id} role={latest.brief ? undefined : 'alert'} className="flex-1 pt-2">
          {latest.text}
        </p>
        {latest.action && (
          <Button
            variant="quiet"
            onClick={() => {
              latest.action?.run()
              leave(() => {
                onDismiss(latest.id)
              })
            }}
          >
            {latest.action.label}
          </Button>
        )}
        <IconButton
          label={more > 0 ? 'Dismiss this message' : 'Dismiss'}
          onClick={() => {
            leave(() => {
              onDismiss(latest.id)
            })
          }}
        >
          <CloseIcon width={16} height={16} />
        </IconButton>
      </div>
      {more > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-rule-soft py-1 pr-2 pl-4">
          <p className="text-xs text-ink-muted">
            and {more} earlier {more === 1 ? 'message' : 'messages'}
          </p>
          <Button
            variant="quiet"
            onClick={() => {
              leave(onDismissAll)
            }}
          >
            Dismiss all
          </Button>
        </div>
      )}
    </div>
  )
}
