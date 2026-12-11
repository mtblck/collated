/**
 * Regenerates the Keep comments fixture (#218): node tests/fixtures/make-comments-pdf.mjs
 *
 * comments.pdf, two US Letter pages someone has commented on:
 * 1. Page 1, upright: a line of text with a yellow Highlight over it (with
 *    what it says, its author "Sam Lee" and a time), a sticky note (Text)
 *    saying "Check the date" with a reply "Done" (no look of its own), a
 *    hidden reply "Not for them" (never kept), a
 *    FileAttachment (never kept: it carries a file) and a hidden Square
 *    (never kept: hidden).
 * 2. Page 2, turned a quarter (/Rotate 90): a red Ink stroke.
 * Every comment has its own look (an appearance stream), as readers write them.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from '@cantoo/pdf-lib'

const here = import.meta.dirname
const doc = await PDFDocument.create()
doc.setTitle('comments')
doc.setCreationDate(new Date('2026-12-01T12:00:00Z'))
doc.setModificationDate(new Date('2026-12-01T12:00:00Z'))
const font = await doc.embedFont(StandardFonts.Helvetica)
const { context } = doc

const look = (bbox, ops, resources = {}) =>
  context.register(
    context.flateStream(ops, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: bbox,
      Resources: resources,
    }),
  )
const add = (page, dict) => {
  const ref = context.register(context.obj({ Type: 'Annot', P: page.ref, ...dict }))
  page.node.addAnnot(ref)
  return ref
}
const text = (s) => PDFHexString.fromText(s)
const when = PDFString.of('D:20261201120000Z')

// Page 1: the highlighted line runs from x 72 to 272, y 690 to 712.
const one = doc.addPage([612, 792])
one.drawText('The rent is due on the first.', { x: 72, y: 695, size: 14, font })
add(one, {
  Subtype: 'Highlight',
  Rect: [72, 690, 272, 712],
  QuadPoints: [72, 712, 272, 712, 72, 690, 272, 690],
  C: [1, 0.89, 0.36],
  Contents: text('Is this right?'),
  T: text('Sam Lee'),
  M: when,
  F: 4,
  AP: {
    N: look([72, 690, 272, 712], '/G gs 1 0.89 0.36 rg 72 690 200 22 re f', {
      ExtGState: { G: { Type: 'ExtGState', BM: 'Multiply' } },
    }),
  },
})
const note = add(one, {
  Subtype: 'Text',
  Rect: [400, 600, 420, 620],
  Contents: text('Check the date'),
  T: text('Sam Lee'),
  M: when,
  Name: 'Comment',
  C: [0.62, 0.82, 1],
  F: 4,
  AP: { N: look([0, 0, 20, 20], '0.62 0.82 1 rg 0 0 20 20 re f') },
})
add(one, {
  Subtype: 'Text',
  Rect: [400, 600, 420, 620],
  Contents: text('Done'),
  T: text('Ana Garcia'),
  IRT: note,
  RT: 'R',
  // Print, NoZoom, NoRotate: as readers write replies.
  F: 4 | 8 | 16,
})
add(one, {
  Subtype: 'Text',
  Rect: [400, 600, 420, 620],
  Contents: text('Not for them'),
  T: text('Ana Garcia'),
  IRT: note,
  F: 4 | 2,
})
add(one, {
  Subtype: 'FileAttachment',
  Rect: [500, 100, 520, 120],
  Contents: text('notes.txt'),
  FS: { Type: 'Filespec', F: PDFString.of('notes.txt') },
  F: 4,
  AP: { N: look([0, 0, 20, 20], '0.5 g 0 0 20 20 re f') },
})
add(one, {
  Subtype: 'Square',
  Rect: [100, 100, 200, 200],
  F: 4 | 2,
  AP: { N: look([0, 0, 100, 100], '1 0 0 RG 4 w 2 2 96 96 re S') },
})

// Page 2, shown turned a quarter: a red stroke from (100, 400) to (300, 400) in its own space.
const two = doc.addPage([612, 792])
two.node.set(PDFName.of('Rotate'), context.obj(90))
two.drawText('Page two', { x: 72, y: 700, size: 14, font })
add(two, {
  Subtype: 'Ink',
  Rect: [96, 396, 304, 404],
  InkList: [[100, 400, 200, 400, 300, 400]],
  C: [0.75, 0.15, 0.18],
  BS: { W: 6 },
  F: 4,
  AP: {
    N: look([96, 396, 304, 404], '0.75 0.15 0.18 RG 6 w 1 J 100 400 m 300 400 l S'),
  },
})

writeFileSync(join(here, 'comments.pdf'), await doc.save({ useObjectStreams: false }))
