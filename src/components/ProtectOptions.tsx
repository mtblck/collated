import { Button, checkBox, checkRow } from './controls'
import { cx } from './cx'

/** PDF/A, for archiving (#116; Export options). */
export const ArchiveOption = ({
  id,
  archive,
  ocr,
  onArchive,
}: {
  id: string
  archive: boolean
  /** OCR is on, which keeps PDF pages drawn for the archive searchable. */
  ocr: boolean
  onArchive: (pdfa: boolean) => void
}) => (
  <div className="mt-5 border-t border-rule pt-4">
    <label className={checkRow}>
      <input
        type="checkbox"
        className={checkBox}
        checked={archive}
        aria-describedby={`${id}-pdfa-hint`}
        onChange={(event) => {
          onArchive(event.target.checked)
        }}
      />
      PDF/A, for archiving
    </label>
    <p id={`${id}-pdfa-hint`} className="mt-1 ml-6 text-xs text-ink-muted pointer-coarse:ml-7">
      The kind courts, governments and records offices ask for (PDF/A-2b): fonts and colours are
      kept in the file, so it opens the same for decades. PDF pages you added become pictures of
      themselves
      {ocr ? ', read by OCR' : '; turn on OCR to keep their text searchable'}.
    </p>
  </div>
)

/**
 * The password to open the PDF (#114; Export options), or why there can't be
 * one: PDF/A must open without one, and a PDF signed here isn't locked yet.
 */
export const PasswordOption = ({
  passwordId,
  archive,
  signed,
  password,
  onPassword,
  passwordError,
  showPassword,
  onShowPassword,
}: {
  /** The field's id; `${passwordId}-hint` and `-error` describe it. */
  passwordId: string
  archive: boolean
  signed: boolean
  /** Held in memory for this visit only — never saved. */
  password: string
  onPassword: (password: string) => void
  /** Why the password can't be used, shown under the field. */
  passwordError: string | null
  /** Shown as typed; kept by the panel, so a format that hides the field doesn't reset it. */
  showPassword: boolean
  onShowPassword: (shown: boolean) => void
}) => {
  if (archive)
    return (
      <div className="mt-4">
        <p className="label mb-2 text-ink-faint">Password to open</p>
        <p id={`${passwordId}-hint`} className="text-xs text-ink-muted">
          None: a PDF/A file can’t have a password, because an archive must open without one.{' '}
          {password ? 'The password you typed isn’t used. ' : ''}Turn off PDF/A to lock the file.
        </p>
      </div>
    )
  if (signed)
    return (
      <div className="mt-4">
        <p className="label mb-2 text-ink-faint">Password to open</p>
        <p id={`${passwordId}-hint`} className="text-xs text-ink-muted">
          None: a PDF signed here can’t have a password yet.{' '}
          {password ? 'The password you typed isn’t used. ' : ''}Remove the ID to lock the file
          instead.
        </p>
      </div>
    )
  return (
    <div className="mt-4">
      <label htmlFor={passwordId} className="label mb-2 block text-ink-faint">
        Password to open
      </label>
      <div className="flex gap-2">
        <input
          id={passwordId}
          type={showPassword ? 'text' : 'password'}
          className="field min-w-0 flex-1"
          value={password}
          // Not saved anywhere, so don't invite a password manager to save
          // or generate one.
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          spellCheck={false}
          autoCapitalize="off"
          placeholder="None"
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={cx(passwordError && `${passwordId}-error`, `${passwordId}-hint`)}
          onChange={(event) => {
            onPassword(event.target.value)
          }}
        />
        <Button
          aria-pressed={showPassword}
          aria-controls={passwordId}
          onClick={() => {
            onShowPassword(!showPassword)
          }}
        >
          Show <span className="sr-only">password</span>
        </Button>
      </div>
      {passwordError && (
        <p id={`${passwordId}-error`} className="mt-1.5 text-xs text-accent">
          {passwordError}
        </p>
      )}
      <p id={`${passwordId}-hint`} className="mt-1.5 text-xs text-ink-muted">
        Optional. Encrypts the PDF’s contents (AES-256); the file’s name (from the title) and its
        number of pages aren’t hidden. Not saved anywhere — if you lose it, the file can’t be
        opened.
      </p>
    </div>
  )
}
