import { useState } from 'react'
import type { Settings } from '../core/model'
import { ArrowRightIcon } from './Icons'

/** The document properties besides the title (#211), in the order readers list them. */
const DETAILS = [
  { key: 'author', label: 'Author', placeholder: 'Your name' },
  { key: 'subject', label: 'Subject', placeholder: 'What it’s about' },
  { key: 'keywords', label: 'Keywords', placeholder: 'tax, 2026, receipts' },
] as const

/** The title, which names the file, and for a PDF its author, subject and keywords (Export options). */
export const DocumentInfo = ({
  id,
  settings,
  onSettings,
  paged,
}: {
  id: string
  settings: Pick<Settings, 'title' | 'author' | 'subject' | 'keywords'>
  /** `coalesce` makes a run of changes (typing) one undo step. */
  onSettings: (patch: Partial<Settings>, coalesce?: string) => void
  /** Images or text: no document properties, only a filename. */
  paged: boolean
}) => {
  // Opens when something comes into it (typed, restored or undone back), so
  // what will be written is in view; closing it is up to the person.
  const filled = (settings.author + settings.subject + settings.keywords).trim() !== ''
  const [details, setDetails] = useState(filled)
  const [wasFilled, setWasFilled] = useState(filled)
  if (filled !== wasFilled) {
    setWasFilled(filled)
    if (filled) setDetails(true)
  }
  return (
    <>
      <div className="mt-4">
        <label htmlFor={`${id}-doc-title`} className="label mb-2 block text-ink-faint">
          Title &amp; filename
        </label>
        <input
          id={`${id}-doc-title`}
          className="field w-full"
          placeholder="Untitled scans"
          value={settings.title}
          maxLength={120}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-doc-title-hint`}
          onChange={(event) => {
            onSettings({ title: event.target.value })
          }}
        />
        <p id={`${id}-doc-title-hint`} className="mt-1.5 text-xs text-ink-muted">
          {paged
            ? 'Optional. Names the file.'
            : 'Optional. Shown by PDF readers, and names the file.'}
        </p>
      </div>

      {/* Images and text files carry no document properties. */}
      {!paged && (
        <details
          className="group/details mt-3"
          open={details}
          onToggle={(event) => {
            setDetails(event.currentTarget.open)
          }}
        >
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm text-ink-muted hover:text-ink pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
            <ArrowRightIcon className="size-3.5 shrink-0 transition-transform group-open/details:rotate-90 motion-reduce:transition-none" />
            Author, subject and keywords
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            {DETAILS.map(({ key, label, placeholder }) => (
              <div key={key}>
                <label htmlFor={`${id}-doc-${key}`} className="label mb-2 block text-ink-faint">
                  {label}
                </label>
                <input
                  id={`${id}-doc-${key}`}
                  className="field w-full"
                  placeholder={placeholder}
                  value={settings[key]}
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={`${id}-doc-details-hint`}
                  onChange={(event) => {
                    // One undo step for what's typed in a field, as for the title.
                    onSettings({ [key]: event.target.value }, key)
                  }}
                />
              </div>
            ))}
            <p id={`${id}-doc-details-hint`} className="text-xs text-ink-muted">
              Optional, shown in PDF readers’ document properties. Left empty, the PDF says nothing.
              Not kept for your next document.
            </p>
          </div>
        </details>
      )}
    </>
  )
}
