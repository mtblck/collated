import { PDFDocument, PDFHexString, PDFString, type PDFPage } from '@cantoo/pdf-lib'
import type { MarkupNote } from './markupNotes'
import { pageTurns, visibleBox } from './pdf'

/**
 * A comparison's marked-up copy (#217): the newer version as it is, with a
 * PDF comment on each change (highlights on words put in, boxes where words
 * were taken out or a picture differs), so any PDF reader lists them. Runs in
 * the export worker (pdf-lib). Each note draws its own look, so readers that
 * don't make one (pdf.js, pdftoppm) show it too.
 */

/** Colours, 0 to 1: put in light blue (multiplied, so the words stay readable), taken out red, differs orange. */
const COLOUR = {
  'put-in': [0.55, 0.78, 1],
  'taken-out': [0.8, 0.1, 0.1],
  differs: [0.85, 0.4, 0],
} as const

/** A point given in fractions of the page as shown, in the page's own PDF space (its /Rotate undone). */
export const shownToPdf = (page: PDFPage) => {
  const { left, bottom, right, top } = visibleBox(page)
  const w = right - left
  const h = top - bottom
  const turns = pageTurns(page)
  return (fx: number, fy: number): [number, number] => {
    if (turns === 1) return [left + fy * w, bottom + fx * h]
    if (turns === 2) return [right - fx * w, bottom + fy * h]
    if (turns === 3) return [right - fy * w, top - fx * h]
    return [left + fx * w, top - fy * h]
  }
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

/** "D:20261211001500Z": a PDF date. */
const pdfDate = (at: Date) =>
  `D:${at
    .toISOString()
    .replace(/[-:T]/g, '')
    .replace(/\.\d+Z$/, '')}Z`

export const markUpPdf = async (
  bytes: Uint8Array,
  notes: readonly MarkupNote[],
  now = new Date(),
): Promise<Uint8Array> => {
  // A file locked only against editing opens with no password, as the export opens it (core/pdf.ts).
  const doc = await PDFDocument.load(bytes, { password: '', updateMetadata: false })
  const pages = doc.getPages()
  notes.forEach((note, n) => {
    const page = pages[note.page]
    if (!page || note.boxes.length === 0) return
    const toPdf = shownToPdf(page)
    // Each box's corners as shown: top left, top right, bottom left, bottom right (QuadPoints' order).
    const quads = note.boxes.map(
      (b) => [toPdf(b.x0, b.y0), toPdf(b.x1, b.y0), toPdf(b.x0, b.y1), toPdf(b.x1, b.y1)] as const,
    )
    const xs = quads.flat().map(([x]) => x)
    const ys = quads.flat().map(([, y]) => y)
    const rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    const [r, g, b] = COLOUR[note.kind]
    const highlight = note.kind === 'put-in'
    const width = 1.5
    const look = highlight
      ? `/Multiply gs ${fmt(r)} ${fmt(g)} ${fmt(b)} rg ${quads
          .map(
            ([tl, tr, bl, br]) =>
              `${fmt(tl[0])} ${fmt(tl[1])} m ${fmt(tr[0])} ${fmt(tr[1])} l ${fmt(br[0])} ${fmt(br[1])} l ${fmt(bl[0])} ${fmt(bl[1])} l h f`,
          )
          .join(' ')}`
      : `${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(width)} w ${fmt((rect[0] ?? 0) + width / 2)} ${fmt((rect[1] ?? 0) + width / 2)} ${fmt((rect[2] ?? 0) - (rect[0] ?? 0) - width)} ${fmt((rect[3] ?? 0) - (rect[1] ?? 0) - width)} re S`
    const appearance = doc.context.register(
      doc.context.flateStream(look, {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: rect,
        Resources: highlight
          ? { ExtGState: { Multiply: { Type: 'ExtGState', BM: 'Multiply' } } }
          : {},
      }),
    )
    const annot = doc.context.obj({
      Type: 'Annot',
      Subtype: highlight ? 'Highlight' : 'Square',
      Rect: rect,
      Contents: PDFHexString.fromText(note.text),
      T: PDFHexString.fromText('Collated'),
      NM: PDFString.of(`collated-change-${String(n + 1)}`),
      M: PDFString.of(pdfDate(now)),
      F: 4,
      C: [r, g, b],
      P: page.ref,
      AP: { N: appearance },
      ...(highlight ? { QuadPoints: quads.flat(2) } : { BS: { Type: 'Border', W: width, S: 'S' } }),
    })
    page.node.addAnnot(doc.context.register(annot))
  })
  return doc.save()
}
