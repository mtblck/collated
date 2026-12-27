import type { Ref } from 'react'
import {
  FIELD_KIND_NAMES,
  FIELD_LABEL_MAX_LENGTH,
  LABEL_MAX_LENGTH,
  LABEL_WORDS,
  TEXT_MAX_LENGTH,
  todayText,
} from '../core/marks'
import { COMMENT_MAX_LENGTH } from '../core/comments'
import type {
  FieldKind,
  FieldMark,
  HighlightMark,
  LabelMark,
  NoteMark,
  TextMark,
} from '../core/model'

/**
 * The settings under the page in the mark editor, one panel per kind of
 * mark (#112, #213, #218, #219). Each edits only the selected mark, through
 * `onEdit`, and says what changed through `onSay`; the editor keeps the marks.
 */

interface PanelProps<M> {
  /** The editor's id: the panels' ids hang off it (`${id}-problem` is the editor's own). */
  id: string
  mark: M
  /** The mark's spoken name ("Text 2"). */
  name: string
  onEdit: (patch: Partial<M>) => void
}

/** A text mark's words (#112). */
export const TextOptions = ({
  id,
  mark,
  name,
  problem,
  inputRef,
  onEdit,
}: PanelProps<TextMark> & {
  /** The font can't write some of the words: `${id}-problem` says which. */
  problem: boolean
  inputRef: Ref<HTMLTextAreaElement>
}) => (
  <div>
    <label htmlFor={`${id}-text`} className="mb-1 block text-xs text-ink-muted">
      <span className="sr-only">{`${name}: `}</span>
      What it says
    </label>
    <textarea
      ref={inputRef}
      id={`${id}-text`}
      data-mark-text
      rows={Math.min(4, mark.text.split('\n').length)}
      maxLength={TEXT_MAX_LENGTH}
      placeholder="Type here"
      value={mark.text}
      aria-invalid={problem}
      aria-describedby={problem ? `${id}-problem` : undefined}
      // 16px, or iOS zooms the page in when it's focused.
      className="block min-h-11 w-full resize-none rounded-lg border border-control bg-paper px-3 py-2 text-base"
      onChange={(event) => {
        const text = event.target.value
        onEdit({ text })
      }}
    />
  </div>
)

/** A note's words, or a highlight's comment (#218). */
export const CommentOptions = ({
  id,
  mark,
  inputRef,
  onEdit,
}: Omit<PanelProps<NoteMark | HighlightMark>, 'name'> & {
  inputRef: Ref<HTMLTextAreaElement>
}) => (
  <div>
    <label htmlFor={`${id}-comment`} className="mb-1 block text-xs text-ink-muted">
      {mark.kind === 'note' ? 'What the note says' : 'A comment on it (optional)'}
    </label>
    <textarea
      ref={inputRef}
      id={`${id}-comment`}
      data-comment-text
      rows={2}
      maxLength={COMMENT_MAX_LENGTH}
      placeholder={mark.kind === 'note' ? 'Type your note' : 'Why it matters'}
      value={mark.text}
      // 16px, or iOS zooms the page in when it's focused.
      className="block min-h-11 w-full resize-none rounded-lg border border-control bg-paper px-3 py-2 text-base"
      onChange={(event) => {
        const text = event.target.value
        onEdit({ text })
      }}
    />
  </div>
)

/** The words menu's choice for typing your own. */
const OWN = ''
const isLabelWord = (text: string) => (LABEL_WORDS as readonly string[]).includes(text)

