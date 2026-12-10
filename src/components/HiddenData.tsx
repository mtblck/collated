import { useEffect, useId, useRef } from 'react'
import type { HiddenFile, HiddenState } from '../hooks/useHiddenData'
import { Button } from './controls'

/** What a file with nothing found says. */
const nothing = (file: HiddenFile) =>
  file.format === 'pdf' && !file.converted
    ? 'Nothing found besides what its pages show.'
    : file.converted
      ? 'Only the picture came in, so nothing else from the file goes into your PDF.'
      : 'Nothing besides the picture goes into your PDF.'

/**
 * What the document's files carry besides what shows (#210, ADR 0043): per
 * file, each thing found with its value and what the exported PDF has
 * instead. Opened from the More menu, or by the remove-metadata task page;
 * the reading itself is useHiddenData's.
 */
export const HiddenData = ({
  open: shown,
  onClose,
  state: { checking, failed, found },
  files,
}: {
  /** Shown as a modal while true; `onClose` once it closes (Close, Esc). */
  open: boolean
  onClose: () => void
  state: HiddenState
  files: readonly HiddenFile[]
}) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (shown && !d.open) d.showModal()
    if (!shown && d.open) d.close()
  }, [shown])

  const read = files.filter((f) => found.has(f.bytesId))
  const withItems = read.filter((f) => (found.get(f.bytesId)?.length ?? 0) > 0)
  const summary = checking
    ? 'Reading your files…'
    : files.length === 0
      ? 'There are no files to read.'
      : failed
        ? 'Some files couldn’t be read. Close this and try again.'
        : withItems.length === 0
          ? `Nothing hidden found in ${read.length === 1 ? 'your file' : `any of your ${String(read.length)} files`}.`
          : `Found hidden details in ${String(withItems.length)} of ${String(read.length)} ${read.length === 1 ? 'file' : 'files'}. Each says what your PDF has instead.`

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto p-5 sm:p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          What’s hidden in your files
        </h2>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          What your files carry besides what shows, and what the PDF you export has instead. Read on
          this device; nothing is sent.
        </p>
        <p role="status" className="text-base font-medium" data-hidden-summary>
          {summary}
        </p>
        {!checking && read.length > 0 && (
          <ul className="flex flex-col divide-y divide-rule-soft rounded-xl border border-rule">
            {read.map((file) => {
              const items = found.get(file.bytesId) ?? []
              return (
                <li key={file.bytesId} className="px-4 py-3">
                  <h3 className="text-sm font-semibold break-words">{file.name}</h3>
                  {items.length === 0 ? (
                    <p className="mt-1 text-sm text-ink-muted">{nothing(file)}</p>
                  ) : (
                    <dl className="mt-2 flex flex-col gap-2 text-sm">
                      {items.map((item) => (
                        <div key={item.label}>
                          <dt className="font-medium text-ink">
                            {item.label}
                            {item.value && (
                              <span className="font-normal break-words text-ink">
                                : {item.value}
                              </span>
                            )}
                          </dt>
                          <dd className="text-ink-muted">In your PDF: {item.after}.</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {!checking && read.length > 0 && (
          <p className="text-sm text-ink-muted">
            The PDF you export holds what shows on its pages, a title if you give one in Export,
            Collated as the tool that made it, and the day it was made. Anything a PDF page draws
            outside its visible area stays there, clipped; black out what matters on the page.
          </p>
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
