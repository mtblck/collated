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
import { copierFor, placedAppearance, scrubObject } from './pdfSanitize'
import { PRINT_FLAG, pdfNumber } from './pdfValues'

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

export const lookup = (doc: PDFDocument, value: PDFObject | undefined) =>
  value === undefined ? undefined : doc.context.lookup(value)

export const dictOf = (doc: PDFDocument, value: PDFObject | undefined) => {
  const v = lookup(doc, value)
  return v instanceof PDFDict && !(v instanceof PDFStream) ? v : undefined
}

const textOf = (value: PDFObject | undefined) =>
  value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : undefined

export const numbersOf = (doc: PDFDocument, value: PDFObject | undefined) => {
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

/** A rectangle in page space: x, y the lower left corner. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** The widget's rectangle, through `placement`, as an upright box; null if malformed. */
export const placedRect = (src: PDFDocument, annot: PDFDict, placement: Matrix): Box | null => {
  const rect = numbersOf(src, annot.get(PDFName.of('Rect')))
  if (rect.length !== 4 || rect.some((n) => !Number.isFinite(n))) return null
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = rect
  const corners = [
    applyMatrix(placement, x0, y0),
    applyMatrix(placement, x1, y0),
    applyMatrix(placement, x1, y1),
    applyMatrix(placement, x0, y1),
  ]
  const xs = corners.map(([x]) => x)
  const ys = corners.map(([, y]) => y)
  const box = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  }
  return box.width > 0 && box.height > 0 && Object.values(box).every(Number.isFinite) ? box : null
}

/** Each normal appearance of the widget (one, or one per state), by state name. */
const appearances = (src: PDFDocument, annot: PDFDict) => {
  const ap = dictOf(src, annot.get(PDFName.of('AP')))
  const normal = ap?.get(PDFName.of('N'))
  const states = dictOf(src, normal)
  if (states) return { states: [...states.entries()].map(([state, ref]) => ({ state, ref })) }
  return { single: normal }
}

/**
 * Which of a source page's widgets can be kept fillable where `placement`
 * puts the page: a keepable field (`keptWidget`), a sound rectangle at least
 * half inside `clip` (the part of the output page the source page shows in),
 * an appearance that can be placed, and nothing of ours drawn over it
 * (`covered`: a reader draws fields above the page, so they would hide it).
 * Everything else is drawn on the page as before. An empty set if the
 * placement is not a right-angle turn.
 */
export const keepableWidgets = (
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
  for (const entry of annots.asArray()) {
    try {
      const annot = dictOf(src, entry)
      if (!annot || !keptWidget(src, annot)) continue
      const box = placedRect(src, annot, placement)
      if (!box || overlap(box, clip) < (box.width * box.height) / 2) continue
      if (covered.some((c) => overlap(box, c) > 0)) continue
      const look = appearances(src, annot)
      const refs = look.states ? look.states.map((s) => s.ref) : [look.single]
      if (refs.length === 0) continue
      const placeable = refs.every(
        (ref) => ref instanceof PDFRef && placedAppearance(src, srcPage.node, annot, ref) !== null,
      )
      if (placeable) kept.add(annot)
    } catch {
      // A damaged widget is drawn as it is, or as nothing, like before.
    }
  }
  return kept
}

/** Per output document, the fields built so far. */
interface Form {
  /** Terminal fields by full name, with the source they came from. */
  fields: Map<string, { src: unknown; ref: PDFRef; dict: PDFDict }>
  /** Non-terminal fields by their dotted name. */
  groups: Map<string, { dict: PDFDict; ref: PDFRef }>
  roots: PDFArray
  dr: PDFDict
  acroForm: PDFDict
  /** Sources whose default resources are in `dr` already. */
  merged: Set<PDFDocument>
}
const forms = new WeakMap<PDFDocument, Form>()

