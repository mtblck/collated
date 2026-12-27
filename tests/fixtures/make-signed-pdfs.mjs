/**
 * Regenerates the signed-PDF fixtures (#220): node tests/fixtures/make-signed-pdfs.mjs
 * (needs openssl; poppler's pdfsig checks the results. pdfsig 24 reports the key-id
 * signer as "Unknown Validation Failure", the sha1 one as "Digest Mismatch" and the
 * document timestamp as "unknown"; `openssl cms -verify` passes all three.)
 *
 * Each is a one-page Letter "Lease" signed with a self-made ID for "Ana Garcia"
 * (RSA 2048, SHA-256, adbe.pkcs7.detached, signed by openssl cms):
 * - signed.pdf: signed, nothing after.
 * - signed-then-edited.pdf: signed.pdf with a later incremental update (a new title).
 * - signed-tampered.pdf: signed.pdf with one letter of the signer's reason changed in place.
 * - signed-twice.pdf: signed.pdf signed again, by "Ben Okafor", in an incremental update.
 * - signed-timestamped.pdf: Ana's signature with a timestamp token over it from
 *   "Collated test TSA" (openssl ts), dated by the TSA's clock.
 * - signed-wrong-timestamp.pdf: the same, but the token stamps other bytes.
 * - signed-keyid.pdf: Ana's signature naming her certificate by key id.
 * - signed-sha1.pdf and signed-sha1-tampered.pdf: adbe.pkcs7.sha1 (the CMS
 *   signs a SHA-1 digest of the bytes), and a copy with the reason changed.
 * - timestamp.pdf: a document timestamp (ETSI.RFC3161) by the TSA alone.
 * The IDs' keys are made fresh each run and thrown away, except the test IDs
 * for signing (password "collated"; test-only, self-made, never trusted):
 * - id-rsa.p12: "Ana Garcia", RSA 2048, AES-256 (OpenSSL 3's default).
 * - id-ec.p12: "Ben Okafor", P-256, AES-256, password "pässwort".
 * - id-legacy.p12: "Ana Garcia" again, Triple DES and RC2 (OpenSSL's -legacy).
 * - id-mismatch.p12: Ana's key with Ben's certificate and not hers, password "collated"
 *   (-nocerts -certfile, since openssl refuses a key and certificate that don't match).
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'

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
const addSignature = (doc, name, title, subFilter = 'adbe.pkcs7.detached') => {
  const page = doc.getPage(0)
  const sig = doc.context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: subFilter,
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

/** A timestamp token (DER) over the bytes in `file`, from the test TSA. */
const tsToken = (tsa, file) => {
  const query = join(work, 'q.tsq')
  const token = join(work, 'token.der')
  execFileSync(
    'openssl',
    ['ts', '-query', '-data', file, '-sha256', '-cert', '-no_nonce', '-out', query],
    quiet,
  )
  execFileSync(
    'openssl',
    [
      'ts',
      '-reply',
      '-queryfile',
      query,
      '-signer',
      tsa.cert,
      '-inkey',
      tsa.key,
      '-config',
      tsa.config,
      '-token_out',
      '-out',
      token,
    ],
    quiet,
  )
  return readFileSync(token)
}

/** `der` (a CMS signature) with a timestamp token over `stamped` (its signature value, or not). */
const withToken = (der, tsa, stamped) => {
  const content = pkijs.ContentInfo.fromBER(new Uint8Array(der).slice().buffer)
  const signed = new pkijs.SignedData({ schema: content.content })
  const info = signed.signerInfos[0]
  const file = join(work, 'stamped')
  writeFileSync(file, stamped ?? Buffer.from(info.signature.valueBlock.valueHexView))
  const token = asn1js.fromBER(new Uint8Array(tsToken(tsa, file)).slice().buffer).result
  info.unsignedAttrs = new pkijs.SignedAndUnsignedAttributes({
    type: 1,
    attributes: [new pkijs.Attribute({ type: '1.2.840.113549.1.9.16.2.14', values: [token] })],
  })
  const out = new pkijs.ContentInfo({
    contentType: pkijs.ContentInfo.SIGNED_DATA,
    content: signed.toSchema(true),
  })
  return Buffer.from(out.toSchema().toBER(false))
}

/**
 * Fills in the last signature placeholder in `bytes`, signed with `id`:
 * `how` is 'detached' (openssl cms), 'keyid' (naming the certificate by key
 * id), 'sha1' (adbe.pkcs7.sha1) or 'document' (a timestamp token, `id` the TSA);
 * `stamp` adds a timestamp token from that TSA over the signature (or over `stampOther`).
 */
