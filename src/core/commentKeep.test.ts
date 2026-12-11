import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { keepComments, keepableComments } from './commentKeep'
import type { Matrix } from './formKeep'

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const WHOLE = { x: 0, y: 0, width: 612, height: 792 }

/** A Letter page with one comment per entry of `annots`, each with its own look unless `AP` is given. */
const source = async (annots: Record<string, unknown>[]) => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const { context } = doc
  const look = context.register(
    context.flateStream('0 0 1 rg 0 0 10 10 re f', {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 10, 10],
    }),
  )
  const dicts = annots.map((extra) => {
    const dict = context.obj({
      Type: 'Annot',
      Subtype: 'Square',
      Rect: [100, 100, 110, 110],
      F: 4,
      AP: { N: look },
      ...extra,
    })
    page.node.addAnnot(context.register(dict))
    return dict
  })
  const [first] = dicts
  if (!first) throw new Error('no comment')
  return { doc, page, dicts, first }
}

const kept = (
  page: PDFPage,
  doc: PDFDocument,
  covered = [] as { x: number; y: number; width: number; height: number }[],
  clip = WHOLE,
) => keepableComments(doc, page, IDENTITY, clip, covered)

describe('keepableComments (#218)', () => {
  it('keeps a shown comment with a look, inside the page and uncovered', async () => {
    const { doc, page, dicts } = await source([{}])
    expect([...kept(page, doc)]).toEqual(dicts)
  })

  it('skips text markup without usable quadrilaterals', async () => {
    const { doc, page } = await source([
      { Subtype: 'Highlight', QuadPoints: [100, 110, 110, 110, 100, 100, 110] },
      { Subtype: 'Highlight' },
    ])
    expect(kept(page, doc).size).toBe(0)
  })

  it('skips a comment mostly outside the part of the page shown', async () => {
    const { doc, page } = await source([{}])
    expect(kept(page, doc, [], { x: 0, y: 0, width: 103, height: 792 }).size).toBe(0)
  })

  it('skips a comment under something of ours, such as a page number', async () => {
    const { doc, page } = await source([{}])
    expect(kept(page, doc, [{ x: 105, y: 105, width: 50, height: 20 }]).size).toBe(0)
  })

  it('skips a comment with no look, or one that can’t be placed', async () => {
    const { doc, page } = await source([{ AP: {} }, { AP: { N: { Off: null } } }])
    const { doc: doc2, page: page2 } = await source([{ Rect: [100, 100, 100, 100] }])
    expect(kept(page, doc).size).toBe(0)
    expect(kept(page2, doc2).size).toBe(0)
  })

  it('skips hidden comments and replies, and replies whose look is placed badly', async () => {
    const { doc, page, first } = await source([{ Subtype: 'Text' }])
    const note = doc.context.getObjectRef(first)
    const reply = (extra: Record<string, unknown>) => {
      const dict = doc.context.obj({ Type: 'Annot', Subtype: 'Text', IRT: note, F: 4, ...extra })
      page.node.addAnnot(doc.context.register(dict))
      return dict
    }
    const shown = reply({ Contents: PDFHexString.fromText('Done') })
    reply({ F: 4 | 2 })
    const lookFar = reply({
      Rect: [900, 900, 910, 910],
      AP: first.get(PDFName.of('AP')),
    })
    const set = kept(page, doc)
    expect(set.has(shown)).toBe(true)
    expect(set.has(lookFar)).toBe(false)
    expect(set.size).toBe(2)
  })
})

describe('keepComments (#218)', () => {
  it('never copies a stream into a comment', async () => {
    const { doc, page, first } = await source([{}])
    const stream = doc.context.register(doc.context.flateStream('secret', {}))
    first.set(PDFName.of('C'), stream)
    const out = await PDFDocument.create()
    const outPage = out.addPage([612, 792])
    keepComments(out, doc, page, outPage, IDENTITY, kept(page, doc))
    const annots = outPage.node.Annots()?.asArray() ?? []
    expect(annots).toHaveLength(1)
    const copy = out.context.lookup(annots[0], PDFDict)
    expect(copy.has(PDFName.of('C'))).toBe(false)
    expect(copy.lookupMaybe(PDFName.of('AP'), PDFDict)).toBeDefined()
    expect(copy.get(PDFName.of('Rect'))).toBeInstanceOf(PDFArray)
  })
})
