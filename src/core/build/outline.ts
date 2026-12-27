import { PDFDict, PDFHexString, PDFName, type PDFDocument, type PDFRef } from '@cantoo/pdf-lib'
import type { OutlineItem } from '../outline'

/**
 * Writes the document outline (ISO 32000-1, 12.3.3): a linked list of items
 * per level, each opening its page whole (/Fit). Every level starts open,
 * and the reader is asked to show the bookmarks panel.
 */
export const writeOutline = (
  doc: PDFDocument,
  items: OutlineItem[],
  pageRefs: Map<string, PDFRef>,
) => {
  const { context } = doc
  /** Writes one level under `parent`; returns its refs and how many items show. */
  const level = (list: OutlineItem[], parent: PDFRef) => {
    const kept = list.filter((item) => pageRefs.has(item.pageId))
    const refs = kept.map(() => context.nextRef())
    let shown = 0
    for (const [i, item] of kept.entries()) {
      const ref = refs[i]
      const page = pageRefs.get(item.pageId)
      if (!ref || !page) continue
      const dict = PDFDict.withContext(context)
      // Hex strings are UTF-16 when needed, so any name survives.
      dict.set(PDFName.of('Title'), PDFHexString.fromText(item.title))
      dict.set(PDFName.of('Parent'), parent)
      dict.set(PDFName.of('Dest'), context.obj([page, PDFName.of('Fit')]))
      const prev = refs[i - 1]
      const next = refs[i + 1]
      if (prev) dict.set(PDFName.of('Prev'), prev)
      if (next) dict.set(PDFName.of('Next'), next)
      const children = level(item.children, ref)
      if (children.first && children.last) {
        dict.set(PDFName.of('First'), children.first)
        dict.set(PDFName.of('Last'), children.last)
        dict.set(PDFName.of('Count'), context.obj(children.shown))
      }
      context.assign(ref, dict)
      shown += 1 + children.shown
    }
    return { first: refs[0], last: refs.at(-1), shown }
  }
  const root = context.nextRef()
  const top = level(items, root)
  if (!top.first || !top.last) return
  const dict = PDFDict.withContext(context)
  dict.set(PDFName.of('Type'), PDFName.of('Outlines'))
  dict.set(PDFName.of('First'), top.first)
  dict.set(PDFName.of('Last'), top.last)
  dict.set(PDFName.of('Count'), context.obj(top.shown))
  context.assign(root, dict)
  doc.catalog.set(PDFName.of('Outlines'), root)
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'))
}
