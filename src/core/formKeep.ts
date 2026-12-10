import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFPage,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFDocument,
  type PDFObject,
} from '@cantoo/pdf-lib'
import { copierFor, placedAppearance } from './pdfSanitize'

/**
 * Keeping a PDF's form fillable (#216, ADR 0050). The export draws each
 * source page into a new one (`sanitizedPage`, `embedSanitized`), which
 * normally flattens every field's appearance into the page. With the form
 * kept, the fields' widgets are left off that drawing and rebuilt on the new
 * page instead: placed where the page now is, with the field's name, value
 * and options, so any PDF reader can still type into them.
 *
 * Only what a form needs is copied: no actions or scripts (/A, /AA), no
 * calculation order, no XFA. Push buttons and signature fields are still
 * flattened, as before.
 */

/** A matrix [a b c d e f], as PDF writes them (row vectors: p' = p · M). */
export type Matrix = readonly [number, number, number, number, number, number]

/** `m` then `n`. */
export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
]

export const applyMatrix = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
]

/**
 * Where pdf-lib's `drawPage` puts a point of the embedded box: moved to the
 * box's corner, scaled, turned anticlockwise by `rotate` degrees, then moved
 * to (x, y) (see `drawPage` in pdf-lib's operations).
 */
export const drawnMatrix = (
  box: { left: number; bottom: number; right: number; top: number },
  at: { x: number; y: number; width: number; height: number; rotate: number },
): Matrix => {
  const r = (at.rotate * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const sx = at.width / (box.right - box.left)
  const sy = at.height / (box.top - box.bottom)
  return multiply(multiply([1, 0, 0, 1, -box.left, -box.bottom], [sx, 0, 0, sy, 0, 0]), [
    cos,
    sin,
    -sin,
    cos,
    at.x,
    at.y,
  ])
}

/** The quarter turn (0, 90, 180, 270) a matrix turns by, or null for any other angle or a skew. */
export const quarterTurn = (m: Matrix): number | null => {
  const sx = Math.hypot(m[0], m[1])
  const sy = Math.hypot(m[2], m[3])
  if (!(sx > 0 && sy > 0)) return null
  const angle = (Math.atan2(m[1], m[0]) * 180) / Math.PI
  const turn = (((Math.round(angle / 90) * 90) % 360) + 360) % 360
  if (Math.abs(angle - Math.round(angle / 90) * 90) > 0.01) return null
  // Perpendicular axes, not mirrored.
  if (Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-6 * sx * sy) return null
  if (m[0] * m[3] - m[1] * m[2] <= 0) return null
  return turn
}

const lookup = (doc: PDFDocument, value: PDFObject | undefined) =>
  value === undefined ? undefined : doc.context.lookup(value)

const dictOf = (doc: PDFDocument, value: PDFObject | undefined) => {
  const v = lookup(doc, value)
  return v instanceof PDFDict && !(v instanceof PDFStream) ? v : undefined
}

const textOf = (value: PDFObject | undefined) =>
  value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : undefined

const numbersOf = (doc: PDFDocument, value: PDFObject | undefined) => {
  const v = lookup(doc, value)
  return v instanceof PDFArray
    ? v.asArray().map((n) => {
        const resolved = lookup(doc, n)
        return resolved instanceof PDFNumber ? resolved.asNumber() : NaN
      })
    : []
}

/** Keys a field inherits from its parents (PDF 32000-1, 12.7.3.1), plus the ones copied when found up the chain. */
const FIELD_KEYS = ['FT', 'Ff', 'V', 'DV', 'Opt', 'MaxLen', 'TU', 'Q', 'DA', 'TI'] as const

const PUSH_BUTTON = 1 << 16
const HIDDEN = 1 << 1
const NO_VIEW = 1 << 5

export interface KeptWidget {
  annot: PDFDict
  /** The field's full name, its parents' names joined by dots. */
  name: string
  /** What the field says about itself, from the widget up through its parents. */
  field: Map<string, PDFObject>
}

/**
 * The widget a page annotation is, if it belongs to a field the export can
 * keep fillable: text, check box, radio button or choice, shown, with a
 * name. Anything else is drawn on the page as before.
 */
export const keptWidget = (doc: PDFDocument, annot: PDFDict): KeptWidget | null => {
  if (annot.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() !== 'Widget') return null
  const flags = lookup(doc, annot.get(PDFName.of('F')))
  const f = flags instanceof PDFNumber ? flags.asNumber() : 0
  if (f & (HIDDEN | NO_VIEW)) return null
  // A widget in a layer could be hidden by it: drawn, never kept.
  if (annot.has(PDFName.of('OC'))) return null
  const field = new Map<string, PDFObject>()
  const names: string[] = []
  const seen = new Set<PDFDict>()
  let node: PDFDict | undefined = annot
  while (node && !seen.has(node)) {
    seen.add(node)
    for (const key of FIELD_KEYS) {
      const value = node.get(PDFName.of(key))
      if (value !== undefined && !field.has(key)) field.set(key, value)
    }
    const t = textOf(lookup(doc, node.get(PDFName.of('T'))))
    if (t !== undefined) names.unshift(t)
    node = dictOf(doc, node.get(PDFName.of('Parent')))
  }
  const type = lookup(doc, field.get('FT'))
  const ft = type instanceof PDFName ? type.decodeText() : undefined
  const ffValue = lookup(doc, field.get('Ff'))
  const ff = ffValue instanceof PDFNumber ? ffValue.asNumber() : 0
  if (ft !== 'Tx' && ft !== 'Ch' && ft !== 'Btn') return null
  if (ft === 'Btn' && ff & PUSH_BUTTON) return null
  // A period can't be part of a name (it joins them), so drop any inside one.
  const clean = names.map((n) => n.replace(/\./g, ' ').trim()).filter(Boolean)
  if (clean.length === 0) return null
  return { annot, name: clean.join('.'), field }
}

/** Per output document, the fields built so far and the source each name came from. */
interface Form {
  fields: Map<string, { src: PDFDocument; ref: PDFRef; dict: PDFDict }>
  /** Non-terminal fields by their dotted name. */
  groups: Map<string, { dict: PDFDict; ref: PDFRef }>
  roots: PDFArray
  dr: PDFDict
  acroForm: PDFDict
}
const forms = new WeakMap<PDFDocument, Form>()

const formOf = (out: PDFDocument): Form => {
  let form = forms.get(out)
  if (!form) {
    const roots = out.context.obj([])
    const dr = out.context.obj({})
    const acroForm = out.context.obj({ Fields: roots, DR: dr })
    out.catalog.set(PDFName.of('AcroForm'), out.context.register(acroForm))
    form = { fields: new Map(), groups: new Map(), roots, dr, acroForm }
    forms.set(out, form)
  }
  return form
}

/** The form's default resources and text style, copied from the source once each. */
const mergeDefaults = (out: PDFDocument, src: PDFDocument, form: Form) => {
  const acro = dictOf(src, src.catalog.get(PDFName.of('AcroForm')))
  if (!acro) return
  const copier = copierFor(src, out)
  const dr = dictOf(src, acro.get(PDFName.of('DR')))
  for (const [kind, entries] of dr?.entries() ?? []) {
    const from = dictOf(src, entries)
    if (!from) continue
    let to = form.dr.lookupMaybe(kind, PDFDict)
    if (!to) {
      to = out.context.obj({})
      form.dr.set(kind, to)
    }
    // The first font of a name wins: a field's own appearance doesn't need
    // these, only a reader redrawing it as you type.
    for (const [name, value] of from.entries()) {
      if (!to.has(name)) to.set(name, copier.copy(value))
    }
  }
  if (!form.acroForm.has(PDFName.of('DA'))) {
    const da = lookup(src, acro.get(PDFName.of('DA')))
    if (da instanceof PDFString || da instanceof PDFHexString) {
      form.acroForm.set(PDFName.of('DA'), PDFString.of(da.decodeText()))
    }
  }
}

/** A text style with its font size scaled; size 0 (fit the box) stays 0. */
export const scaledDA = (da: string, scale: number) =>
  da.replace(/(\/[^\s/]+\s+)(\d*\.?\d+)(\s+Tf)/, (_, font: string, size: string, tf: string) => {
    const n = Number(size)
    return `${font}${n === 0 ? '0' : String(Math.round(n * scale * 100) / 100)}${tf}`
  })

/**
 * The field a kept widget joins in `out`: one per full name and source, so
 * the same page shown twice shares its answers, while two different forms
 * that use the same name stay apart (the second gets " 2" on its name).
 */
const fieldFor = (out: PDFDocument, src: PDFDocument, form: Form, kept: KeptWidget) => {
  let name = kept.name
  for (let n = 2; ; n++) {
    const found = form.fields.get(name)
    if (!found || found.src === src) break
    name = `${kept.name} ${String(n)}`
  }
  const found = form.fields.get(name)
  if (found) return found
  const copier = copierFor(src, out)
  const parts = name.split('.')
  let parent: { dict: PDFDict; ref: PDFRef } | undefined
  for (let i = 0; i < parts.length - 1; i++) {
    const path = parts.slice(0, i + 1).join('.')
    let group = form.groups.get(path)
    if (!group) {
      const dict = out.context.obj({ T: PDFString.of(parts[i] ?? ''), Kids: [] })
      group = { dict, ref: out.context.register(dict) }
      if (parent) {
        dict.set(PDFName.of('Parent'), parent.ref)
        parent.dict.lookup(PDFName.of('Kids'), PDFArray).push(group.ref)
      } else {
        form.roots.push(group.ref)
      }
      form.groups.set(path, group)
    }
    parent = group
  }
  const dict = out.context.obj({ T: PDFString.of(parts[parts.length - 1] ?? ''), Kids: [] })
  for (const key of FIELD_KEYS) {
    if (key === 'DA') continue
    const value = kept.field.get(key)
    if (value !== undefined) dict.set(PDFName.of(key), copier.copy(value))
  }
  const ref = out.context.register(dict)
  if (parent) {
    dict.set(PDFName.of('Parent'), parent.ref)
    parent.dict.lookup(PDFName.of('Kids'), PDFArray).push(ref)
  } else {
    form.roots.push(ref)
  }
  const made = { src, ref, dict }
  form.fields.set(name, made)
  return made
}

const fmt = (n: number) => String(Math.round(n * 1e6) / 1e6)

/**
 * Rebuilds the kept widgets of `srcPage` on `outPage`, drawn where
 * `placement` (source page space → output page space, a right angle turn at
 * most) puts them. Widgets that would land mostly outside `clip` (the
 * picture's printable area, in output page space) are left out, as their
 * drawing would have been clipped away. Returns how many were kept.
 */
export const keepFields = (
  out: PDFDocument,
  src: PDFDocument,
  srcPage: PDFPage,
  outPage: PDFPage,
  placement: Matrix,
  clip: { x: number; y: number; width: number; height: number },
): number => {
  const turn = quarterTurn(placement)
  if (turn === null) return 0
  const annots = lookup(src, srcPage.node.get(PDFName.of('Annots')))
  if (!(annots instanceof PDFArray)) return 0
  const scale = Math.sqrt(Math.abs(placement[0] * placement[3] - placement[1] * placement[2]))
  const copier = copierFor(src, out)
  let kept = 0
  for (const entry of annots.asArray()) {
    const annot = dictOf(src, entry)
    const widget = annot && keptWidget(src, annot)
    if (!annot || !widget) continue
    try {
      const rect = numbersOf(src, annot.get(PDFName.of('Rect')))
      if (rect.length !== 4 || rect.some((n) => !Number.isFinite(n))) continue
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = rect
      const corners = [
        applyMatrix(placement, x0, y0),
        applyMatrix(placement, x1, y0),
        applyMatrix(placement, x1, y1),
        applyMatrix(placement, x0, y1),
      ]
      const xs = corners.map(([x]) => x)
      const ys = corners.map(([, y]) => y)
      const left = Math.min(...xs)
      const bottom = Math.min(...ys)
      const width = Math.max(...xs) - left
      const height = Math.max(...ys) - bottom
      if (!(width > 0 && height > 0)) continue
      const overlapX = Math.min(left + width, clip.x + clip.width) - Math.max(left, clip.x)
      const overlapY = Math.min(bottom + height, clip.y + clip.height) - Math.max(bottom, clip.y)
      if (Math.max(0, overlapX) * Math.max(0, overlapY) < (width * height) / 2) continue

      // Each appearance, wrapped in one that draws it turned and scaled into
      // the new rectangle (a reader maps the wrapper's box straight onto it).
      const toRect = multiply(placement, [1, 0, 0, 1, -left, -bottom])
      const wrap = (ref: PDFObject | undefined) => {
        if (!(ref instanceof PDFRef)) return undefined
        const placed = placedAppearance(src, srcPage.node, annot, ref)
        if (!placed) return undefined
        const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = placed.matrix
        const m = multiply([a, b, c, d, e, f], toRect)
        const content = `q ${m.map(fmt).join(' ')} cm /Look Do Q`
        const look = out.context.flateStream(content, {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, width, height],
          Resources: { XObject: { Look: copier.copy(placed.ref) } },
        })
        return out.context.register(look)
      }
      const ap = dictOf(src, annot.get(PDFName.of('AP')))
      const normal = ap?.get(PDFName.of('N'))
      const states = dictOf(src, normal)
      const appearance = out.context.obj({})
      if (states) {
        const wrapped = out.context.obj({})
        for (const [state, ref] of states.entries()) {
          const w = wrap(ref)
          if (w) wrapped.set(state, w)
        }
        appearance.set(PDFName.of('N'), wrapped)
      } else {
        const w = wrap(normal)
        if (w) appearance.set(PDFName.of('N'), w)
      }

      const form = formOf(out)
      mergeDefaults(out, src, form)
      const field = fieldFor(out, src, form, widget)
      const mk = dictOf(src, annot.get(PDFName.of('MK')))
      const mkCopy = mk ? copier.copy(mk) : out.context.obj({})
      const ownTurn = lookup(src, mk?.get(PDFName.of('R')))
      const r = ((ownTurn instanceof PDFNumber ? ownTurn.asNumber() : 0) + turn) % 360
      if (r) mkCopy.set(PDFName.of('R'), PDFNumber.of(r))
      else mkCopy.delete(PDFName.of('R'))
      const da = lookup(src, widget.field.get('DA'))
      const as = lookup(src, annot.get(PDFName.of('AS')))
      const dict = out.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        Rect: [left, bottom, left + width, bottom + height],
        F: 4,
        P: outPage.ref,
        Parent: field.ref,
        MK: mkCopy,
        AP: appearance,
      })
      if (as instanceof PDFName) dict.set(PDFName.of('AS'), as)
      // Readers (pdf.js among them) take a field's description from its widget too.
      const tu = lookup(src, widget.field.get('TU'))
      if (tu instanceof PDFString || tu instanceof PDFHexString) {
        dict.set(PDFName.of('TU'), PDFString.of(tu.decodeText()))
      }
      if (da instanceof PDFString || da instanceof PDFHexString) {
        dict.set(PDFName.of('DA'), PDFString.of(scaledDA(da.decodeText(), scale)))
      }
      const ref = out.context.register(dict)
      field.dict.lookup(PDFName.of('Kids'), PDFArray).push(ref)
      outPage.node.addAnnot(ref)
      kept++
    } catch {
      // A damaged widget is left out, like a damaged annotation is drawn as nothing.
    }
  }
  return kept
}
