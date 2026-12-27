import { useEffect, useRef, type RefObject } from 'react'

/**
 * Keeps room below the page for a card fixed in the bottom corner, so the
 * last row can scroll clear of it, and notes where focus came from before
 * it entered the card. Runs again whenever `key` changes.
 */
export const useBottomCard = (box: RefObject<HTMLElement | null>, key: unknown) => {
  const returnTo = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const el = box.current
    const root = document.documentElement
    if (!el) return
    const reserve = () => {
      // Above the phone's dock, if there is one (index.css).
      const room = `calc(${String(Math.ceil(el.getBoundingClientRect().height) + 24)}px + var(--dock-room, 0px))`
      root.style.scrollPaddingBottom = room
      document.body.style.paddingBottom = room
      // The scrolling panes (index.css .scroll-pane) keep the same room.
      root.style.setProperty('--notice-room', room)
    }
    reserve()
    // Remember where focus came from, to give it back on dismissal.
    const onFocusIn = (event: FocusEvent) => {
      const from = event.relatedTarget
      if (from instanceof HTMLElement && !el.contains(from)) returnTo.current = from
    }
    el.addEventListener('focusin', onFocusIn)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserve)
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      el.removeEventListener('focusin', onFocusIn)
      root.style.scrollPaddingBottom = ''
      document.body.style.paddingBottom = ''
      root.style.removeProperty('--notice-room')
    }
  }, [box, key])
  return returnTo
}
