import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  type PDFDocument,
  type PDFObject,
  type PDFPage,
  PDFRef,
  PDFString,
} from '@cantoo/pdf-lib'
import {
  applyMatrix,
  dictOf,
  lookup,
  numbersOf,
  overlap,
  placedLook,
  placedRect,
  quarterTurn,
  type Box,
  type Matrix,
} from './formKeep'
import { placedAppearance } from './pdfSanitize'
import { KEPT_COMMENTS } from './comments'
import { PRINT_FLAG, rounded } from './pdfValues'

/**
 * Keeping a PDF's own comments (#218 part 2, ADR 0057). The export draws
 * each source page into a new one, which normally flattens every comment's
 * look into the page and leaves what it says behind. With comments kept,
 * the comments that can be are left off that drawing (`sanitizedPage`'s
 * `skip`, as kept form fields are) and rebuilt on the new page: placed where
 * the page now is, with what they say, who wrote them and when, so any PDF
 * reader lists them. Replies come with the comment they answer.
 *
 * Only a comment's own entries are copied: never an action, a script, an
 * attached file or sound, or its pop-up window (readers make their own).
 */

const HIDDEN = 1 << 1
const MARKUP = new Set(['Highlight', 'Underline', 'Squiggly', 'StrikeOut'])
const NO_VIEW = 1 << 5

const subtypeOf = (annot: PDFDict) =>
  annot.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText()

/** Whether an annotation is a comment the export can keep, appearance aside. */
const commentKind = (src: PDFDocument, annot: PDFDict) => {
  const subtype = subtypeOf(annot)
  if (!subtype || !KEPT_COMMENTS.has(subtype)) return null
  // A comment in a layer could be hidden by it: drawn, never kept.
  if (annot.has(PDFName.of('OC'))) return null
  const flags = lookup(src, annot.get(PDFName.of('F')))
  const f = flags instanceof PDFNumber ? flags.asNumber() : 0
  return { subtype, hidden: (f & (HIDDEN | NO_VIEW)) !== 0 }
}

/** The comment a reply answers, if it is one. */
const repliesTo = (src: PDFDocument, annot: PDFDict) => dictOf(src, annot.get(PDFName.of('IRT')))

/**
 * Which of a source page's comments can be kept where `placement` puts the
 * page: a kind in `KEPT_COMMENTS`, shown, with a sound rectangle at least
 * half inside `clip`, an appearance that can be placed, and nothing of ours
 * drawn over it (`covered`: a reader draws comments above the page). A shown
 * reply with no look of its own (as readers write them) is kept when the
 * comment it answers is; one with a look must pass the same checks too.
 * Everything else is drawn on the page as before. An empty set if the
 * placement is not a right-angle turn. (A page whose comments reach a hidden
 * layer is drawn as a picture, so none of its comments get here.)
 */
export const keepableComments = (
  src: PDFDocument,
  srcPage: PDFPage,
  placement: Matrix,
  clip: Box,
  covered: readonly Box[],
): Set<PDFDict> => {
  const kept = new Set<PDFDict>()
  if (quarterTurn(placement) === null) return kept
  const annots = lookup(src, srcPage.node.get(PDFName.of('Annots')))
  if (!(annots instanceof PDFArray)) return kept
  const replies: PDFDict[] = []
  for (const entry of annots.asArray()) {
    try {
      const annot = dictOf(src, entry)
      const kind = annot && commentKind(src, annot)
      if (!annot || !kind || kind.hidden) continue
      const reply = repliesTo(src, annot) !== undefined
      const normal = dictOf(src, annot.get(PDFName.of('AP')))?.get(PDFName.of('N'))
      if (reply && normal === undefined) {
        replies.push(annot)
        continue
      }
      // Text markup without usable quadrilaterals isn't shown (as in pdf.js), so isn't kept.
      if (MARKUP.has(kind.subtype)) {
        const quads = numbersOf(src, annot.get(PDFName.of('QuadPoints')))
        if (quads.length === 0 || quads.length % 8 !== 0 || !quads.every(Number.isFinite)) continue
      }
      const box = placedRect(src, annot, placement)
      if (!box || overlap(box, clip) < (box.width * box.height) / 2) continue
      if (covered.some((c) => overlap(box, c) > 0)) continue
      if (!(normal instanceof PDFRef)) continue
      if (placedAppearance(src, srcPage.node, annot, normal) === null) continue
      if (reply) replies.push(annot)
      else kept.add(annot)
    } catch {
      // A damaged comment is drawn as it is, or as nothing, like before.
    }
  }
  // Replies to replies too, in any order.
  for (let grew = true; grew;) {
    grew = false
    for (const reply of replies) {
      const to = repliesTo(src, reply)
      if (!kept.has(reply) && to && kept.has(to)) {
        kept.add(reply)
        grew = true
      }
    }
  }
  return kept
}

/** Entries copied as they are: words, who and when, colours, line styles, icons. */
const TEXT_KEYS = ['Contents', 'T', 'Subj', 'RC', 'DS'] as const
const PLAIN_KEYS = [
  'M',
  'CreationDate',
  'C',
  'IC',
  'CA',
  'BS',
  'Border',
  'BE',
  'LE',
  'IT',
  'Name',
  'Q',
  'DA',
  'StateModel',
  'State',
  'RT',
] as const

