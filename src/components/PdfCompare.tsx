import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  bandAround,
  changeBoxes,
  compareWords,
  wordsText,
  type Band,
  type Change,
  type DiffWord,
} from '../core/pdfDiff'
import { changeNotes, pictureNotes, type MarkupNote, type PicturePage } from '../core/markupNotes'
import type { Redaction } from '../core/model'
import type { HiddenFile } from '../hooks/useHiddenData'
import type { DrawnPage, PdfWords, PictureCompare } from '../import/pdfCompare'
import { Button, Segmented } from './controls'
import {
  changePlace,
  compareSummary,
  pageWord,
  pictureChanges,
  picturePlace,
  pictureSummary,
} from './compareCopy'

/** Reads a file's words (import/pdfCompare.ts, loaded only when used). */
export type ReadWords = (bytesId: string) => Promise<PdfWords>
/** Draws one page of a file to show a change on. */
export type DrawPage = (bytesId: string, page: number) => Promise<DrawnPage>
/** Compares two files page by page as pictures, saying how far along it is. */
export type ComparePictures = (
  older: string,
  newer: string,
  onPage: (done: number, total: number) => void,
) => Promise<PictureCompare>
/** Draws one page of a comparison by pictures, the versions laid over each other. */
export type DrawOverlay = (older: string, newer: string, page: PicturePage) => Promise<DrawnPage>
/** Saves the newer file with these notes on it, under the newer file's name. */
export type SaveMarkup = (bytesId: string, notes: MarkupNote[], name: string) => Promise<void>

type Mode = 'words' | 'pictures'

type Result =
  | { kind: 'comparing'; done?: number; total?: number }
  | { kind: 'failed' }
  | { kind: 'no-text'; names: string[] }
  | { kind: 'too-different' }
  | { kind: 'done'; changes: Change[] }
  | { kind: 'pictures'; pages: PicturePage[]; cut: boolean }

interface Picture {
  url: string
  width: number
  height: number
}

/** Marks round places on a page picture, in the strip shown. */
const Places = ({
  boxes,
  chosen,
  band,
  tone,
}: {
  boxes: readonly Redaction[]
  chosen: (box: Redaction) => boolean
  band: Band | null
  tone: 'older' | 'newer' | 'both'
}) => {
  const top = band?.top ?? 0
  const span = band ? band.bottom - band.top : 1
  const pc = (n: number) => `${String(n * 100)}%`
  return boxes.map((box, i) => (
    <span
      key={i}
      aria-hidden="true"
      data-compare-mark={chosen(box) ? 'chosen' : 'other'}
      className={`pointer-events-none absolute rounded-[2px] ${
        tone === 'older'
          ? 'bg-danger/20 ring-danger'
          : tone === 'newer'
            ? 'bg-accent/25 ring-accent'
            : 'ring-ink'
      } ${chosen(box) ? 'ring-2' : 'opacity-60'}`}
      style={{
        left: pc(box.x0),
        top: pc((box.y0 - top) / span),
        width: pc(box.x1 - box.x0),
        height: pc((box.y1 - box.y0) / span),
      }}
    />
  ))
}