const formOf = (out: PDFDocument): Form => {
  let form = forms.get(out)
  if (!form) {
    const roots = out.context.obj([])
    const dr = out.context.obj({})
    const acroForm = out.context.obj({ Fields: roots, DR: dr })
    out.catalog.set(PDFName.of('AcroForm'), out.context.register(acroForm))
    form = { fields: new Map(), groups: new Map(), roots, dr, acroForm, merged: new Set() }
    forms.set(out, form)
  }
  return form
}

/** The source form's own default text style, if it has one. */
const formDA = (src: PDFDocument) => {
  const acro = dictOf(src, src.catalog.get(PDFName.of('AcroForm')))
  const da = lookup(src, acro?.get(PDFName.of('DA')))
  return da instanceof PDFString || da instanceof PDFHexString ? da.decodeText() : undefined
}

/** The form's default resources (its fonts), copied from each source once, scrubbed. */
const mergeDefaults = (out: PDFDocument, src: PDFDocument, form: Form) => {
  if (form.merged.has(src)) return
  form.merged.add(src)
  const acro = dictOf(src, src.catalog.get(PDFName.of('AcroForm')))
  const dr = acro?.get(PDFName.of('DR'))
  scrubObject(src, dr)
  const copier = copierFor(src, out)
  for (const [kind, entries] of dictOf(src, dr)?.entries() ?? []) {
    const from = dictOf(src, entries)
    if (!from) continue
    let to = form.dr.lookupMaybe(kind, PDFDict)
    if (!to) {
      to = out.context.obj({})
      form.dr.set(kind, to)
    }
    // The first font of a name wins: a field's own appearance doesn't need
    // these, only a reader redrawing it as you type, and each widget carries
    // its own text style.
    for (const [name, value] of from.entries()) {
      if (!to.has(name)) to.set(name, copier.copy(value))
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
 * The name a field from `src` takes in `form`: its own, unless that would
 * clash with another source's field (or put a field where a group is, or
 * under a field), in which case its first part gets " 2", " 3"… So the same
 * page shown twice shares its answers, while two forms using one name stay
 * apart.
 */
export const freeName = (
  name: string,
  src: unknown,
  fields: ReadonlyMap<string, { src: unknown }>,
  groups: ReadonlyMap<string, unknown>,
) => {
  const fits = (candidate: string) => {
    const parts = candidate.split('.')
    for (let i = 1; i < parts.length; i++) {
      if (fields.has(parts.slice(0, i).join('.'))) return false
    }
    if (groups.has(candidate)) return false
    const found = fields.get(candidate)
    return !found || found.src === src
  }
  const [first = '', ...rest] = name.split('.')
  for (let n = 1; ; n++) {
    const candidate = [n === 1 ? first : `${first} ${String(n)}`, ...rest].join('.')
    if (fits(candidate)) return candidate
  }
}

/** A group (dotted name's parent) for each part before the last, made as needed. */
const parentFor = (out: PDFDocument, form: Form, parts: readonly string[]) => {
  let parent: { dict: PDFDict; ref: PDFRef } | undefined
  for (let i = 0; i < parts.length - 1; i++) {
    const path = parts.slice(0, i + 1).join('.')
    let group = form.groups.get(path)
    if (!group) {
      const dict = out.context.obj({ T: PDFHexString.fromText(parts[i] ?? ''), Kids: [] })
      group = { dict, ref: out.context.register(dict) }
      attachTo(form, parent, dict, group.ref)
      form.groups.set(path, group)
    }
    parent = group
  }
  return parent
}

const attachTo = (
  form: Form,
  parent: { dict: PDFDict; ref: PDFRef } | undefined,
  dict: PDFDict,
  ref: PDFRef,
) => {
  if (parent) {
    dict.set(PDFName.of('Parent'), parent.ref)
    parent.dict.lookup(PDFName.of('Kids'), PDFArray).push(ref)
  } else {
    form.roots.push(ref)
  }
}

const fieldFor = (out: PDFDocument, src: PDFDocument, form: Form, kept: KeptWidget) => {
  const name = freeName(kept.name, src, form.fields, form.groups)
  const found = form.fields.get(name)
  if (found) return found
  const copier = copierFor(src, out)
  const parts = name.split('.')
  const parent = parentFor(out, form, parts)
  const dict = out.context.obj({
    T: PDFHexString.fromText(parts[parts.length - 1] ?? ''),
    Kids: [],
  })
  for (const key of FIELD_KEYS) {
    if (key === 'DA') continue
    const value = kept.field.get(key)
    if (value !== undefined) dict.set(PDFName.of(key), copier.copy(value))
  }
  const ref = out.context.register(dict)
  attachTo(form, parent, dict, ref)
  const made = { src, ref, dict }
  form.fields.set(name, made)
  return made
}

const fmt = (n: number) => pdfNumber(n, 6)

/**
 * An annotation's appearance `ref`, wrapped in one that draws it turned and
 * scaled into `box` (its rectangle placed on the output page; a reader maps
 * the wrapper's box straight onto it), pruned to what it draws, its pictures'
 * metadata removed, as on any copied page. Undefined if it can't be placed.
 */
export const placedLook = (
  out: PDFDocument,
  src: PDFDocument,
  srcPage: PDFPage,
  annot: PDFDict,
  ref: PDFObject | undefined,
  placement: Matrix,
  box: Box,
): PDFRef | undefined => {
  if (!(ref instanceof PDFRef)) return undefined
  const placed = placedAppearance(src, srcPage.node, annot, ref)
  if (!placed) return undefined
  scrubObject(src, placed.ref)
  const toRect = multiply(placement, [1, 0, 0, 1, -box.x, -box.y])
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = placed.matrix
  const m = multiply([a, b, c, d, e, f], toRect)
  const look = out.context.flateStream(`q ${m.map(fmt).join(' ')} cm /Look Do Q`, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [0, 0, box.width, box.height],
    Resources: { XObject: { Look: copierFor(src, out).copy(placed.ref) } },
  })
  return out.context.register(look)
}

/**
 * Rebuilds `kept` (from `keepableWidgets`, for the same placement) on
 * `outPage`, where `placement` (source page space → output page space)
 * puts them. The source page's drawing left them out (`sanitizedPage`'s
 * `skip`), so every one is rebuilt.
 */
export const keepFields = (
  out: PDFDocument,
  src: PDFDocument,
  srcPage: PDFPage,
  outPage: PDFPage,
  placement: Matrix,
  kept: ReadonlySet<PDFDict>,
) => {
  const turn = quarterTurn(placement) ?? 0
  const scale = Math.sqrt(Math.abs(placement[0] * placement[3] - placement[1] * placement[2]))
  const copier = copierFor(src, out)
  // Kept comments (#218) share the set: only widgets make a form.
  const widgets = [...kept].filter((annot) => keptWidget(src, annot))
  const form = widgets.length ? formOf(out) : undefined
  if (form) mergeDefaults(out, src, form)
  const defaultDA = formDA(src)
  for (const annot of widgets) {
    const widget = keptWidget(src, annot)
    const box = placedRect(src, annot, placement)
    if (!form || !widget || !box) continue
    const wrap = (ref: PDFObject | undefined) =>
      placedLook(out, src, srcPage, annot, ref, placement, box)
    const look = appearances(src, annot)
    const appearance = out.context.obj({})
    if (look.states) {
      const wrapped = out.context.obj({})
      for (const { state, ref } of look.states) {
        const w = wrap(ref)
        if (w) wrapped.set(state, w)
      }
      appearance.set(PDFName.of('N'), wrapped)
    } else {
      const w = wrap(look.single)
      if (w) appearance.set(PDFName.of('N'), w)
    }

    const field = fieldFor(out, src, form, widget)
    // Only what draws a check mark or a field's border and fill; never an icon.
    const mk = dictOf(src, annot.get(PDFName.of('MK')))
    const mkCopy = out.context.obj({})
    for (const key of ['BC', 'BG', 'CA']) {
      const value = mk?.get(PDFName.of(key))
      if (value !== undefined) mkCopy.set(PDFName.of(key), copier.copy(value))
    }
    const ownTurn = lookup(src, mk?.get(PDFName.of('R')))
    const r = ((ownTurn instanceof PDFNumber ? ownTurn.asNumber() : 0) + turn) % 360
    if (r) mkCopy.set(PDFName.of('R'), PDFNumber.of(r))
    const dict = out.context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      Rect: [box.x, box.y, box.x + box.width, box.y + box.height],
      F: PRINT_FLAG,
      P: outPage.ref,
      Parent: field.ref,
      MK: mkCopy,
      AP: appearance,
    })
    for (const key of ['BS', 'Border']) {
      const value = annot.get(PDFName.of(key))
      if (value !== undefined) dict.set(PDFName.of(key), copier.copy(value))
    }
    const as = lookup(src, annot.get(PDFName.of('AS')))
    if (as instanceof PDFName) dict.set(PDFName.of('AS'), as)
    // The text size goes with the page's scale, so a reader redrawing the
    // field as you type matches it; the form's own style if the field has none.
    const da = lookup(src, widget.field.get('DA'))
    const style =
      da instanceof PDFString || da instanceof PDFHexString ? da.decodeText() : defaultDA
    if (style) dict.set(PDFName.of('DA'), PDFString.of(scaledDA(style, scale)))
    // Readers (pdf.js among them) take a field's description from its widget too.
    const tu = lookup(src, widget.field.get('TU'))
    if (tu instanceof PDFString || tu instanceof PDFHexString) {
      dict.set(PDFName.of('TU'), PDFHexString.fromText(tu.decodeText()))
    }
    const ref = out.context.register(dict)
    field.dict.lookup(PDFName.of('Kids'), PDFArray).push(ref)
    outPage.node.addAnnot(ref)
  }
}