const sign = (bytes, id, how = 'detached', stamp = null, stampOther = null) => {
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
  let der
  if (how === 'document') {
    der = tsToken(id, data)
  } else {
    let input = data
    if (how === 'sha1') {
      input = join(work, 'digest')
      writeFileSync(input, createHash('sha1').update(readFileSync(data)).digest())
    }
    der = execFileSync('openssl', [
      'cms',
      '-sign',
      '-binary',
      '-md',
      'sha256',
      '-outform',
      'DER',
      '-nosmimecap',
      ...(how === 'sha1' ? ['-nodetach'] : []),
      ...(how === 'keyid' ? ['-keyid'] : []),
      '-in',
      input,
      '-signer',
      id.cert,
      '-inkey',
      id.key,
    ])
    if (stamp) der = withToken(der, stamp, stampOther)
  }
  if (der.length > CONTENTS) throw new Error('signature too long')
  out.write(der.toString('hex').padEnd(CONTENTS * 2, '0'), b + 1, 'latin1')
  return new Uint8Array(out)
}

try {
  const ana = makeId('Ana Garcia')
  const ben = makeId('Ben Okafor')
  const p12 = (id, file, password, extra = []) =>
    execFileSync(
      'openssl',
      [
        'pkcs12',
        '-export',
        '-inkey',
        id.key,
        '-in',
        id.cert,
        '-out',
        join(here, file),
        '-passout',
        `pass:${password}`,
        ...extra,
      ],
      quiet,
    )
  p12(ana, 'id-rsa.p12', 'collated')
  p12(ana, 'id-legacy.p12', 'collated', ['-legacy'])
  execFileSync(
    'openssl',
    [
      'pkcs12',
      '-export',
      '-inkey',
      ana.key,
      '-nocerts',
      '-certfile',
      ben.cert,
      '-out',
      join(here, 'id-mismatch.p12'),
      '-passout',
      'pass:collated',
    ],
    quiet,
  )
  const ec = { key: join(work, 'ec.key'), cert: join(work, 'ec.pem') }
  execFileSync('openssl', ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', ec.key])
  execFileSync('openssl', [
    'req',
    '-x509',
    '-key',
    ec.key,
    '-out',
    ec.cert,
    '-days',
    '3650',
    '-subj',
    '/CN=Ben Okafor/O=Collated test',
  ])
  p12(ec, 'id-ec.p12', 'pässwort')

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

  // A test timestamping service: its own certificate, for time-stamping only.
  const tsa = {
    key: join(work, 'tsa.key'),
    cert: join(work, 'tsa.pem'),
    config: join(work, 'tsa.cnf'),
  }
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      tsa.key,
      '-out',
      tsa.cert,
      '-days',
      '3650',
      '-subj',
      '/CN=Collated test TSA',
      '-addext',
      'extendedKeyUsage=critical,timeStamping',
    ],
    quiet,
  )
  writeFileSync(join(work, 'serial'), '01\n')
  writeFileSync(
    tsa.config,
    [
      '[ tsa ]',
      'default_tsa = test',
      '[ test ]',
      `serial = ${join(work, 'serial')}`,
      'signer_digest = sha256',
      'default_policy = 1.2.3.4.1',
      'digests = sha256',
      'accuracy = secs:1',
      'ess_cert_id_alg = sha256',
      '',
    ].join('\n'),
  )
  const lease = async (subFilter = 'adbe.pkcs7.detached', name = 'Ana Garcia') => {
    const d = await PDFDocument.create()
    const f = await d.embedFont(StandardFonts.Helvetica)
    d.addPage([612, 792]).drawText('Lease', { x: 72, y: 700, size: 24, font: f })
    addSignature(d, name, 'Tenant', subFilter)
    return d.save({ useObjectStreams: false })
  }
  writeFileSync(join(here, 'signed-timestamped.pdf'), sign(await lease(), ana, 'detached', tsa))
  writeFileSync(
    join(here, 'signed-wrong-timestamp.pdf'),
    sign(await lease(), ana, 'detached', tsa, Buffer.from('some other signature')),
  )
  writeFileSync(join(here, 'signed-keyid.pdf'), sign(await lease(), ana, 'keyid'))
  const sha1 = sign(await lease('adbe.pkcs7.sha1'), ana, 'sha1')
  writeFileSync(join(here, 'signed-sha1.pdf'), sha1)
  const sha1Tampered = Buffer.from(sha1)
  const at = sha1Tampered.toString('latin1').indexOf('(I agree to the lease)')
  sha1Tampered.write('(I agree to the least)', at, 'latin1')
  writeFileSync(join(here, 'signed-sha1-tampered.pdf'), sha1Tampered)
  writeFileSync(
    join(here, 'timestamp.pdf'),
    sign(await lease('ETSI.RFC3161', 'Collated test TSA'), tsa, 'document'),
  )

  for (const name of [
    'signed',
    'signed-then-edited',
    'signed-tampered',
    'signed-twice',
    'signed-timestamped',
    'signed-wrong-timestamp',
    'signed-keyid',
    'signed-sha1',
    'signed-sha1-tampered',
    'timestamp',
  ]) {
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
