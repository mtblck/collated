import { useEffect, useId, useRef, useState } from 'react'
import {
  bandAround,
  changeBoxes,
  compareWords,
  wordsText,
  type Band,
  type Change,
  type DiffWord,
} from '../core/pdfDiff'
import type { HiddenFile } from '../hooks/useHiddenData'
import type { DrawnPage, PdfWords } from '../import/pdfCompare'
import { Button } from './controls'
import { changePlace, compareSummary, pageWord } from './compareCopy'

/** Reads a file's words (import/pdfCompare.ts, loaded only when used). */
export type ReadWords = (bytesId: string) => Promise<PdfWords>
/** Draws one page of a file to show a change on. */
export type DrawPage = (bytesId: string, page: number) => Promise<DrawnPage>

type Result =
  | { kind: 'comparing' }
  | { kind: 'failed' }
  | { kind: 'no-text'; names: string[] }
  | { kind: 'too-different' }
  | { kind: 'done'; changes: Change[] }

/** One version's page with its changed words marked: the strip round the change, or all of it. */
const Marked = ({
  label,
  which,
  page,
  words,
  chosen,
  drawn,
  band,
}: {
  label: string
  which: 'older' | 'newer'
  page: number
  /** Every changed word on this page; `chosen` are the selected change's. */
  words: readonly DiffWord[]
  chosen: readonly DiffWord[]
  drawn: { url: string; width: number; height: number } | null
  /** The strip shown; null for the whole page. */
  band: Band | null
}) => {
  const top = band?.top ?? 0
  const span = band ? band.bottom - band.top : 1
  // Before the page is drawn, a Letter page's shape holds its place.
  const width = drawn?.width ?? 612
  const height = (drawn?.height ?? 792) * span
  const pc = (n: number) => `${String(n * 100)}%`
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" data-compare-figure={which}>
      <figcaption className="text-sm font-medium">
        {label}, {pageWord(page)}
      </figcaption>
      <div
        className="relative w-full overflow-hidden rounded-lg border border-rule bg-sheet"
        style={{ aspectRatio: `${String(width)} / ${String(height)}` }}
      >
        {drawn ? (
          <img
            src={drawn.url}
            alt={`${label}, ${pageWord(page)}${band ? ', the part round the change' : ''}, with what changed marked`}
            className="absolute left-0 block w-full max-w-none"
            style={{ top: pc(-top / span), height: pc(1 / span) }}
          />
        ) : (
          <p className="p-4 text-sm text-ink-muted">Drawing the page…</p>
        )}
        {drawn &&
          words.map((word, i) => (
            <span
              key={i}
              aria-hidden="true"
              data-compare-mark={chosen.includes(word) ? 'chosen' : 'other'}
              className={`pointer-events-none absolute rounded-[2px] ${
                which === 'older' ? 'bg-danger/20 ring-danger' : 'bg-accent/25 ring-accent'
              } ${chosen.includes(word) ? 'ring-2' : 'opacity-60'}`}
              style={{
                left: pc(word.box.x0),
                top: pc((word.box.y0 - top) / span),
                width: pc(word.box.x1 - word.box.x0),
                height: pc((word.box.y1 - word.box.y0) / span),
              }}
            />
          ))}
      </div>
    </figure>
  )
}

/**
 * Compare two PDFs (#217): what changed in the words from an older version
 * of a document to a newer one, each change listed and marked on both
 * versions' pages. Opened from the More menu or the compare-pdf task page.
 * Read and compared on this device; nothing is sent.
 */
