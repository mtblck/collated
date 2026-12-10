/**
 * Regenerates the signed-PDF fixtures (#220): node tests/fixtures/make-signed-pdfs.mjs
 * (needs openssl; poppler's pdfsig checks the results).
 *
 * Each is a one-page Letter "Lease" signed with a self-made ID for "Ana Garcia"
 * (RSA 2048, SHA-256, adbe.pkcs7.detached, signed by openssl cms):
 * - signed.pdf: signed, nothing after.
 * - signed-then-edited.pdf: signed.pdf with a later incremental update (a new title).
 * - signed-tampered.pdf: signed.pdf with one letter of the signer's reason changed in place.
 * - signed-twice.pdf: signed.pdf signed again, by "Ben Okafor", in an incremental update.
 * The IDs' keys are made fresh each run and thrown away.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PDFArray,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  rgb,
} from '@cantoo/pdf-lib'

const here = import.meta.dirname
const quiet = { stdio: ['ignore', 'pipe', 'ignore'] }
const work = mkdtempSync(join(tmpdir(), 'collated-sign-'))
const CONTENTS = 8192
const PLACEHOLDER = 9_999_999_999

/** A self-made ID: certificate and key files for `name`. */
const makeId = (name) => {
  const key = join(work, `${name}.key`)
  const cert = join(work, `${name}.pem`)
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '3650',
      '-subj',
      `/CN=${name}/O=Collated test`,
      '-set_serial',
      '1',
    ],
    quiet,
  )
  return { key, cert }
}

/** Adds an empty signature field to the document and returns it, ready to fill in. */
const addSignature = (doc, name, title) => {
  const page = doc.getPage(0)
  const sig = doc.context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: [0, PLACEHOLDER, PLACEHOLDER, PLACEHOLDER],
    Contents: PDFHexString.of('0'.repeat(CONTENTS * 2)),
    M: PDFString.of('D:20261201120000Z'),
    Name: PDFString.of(name),
    Reason: PDFString.of('I agree to the lease'),
    Location: PDFString.of('Boston'),
  })
  const widget = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    T: PDFString.of(title),
    Rect: [0, 0, 0, 0],
    F: 132,
    P: page.ref,
    V: doc.context.register(sig),
  })
  const ref = doc.context.register(widget)
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
  if (annots) annots.push(ref)
  else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]))
  const form = doc.catalog.getOrCreateAcroForm()
  form.dict.set(PDFName.of('SigFlags'), PDFNumber.of(3))
  form.addField(ref)
}

/** Fills in the last signature placeholder in `bytes`, signed with `id`. */
const sign = (bytes, id) => {
  const text = Buffer.from(bytes).toString('latin1')
  const zeros = `<${'0'.repeat(CONTENTS * 2)}>`
  const b = text.lastIndexOf(zeros)
  const c = b + zeros.length
  const range = text.lastIndexOf('/ByteRange', b)
  const close = text.indexOf(']', range)
  const old = text.slice(range, close + 1)
  const fresh = `/ByteRange [0 ${String(b)} ${String(c)} ${String(bytes.length - c)}]`
  if (fresh.length > old.length) throw new Error('ByteRange placeholder too short')
  const out = Buffer.from(bytes)
  out.write(fresh.padEnd(old.length, ' '), range, 'latin1')
  const data = join(work, 'data')
  writeFileSync(data, Buffer.concat([out.subarray(0, b), out.subarray(c)]))
  const der = execFileSync('openssl', [
    'cms',
    '-sign',
    '-binary',
    '-md',
    'sha256',
    '-outform',
    'DER',
    '-nosmimecap',
    '-in',
    data,
    '-signer',
    id.cert,
    '-inkey',
    id.key,
  ])
  if (der.length > CONTENTS) throw new Error('signature too long')
  out.write(der.toString('hex').padEnd(CONTENTS * 2, '0'), b + 1, 'latin1')
  return new Uint8Array(out)
}

try {
  const ana = makeId('Ana Garcia')
  const ben = makeId('Ben Okafor')

  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([612, 792])
  page.drawText('Lease', { x: 72, y: 700, size: 24, font, color: rgb(0, 0, 0) })
  page.drawText('Rent is due on the first of the month.', { x: 72, y: 660, size: 12, font })
  addSignature(doc, 'Ana Garcia', 'Tenant')
  const signed = sign(await doc.save({ useObjectStreams: false }), ana)
  writeFileSync(join(here, 'signed.pdf'), signed)

  const later = await PDFDocument.load(signed, { forIncrementalUpdate: true })
  later.setTitle('Lease (edited)')
  writeFileSync(join(here, 'signed-then-edited.pdf'), await later.commit())

  // Same length, so only the signature can tell.
  const tampered = Buffer.from(signed)
  const plain = tampered.toString('latin1')
  const word = plain.indexOf('(I agree to the lease)')
  if (word < 0) throw new Error('no reason to change')
  tampered.write('(I agree to the least)', word, 'latin1')
  writeFileSync(join(here, 'signed-tampered.pdf'), tampered)

  const second = await PDFDocument.load(signed, { forIncrementalUpdate: true })
  addSignature(second, 'Ben Okafor', 'Landlord')
  writeFileSync(join(here, 'signed-twice.pdf'), sign(await second.commit(), ben))

  for (const name of ['signed', 'signed-then-edited', 'signed-tampered', 'signed-twice']) {
    let report
    try {
      report = execFileSync('pdfsig', [join(here, `${name}.pdf`)], { encoding: 'utf8' })
    } catch (error) {
      report = String(error.stdout ?? error)
    }
    console.log(`${name}.pdf\n${report}`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