/** A field drawn on a page in Collated (#219), ready to write: its kind, what it asks, and where. */
export interface NewField {
  field: 'text' | 'check' | 'choice' | 'signature'
  /** What it asks: its name and description. Empty: named by its kind. */
  label: string
  /** Its name when it asks nothing ("Text box 1"). */
  fallback: string
  multiline: boolean
  options: readonly string[]
  /** In page space, lower left corner. */
  rect: Box
}

const MULTILINE = 1 << 12
const COMBO = 1 << 17
/** ZapfDingbats' check mark, and its width in thousandths of the font size. */
const CHECK_GLYPH = '4'
const CHECK_WIDTH = 0.846

/** The fonts new fields type and tick in, in the form's default resources. */
const standardFonts = (out: PDFDocument, form: Form) => {
  let fonts = form.dr.lookupMaybe(PDFName.of('Font'), PDFDict)
  if (!fonts) {
    fonts = out.context.obj({})
    form.dr.set(PDFName.of('Font'), fonts)
  }
  if (!fonts.has(PDFName.of('Helv'))) {
    fonts.set(
      PDFName.of('Helv'),
      out.context.register(
        out.context.obj({
          Type: 'Font',
          Subtype: 'Type1',
          BaseFont: 'Helvetica',
          Encoding: 'WinAnsiEncoding',
        }),
      ),
    )
  }
  if (!fonts.has(PDFName.of('ZaDb'))) {
    fonts.set(
      PDFName.of('ZaDb'),
      out.context.register(
        out.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'ZapfDingbats' }),
      ),
    )
  }
  return fonts
}