export const PdfCompare = ({
  open: shown,
  onClose,
  files,
  readWords,
  drawPage,
  onAddFiles,
}: {
  open: boolean
  onClose: () => void
  /** The document's PDFs, in page order. */
  files: readonly HiddenFile[]
  readWords: ReadWords
  drawPage: DrawPage
  /** Opens the file picker, for the version that isn't in yet. */
  onAddFiles: () => void
}) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (shown && !d.open) d.showModal()
    if (!shown && d.open) d.close()
  }, [shown])

  // The versions to compare: the first two PDFs, until other ones are chosen.
  const [picked, setPicked] = useState<{ older: string; newer: string } | null>(null)
  const has = (bytesId: string | undefined) => files.some((f) => f.bytesId === bytesId)
  const older =
    picked && has(picked.older) && has(picked.newer) ? picked.older : (files[0]?.bytesId ?? '')
  const newer =
    picked && has(picked.older) && has(picked.newer) ? picked.newer : (files[1]?.bytesId ?? '')
  const nameOf = (bytesId: string) => files.find((f) => f.bytesId === bytesId)?.name ?? ''

  // Each file's words, read once.
  const read = useRef(new Map<string, Promise<PdfWords>>())
  const wordsOf = (bytesId: string) => {
    const known = read.current.get(bytesId)
    if (known) return known
    const next = readWords(bytesId)
    read.current.set(bytesId, next)
    next.catch(() => read.current.delete(bytesId))
    return next
  }
  // Forget the words of files that left the document (Start over, Discard, a removed file).
  useEffect(() => {
    for (const bytesId of read.current.keys())
      if (!files.some((f) => f.bytesId === bytesId)) read.current.delete(bytesId)
  }, [files])

  const [result, setResult] = useState<{ key: string; result: Result } | null>(null)
  const [chosen, setChosen] = useState(0)
  const key = `${older}|${newer}`
  const ready = shown && older !== '' && newer !== '' && older !== newer
  useEffect(() => {
    if (!ready) return
    // A finished result stands; one that failed or was cut off by closing is tried again.
    if (
      result?.key === key &&
      result.result.kind !== 'failed' &&
      result.result.kind !== 'comparing'
    )
      return
    let live = true
    setResult({ key, result: { kind: 'comparing' } })
    setChosen(0)
    void Promise.all([wordsOf(older), wordsOf(newer)]).then(
      ([a, b]) => {
        if (!live) return
        const blank = [
          ...(a.words.length === 0 ? [nameOf(older)] : []),
          ...(b.words.length === 0 ? [nameOf(newer)] : []),
        ]
        const changes = blank.length === 0 ? compareWords(a.words, b.words) : null
        setResult({
          key,
          result:
            blank.length > 0
              ? { kind: 'no-text', names: blank }
              : changes
                ? { kind: 'done', changes }
                : { kind: 'too-different' },
        })
      },
      (error: unknown) => {
        console.error(error)
        if (live) setResult({ key, result: { kind: 'failed' } })
      },
    )
    return () => {
      live = false
    }
    // Compares again only when the pair changes, or after a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key])

  const current = result?.key === key ? result.result : null
  const changes = current?.kind === 'done' ? current.changes : []
  const change = changes[Math.min(chosen, changes.length - 1)]

  // The chosen change's pages, drawn; the pictures are let go when they change.
  const [drawn, setDrawn] = useState<{
    key: string
    older: { url: string; width: number; height: number } | null
    newer: { url: string; width: number; height: number } | null
  } | null>(null)
  const drawKey = change ? `${key}|${String(change.olderPage)}|${String(change.newerPage)}` : ''
  useEffect(() => {
    if (!shown || !change) return
    let live = true
    const urls: string[] = []
    const draw = (bytesId: string, page: number, side: 'older' | 'newer') =>
      drawPage(bytesId, page).then(
        ({ blob, width, height }) => {
          if (!live) return
          const url = URL.createObjectURL(blob)
          urls.push(url)
          setDrawn((d) => (d?.key === drawKey ? { ...d, [side]: { url, width, height } } : d))
        },
        (error: unknown) => {
          console.error(error)
        },
      )
    setDrawn({ key: drawKey, older: null, newer: null })
    void draw(older, change.olderPage, 'older')
    void draw(newer, change.newerPage, 'newer')
    return () => {
      live = false
      for (const url of urls) URL.revokeObjectURL(url)
    }
    // Drawn again only when the pages shown change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, drawKey])
  const pictures = drawn?.key === drawKey ? drawn : null

  // The strip round the change, or whole pages.
  const [whole, setWhole] = useState(false)
  const bandFor = (side: 'older' | 'newer') =>
    whole || !change ? null : (bandAround(changeBoxes(change, side)) ?? { top: 0, bottom: 0.3 })

  const view = useRef<HTMLDivElement>(null)
  const choose = (i: number) => {
    setChosen(i)
    // On a phone the pages are above the list: bring them into view.
    view.current?.scrollIntoView({
      block: 'nearest',
      behavior:
        typeof window.matchMedia !== 'function' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
    })
  }

  const summary =
    files.length < 2
      ? files.length === 0
        ? 'Add both versions as PDFs, the older one and the newer one, to compare them.'
        : 'Add the other version as a PDF to compare it with this one.'
      : older === newer
        ? 'Choose two different files.'
        : !current || current.kind === 'comparing'
          ? 'Comparing…'
          : current.kind === 'failed'
            ? 'The comparison couldn’t finish: a file couldn’t be read. Close this and try again.'
            : current.kind === 'no-text'
              ? `${current.names.join(' and ')} ${current.names.length === 1 ? 'has' : 'have'} no text to compare, like a scan. Only the words of PDFs are compared so far.`
              : current.kind === 'too-different'
                ? 'These are too different to compare word by word: they may not be versions of the same document.'
                : compareSummary(changes)

  const select = (label: string, value: string, which: 'older' | 'newer') => (
    <div className="min-w-0 flex-1">
      <label htmlFor={`${id}-${which}`} className="mb-1 block text-xs text-ink-muted">
        {label}
      </label>
      <select
        id={`${id}-${which}`}
        className="field w-full"
        value={value}
        data-compare-pick={which}
        onChange={(event) => {
          const next = event.target.value
          setPicked(which === 'older' ? { older: next, newer } : { older, newer: next })
        }}
      >
        {files.map((f) => (
          <option key={f.bytesId} value={f.bytesId}>
            {f.name}
          </option>
        ))}
      </select>
    </div>
  )

  const onPage = (side: 'removed' | 'added', page: number) =>
    changes.flatMap((c) => c[side]).filter((w) => w.page === page)

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className="m-auto w-[min(64rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto p-5 sm:p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          Compare two PDFs
        </h2>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          Shows the words that changed from the older version of a document to the newer one, marked
          on both. Compared on this device; nothing is sent.
        </p>
        {files.length >= 2 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {select('Older version', older, 'older')}
            {select('Newer version', newer, 'newer')}
            <Button
              data-compare-swap
              onClick={() => {
                setPicked({ older: newer, newer: older })
              }}
            >
              Swap
            </Button>
          </div>
        )}
        <p role="status" className="text-base font-medium" data-compare-summary>
          {summary}
        </p>
        {files.length < 2 && (
          <div>
            <Button onClick={onAddFiles} data-compare-add>
              Add files…
            </Button>
          </div>
        )}
        {change && (
          <div
            ref={view}
            className="grid scroll-mt-4 grid-cols-1 gap-4 sm:grid-cols-2"
            data-compare-view
          >
            <div className="flex items-center justify-between gap-3 sm:col-span-2">
              <p className="text-sm text-ink-muted">
                Taken out is marked in the older version, put in in the newer one.
              </p>
              <Button
                aria-pressed={whole}
                data-compare-whole
                onClick={() => {
                  setWhole((w) => !w)
                }}
              >
                Whole pages
              </Button>
            </div>
            <Marked
              label="Older"
              which="older"
              page={change.olderPage}
              words={onPage('removed', change.olderPage)}
              chosen={change.removed}
              drawn={pictures?.older ?? null}
              band={bandFor('older')}
            />
            <Marked
              label="Newer"
              which="newer"
              page={change.newerPage}
              words={onPage('added', change.newerPage)}
              chosen={change.added}
              drawn={pictures?.newer ?? null}
              band={bandFor('newer')}
            />
          </div>
        )}
        {changes.length > 0 && (
          <ol
            aria-label="Changes"
            className="flex flex-col divide-y divide-rule-soft rounded-xl border border-rule"
          >
            {changes.map((c, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-current={c === change ? 'true' : undefined}
                  data-compare-change={i}
                  className={`flex min-h-11 w-full flex-col gap-1 px-4 py-3 text-left text-sm hover:bg-paper-sunk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                    c === change ? 'bg-paper-sunk' : ''
                  }`}
                  onClick={() => {
                    choose(i)
                  }}
                >
                  <span className="font-semibold">{changePlace(c)}</span>{' '}
                  {c.removed.length > 0 && (
                    <span className="break-words">
                      <span className="text-ink-muted">
                        {c.added.length > 0 ? 'Was:' : 'Taken out:'}
                      </span>{' '}
                      <del className="decoration-danger">{wordsText(c.removed)}</del>
                    </span>
                  )}{' '}
                  {c.added.length > 0 && (
                    <span className="break-words">
                      <span className="text-ink-muted">
                        {c.removed.length > 0 ? 'Now:' : 'Put in:'}
                      </span>{' '}
                      <ins className="decoration-accent">{wordsText(c.added)}</ins>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
        )}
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
