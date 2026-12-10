// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { buildPdf, type BuildInput } from '../core/pdf'
import { freeName, scaledDA } from '../core/formKeep'
import { newField } from '../core/marks'
import type { Page, Settings } from '../core/model'
import { asset, page, settings } from '../../tests/helpers'
import { fieldsOf, filledBytes } from './pdfForm'

const FORM = new Uint8Array(
  readFileSync(join(import.meta.dirname, '../../tests/fixtures/form.pdf')),
)

const open = async (bytes: Uint8Array) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return getDocument({ data: bytes.slice(), verbosity: 0 }).promise
}

const filled = async () => {
  const pdf = await open(FORM)
  return filledBytes(pdf, await fieldsOf(pdf), {
    'applicant.full_name': 'Ana Garcia',
    pets: true,
    bedrooms: '2',
    move_in: ['April'],
    notes: 'Two cats',
  })
}

const build = (bytes: Uint8Array, patch: Partial<Settings>, pages?: Page[]) => {
  const input: BuildInput = {
    settings: settings(patch),
    pages: pages ?? [page('p1', 'a1'), page('p2', 'a2')],
    assets: {
      a1: asset('a1', { format: 'pdf', bytesId: 'f', pdfPage: 0, width: 612, height: 792 }),
      a2: asset('a2', { format: 'pdf', bytesId: 'f', pdfPage: 1, width: 612, height: 792 }),
    },
  }
  return buildPdf(input, { getBytes: () => bytes })
}

