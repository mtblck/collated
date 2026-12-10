/**
 * Regenerates the redaction-check fixture (#209): node tests/fixtures/make-leak-pdf.mjs
 *
 * leaks.pdf, three US Letter pages:
 * 1. A letter with an account number under a black box drawn over it (the
 *    text is still there) and a note in white on the white page.
 * 2. Nothing hidden: plain text, and a black bar with nothing under it.
 * 3. A name inside a redaction mark that was never applied (a Redact
 *    annotation), so the text is still there and still shows.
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

doc.setProducer('collated fixtures')
doc.setCreationDate(new Date('2026-01-01T00:00:00Z'))
doc.setModificationDate(new Date('2026-01-01T00:00:00Z'))
writeFileSync(join(here, 'leaks.pdf'), await doc.save({ useObjectStreams: false }))
console.log('leaks.pdf written')
