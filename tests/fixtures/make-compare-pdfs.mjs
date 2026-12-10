/**
 * Regenerates the Compare two PDFs fixtures (#217): node tests/fixtures/make-compare-pdfs.mjs
 *
 * lease-v1.pdf and lease-v2.pdf, two US Letter pages each, a lease and its
 * next version. From v1 to v2:
 * 1. Page 1: the rent goes from "twelve" to "fifteen" hundred dollars, and
 *    pets go from "allowed" to "not allowed" (a word put in).
 * 2. Page 2: the sentence about a parking space is taken out, the closing
 *    line uses curly quotes where v1 has straight ones, and "agreement" is
 *    split by a hyphen across two lines in v1 but not in v2 (neither a change).
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'

const here = import.meta.dirname

const make = async (pages, name) => {
  const doc = await PDFDocument.create()
  doc.setTitle(name)
  doc.setCreationDate(new Date('2026-12-01T12:00:00Z'))
  doc.setModificationDate(new Date('2026-12-01T12:00:00Z'))
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const lines of pages) {
    const page = doc.addPage([612, 792])
    lines.forEach((line, i) => {
      page.drawText(line, { x: 72, y: 700 - i * 28, size: 14, font })
    })
  }
  writeFileSync(join(here, `${name}.pdf`), await doc.save({ useObjectStreams: false }))
}

const first = (rent, pets) => [
  'Residential lease',
  'The tenant pays rent of',
  `${rent} hundred dollars a month,`,
  'due on the first day of each month.',
  `Pets are ${pets} in the flat.`,
]
const second = (parking, quote, split) => [
  'The lease runs for twelve months.',
  ...(parking ? ['The tenant may use parking space 4.'] : []),
  ...(split
    ? ['Both parties make this agree-', 'ment in good faith.']
    : ['Both parties make this agreement', 'in good faith.']),
  `Signed by both parties as ${quote}.`,
]

await make([first('twelve', 'allowed'), second(true, '"agreed"', true)], 'lease-v1')
await make([first('fifteen', 'not allowed'), second(false, '“agreed”')], 'lease-v2')
