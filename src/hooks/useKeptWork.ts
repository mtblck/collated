import { useCallback, useEffect, useRef, useState } from 'react'
import type { History } from '../core/history'
import type { DocState } from '../core/model'
import type { SaveResult, SavedSummary, WorkStore } from '../state/workStore'

/**
 * Work kept on the device (#74, ADR 0002): last visit's document, offered
 * until it's restored or discarded, and this one saved as it changes once
 * that's settled. `offer` is `pending` until we've looked; nothing is saved
 * meanwhile, so the empty document this page starts with can't overwrite it.
 */
export const useKeptWork = ({
  work,
  keepWork,
  history,
  keptSelection,
  notify,
}: {
  work: WorkStore
  keepWork: boolean
  history: History<DocState>
  /** The page selected when saved (the anchor, or the first selected), selected again on restore. */
  keptSelection: string | null
  notify: (message: string) => void
}) => {
  const [offer, setOffer] = useState<SavedSummary | null | 'pending'>(() =>
    keepWork ? 'pending' : null,
  )
  /** The browser refused to store this document (quota): stop trying until Start over. */
  const tooBig = useRef(false)

  // Is there a document from last time to offer?
  useEffect(() => {
    if (!keepWork) return
    let live = true
    void work.peek().then((saved) => {
      if (live) setOffer((current) => (current === 'pending' ? saved : current))
    })
    return () => {
      live = false
    }
    // Turning the setting on later finds `offer` already settled: it saves instead.
  }, [work, keepWork])

  // Keep the document on this device as it changes: shortly after each
  // change, and straight away when the tab is hidden (a phone switching apps
  // may never bring it back).
  const saving = offer === null && keepWork
  useEffect(() => {
    if (!saving || tooBig.current) return
    let pending = true
    const save = () => {
      if (!pending) return
      pending = false
      void work.save(history, keptSelection).then((result) => {
        if (result !== 'too-big' || tooBig.current) return
        tooBig.current = true
        notify(
          'This document is too large for this browser to keep on this device, so it won’t come back after a reload. Export it before you close the tab.',
        )
      })
    }
    const timer = setTimeout(save, 400)
    const onHide = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', save)
    }
  }, [work, history, keptSelection, notify, saving])

  /** Whether this document is being kept: saving, and it fits. Read at the time. */
  const keeping = useCallback(() => saving && !tooBig.current, [saving])
  /**
   * Saves now rather than in 400 ms (before leaving the page); null when
   * this document isn't being kept.
   */
  const saveNow = useCallback(async (): Promise<SaveResult | null> => {
    if (!saving || tooBig.current) return null
    const result = await work.save(history, keptSelection)
    if (result === 'too-big') tooBig.current = true
    return result
  }, [history, saving, keptSelection, work])
  /** A new document, or the setting turned again: it may fit, so try again. */
  const retry = useCallback(() => {
    tooBig.current = false
  }, [])

  return { offer, setOffer, keeping, saveNow, retry }
}