/** A page picture, the strip round the change or all of it, with marks laid on it. */
const Sheet = ({
  drawn,
  band,
  alt,
  children,
}: {
  /** The picture, null while it's drawn, or 'failed'. */
  drawn: Picture | 'failed' | null
  band: Band | null
  alt: string
  children: ReactNode
}) => {
  const picture = drawn === 'failed' ? null : drawn
  const top = band?.top ?? 0
  const span = band ? band.bottom - band.top : 1
  // Before the page is drawn, a Letter page's shape holds its place.
  const width = picture?.width ?? 612
  const height = (picture?.height ?? 792) * span
  const pc = (n: number) => `${String(n * 100)}%`
  return (
    <div
      className="relative w-full overflow-hidden rounded-lg border border-rule bg-sheet"
      style={{ aspectRatio: `${String(width)} / ${String(height)}` }}
    >
      {picture ? (
        <img
          src={picture.url}
          alt={alt}
          className="absolute left-0 block w-full max-w-none"
          style={{ top: pc(-top / span), height: pc(1 / span) }}
        />
      ) : (
        <p className="p-4 text-sm text-ink-muted">
          {drawn === 'failed' ? 'This page couldn’t be drawn.' : 'Drawing the page…'}
        </p>
      )}
      {picture && children}
    </div>
  )
}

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
  drawn: Picture | 'failed' | null
  /** The strip shown; null for the whole page. */
  band: Band | null
}) => (
  <figure className="m-0 flex min-w-0 flex-col gap-2" data-compare-figure={which}>
    <figcaption className="text-sm font-medium">
      {label}, {pageWord(page)}
    </figcaption>
    <Sheet
      drawn={drawn}
      band={band}
      alt={`${label}, ${pageWord(page)}${band ? ', the part round the change' : ''}, with what changed marked`}
    >
      <Places
        boxes={words.map((w) => w.box)}
        chosen={(box) => chosen.some((w) => w.box === box)}
        band={band}
        tone={which}
      />
    </Sheet>
  </figure>
)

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
  comparePictures,
  drawOverlay,
  onSaveMarkup,
  onAddFiles,
}: {
  open: boolean
  onClose: () => void
  /** The document's PDFs, in page order. */
  files: readonly HiddenFile[]
  readWords: ReadWords
  drawPage: DrawPage
  comparePictures: ComparePictures
  drawOverlay: DrawOverlay
  onSaveMarkup: SaveMarkup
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
    setResults((r) => {
      const kept = Object.entries(r).filter(([k]) =>
        k
          .split('|')
          .slice(0, 2)
          .every((id) => files.some((f) => f.bytesId === id)),
      )
      return kept.length === Object.keys(r).length ? r : Object.fromEntries(kept)
    })
  }, [files])

  // Each comparison found, by pair and way: going back to one shows it again at once.
  const [results, setResults] = useState<Record<string, Result>>({})
  const pair = `${older}|${newer}`
  const wordsFound = results[`${pair}|words`]
  // Words, or pages as pictures: as chosen for this pair, else pictures when a file has no words (a scan).
  const [asked, setAsked] = useState<{ pair: string; mode: Mode } | null>(null)
  const mode: Mode =
    asked?.pair === pair ? asked.mode : wordsFound?.kind === 'no-text' ? 'pictures' : 'words'
  const key = `${pair}|${mode}`
  const [chosen, setChosen] = useState(0)
  const ready = shown && older !== '' && newer !== '' && older !== newer
  useEffect(() => {
    if (!ready) return
    // A finished result stands; one that failed or was cut off by closing is tried again.
    const known = results[key]
    if (known && known.kind !== 'failed' && known.kind !== 'comparing') return
    let live = true
    const set = (result: Result) => {
      setResults((r) => ({ ...r, [key]: result }))
    }
    set({ kind: 'comparing' })
    setChosen(0)
    const failed = (error: unknown) => {
      console.error(error)
      if (live) set({ kind: 'failed' })
    }
    if (mode === 'pictures')
      void comparePictures(older, newer, (done, total) => {
        if (live) set({ kind: 'comparing', done, total })
      }).then(({ pages, cut }) => {
        if (live) set({ kind: 'pictures', pages, cut })
      }, failed)
    else
      void Promise.all([wordsOf(older), wordsOf(newer)]).then(([a, b]) => {
        if (!live) return
        const blank = [
          ...(a.words.length === 0 ? [nameOf(older)] : []),
          ...(b.words.length === 0 ? [nameOf(newer)] : []),
        ]
        // With no words (a scan), the pages are compared as pictures instead, unless Words was chosen.
        if (blank.length > 0) {
          set({ kind: 'no-text', names: blank })
          return
        }
        const changes = compareWords(a.words, b.words)
        set(changes ? { kind: 'done', changes } : { kind: 'too-different' })
      }, failed)
    return () => {
      live = false
    }
    // Compares again only when the pair or the way changes, or after a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key])

  const current = results[key] ?? null
  const changes = current?.kind === 'done' ? current.changes : []
  const change = changes[Math.min(chosen, changes.length - 1)]
  const listed = current?.kind === 'pictures' ? pictureChanges(current.pages) : []
  const picture = listed[Math.min(chosen, listed.length - 1)]
  // Said when pictures were chosen for a pair because a file has no words.
  const scanNames =
    mode === 'pictures' && asked?.pair !== pair && wordsFound?.kind === 'no-text'
      ? wordsFound.names
      : null

  // The chosen change's pages, drawn; the pictures are let go when they change.
  const [drawn, setDrawn] = useState<{
    key: string
    older: Picture | 'failed' | null
    newer: Picture | 'failed' | null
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
          if (live) setDrawn((d) => (d?.key === drawKey ? { ...d, [side]: 'failed' } : d))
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

  // The chosen page of a comparison by pictures, the versions laid over each other.
  const [laid, setLaid] = useState<{ key: string; picture: Picture | 'failed' | null } | null>(null)
  const laidKey = picture ? `${key}|${String(picture.older)}|${String(picture.newer)}` : ''
  useEffect(() => {
    if (!shown || !picture) return
    let live = true
    let url = ''
    setLaid({ key: laidKey, picture: null })
    void drawOverlay(older, newer, picture).then(
      ({ blob, width, height }) => {
        if (!live) return
        url = URL.createObjectURL(blob)
        setLaid({ key: laidKey, picture: { url, width, height } })
      },
      (error: unknown) => {
        console.error(error)
        if (live) setLaid({ key: laidKey, picture: 'failed' })
      },
    )
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
    // Drawn again only when the page shown changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, laidKey])
  const overlaid = laid?.key === laidKey ? laid.picture : null

  // The marked-up copy: the newer version with each change noted on it.
  const notes =
    current?.kind === 'done'
      ? changeNotes(current.changes)
      : current?.kind === 'pictures'
        ? pictureNotes(current.pages)
        : []
  const [saving, setSaving] = useState<{
    key: string
    state: 'saving' | 'saved' | 'failed'
  } | null>(null)
  const saveState = saving?.key === key ? saving.state : null
  const save = () => {
    setSaving({ key, state: 'saving' })
    onSaveMarkup(newer, notes, nameOf(newer)).then(
      () => {
        setSaving((s) => (s?.key === key ? { key, state: 'saved' } : s))
      },
      (error: unknown) => {
        console.error(error)
        setSaving((s) => (s?.key === key ? { key, state: 'failed' } : s))
      },
    )
  }

  // The strip round the change, or whole pages.
  const [whole, setWhole] = useState(false)
  const bandFor = (side: 'older' | 'newer') =>
    whole || !change ? null : (bandAround(changeBoxes(change, side)) ?? { top: 0, bottom: 0.3 })
  const pictureBand = whole || !picture ? null : bandAround(picture.areas)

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
          ? current?.kind === 'comparing' && current.total !== undefined
            ? `Comparing page ${String((current.done ?? 0) + 1)} of ${String(current.total)}…`
            : 'Comparing…'
          : current.kind === 'failed'
            ? 'The comparison couldn’t finish: a file couldn’t be read. Close this and try again.'
            : current.kind === 'no-text'
              ? `${current.names.join(' and ')} ${current.names.length === 1 ? 'has' : 'have'} no words to compare, like a scan. Compare the pages as pictures instead.`
              : current.kind === 'too-different'
                ? 'These are too different to compare word by word: they may not be versions of the same document. Compare them as pictures instead.'
                : current.kind === 'pictures'
                  ? `${
                      scanNames
                        ? `${scanNames.join(' and ')} ${scanNames.length === 1 ? 'has' : 'have'} no words to compare, like a scan, so the pages are compared as pictures. `
                        : ''
                    }${pictureSummary(current.pages, current.cut)}`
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
          Shows what changed from the older version of a document to the newer one, word by word or
          as pictures. Compared on this device; nothing is sent.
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
              Swap older and newer
            </Button>
          </div>
        )}
        {files.length >= 2 && older !== newer && (
          <Segmented
            legend="Compare"
            value={mode}
            options={[
              { value: 'words', label: 'Words' },
              { value: 'pictures', label: 'Pictures' },
            ]}
            onChange={(next) => {
              setAsked({ pair, mode: next })
              setChosen(0)
            }}
          />
        )}
        <p role="status" className="text-base font-medium" data-compare-summary>
          {summary}
        </p>
        {notes.length > 0 && (
          <div className="flex flex-col gap-1">
            <div>
              <Button onClick={save} disabled={saveState === 'saving'} data-compare-save>
                {saveState === 'saving' ? 'Saving…' : 'Save marked-up copy'}
              </Button>
            </div>
            <p className="text-sm text-ink-muted" aria-live="polite" data-compare-saved>
              {saveState === 'saved'
                ? 'Saved: the newer version with each change as a comment.'
                : saveState === 'failed'
                  ? 'The copy couldn’t be made from the newer file. It may be locked or damaged.'
                  : 'The newer version with each change as a comment, which PDF readers list.'}
            </p>
          </div>
        )}
        {files.length < 2 && (
          <div>
            <Button onClick={onAddFiles} data-compare-add>
              {files.length === 1 ? 'Add the other version…' : 'Add two PDFs…'}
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
        {picture && (
          <div ref={view} className="flex scroll-mt-4 flex-col gap-3" data-compare-view>
            <div className="flex items-center justify-between gap-3">
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Colours">
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-3 rounded-sm bg-[#000]" /> In both
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-3 rounded-sm bg-[#f00]" /> Only in the
                  older
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-3 rounded-sm bg-[#00f]" /> Only in the
                  newer
                </li>
              </ul>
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
            <figure className="m-0 flex min-w-0 flex-col gap-2" data-compare-figure="overlay">
              <figcaption className="text-sm font-medium">
                {picture.newer === null
                  ? `Older, ${pageWord(picture.older ?? 0)}`
                  : picture.older === null
                    ? `Newer, ${pageWord(picture.newer)}`
                    : `Both versions, ${pageWord(picture.newer)}, laid over each other`}
              </figcaption>
              <Sheet
                drawn={overlaid}
                band={pictureBand}
                alt={`${pageWord(picture.newer ?? picture.older ?? 0)}${pictureBand ? ', the part that differs' : ''}: black is in both versions, red only in the older, blue only in the newer`}
              >
                <Places boxes={picture.areas} chosen={() => true} band={pictureBand} tone="both" />
              </Sheet>
            </figure>
          </div>
        )}
        {listed.length > 0 && (
          <ol
            aria-label="Pages that differ"
            className="flex flex-col divide-y divide-rule-soft rounded-xl border border-rule"
          >
            {listed.map((p, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-current={p === picture ? 'true' : undefined}
                  data-compare-change={i}
                  className={`flex min-h-11 w-full items-center px-4 py-3 text-left text-sm hover:bg-paper-sunk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                    p === picture ? 'bg-paper-sunk' : ''
                  }`}
                  onClick={() => {
                    choose(i)
                  }}
                >
                  {picturePlace(p)}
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