/** Flat lists of x, y pairs: moved with the page. */
const POINT_KEYS = ['QuadPoints', 'Vertices', 'L', 'CL'] as const

const fmt = (n: number) => rounded(n, 3)

/** A copy of a plain value (names, numbers, strings, arrays and dictionaries of them), refs resolved. */
const plainCopy = (src: PDFDocument, out: PDFDocument, value: PDFObject, depth = 0): PDFObject => {
  const v = lookup(src, value)
  if (v === undefined || depth > 4) return out.context.obj(null)
  if (v instanceof PDFArray)
    return out.context.obj(v.asArray().map((item) => plainCopy(src, out, item, depth + 1)))
  if (v instanceof PDFDict) {
    const dict = out.context.obj({})
    for (const [key, item] of v.entries()) dict.set(key, plainCopy(src, out, item, depth + 1))
    return dict
  }
  // Strings as their own bytes (dates, text styles); only TEXT_KEYS are re-encoded as text.
  if (v instanceof PDFString || v instanceof PDFHexString) return v.clone()
  if (v instanceof PDFName || v instanceof PDFNumber || v instanceof PDFBool) return v
  // A stream, or anything else, is never copied.
  return out.context.obj(null)
}

/**
 * Rebuilds `kept` (from `keepableComments`, for the same placement) on
 * `outPage`, where `placement` (source page space → output page space) puts
 * them, in the source page's order. The source page's drawing left them out.
 */
export const keepComments = (
  out: PDFDocument,
  src: PDFDocument,
  srcPage: PDFPage,
  outPage: PDFPage,
  placement: Matrix,
  kept: ReadonlySet<PDFDict>,
) => {
  const annots = lookup(src, srcPage.node.get(PDFName.of('Annots')))
  if (!(annots instanceof PDFArray) || kept.size === 0) return
  const made = new Map<PDFDict, PDFRef>()
  const replies: [PDFDict, PDFDict][] = []
  const place = (list: number[]) => {
    const out: number[] = []
    for (let i = 0; i + 1 < list.length; i += 2) {
      const [x, y] = applyMatrix(placement, list[i] ?? 0, list[i + 1] ?? 0)
      out.push(fmt(x), fmt(y))
    }
    return out
  }
  for (const entry of annots.asArray()) {
    const annot = dictOf(src, entry)
    // Kept form fields (#216) share the set: they're rebuilt as fields.
    if (!annot || !kept.has(annot) || !commentKind(src, annot)) continue
    const subtype = subtypeOf(annot)
    const to = repliesTo(src, annot)
    // A reply isn't drawn: one without a sound rectangle gets an empty one.
    const box =
      placedRect(src, annot, placement) ?? (to ? { x: 0, y: 0, width: 0, height: 0 } : null)
    if (!subtype || !box) continue
    const dict = out.context.obj({
      Type: 'Annot',
      Subtype: subtype,
      Rect: [box.x, box.y, box.x + box.width, box.y + box.height].map(fmt),
      P: outPage.ref,
    })
    const flags = lookup(src, annot.get(PDFName.of('F')))
    dict.set(
      PDFName.of('F'),
      PDFNumber.of(flags instanceof PDFNumber ? flags.asNumber() : PRINT_FLAG),
    )
    for (const key of TEXT_KEYS) {
      const value = lookup(src, annot.get(PDFName.of(key)))
      if (value instanceof PDFString || value instanceof PDFHexString)
        dict.set(PDFName.of(key), PDFHexString.fromText(value.decodeText()))
    }
    for (const key of PLAIN_KEYS) {
      const value = annot.get(PDFName.of(key))
      const copy = value === undefined ? undefined : plainCopy(src, out, value)
      // Left out when there's nothing it can be copied as (a stream, say).
      if (copy && copy !== PDFNull) dict.set(PDFName.of(key), copy)
    }
    for (const key of POINT_KEYS) {
      const list = numbersOf(src, annot.get(PDFName.of(key)))
      if (list.length >= 2 && list.every(Number.isFinite))
        dict.set(PDFName.of(key), out.context.obj(place(list)))
    }
    const ink = lookup(src, annot.get(PDFName.of('InkList')))
    if (ink instanceof PDFArray) {
      dict.set(
        PDFName.of('InkList'),
        out.context.obj(
          ink
            .asArray()
            .map((stroke) => numbersOf(src, stroke))
            .filter((stroke) => stroke.every(Number.isFinite))
            .map(place),
        ),
      )
    }
    if (subtype === 'Text') dict.set(PDFName.of('Open'), out.context.obj(false))
    const look =
      box.width > 0 &&
      placedLook(
        out,
        src,
        srcPage,
        annot,
        dictOf(src, annot.get(PDFName.of('AP')))?.get(PDFName.of('N')),
        placement,
        box,
      )
    if (look) dict.set(PDFName.of('AP'), out.context.obj({ N: look }))
    const ref = out.context.register(dict)
    made.set(annot, ref)
    if (to) replies.push([dict, to])
    outPage.node.addAnnot(ref)
  }
  // Each reply answers the copy of its comment.
  for (const [dict, to] of replies) {
    const ref = made.get(to)
    if (ref) dict.set(PDFName.of('IRT'), ref)
  }
}
