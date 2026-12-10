import { describe, expect, it } from 'vitest'
import type { SignatureReport } from '../core/pdfSignatures'
import { count, headingOf, idText, timeText, verdictText } from './signatureCopy'

const report = (over: Partial<SignatureReport> = {}): SignatureReport => ({
  kind: 'signature',
  verdict: 'intact',
  signer: 'Ana Garcia',
  issuer: 'Ana Garcia',
  selfMade: true,
  time: null,
  idDates: 'ok',
  reason: '',
  location: '',
  ...over,
})

describe('the signature check’s words (#220)', () => {
  it('counts', () => {
    expect(count(1, 'signature', 'signatures')).toBe('1 signature')
    expect(count(2, 'signature', 'signatures')).toBe('2 signatures')
  })

  it('says what each verdict means, and never that a changed one can be relied on', () => {
    expect(verdictText(report())).toBe('Unchanged since it was signed.')
    expect(verdictText(report({ verdict: 'added-to' }))).toMatch(/more was added to the file after/)
    expect(verdictText(report({ verdict: 'changed' }))).toMatch(/Don’t rely on it/)
    expect(verdictText(report({ verdict: 'unreadable' }))).toMatch(/can’t check this signature/)
  })

  it('heads a signature by its signer, and a timestamp as one', () => {
    expect(headingOf(report())).toBe('Signed by Ana Garcia')
    expect(headingOf(report({ signer: '' }))).toBe('A signature')
    expect(headingOf(report({ kind: 'timestamp', signer: 'Some TSA' }))).toBe(
      'Timestamp by Some TSA',
    )
    expect(headingOf(report({ kind: 'timestamp', signer: '' }))).toBe('Timestamp')
  })

  it('says a self-made ID proves no identity, and never vouches for an issuer', () => {
    expect(idText(report())).toMatch(/^Self-made.*anyone can make an ID in any name/)
    const issued = idText(report({ selfMade: false, issuer: 'Some CA' }))
    expect(issued).toMatch(/^ID issued by Some CA\./)
    expect(issued).toMatch(/doesn’t check whether to trust Some CA/)
    expect(idText(report({ selfMade: false, issuer: '' }))).toBe('')
  })

  it('says whose clock a time comes from', () => {
    const at = new Date('2026-12-10T12:00:00Z')
    expect(timeText(report())).toBe('')
    expect(timeText(report({ time: { at, source: 'device', by: '' } }))).toMatch(
      /by the signer’s own clock, which can be set to anything$/,
    )
    expect(timeText(report({ time: { at, source: 'timestamp', by: 'Some TSA' } }))).toMatch(
      /from a timestamp by Some TSA; Collated doesn’t check whether to trust it$/,
    )
    expect(timeText(report({ time: { at, source: 'timestamp', by: '' } }))).toMatch(
      /from a timestamp; Collated/,
    )
  })
})
