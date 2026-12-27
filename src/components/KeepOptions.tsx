import { checkBox, checkRow } from './controls'

/** Where kept form fields or comments can't be: PDF/A, or a booklet or poster's sheets. */
interface Limits {
  archive: boolean
  /** Printed as a booklet or poster: sheets rather than pages. */
  imposed: boolean
}

/** Keep a PDF's own form fillable (#216, ADR 0050; Export options). */
export const KeepFormOption = ({
  id,
  keepForm,
  onKeepForm,
  archive,
  imposed,
}: Limits & {
  id: string
  keepForm: boolean
  onKeepForm: (keepForm: boolean) => void
}) => {
  /** What keeping the form does, and where it can't. */
  const keepFormNote = archive
    ? 'Not in PDF/A: an archive file has its answers printed onto the pages.'
    : imposed
      ? 'Not in a booklet or poster: their sheets have the answers printed on.'
      : 'Anyone can still type into its fields, in any PDF reader. Pages you sign, watermark, straighten or black out have their answers printed on.'
  return (
    <div className="mt-5 border-t border-rule pt-4">
      <label className={checkRow}>
        <input
          type="checkbox"
          className={checkBox}
          checked={keepForm}
          aria-describedby={`${id}-keep-form-hint`}
          data-keep-form
          onChange={(event) => {
            onKeepForm(event.target.checked)
          }}
        />
        Keep the form fillable
      </label>
      <p
        id={`${id}-keep-form-hint`}
        className="mt-1 ml-6 text-xs text-ink-muted pointer-coarse:ml-7"
      >
        {keepForm
          ? keepFormNote
          : 'Off: your answers are printed onto the pages, and the form can’t be changed.'}
      </p>
    </div>
  )
}

/** Keep a PDF's own comments as comments (#218, ADR 0057; Export options). */
export const KeepCommentsOption = ({
  id,
  keepComments,
  onKeepComments,
  archive,
  imposed,
}: Limits & {
  id: string
  keepComments: boolean
  onKeepComments: (keepComments: boolean) => void
}) => {
  /** What keeping comments does, and where it can't. */
  const keepCommentsNote = archive
    ? 'Not in PDF/A: an archive file has them drawn onto the pages.'
    : imposed
      ? 'Not in a booklet or poster: their sheets have them drawn on.'
      : 'They stay comments, with what they say, who wrote them and when, so any PDF reader lists them. Pages you sign, watermark, straighten or black out have them drawn on.'
  return (
    <div className="mt-5 border-t border-rule pt-4">
      <label className={checkRow}>
        <input
          type="checkbox"
          className={checkBox}
          checked={keepComments}
          aria-describedby={`${id}-keep-comments-hint`}
          data-keep-comments
          onChange={(event) => {
            onKeepComments(event.target.checked)
          }}
        />
        Keep comments
      </label>
      <p
        id={`${id}-keep-comments-hint`}
        className="mt-1 ml-6 text-xs text-ink-muted pointer-coarse:ml-7"
      >
        {keepComments
          ? keepCommentsNote
          : 'Off: comments in your PDFs are drawn onto the pages as they show, and what they say is left out.'}
      </p>
    </div>
  )
}