/** The box's grey border as content: what an empty field looks like. */
export const fieldBorder = (width: number, height: number, grey: number, stroke: number) =>
  `q ${fmt(grey)} G ${fmt(stroke)} w ${fmt(stroke / 2)} ${fmt(stroke / 2)} ${fmt(
    Math.max(0, width - stroke),
  )} ${fmt(Math.max(0, height - stroke))} re S Q`

/**
 * Adds a new, empty form field to `outPage` (#219, ADR 0051): a text box,
 * tick box, list or signature box any PDF reader can fill in, drawn as a
 * grey box (`grey`, `stroke`) until it is. Its name is its label (made
 * unique in the document, " 2" on a repeat), and its label is also its
 * description, which readers show and read out.
 */
export const addNewField = (
  out: PDFDocument,
  outPage: PDFPage,
  spec: NewField,
  key: unknown,
  look: { grey: number; stroke: number },
) => {
  const form = formOf(out)
  const fonts = standardFonts(out, form)
  const { width, height } = spec.rect
  const named = spec.label.replace(/\./g, ' ').replace(/\s+/g, ' ').trim() || spec.fallback
  const name = freeName(named, key, form.fields, form.groups)
  const border = fieldBorder(width, height, look.grey, look.stroke)
  const stream = (content: string, resources?: PDFDict) =>
    out.context.register(
      out.context.flateStream(content, {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, width, height],
        ...(resources ? { Resources: resources } : {}),
      }),
    )
  const dict = out.context.obj({
    T: PDFHexString.fromText(name),
    Type: 'Annot',
    Subtype: 'Widget',
    Rect: [spec.rect.x, spec.rect.y, spec.rect.x + width, spec.rect.y + height],
    F: PRINT_FLAG,
    P: outPage.ref,
    MK: { BC: [look.grey] },
    BS: { W: look.stroke, S: 'S' },
  })
  if (spec.label) dict.set(PDFName.of('TU'), PDFHexString.fromText(spec.label))
  const empty = stream(border)
  if (spec.field === 'check') {
    const size = height * 0.8
    const x = (width - size * CHECK_WIDTH) / 2
    const y = (height - size * 0.7) / 2
    const ticked = stream(
      `${border} q BT 0 g /ZaDb ${fmt(size)} Tf ${fmt(x)} ${fmt(y)} Td (${CHECK_GLYPH}) Tj ET Q`,
      out.context.obj({ Font: { ZaDb: fonts.get(PDFName.of('ZaDb')) ?? null } }),
    )
    dict.set(PDFName.of('FT'), PDFName.of('Btn'))
    dict.set(PDFName.of('V'), PDFName.of('Off'))
    dict.set(PDFName.of('AS'), PDFName.of('Off'))
    dict.set(PDFName.of('DA'), PDFString.of('/ZaDb 0 Tf 0 g'))
    dict.set(PDFName.of('MK'), out.context.obj({ BC: [look.grey], CA: PDFString.of(CHECK_GLYPH) }))
    dict.set(PDFName.of('AP'), out.context.obj({ N: { Yes: ticked, Off: empty } }))
  } else {
    dict.set(PDFName.of('AP'), out.context.obj({ N: empty }))
    if (spec.field === 'signature') {
      dict.set(PDFName.of('FT'), PDFName.of('Sig'))
    } else {
      dict.set(PDFName.of('FT'), PDFName.of(spec.field === 'choice' ? 'Ch' : 'Tx'))
      dict.set(PDFName.of('DA'), PDFString.of('/Helv 0 Tf 0 g'))
      if (spec.field === 'choice') {
        dict.set(PDFName.of('Ff'), PDFNumber.of(COMBO))
        dict.set(
          PDFName.of('Opt'),
          out.context.obj(spec.options.map((o) => PDFHexString.fromText(o))),
        )
      } else if (spec.multiline) {
        dict.set(PDFName.of('Ff'), PDFNumber.of(MULTILINE))
      }
    }
  }
  const ref = out.context.register(dict)
  form.roots.push(ref)
  form.fields.set(name, { src: key, ref, dict })
  outPage.node.addAnnot(ref)
  return name
}
