import { useId, type RefObject } from 'react'
import { cx } from './cx'
import { Button } from './controls'
import { CHECK_URL, COUNTED_URL } from './links'
import { filesSent, sentRows, useSent, watchedBySw } from './sentCopy'

const DOT = 'inline-block size-1.5 shrink-0 rounded-full'

/**
 * The workspace header's badge on a wide screen (#201), where the privacy
 * note was: what this page has sent of your files, and the report on a tap.
 */
export const SentBadge = ({ onShow }: { onShow: () => void }) => {
  const summary = useSent()
  const clean = summary.other === 0
  return (
    <button
      type="button"
      onClick={onShow}
      aria-haspopup="dialog"
      className="label inline-flex min-h-9 items-center gap-2 justify-self-end rounded-full px-3 text-ink-faint hover:bg-ink/5 hover:text-ink pointer-coarse:min-h-11"
    >
      <span
        className={cx(DOT, clean ? 'bg-accent shadow-[0_0_8px_var(--c-accent)]' : 'bg-danger')}
        aria-hidden="true"
      />
      Your files sent: {filesSent(summary)}
    </button>
  )
}

/**
 * What this page has sent since the first page came in (#201, ADR 0041):
 * your files, the anonymous counts and Collated's own files, each said
 * plainly, with how to check. Opened from the badge or the More menu.
 */
export const SentDialog = ({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) => {
  const id = useId()
  const summary = useSent()
  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          What this page has sent
        </h2>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          Every request this page has made since you added your first page, counted as it happens.
        </p>
        <dl className="flex flex-col divide-y divide-rule-soft rounded-xl border border-rule">
          {sentRows(summary, watchedBySw()).map((row) => (
            <div
              key={row.term}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3"
            >
              <dt className="text-sm font-medium text-ink">{row.term}</dt>
              <dd className="text-base font-semibold tracking-tight text-ink tabular-nums">
                {row.value}
              </dd>
              <dd className="col-span-2 text-sm text-ink-muted">{row.about}</dd>
            </div>
          ))}
        </dl>
        <p className="flex flex-wrap gap-x-4 text-sm">
          <a
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            href={COUNTED_URL}
            target="_blank"
            rel="noopener"
          >
            What we count<span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            href={CHECK_URL}
            target="_blank"
            rel="noopener"
          >
            Check it yourself<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
        <div className="flex justify-end">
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