/** A rubber stamp's words, picked or typed, and its date (#213). */
export const LabelOptions = ({
  id,
  mark,
  name,
  problem,
  own,
  inputRef,
  onEdit,
  onOwn,
  onSay,
}: PanelProps<LabelMark> & {
  problem: boolean
  /** Its own words are being typed rather than picked. */
  own: boolean
  inputRef: Ref<HTMLInputElement>
  /** Chose (or left) Your own words; the editor focuses the box. */
  onOwn: (own: boolean) => void
  onSay: (text: string) => void
}) => (
  <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-40">
        <label htmlFor={`${id}-label-words`} className="sr-only">
          {`${name}: words`}
        </label>
        <select
          id={`${id}-label-words`}
          className="block min-h-11 w-full rounded-lg border border-control bg-paper px-3 py-2 text-base"
          value={own || !isLabelWord(mark.text) ? OWN : mark.text}
          onChange={(event) => {
            const word = event.target.value
            if (word === OWN) {
              onOwn(true)
              return
            }
            onOwn(false)
            onEdit({ text: word })
            onSay(`${name} says ${word}.`)
          }}
        >
          {LABEL_WORDS.map((word) => (
            <option key={word} value={word}>
              {word}
            </option>
          ))}
          <option value={OWN}>Your own words…</option>
        </select>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-[var(--c-ink)]"
          checked={mark.date !== ''}
          onChange={(event) => {
            const date = event.target.checked ? todayText() : ''
            onEdit({ date })
            onSay(date ? `${name} dated ${date}.` : `${name} without a date.`)
          }}
        />
        With today’s date
      </label>
    </div>
    {(own || !isLabelWord(mark.text)) && (
      <div>
        <label htmlFor={`${id}-label`} className="sr-only">
          {`${name}: its own words`}
        </label>
        <input
          ref={inputRef}
          id={`${id}-label`}
          data-mark-text
          maxLength={LABEL_MAX_LENGTH}
          placeholder="Your own words"
          value={mark.text}
          autoComplete="off"
          aria-invalid={problem}
          aria-describedby={problem ? `${id}-problem` : undefined}
          // 16px, or iOS zooms the page in when it's focused.
          className="block min-h-11 w-full rounded-lg border border-control bg-paper px-3 py-2 text-base"
          onChange={(event) => {
            const text = event.target.value
            onEdit({ text })
          }}
        />
      </div>
    )}
  </div>
)

/** A form field's kind, what it asks, and its lines or choices (#219). */
export const FieldOptions = ({
  id,
  mark,
  name,
  optionsText,
  inputRef,
  onEdit,
  onKind,
  onOptionsText,
  onSay,
}: PanelProps<FieldMark> & {
  /** A list's choices as typed (blank lines and all); the mark keeps the cleaned list. */
  optionsText: string | undefined
  inputRef: Ref<HTMLInputElement>
  onKind: (kind: FieldKind) => void
  onOptionsText: (text: string) => void
  onSay: (text: string) => void
}) => (
  <div className="flex flex-col gap-2" data-field-panel>
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-32">
        <label htmlFor={`${id}-field-kind`} className="mb-1 block text-xs text-ink-muted">
          Kind
        </label>
        <select
          id={`${id}-field-kind`}
          className="block min-h-11 w-full rounded-lg border border-control bg-paper px-3 py-2 text-base"
          value={mark.field}
          onChange={(event) => {
            const kind = event.target.value as FieldKind
            onKind(kind)
            onSay(`${name} is a ${FIELD_KIND_NAMES[kind].toLowerCase()}.`)
          }}
        >
          {(Object.keys(FIELD_KIND_NAMES) as FieldKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {FIELD_KIND_NAMES[kind]}
            </option>
          ))}
        </select>
      </div>
      <div className="min-w-0 flex-[2] basis-48">
        <label htmlFor={`${id}-field-label`} className="mb-1 block text-xs text-ink-muted">
          What it asks
        </label>
        <input
          ref={inputRef}
          id={`${id}-field-label`}
          data-field-label
          maxLength={FIELD_LABEL_MAX_LENGTH}
          placeholder="Your name"
          value={mark.label}
          autoComplete="off"
          aria-describedby={`${id}-field-label-hint`}
          // 16px, or iOS zooms the page in when it's focused.
          className="block min-h-11 w-full rounded-lg border border-control bg-paper px-3 py-2 text-base"
          onChange={(event) => {
            const label = event.target.value
            onEdit({ label })
          }}
        />
      </div>
      {mark.field === 'text' && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-[var(--c-ink)]"
            checked={mark.multiline}
            onChange={(event) => {
              const multiline = event.target.checked
              onEdit({ multiline })
            }}
          />
          Several lines
        </label>
      )}
      {mark.field === 'choice' && (
        <div className="min-w-0 flex-[2] basis-48">
          <label htmlFor={`${id}-field-options`} className="mb-1 block text-xs text-ink-muted">
            Choices, one per line
          </label>
          <textarea
            id={`${id}-field-options`}
            data-field-options
            rows={2}
            value={optionsText ?? mark.options.join('\n')}
            className="block min-h-11 w-full resize-none rounded-lg border border-control bg-paper px-3 py-2 text-base"
            onChange={(event) => {
              const text = event.target.value
              onOptionsText(text)
              onEdit({ options: text.split('\n') })
            }}
          />
        </div>
      )}
    </div>
    <p id={`${id}-field-label-hint`} className="text-xs text-ink-muted max-sm:sr-only">
      Its name in the PDF, which readers show and read out to whoever fills it in.
    </p>
  </div>
)
