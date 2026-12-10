import { useEffect, useId, useRef } from 'react'
import type { SignatureReport } from '../core/pdfSignatures'
import { count, headingOf, idText, timeText, verdictText } from './signatureCopy'
import type { FileReportState, HiddenFile } from '../hooks/useHiddenData'
import { Button } from './controls'

const MARK: Record<SignatureReport['verdict'], { sign: string; tone: string }> = {
  intact: { sign: '✓', tone: 'text-ink' },
  'added-to': { sign: '+', tone: 'text-ink' },
  changed: { sign: '✕', tone: 'text-danger' },
  unreadable: { sign: '?', tone: 'text-ink-muted' },
}

/**
 * The PDFs' digital signatures (#220, ADR 0052): per file, who each
 * signature's ID names, when, whether what it signed changed since, and what
 * the ID does and doesn't prove. Opened from the More menu or by the
 * check-signatures task page; import/pdfSignatures.ts does the checking.
 */
export const SignatureCheck = ({
  open: shown,
  onClose,
  state: { checking, failed, found },
  files,
}: {
  /** Shown as a modal while true; `onClose` once it closes (Close, Esc). */
  open: boolean
  onClose: () => void
  state: FileReportState<SignatureReport>
  /** The document's PDFs, kept as they came. */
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

  const locked = files.filter((f) => f.unlocked)
  const read = files.filter((f) => !f.unlocked && found.has(f.bytesId))
  const signed = read.filter((f) => (found.get(f.bytesId)?.length ?? 0) > 0)
  const total = signed.reduce((n, f) => n + (found.get(f.bytesId)?.length ?? 0), 0)
  const summary = checking
    ? 'Checking signatures…'
    : files.length === 0
      ? 'Only PDFs carry digital signatures, and there are none among your pages.'
      : failed
        ? 'Some PDFs couldn’t be read. Close this and try again.'
        : read.length === 0
          ? 'Your PDFs needed a password, so their signatures can’t be checked here.'
          : total === 0
            ? `No digital signatures in ${read.length === 1 ? 'your PDF' : `any of your ${String(read.length)} PDFs`}.`
            : `Found ${count(total, 'signature', 'signatures')} in ${count(signed.length, 'PDF', 'PDFs')}.`

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      data-signature-check
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-panel backdrop:bg-black/50"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto p-5 sm:p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          Signatures in your PDFs
        </h2>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          Digital signatures made with an ID: who the ID names and whether the file changed since.
          Checked on this device; nothing is sent.
        </p>
        <p role="status" className="text-base font-medium" data-signature-summary>
          {summary}
        </p>
        {!checking && signed.length > 0 && (
          <ul className="flex flex-col divide-y divide-rule-soft rounded-xl border border-rule">
            {signed.map((file) => (
              <li key={file.bytesId} className="px-4 py-3">
                <h3 className="text-sm font-semibold break-words">{file.name}</h3>
                <ol className="mt-2 flex flex-col gap-3">
                  {(found.get(file.bytesId) ?? []).map((report, index) => {
                    const mark = MARK[report.verdict]
                    const when = timeText(report)
                    const idLine = idText(report)
                    return (
                      <li key={index} data-signature={report.verdict}>
                        <h4 className="text-sm font-medium break-words">{headingOf(report)}</h4>
                        <p className={`mt-0.5 flex gap-2 text-sm ${mark.tone}`}>
                          <span aria-hidden="true" className="font-semibold">
                            {mark.sign}
                          </span>
                          <span>{verdictText(report)}</span>
                        </p>
                        <dl className="mt-1 flex flex-col gap-1 text-sm text-ink-muted">
                          {when && (
                            <div>
                              <dt className="inline font-medium text-ink">When: </dt>
                              <dd className="inline">{when}</dd>
                            </div>
                          )}
                          {idLine && (
                            <div>
                              <dt className="inline font-medium text-ink">ID: </dt>
                              <dd className="inline">
                                {idLine}
                                {report.idDates === 'expired' && ' It had expired when it signed.'}
                                {report.idDates === 'not-yet' &&
                                  ' It wasn’t valid yet when it signed.'}
                              </dd>
                            </div>
                          )}
                          {report.reason && (
                            <div>
                              <dt className="inline font-medium text-ink">Reason given: </dt>
                              <dd className="inline break-words">{report.reason}</dd>
                            </div>
                          )}
                          {report.location && (
                            <div>
                              <dt className="inline font-medium text-ink">Place given: </dt>
                              <dd className="inline break-words">{report.location}</dd>
                            </div>
                          )}
                        </dl>
                      </li>
                    )
                  })}
                </ol>
              </li>
            ))}
          </ul>
        )}
        {!checking && locked.length > 0 && (
          <p className="text-sm text-ink-muted" data-signature-locked>
            {`${locked.map((f) => f.name).join(', ')} needed a password. Collated keeps an unlocked copy, not the file as it came, so ${locked.length === 1 ? 'its' : 'their'} signatures can’t be checked here; open the original in a full PDF reader.`}
          </p>
        )}
        {!checking && total > 0 && (
          <p className="text-sm text-ink-muted">
            The PDF you export doesn’t carry these signatures: any change to a file breaks them.
            Keep the original file to show them.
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
