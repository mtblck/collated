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
 *
 * lease-scan-v1.pdf and lease-scan-v2.pdf are the same two versions as
 * scans: each page a grey 100 dpi JPEG with no words, v2's fed in 4 pt to the
 * right and 3 pt lower, to be compared as pictures. Needs pdftoppm (poppler).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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

/** `name`.pdf as a scan: every page drawn as a grey JPEG, moved (dx, dy) points as if fed in crooked. */
const scan = async (name, dx, dy) => {
  const work = mkdtempSync(join(tmpdir(), 'collated-scan-'))
  try {
    const source = await PDFDocument.load(readFileSync(join(here, `${name}.pdf`)))
    const moved = await PDFDocument.create()
    for (const page of await moved.embedPdf(source, source.getPageIndices())) {
      moved.addPage([612, 792]).drawPage(page, { x: dx, y: -dy })
    }
    const pdfPath = join(work, 'moved.pdf')
    writeFileSync(pdfPath, await moved.save())
    execFileSync('pdftoppm', [
      '-r',
      '100',
      '-gray',
      '-jpeg',
      '-jpegopt',
      'quality=70',
      pdfPath,
      join(work, 'p'),
    ])
    const out = await PDFDocument.create()
    out.setTitle(name.replace('lease-', 'lease-scan-'))
    out.setCreationDate(new Date('2026-12-01T12:00:00Z'))
    out.setModificationDate(new Date('2026-12-01T12:00:00Z'))
    for (let i = 1; i <= source.getPageCount(); i += 1) {
      const jpeg = await out.embedJpg(readFileSync(join(work, `p-${String(i)}.jpg`)))
      out.addPage([612, 792]).drawImage(jpeg, { x: 0, y: 0, width: 612, height: 792 })
    }
    writeFileSync(
      join(here, `${name.replace('lease-', 'lease-scan-')}.pdf`),
      await out.save({ useObjectStreams: false }),
    )
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

await scan('lease-v1', 0, 0)
await scan('lease-v2', 4, 3)
