/**
 * Regenerates the redaction-check fixture (#209): node tests/fixtures/make-leak-pdf.mjs
 *
 * leaks.pdf, four US Letter pages:
 * 1. A letter with an account number under a black box drawn over it (the
 *    text is still there) and a note in white on the white page.
 * 2. Nothing hidden: plain text, a black bar with nothing under it, and a
 *    light grey watermark that shows.
 * 3. A name inside a redaction mark that was never applied (a Redact
 *    annotation), so the text is still there and still shows.
 * 4. A reference under a box drawn tight round it, and two white words
 *    either side of a black one ("Alice of Main Street").
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, PDFName, StandardFonts, rgb } from '@cantoo/pdf-lib'

const here = import.meta.dirname
const doc = await PDFDocument.create()
const font = await doc.embedFont(StandardFonts.Helvetica)
const black = rgb(0, 0, 0)
const text = (page, s, x, y, color = black) => {
  page.drawText(s, { x, y, size: 14, font, color })
}

{
  const page = doc.addPage([612, 792])
  text(page, 'Dear customer,', 72, 700)
  text(page, 'Your refund has been approved.', 72, 670)
  text(page, 'Account 4400 1234 5678 9010', 72, 640)
  page.drawRectangle({ x: 68, y: 634, width: 240, height: 22, color: black })
  text(page, 'Internal note do not send', 72, 600, rgb(1, 1, 1))
  text(page, 'Kind regards', 72, 560)
}

{
  const page = doc.addPage([612, 792])
  text(page, 'Nothing is hidden on this page.', 72, 700)
  page.drawRectangle({ x: 72, y: 640, width: 200, height: 22, color: black })
  page.drawText('DRAFT COPY', { x: 72, y: 400, size: 48, font, color: rgb(0.9, 0.9, 0.9) })
}

{
  const page = doc.addPage([612, 792])
  text(page, 'Patient record', 72, 700)
  text(page, 'Name Jordan Rivera', 72, 670)
  const width = font.widthOfTextAtSize('Name Jordan Rivera', 14)
  const rect = [70, 664, 74 + width, 686]
  const annot = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Redact',
      Rect: rect,
      QuadPoints: [rect[0], rect[3], rect[2], rect[3], rect[0], rect[1], rect[2], rect[1]],
      IC: [0, 0, 0],
    }),
  )
  page.node.set(PDFName.of('Annots'), doc.context.obj([annot]))
}

{
  const page = doc.addPage([612, 792])
  const white = rgb(1, 1, 1)
  text(page, 'Case notes', 72, 700)
  text(page, 'Reference 55-0199', 72, 670)
  const ref = font.widthOfTextAtSize('Reference 55-0199', 14)
  // From 0.2 em under the baseline to 0.8 em over it, the glyphs' own height.
  page.drawRectangle({ x: 71, y: 670 - 2.8, width: ref + 2, height: 14, color: black })
  text(page, 'Alice', 72, 640, white)
  const alice = font.widthOfTextAtSize('Alice ', 14)
  text(page, 'of', 72 + alice, 640)
  text(page, 'Main Street', 72 + alice + font.widthOfTextAtSize('of ', 14), 640, white)
}

doc.setProducer('collated fixtures')
doc.setCreationDate(new Date('2026-01-01T00:00:00Z'))
doc.setModificationDate(new Date('2026-01-01T00:00:00Z'))
writeFileSync(join(here, 'leaks.pdf'), await doc.save({ useObjectStreams: false }))
console.log('leaks.pdf written')
