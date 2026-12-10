import type { SignatureReport } from '../core/pdfSignatures'

/** The words the signature check (#220) uses, kept apart so tests can read them. */

export const count = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`

/** What a signature's check found, in a sentence. */
export const verdictText = (report: SignatureReport): string => {
  switch (report.verdict) {
    case 'intact':
      return 'Unchanged since it was signed.'
    case 'added-to':
      return 'What it signed is unchanged, and more was added to the file after, as when someone else signs or fills in a form. A full PDF reader can show what was added.'
    case 'changed':
      return 'Changed since it was signed, or the signature doesn’t match its ID. Don’t rely on it.'
    case 'unreadable':
      return 'Collated can’t check this signature: it’s damaged or of a kind Collated doesn’t read.'
  }
}

/** Who a signature is by, as its heading says. */
export const headingOf = (report: SignatureReport) =>
  report.kind === 'timestamp'
    ? `Timestamp${report.signer ? ` by ${report.signer}` : ''}`
    : report.signer
      ? `Signed by ${report.signer}`
      : 'A signature'

/** What the ID behind a signature does and doesn't prove. */
export const idText = (report: SignatureReport): string =>
  report.selfMade
    ? 'Self-made, so it shows only that whoever holds it signed, not who they are: anyone can make an ID in any name.'
    : report.issuer
      ? `ID issued by ${report.issuer}. Collated doesn’t check whether to trust ${report.issuer}; a full PDF reader can.`
      : ''

const formatTime = (at: Date) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' }).format(at)

/** When it was signed, and who says so. */
export const timeText = (report: SignatureReport): string =>
  !report.time
    ? ''
    : report.time.source === 'timestamp'
      ? `${formatTime(report.time.at)}, from a timestamp${report.time.by ? ` by ${report.time.by}` : ''}; Collated doesn’t check whether to trust it`
      : `${formatTime(report.time.at)}, by the signer’s own clock, which can be set to anything`
