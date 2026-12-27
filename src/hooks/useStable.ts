import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * `fn` behind a function that never changes, always calling the latest `fn`.
 * For handlers passed to many memoised children (the page grid's cards),
 * so a new selection doesn't re-render every card through a new callback.
 * Call it from events only, never during render.
 */
export const useStable = <A extends unknown[], R>(fn: (...args: A) => R) => {
  const latest = useRef(fn)
  useLayoutEffect(() => {
    latest.current = fn
  })
  return useCallback((...args: A) => latest.current(...args), [])
}
