import { useEffect, useId, useRef, useState } from 'react'
import { boxesFor, isDealtWith, type LeakKind } from '../core/leaks'
import type { Redaction } from '../core/model'
import { leakKey, type LeakState, type LeakTarget } from '../hooks/useLeakCheck'
import { Button } from './controls'

/** A change for App to make: the boxes a picture gets, as `transformPages` takes them. */
export interface LeakPatch {
  id: string
  slot?: number
  patch: { redactions: Redaction[] }
}

const KIND: Record<LeakKind, string> = {
  covered: 'under something drawn over it',
  blended: 'that can’t be seen: in the page’s colour, invisible or cut off',
  marked: 'marked to black out, but never removed',
}

const clip = (text: string) => (text.length > 80 ? `${text.slice(0, 79)}…` : text)

const pagesWord = (n: number) => `${String(n)} ${n === 1 ? 'page' : 'pages'}`

/**
 * The redaction check (#209, ADR 0042): text the document's PDF pages still
 * hold where it can't be seen, page by page, and a way to black it out.
 * Opened from the More menu, or by the redaction-check task page; the
 * check itself is useLeakCheck's.
 */
export const LeakCheck = ({
  open: shown,
  onClose,
  onCheck,
  state: { run, progress, failed, found: byKey },
  targets,
  onBlackOut,
}: {
  /** Shown as a modal while true; `onClose` once it closes (Close, Esc). */
  open: boolean
  onClose: () => void
  /** Checks the pages not checked yet (added since it opened). */
  onCheck: () => void
  state: LeakState
  targets: readonly LeakTarget[]
  onBlackOut: (patches: LeakPatch[]) => void
}) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (shown && !d.open) d.showModal()
    if (!shown && d.open) d.close()
  }, [shown])
  const [said, setSaid] = useState({ run: -1, text: '' })
  const checking = progress !== null
  const results = targets.map((t) => ({ target: t, leaks: byKey.get(leakKey(t)) }))
  const known = results.filter((r) => r.leaks !== undefined)
  const unchecked = targets.length - known.length
  const found = known.filter((r) => (r.leaks?.length ?? 0) > 0)
  const open = found.filter((r) => r.leaks?.some((l) => !isDealtWith(l, r.target.redactions)))

  const blackOut = () => {
    const patches: LeakPatch[] = []
    let places = 0
    for (const { target, leaks = [] } of open) {
      const boxes = boxesFor(leaks, target.redactions)
      places += boxes.length
      patches.push({
        id: target.pageId,
        ...(target.slot !== undefined && { slot: target.slot }),
        patch: { redactions: [...target.redactions, ...boxes] },
      })
    }
    onBlackOut(patches)
    setSaid({
      run,
      text: `Blacked out ${String(places)} ${places === 1 ? 'place' : 'places'} on ${pagesWord(patches.length)}. Undo takes the boxes off.`,
    })
  }

  const summary = checking
    ? `Checking page ${String(Math.min(progress.done + 1, progress.total))} of ${String(progress.total)}…`
    : failed
      ? 'The check couldn’t finish: a page couldn’t be drawn. Close this and try again.'
      : unchecked > 0
        ? `${pagesWord(unchecked)} added since the check ${unchecked === 1 ? 'isn’t' : 'aren’t'} checked yet.`
        : targets.length === 0
          ? 'There are no PDF pages to check. Photos and scans hold only what you can see.'
          : found.length === 0
            ? `No hidden text found on ${known.length === 1 ? 'the PDF page' : `any of the ${String(known.length)} PDF pages`}.`
            : open.length === 0
              ? 'What was found is blacked out, so it’s removed when you export.'
              : `Hidden text on ${String(open.length)} of ${pagesWord(known.length)}. Anyone with the file could copy it out.`

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto p-5 sm:p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          Check for hidden text
        </h2>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          Looks for text your PDF pages still hold where it can’t be seen: under a box, in the
          page’s colour, or marked to black out but never removed. Checked on this device; nothing
          is sent.
        </p>
        <p role="status" className="text-base font-medium" data-leak-summary>
          {summary}
        </p>
        {!checking && found.length > 0 && (
          <ul className="flex flex-col divide-y divide-rule-soft rounded-xl border border-rule">
            {found.map(({ target, leaks = [] }) => (
              <li key={`${target.pageId}/${String(target.slot ?? '')}`} className="px-4 py-3">
                <h3 className="text-sm font-semibold">{target.label}</h3>
                <ul className="mt-1 flex flex-col gap-1.5 text-sm">
                  {leaks.map((leak, i) => {
                    const gone = isDealtWith(leak, target.redactions)
                    return (
                      <li key={i}>
                        <span className="font-medium break-words text-ink">
                          “{clip(leak.text)}”
                        </span>{' '}
                        <span className="text-ink-muted">{KIND[leak.kind]}.</span>{' '}
                        <span className={gone ? 'text-ink-muted' : 'font-medium text-danger'}>
                          {gone ? 'Removed when you export.' : 'Not removed yet.'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {!checking && found.length > 0 && (
          <p className="text-sm text-ink-muted">
            A page with a black-out box goes into your PDF as a picture, so none of its text can be
            copied. Turn on Make text searchable in Export options to keep the rest searchable.
          </p>
        )}
        {!checking && targets.length > 0 && (
          <p className="text-sm text-ink-muted">
            It can’t see inside pictures, such as a box drawn over a scan, or text placed off the
            page. To be sure, black out what matters yourself with Black out part of the page.
          </p>
        )}
        <p aria-live="polite" className="text-sm empty:hidden">
          {said.run === run ? said.text : ''}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          {!checking && unchecked > 0 && (
            <Button variant={open.length > 0 ? 'secondary' : 'primary'} onClick={onCheck}>
              Check them
            </Button>
          )}
          {!checking && open.length > 0 && (
            <Button variant="primary" onClick={blackOut}>
              Black out what was found
            </Button>
          )}
          <Button
            onClick={() => {
              dialog.current?.close()
            }}
          >
            Close
          </Button>
        </div>
      </div>
    </dialog>
  )
}
