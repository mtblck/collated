import { useEffect, useId, useRef, useState } from 'react'
import { answerOf, changedFields, isList, type Answers, type FormField } from '../core/formFields'
import { Button } from './controls'
import { cx } from './cx'

/** Each choice row is a whole-width 44 px target on touch screens. */
const CHOICE_ROW =
  'flex min-h-9 items-center gap-3 rounded-lg px-2 text-sm hover:bg-ink/[0.04] pointer-coarse:min-h-11'

const fieldId = (base: string, index: number) => `${base}-f${String(index)}`

/**
 * Fill in a PDF's own form (#216, ADR 0049): each field of the file's pages
 * that are in the document, as an ordinary input labelled with the field's
 * description (or its name), grouped by page. Applying writes the answers
 * into the PDF (`onApply`); nothing changes until then, and an answer the
 * form can't hold comes back as `onApply`'s error, with the answers kept.
 */
export const FormFill = ({
  open: shown,
  fileName,
  fields,
  pageNames,
  failed,
  onApply,
  onClose,
}: {
  open: boolean
  fileName: string
  /** The heading for each of the file's pages (zero-based) in the document: its place there. */
  pageNames: ReadonlyMap<number, string>
  /** Null while the form is read. */
  fields: readonly FormField[] | null
  /** The form couldn't be read. */
  failed: boolean
  /** Resolves when filled in; rejects with what to tell the person. */
  onApply: (answers: Answers) => Promise<void>
  onClose: () => void
}) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [answers, setAnswers] = useState<Record<string, Answers[string]>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (shown && !d.open) {
      setAnswers({})
      setError('')
      setBusy(false)
      d.showModal()
    }
    if (!shown && d.open) d.close()
  }, [shown])
  // The first field takes focus once the form has been read.
  const ready = fields !== null
  useEffect(() => {
    if (!shown || !ready) return
    dialog.current?.querySelector<HTMLElement>('[data-form-field]:not([readonly])')?.focus()
  }, [shown, ready])

  const set = (name: string, value: Answers[string]) => {
    setAnswers((a) => ({ ...a, [name]: value }))
    setError('')
  }
  const changed = fields ? changedFields(fields, answers).length : 0
  // Each field under the first of its pages that's in the document.
  const home = (f: FormField) => f.pages.find((p) => pageNames.has(p)) ?? f.pages[0] ?? 0
  const pages = [...new Set((fields ?? []).map(home))].sort((a, b) => a - b)

  const input = (field: FormField, index: number) => {
    const fid = fieldId(id, index)
    const value = answerOf(field, answers)
    const note = field.readOnly ? (
      <p id={`${fid}-note`} className="text-xs text-ink-muted">
        This can’t be changed here.
      </p>
    ) : null
    const described = field.readOnly ? { 'aria-describedby': `${fid}-note` } : {}
    switch (field.kind) {
      case 'text':
        return (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={fid} className="text-sm font-medium">
              {field.label}
            </label>
            {field.multiline ? (
              <textarea
                id={fid}
                data-form-field
                className="field h-28 w-full resize-y py-2 leading-snug"
                value={typeof value === 'string' ? value : ''}
                readOnly={field.readOnly}
                {...(field.maxLength ? { maxLength: field.maxLength } : {})}
                {...described}
                onChange={(event) => {
                  set(field.name, event.target.value)
                }}
              />
            ) : (
              <input
                id={fid}
                data-form-field
                type="text"
                className="field w-full"
                value={typeof value === 'string' ? value : ''}
                readOnly={field.readOnly}
                {...(field.maxLength ? { maxLength: field.maxLength } : {})}
                {...described}
                onChange={(event) => {
                  set(field.name, event.target.value)
                }}
              />
            )}
            {note}
          </div>
        )
      case 'check':
        return (
          <div className="flex flex-col gap-1">
            <label htmlFor={fid} className={CHOICE_ROW}>
              <input
                id={fid}
                data-form-field
                type="checkbox"
                className="size-4 accent-[var(--c-ink)]"
                checked={value === true}
                disabled={field.readOnly}
                {...described}
                onChange={(event) => {
                  set(field.name, event.target.checked)
                }}
              />
              <span className="font-medium">{field.label}</span>
            </label>
            {note}
          </div>
        )
      case 'radio':
        return (
          <fieldset className="flex flex-col gap-0.5" {...described}>
            <legend className="mb-1 text-sm font-medium">{field.label}</legend>
            {field.options.map((option, i) => (
              <label key={option.value} htmlFor={`${fid}-${String(i)}`} className={CHOICE_ROW}>
                <input
                  id={`${fid}-${String(i)}`}
                  data-form-field
                  type="radio"
                  name={fid}
                  className="size-4 accent-[var(--c-ink)]"
                  value={option.value}
                  checked={value === option.value}
                  disabled={field.readOnly}
                  onChange={() => {
                    set(field.name, option.value)
                  }}
                />
                {option.label}
              </label>
            ))}
            {note}
          </fieldset>
        )
      case 'choice': {
        const chosen = isList(value) ? value : []
        return (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={fid} className="text-sm font-medium">
              {field.label}
            </label>
            <select
              id={fid}
              data-form-field
              className={cx('field w-full', field.multiple && 'h-auto py-1')}
              multiple={field.multiple}
              value={field.multiple ? [...chosen] : (chosen[0] ?? '')}
              disabled={field.readOnly}
              {...described}
              onChange={(event) => {
                const picked = [...event.target.selectedOptions].map((o) => o.value)
                set(
                  field.name,
                  picked.filter((v) => v !== ''),
                )
              }}
            >
              {!field.multiple && <option value="">Not chosen</option>}
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {note}
          </div>
        )
      }
    }
  }

  const apply = () => {
    if (!fields || busy) return
    if (changed === 0) {
      onClose()
      return
    }
    setBusy(true)
    onApply(answers).then(
      () => {
        setBusy(false)
        onClose()
      },
      (e: unknown) => {
        setBusy(false)
        setError(e instanceof Error ? e.message : 'The form couldn’t be filled in. Try again.')
      },
    )
  }

  const count = fields?.length ?? 0
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(event) => {
        // Esc waits while the answers are being written, as Cancel does.
        if (busy) event.preventDefault()
      }}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <form
        method="dialog"
        className="flex max-h-[calc(100dvh-2rem)] flex-col"
        onSubmit={(event) => {
          event.preventDefault()
          apply()
        }}
      >
        <div className="flex flex-col gap-4 overflow-y-auto p-5 sm:p-6">
          <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
            Fill in the form
          </h2>
          <p id={`${id}-help`} className="text-sm text-ink-muted">
            <span className="break-words">{fileName}</span>
            {fields ? `: ${String(count)} ${count === 1 ? 'field' : 'fields'}. ` : '. '}
            Your answers go into the PDF’s own fields, on this device; nothing is sent.
          </p>
          {failed ? (
            <p role="alert" className="text-sm font-medium">
              This form couldn’t be read. Close this and try again.
            </p>
          ) : !fields ? (
            <p role="status" className="text-sm">
              Reading the form…
            </p>
          ) : count === 0 ? (
            <p role="status" className="text-sm">
              There are no fields to fill in on these pages.
            </p>
          ) : (
            pages.map((pdfPage) => (
              <section
                key={pdfPage}
                aria-labelledby={`${id}-p${String(pdfPage)}`}
                className="flex flex-col gap-4"
              >
                <h3 id={`${id}-p${String(pdfPage)}`} className="label text-ink-faint">
                  {pageNames.get(pdfPage) ?? `Page ${String(pdfPage + 1)}`}
                </h3>
                {fields.map((field, index) =>
                  home(field) === pdfPage ? (
                    <div key={field.name}>{input(field, index)}</div>
                  ) : null,
                )}
              </section>
            ))
          )}
        </div>
        <div className="flex flex-col gap-3 border-t border-rule p-4 sm:px-6">
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button inactive={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              inactive={busy || !fields || failed}
              data-form-apply
            >
              {busy
                ? 'Filling in…'
                : changed
                  ? `Fill in ${String(changed)} ${changed === 1 ? 'answer' : 'answers'}`
                  : 'Done'}
            </Button>
          </div>
        </div>
      </form>
    </dialog>
  )
}
