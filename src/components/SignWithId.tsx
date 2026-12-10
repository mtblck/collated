import { useId, useRef, useState } from 'react'
import { Button } from './controls'

/** What the panel shows of an opened ID: never the key. */
export interface IdSummary {
  signer: string
  issuer: string
  selfMade: boolean
  notBefore: Date
  notAfter: Date
}

export interface SigningProps {
  /** The ID in use, or null. */
  id: IdSummary | null
  /** Opening one now. */
  opening: boolean
  /** Why the last one didn't open. */
  error: string | null
  onOpen: (file: File, password: string) => void
  onRemove: () => void
  reason: string
  onReason: (reason: string) => void
  place: string
  onPlace: (place: string) => void
}

const day = (at: Date) => new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(at)

/** The longest reason or place a signature carries. */
const MOST = 100

/**
 * Sign with a digital ID (#220, ADR 0053), in Export options: choose a .p12
 * or .pfx and type its password; once it opens, the panel says whose it is
 * and what a self-made one proves, and every PDF exported is signed with it.
 * The opening and signing are App's and the export worker's.
 */
export const SignWithId = ({
  id: opened,
  opening,
  error,
  onOpen,
  onRemove,
  reason,
  onReason,
  place,
  onPlace,
}: SigningProps) => {
  const id = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const now = new Date()
  const expired = opened !== null && opened.notAfter < now
  const early = opened !== null && opened.notBefore > now
  const ready = file !== null && !opening

  return (
    <div className="mt-4" data-sign-id>
      <p className="label mb-2 text-ink-faint" id={`${id}-title`}>
        Sign with a digital ID
      </p>
      {opened ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm" data-sign-as>
            {opened.signer ? (
              <>
                Signs as <strong className="font-semibold break-words">{opened.signer}</strong>.
              </>
            ) : (
              'Signs with an ID that gives no name.'
            )}{' '}
            <span className="text-ink-muted">
              {opened.selfMade
                ? 'A self-made ID: it shows only that whoever holds it signed, not who they are, since anyone can make one in any name.'
                : `ID issued by ${opened.issuer}.`}
              {expired && ` It expired on ${day(opened.notAfter)}, so readers will say so.`}
              {early &&
                ` It isn’t valid until ${day(opened.notBefore)}, so readers will call signatures made before then invalid. Check this device’s clock.`}
            </span>
          </p>
          <div>
            <label htmlFor={`${id}-reason`} className="mb-1 block text-xs text-ink-muted">
              Reason (optional)
            </label>
            <input
              id={`${id}-reason`}
              className="field w-full"
              value={reason}
              maxLength={MOST}
              placeholder="I approve this document"
              onChange={(event) => {
                onReason(event.target.value)
              }}
            />
          </div>
          <div>
            <label htmlFor={`${id}-place`} className="mb-1 block text-xs text-ink-muted">
              Place (optional)
            </label>
            <input
              id={`${id}-place`}
              className="field w-full"
              value={place}
              maxLength={MOST}
              placeholder="Boston"
              onChange={(event) => {
                onPlace(event.target.value)
              }}
            />
          </div>
          <div>
            <Button
              onClick={() => {
                setFile(null)
                setPassword('')
                onRemove()
              }}
            >
              Remove ID
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          aria-labelledby={`${id}-title`}
          onSubmit={(event) => {
            event.preventDefault()
            if (!ready) return
            onOpen(file, password)
            setPassword('')
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              aria-describedby={`${id}-file`}
              onClick={() => {
                fileInput.current?.click()
              }}
            >
              Choose ID file…
            </Button>
            <span id={`${id}-file`} className="min-w-0 text-sm break-words text-ink-muted">
              {file ? file.name : 'A .p12 or .pfx file'}
            </span>
            <input
              ref={fileInput}
              type="file"
              accept=".p12,.pfx,application/x-pkcs12"
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              data-sign-file
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null)
                event.target.value = ''
              }}
            />
          </div>
          <div>
            <label htmlFor={`${id}-password`} className="mb-1 block text-xs text-ink-muted">
              Its password
            </label>
            <input
              id={`${id}-password`}
              type="password"
              className="field w-full"
              value={password}
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              spellCheck={false}
              autoCapitalize="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => {
                setPassword(event.target.value)
              }}
            />
          </div>
          {error && (
            <p id={`${id}-error`} role="alert" className="text-xs text-accent">
              {error}
            </p>
          )}
          <div>
            <Button type="submit" inactive={!ready} data-sign-open>
              {opening ? 'Opening…' : 'Use this ID'}
            </Button>
          </div>
        </form>
      )}
      <p className="mt-1.5 text-xs text-ink-muted">
        Optional. Seals the PDF so any later change shows, and names the ID’s holder as its signer.
        The ID and its password stay in this tab: never saved or sent, and the key can’t be read
        back out. Start over, Remove ID or closing the tab forgets it.
      </p>
    </div>
  )
}
