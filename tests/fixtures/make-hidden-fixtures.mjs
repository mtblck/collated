/**
 * Regenerates the hidden-data fixtures (#210): node tests/fixtures/make-hidden-fixtures.mjs
 *
 * hidden.pdf, one US Letter page that shows only "Quarterly report", but
 * carries an author and the other document information, XMP, a comment, a
 * form field, an attached file, a script that runs on opening, and one
 * saved edit (an incremental update that changed the title).
 *
 * photo-gps.jpg, quad-landscape.jpg with EXIF naming the camera, when it
 * was taken and where (51.50128 N, 0.14189 W), and a JPEG comment.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts, rgb } from '@cantoo/pdf-lib'

const here = import.meta.dirname

{
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([612, 792])
  page.drawText('Quarterly report', { x: 72, y: 700, size: 24, font, color: rgb(0, 0, 0) })
  doc.setTitle('Q3 draft')
  doc.setAuthor('Jordan Rivera')
  doc.setSubject('Numbers before review')
  doc.setKeywords(['internal', 'draft'])
  doc.setCreator('Word Processor 16')
  doc.setProducer('PDF Maker 9')
  doc.setCreationDate(new Date('2026-05-01T14:03:00Z'))
  doc.setModificationDate(new Date('2026-05-02T09:30:00Z'))
  const { context } = doc
  const xmp = context.stream(
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>Jordan Rivera</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>',
    { Type: 'Metadata', Subtype: 'XML' },
  )
  doc.catalog.set(PDFName.of('Metadata'), context.register(xmp))
  const note = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [400, 700, 420, 720],
      Contents: PDFString.of('Check these figures with finance'),
    }),
  )
  const field = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Tx',
      T: PDFString.of('approver'),
      V: PDFString.of(''),
      Rect: [72, 600, 300, 620],
    }),
  )
  page.node.set(PDFName.of('Annots'), context.obj([note, field]))
  doc.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [field] }))
  const file = context.register(
    context.stream('figures,1,2,3\n', { Type: 'EmbeddedFile', Subtype: PDFName.of('text/csv') }),
  )
  const spec = context.register(
    context.obj({
      Type: 'Filespec',
      F: PDFString.of('figures.csv'),
      UF: PDFHexString.fromText('figures.csv'),
      EF: { F: file },
    }),
  )
  const script = context.register(
    context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert("hello")') }),
  )
  doc.catalog.set(
    PDFName.of('Names'),
    context.obj({
      EmbeddedFiles: { Names: [PDFHexString.fromText('figures.csv'), spec] },
      JavaScript: { Names: [PDFHexString.fromText('open'), script] },
    }),
  )
  const saved = Buffer.from(await doc.save({ useObjectStreams: false }))

  // One saved edit: a new Info dictionary appended after the first file.
  const text = saved.toString('latin1')
  const prev = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1])
  const size = Number(/\/Size (\d+)/.exec(text)?.[1])
  const root = /\/Root (\d+ \d+ R)/.exec(text)?.[1]
  const at = saved.length + 1
  const object = `${String(size)} 0 obj\n<< /Title (Q3 final) /Author (Jordan Rivera) /Subject (Numbers before review) /Keywords (internal draft) /Creator (Word Processor 16) /Producer (PDF Maker 9) /CreationDate (D:20260501140300Z) /ModDate (D:20260503101500Z) >>\nendobj\n`
  const xref = at + object.length
  const update =
    `\n${object}xref\n${String(size)} 1\n${String(at).padStart(10, '0')} 00000 n \n` +
    `trailer\n<< /Size ${String(size + 1)} /Root ${root} /Info ${String(size)} 0 R /Prev ${String(prev)} >>\n` +
    `startxref\n${String(xref)}\n%%EOF\n`
  writeFileSync(join(here, 'hidden.pdf'), Buffer.concat([saved, Buffer.from(update, 'latin1')]))
  console.log('hidden.pdf written')
}

{
  // A big-endian EXIF block: IFD0 (Make, Model, Exif pointer, GPS pointer),
  // the Exif IFD (DateTimeOriginal), the GPS IFD (refs and positions).
  const bytes = []
  const u16 = (n) => bytes.push((n >> 8) & 255, n & 255)
  const u32 = (n) => bytes.push((n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255)
  const make = 'Pixel\0'
  const model = 'Pixel 9 Pro\0'
  const date = '2026:05:01 14:03:22\0'
  // Layout (offsets from the TIFF header).
  const ifd0 = 8
  const ifd0Size = 2 + 4 * 12 + 4
  const exifIfd = ifd0 + ifd0Size
  const exifSize = 2 + 12 + 4
  const gpsIfd = exifIfd + exifSize
  const gpsSize = 2 + 4 * 12 + 4
  let data = gpsIfd + gpsSize
  const makeAt = data
  data += make.length
  const modelAt = data
  data += model.length
  const dateAt = data
  data += date.length
  const latAt = data
  data += 24
  const lonAt = data
  data += 24
  u16(0x4d4d)
  u16(42)
  u32(ifd0)
  const entry = (tag, type, count, value) => {
    u16(tag)
    u16(type)
    u32(count)
    u32(value)
  }
  u16(4)
  entry(0x010f, 2, make.length, makeAt)
  entry(0x0110, 2, model.length, modelAt)
  entry(0x8769, 4, 1, exifIfd)
  entry(0x8825, 4, 1, gpsIfd)
  u32(0)
  u16(1)
  entry(0x9003, 2, date.length, dateAt)
  u32(0)
  u16(4)
  // Short ASCII values sit in the value field itself, left-aligned.
  entry(0x0001, 2, 2, 0x4e000000) // "N"
  entry(0x0002, 5, 3, latAt)
  entry(0x0003, 2, 2, 0x57000000) // "W"
  entry(0x0004, 5, 3, lonAt)
  u32(0)
  for (const s of [make, model, date]) for (const c of s) bytes.push(c.charCodeAt(0))
  // 51° 30' 4.608" N, 0° 8' 30.804" W.
  for (const [n, d] of [
    [51, 1],
    [30, 1],
    [4608, 1000],
    [0, 1],
    [8, 1],
    [30804, 1000],
  ]) {
    u32(n)
    u32(d)
  }
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from(bytes)])
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]),
    exif,
  ])
  const comment = Buffer.from('Taken outside the office', 'latin1')
  const com = Buffer.concat([
    Buffer.from([0xff, 0xfe, (comment.length + 2) >> 8, (comment.length + 2) & 255]),
    comment,
  ])
  const source = readFileSync(join(here, 'quad-landscape.jpg'))
  // After SOI and any JFIF APP0.
  let at = 2
  if (source[2] === 0xff && source[3] === 0xe0) at = 4 + source.readUInt16BE(4)
  writeFileSync(
    join(here, 'photo-gps.jpg'),
    Buffer.concat([source.subarray(0, at), app1, com, source.subarray(at)]),
  )
  console.log('photo-gps.jpg written')
}