/** Each page as greys, 20 px to the inch, as poppler draws it with its fields. */
const raster = (pdf: Uint8Array) => {
  const dir = mkdtempSync(join(tmpdir(), 'collated-keep-'))
  try {
    writeFileSync(join(dir, 'in.pdf'), pdf)
    execFileSync('pdftoppm', ['-gray', '-r', '20', join(dir, 'in.pdf'), join(dir, 'p')])
    return execFileSync('sh', ['-c', `cat ${join(dir, 'p')}-*.pgm`])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Share of pixels that differ by more than a quarter of the range. */
const difference = (a: Buffer, b: Buffer) => {
  expect(a.length).toBe(b.length)
  let off = 0
  for (let i = 0; i < a.length; i++) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > 64) off++
  return off / a.length
}

const widgets = async (pdf: Uint8Array) => {
  const doc = await PDFDocument.load(pdf)
  return doc.getPages().flatMap((p) => {
    const annots = p.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
    return (annots?.asArray() ?? []).map((ref) => doc.context.lookup(ref, PDFDict))
  })
}

describe('keeping a PDF’s form fillable (#216)', () => {
  it('draws on only the kept field a new field (#219) covers, beside page numbers', async () => {
    // Over applicant.full_name (x 199.5–500.5, y 661.5–686.5 from the foot).
    const over = {
      ...newField('n', 'signature', { width: 612 }, { x: 350 / 612, y: (792 - 674) / 792 }),
      label: 'Sign here',
    }
    const kept = await build(
      FORM,
      {
        size: 'image',
        keepForm: true,
        pageNumbers: { show: true, position: 'bottom-center', start: 1 },
      },
      [page('p1', 'a1', { marks: [over] }), page('p2', 'a2')],
    )
    const names = (await PDFDocument.load(kept))
      .getForm()
      .getFields()
      .map((f) => f.getName())
    expect(names).toContain('Sign here')
    expect(names).toContain('applicant.email')
    expect(names).toContain('notes')
    expect(names).not.toContain('applicant.full_name')
  })

  it('keeps every field with its answer, where the page was', async () => {
    const bytes = await filled()
    const kept = await build(bytes, { size: 'image', keepForm: true })
    const form = (await PDFDocument.load(kept)).getForm()
    expect(form.getTextField('applicant.full_name').getText()).toBe('Ana Garcia')
    expect(form.getTextField('applicant.email').getText()).toBe('ana@example.com')
    expect(form.getCheckBox('pets').isChecked()).toBe(true)
    expect(form.getRadioGroup('bedrooms').getSelected()).toBe('2')
    expect(form.getDropdown('move_in').getSelected()).toEqual(['April'])
    expect(form.getTextField('notes').getText()).toBe('Two cats')
    expect(form.getTextField('reference').isReadOnly()).toBe(true)
    // A PDF reader finds them as Collated would: the same fields, labels and answers.
    const read = await fieldsOf(await open(kept))
    const original = await fieldsOf(await open(bytes))
    expect(read.map((f) => [f.name, f.label, f.value, f.pages])).toEqual(
      original.map((f) => [f.name, f.label, f.value, f.pages]),
    )
    // Drawn once, where the flattened export draws them.
    const flat = await build(bytes, { size: 'image' })
    expect(difference(raster(kept), raster(flat))).toBeLessThan(0.002)
    // No scripts or actions come along.
    for (const widget of await widgets(kept)) {
      expect(widget.has(PDFName.of('A'))).toBe(false)
      expect(widget.has(PDFName.of('AA'))).toBe(false)
    }
  })

  it('turns and scales the fields with a turned page on other paper', async () => {
    const bytes = await filled()
    const pages = [page('p1', 'a1', { turns: 1 }), page('p2', 'a2')]
    const kept = await build(bytes, { size: 'a4', margin: 36, keepForm: true }, pages)
    const flat = await build(bytes, { size: 'a4', margin: 36 }, pages)
    // Poppler strokes a field's box a little heavier than page content, which
    // shows more on turned boxes; a misplaced field would be far more.
    expect(difference(raster(kept), raster(flat))).toBeLessThan(0.005)
    const doc = await PDFDocument.load(kept)
    const first = doc.getPage(0)
    const annots = first.node.lookup(PDFName.of('Annots'), PDFArray).asArray()
    expect(annots.length).toBeGreaterThan(0)
    for (const ref of annots) {
      const mk = doc.context.lookup(ref, PDFDict).lookup(PDFName.of('MK'), PDFDict)
      // A quarter turn clockwise on the page is 270° anticlockwise.
      expect(mk.lookup(PDFName.of('R'), PDFNumber).asNumber()).toBe(270)
    }
    expect(doc.getForm().getTextField('applicant.full_name').getText()).toBe('Ana Garcia')
  })

  it('shares one field between two copies of a page', async () => {
    const bytes = await filled()
    const pages = [page('p1', 'a1'), page('p1b', 'a1')]
    const kept = await build(bytes, { size: 'image', keepForm: true }, pages)
    const form = (await PDFDocument.load(kept)).getForm()
    expect(form.getTextField('applicant.full_name').acroField.getWidgets()).toHaveLength(2)
  })

  it('draws the answers onto a straightened page, whose fields would sit askew', async () => {
    const bytes = await filled()
    const pages = [page('p1', 'a1', { angle: 3 }), page('p2', 'a2')]
    const kept = await build(bytes, { size: 'image', keepForm: true }, pages)
    const doc = await PDFDocument.load(kept)
    const names = doc
      .getForm()
      .getFields()
      .map((f) => f.getName())
    // Only page 2's fields stay; page 1's are drawn as filled in.
    expect(names).toContain('notes')
    expect(names).toContain('pets')
    expect(names).not.toContain('applicant.full_name')
    const flat = await build(bytes, { size: 'image' }, pages)
    expect(difference(raster(kept), raster(flat))).toBeLessThan(0.002)
  })

  it('draws on the fields of a page with a signature or text on it, which they would cover', async () => {
    const bytes = await filled()
    const pages = [
      page('p1', 'a1', {
        marks: [
          {
            id: 'm',
            kind: 'text',
            text: 'Signed',
            x: 0.5,
            y: 0.5,
            size: 0.02,
            angle: 0,
            colour: '#000000',
          },
        ],
      }),
      page('p2', 'a2'),
    ]
    const kept = await build(bytes, { size: 'image', keepForm: true }, pages)
    const names = (await PDFDocument.load(kept))
      .getForm()
      .getFields()
      .map((f) => f.getName())
    expect(names).toContain('notes')
    expect(names).not.toContain('applicant.full_name')
  })

  it('keeps a field that is only partly shown drawn on, not lost', async () => {
    const bytes = await filled()
    // Scaled up 3×, page 1's fields run off the page: they're drawn as before.
    const pages = [page('p1', 'a1', { scale: 3 }), page('p2', 'a2')]
    const kept = await build(bytes, { size: 'letter', keepForm: true }, pages)
    const flat = await build(bytes, { size: 'letter' }, pages)
    expect(difference(raster(kept), raster(flat))).toBeLessThan(0.005)
  })

  it('keeps names and descriptions in any script', async () => {
    const made = await PDFDocument.create()
    const p = made.addPage([300, 200])
    const field = made.getForm().createTextField('Фамилия')
    field.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText('Ваша фамилия 名前'))
    field.setText('Ana')
    field.addToPage(p, { x: 20, y: 20, width: 200, height: 24 })
    const bytes = await made.save()
    const kept = await buildPdf(
      {
        settings: settings({ size: 'image', keepForm: true }),
        pages: [page('p1', 'a1')],
        assets: {
          a1: asset('a1', { format: 'pdf', bytesId: 'f', pdfPage: 0, width: 300, height: 200 }),
        },
      },
      { getBytes: () => bytes },
    )
    const [read] = await fieldsOf(await open(kept))
    expect(read?.name).toBe('Фамилия')
    expect(read?.label).toBe('Ваша фамилия 名前')
    expect(read?.value).toBe('Ana')
  })

  it('gives a field from another form a name of its own', () => {
    const a = {}
    const b = {}
    const fields = new Map([['name', { src: a }]])
    const groups = new Map([['person', {}]])
    expect(freeName('name', a, fields, groups)).toBe('name')
    expect(freeName('name', b, fields, groups)).toBe('name 2')
    expect(freeName('name.first', b, fields, groups)).toBe('name 2.first')
    expect(freeName('person', b, fields, groups)).toBe('person 2')
    expect(freeName('person.age', b, fields, groups)).toBe('person.age')
  })

  it('scales a field’s text size with the page, and leaves auto size alone', () => {
    expect(scaledDA('/Helv 12 Tf 0 g', 0.5)).toBe('/Helv 6 Tf 0 g')
    expect(scaledDA('0 g /Helv 0 Tf', 0.5)).toBe('0 g /Helv 0 Tf')
  })
})
