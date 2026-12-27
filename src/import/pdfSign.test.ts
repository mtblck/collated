// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { DigitalIdError, openDigitalId } from '../core/digitalId'
import { buildPdf } from '../core/pdf'
import { signPdf } from '../core/pdfSign'
import { page, settings } from '../../tests/helpers'
import { checkPdfSignatures } from './pdfSignatures'

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, `../../tests/fixtures/${name}`)))

const built = (patch: Parameters<typeof settings>[0] = {}) =>
  buildPdf(
    {
      settings: settings({ size: 'letter', orientation: 'portrait', ...patch }),
      pages: [page('p1', '', { blank: true }), page('p2', '', { blank: true })],
      assets: {},
    },
    { getBytes: () => new Uint8Array() },
  )

/** What poppler's pdfsig says of the file. */
const pdfsig = (pdf: Uint8Array) => {
  const dir = mkdtempSync(join(tmpdir(), 'collated-sign-'))
  try {
    writeFileSync(join(dir, 'in.pdf'), pdf)
    try {
      return execFileSync('pdfsig', [join(dir, 'in.pdf')], { encoding: 'utf8' })
    } catch (error) {
      return String((error as { stdout?: string }).stdout)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** veraPDF's PDF/A-2b report, or null without VERAPDF (see core/pdfa.test.ts). */
const verapdf = (pdf: Uint8Array) => {
  const tool = process.env.VERAPDF
  if (!tool) return null
  const dir = mkdtempSync(join(tmpdir(), 'collated-sign-'))
  try {
    writeFileSync(join(dir, 'in.pdf'), pdf)
    try {
      return execFileSync(tool, ['-f', '2b', '--format', 'text', '-v', join(dir, 'in.pdf')], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
    } catch (error) {
      return String((error as { stdout?: string }).stdout ?? error)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('opening a digital ID (#220)', () => {
  it('opens an RSA and an elliptic-curve ID, keeping the key unreadable', async () => {
    const rsa = await openDigitalId(fixture('id-rsa.p12'), 'collated')
    expect(rsa).toMatchObject({ signer: 'Ana Garcia', issuer: 'Ana Garcia', selfMade: true })
    expect(rsa.key.extractable).toBe(false)
    expect(rsa.key.usages).toEqual(['sign'])
    const ec = await openDigitalId(fixture('id-ec.p12'), 'pässwort')
    expect(ec.signer).toBe('Ben Okafor')
    expect(ec.key.algorithm.name).toBe('ECDSA')
  })

  it('says why an ID won’t open', async () => {
    const fails = (bytes: Uint8Array, password: string) =>
      openDigitalId(bytes, password).then(
        () => '',
        (error: unknown) => (error instanceof DigitalIdError ? error.message : String(error)),
      )
    expect(await fails(fixture('id-rsa.p12'), 'wrong')).toMatch(/password doesn’t open/)
    expect(await fails(fixture('id-legacy.p12'), 'collated')).toMatch(/older encryption/)
    // A key with someone else's certificate can't sign as anyone.
    expect(await fails(fixture('id-mismatch.p12'), 'collated')).toMatch(
      /doesn’t match any certificate/,
    )
    expect(await fails(fixture('signed.pdf'), 'collated')).toMatch(/isn’t a digital ID/)
  })
})

describe('signing the export (#220)', () => {
  it('seals the PDF: Collated, pdf-lib and poppler all read a valid signature', async () => {
    const id = await openDigitalId(fixture('id-rsa.p12'), 'collated')
    const pdf = await built()
    const signed = await signPdf(pdf, id, { reason: 'Approved', location: 'Köln' })
    // Everything before the signature is the PDF as it was built.
    expect(signed.subarray(0, pdf.length)).toEqual(pdf)
    const [report, ...rest] = await checkPdfSignatures(signed)
    expect(rest).toEqual([])
    expect(report).toMatchObject({
      verdict: 'intact',
      signer: 'Ana Garcia',
      selfMade: true,
      reason: 'Approved',
      location: 'Köln',
    })
    const said = pdfsig(signed)
    expect(said).toContain('Signature is Valid.')
    expect(said).toContain('Total document signed')
    const doc = await PDFDocument.load(signed)
    expect(doc.getPageCount()).toBe(2)
    expect(
      doc
        .getForm()
        .getFields()
        .map((f) => f.getName()),
    ).toEqual(['Signature'])
  })

  it('signs with an elliptic-curve key, and a later change shows', async () => {
    const id = await openDigitalId(fixture('id-ec.p12'), 'pässwort')
    const signed = await signPdf(await built(), id)
    expect(pdfsig(signed)).toContain('Signature is Valid.')
    expect((await checkPdfSignatures(signed))[0]?.verdict).toBe('intact')
    const later = await PDFDocument.load(signed, { forIncrementalUpdate: true })
    later.setTitle('Changed')
    const [report] = await checkPdfSignatures(await later.commit())
    expect(report?.verdict).toBe('added-to')
  })

  it('signs a PDF/A file without breaking it, and names a second signature apart', async () => {
    const id = await openDigitalId(fixture('id-rsa.p12'), 'collated')
    const twice = await signPdf(await signPdf(await built({ pdfa: true }), id), id)
    const reports = await checkPdfSignatures(twice)
    expect(reports.map((r) => r.verdict)).toEqual(['added-to', 'intact'])
    const names = (await PDFDocument.load(twice))
      .getForm()
      .getFields()
      .map((f) => f.getName())
    expect(names).toEqual(['Signature', 'Signature 2'])
    // veraPDF (when VERAPDF is set, as in CI) still calls it PDF/A-2b.
    const report = verapdf(twice)
    if (report !== null) expect(report, report).toMatch(/^PASS /m)
  }, 60_000)
})
