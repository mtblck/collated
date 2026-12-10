// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { asFieldKind, cleanMark, fieldName, newField, withSize } from '../core/marks'
import type { FieldMark, Mark } from '../core/model'
import { buildPdf } from '../core/pdf'
import { page, settings } from '../../tests/helpers'
import { fieldsOf } from './pdfForm'

const LETTER = { width: 612, height: 792 }

const open = async (bytes: Uint8Array) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return getDocument({ data: bytes.slice(), verbosity: 0 }).promise
}

const field = (patch: Partial<FieldMark> & Pick<FieldMark, 'field'>): FieldMark => ({
  ...newField(crypto.randomUUID(), patch.field, LETTER, { x: 0.5, y: 0.5 }),
  ...patch,
})

/** A blank Letter page with these marks, exported. */
const build = (marks: Mark[], patch: Parameters<typeof settings>[0] = {}) =>
  buildPdf(
    {
      settings: settings({ size: 'letter', orientation: 'portrait', ...patch }),
      pages: [page('p1', '', { blank: true, marks })],
      assets: {},
    },
    { getBytes: () => new Uint8Array() },
  )

/** The first page as greys, 72 px to the inch, as poppler draws it with its fields. */
const raster = (pdf: Uint8Array) => {
  const dir = mkdtempSync(join(tmpdir(), 'collated-field-'))
  try {
    writeFileSync(join(dir, 'in.pdf'), pdf)
    execFileSync('pdftoppm', [
      '-gray',
      '-r',
      '72',
      '-f',
      '1',
      '-l',
      '1',
      join(dir, 'in.pdf'),
      join(dir, 'p'),
    ])
    return execFileSync('sh', ['-c', `cat ${join(dir, 'p')}-*.pgm`])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('making a fillable form (#219)', () => {
  it('writes real fields any reader can fill, named and described by what they ask', async () => {
    const out = await build([
      field({ field: 'text', label: 'Your name', x: 0.5, y: 0.2 }),
      field({ field: 'text', label: 'Notes', multiline: true, height: 0.1, x: 0.5, y: 0.35 }),
      field({ field: 'check', label: 'I agree', x: 0.2, y: 0.5 }),
      field({ field: 'choice', label: 'Size', options: ['Small', 'Large'], x: 0.5, y: 0.6 }),
      field({ field: 'signature', label: 'Sign here', x: 0.5, y: 0.8 }),
      field({ field: 'text', label: '', x: 0.5, y: 0.9 }),
    ])
    const form = (await PDFDocument.load(out)).getForm()
    // pdf-lib reads them as the kinds they are, and can fill them in.
    form.getTextField('Your name').setText('Ana')
    expect(form.getTextField('Notes').isMultiline()).toBe(true)
    form.getCheckBox('I agree').check()
    expect(form.getDropdown('Size').getOptions()).toEqual(['Small', 'Large'])
    expect(form.getSignature('Sign here')).toBeDefined()
    expect(form.getTextField('Text box 1')).toBeDefined()
    // pdf.js (Firefox, and Collated itself) finds them with their descriptions.
    const read = await fieldsOf(await open(out))
    expect(read.map((f) => [f.label, f.kind])).toEqual([
      ['Your name', 'text'],
      ['Notes', 'text'],
      ['I agree', 'check'],
      ['Size', 'choice'],
      ['Text box 1', 'text'],
    ])
  })

  it('places each field where the page shows it', async () => {
    const out = await build([field({ field: 'text', label: 'Name', x: 0.25, y: 0.1, width: 0.3 })])
    const doc = await PDFDocument.load(out)
    const [widget] = doc.getForm().getTextField('Name').acroField.getWidgets()
    const rect = widget?.getRectangle()
    const width = 0.3 * LETTER.width
    expect(rect?.x).toBeCloseTo(0.25 * LETTER.width - width / 2, 3)
    expect(rect?.width).toBeCloseTo(width, 3)
    // y down on the page, up in the PDF.
    expect((rect?.y ?? 0) + (rect?.height ?? 0) / 2).toBeCloseTo(LETTER.height * 0.9, 3)
  })

  it('gives two fields that ask the same thing names of their own', async () => {
    const out = await build([
      field({ field: 'text', label: 'Name', y: 0.2 }),
      field({ field: 'text', label: 'Name', y: 0.4 }),
    ])
    const names = (await PDFDocument.load(out))
      .getForm()
      .getFields()
      .map((f) => f.getName())
    expect(names).toEqual(['Name', 'Name 2'])
  })

  it('names a field that asks nothing usable by its kind', async () => {
    const out = await build([
      field({ field: 'text', label: '...', y: 0.2 }),
      field({ field: 'text', label: ' ', y: 0.4 }),
      field({ field: 'check', label: 'Agree. ', y: 0.6 }),
    ])
    const names = (await PDFDocument.load(out))
      .getForm()
      .getFields()
      .map((f) => f.getName())
    expect(names).toEqual(['Text box 1', 'Text box 2', 'Agree'])
  })

  it('shows as the same grey box the page preview and a PDF/A file draw', async () => {
    const marks = [
      field({ field: 'text', label: 'Name', width: 0.5, height: 0.05, y: 0.3 }),
      field({ field: 'check', label: 'Yes', y: 0.6 }),
    ]
    const live = raster(await build(marks))
    const drawn = raster(await build(marks, { pdfa: true }))
    expect(live.length).toBe(drawn.length)
    let off = 0
    let ink = 0
    for (let i = 0; i < live.length; i++) {
      if (Math.abs((live[i] ?? 0) - (drawn[i] ?? 0)) > 64) off++
      if ((live[i] ?? 255) < 200) ink++
    }
    expect(ink).toBeGreaterThan(50)
    expect(off / live.length).toBeLessThan(0.002)
  })

  it('draws only the boxes in a PDF/A file, which can’t carry a form', async () => {
    const out = await build([field({ field: 'text', label: 'Name' })], { pdfa: true })
    const doc = await PDFDocument.load(out)
    expect(doc.catalog.has(PDFName.of('AcroForm'))).toBe(false)
  })

  it('keeps a field level and within its limits, and its shape when sized', () => {
    const f = cleanMark(field({ field: 'text', angle: 20, width: 5, height: -1, label: ' a.\nb ' }))
    expect(f.angle).toBe(0)
    expect(f.width).toBe(1)
    expect(f.height).toBeGreaterThan(0)
    // Kept as typed but for runs of spaces: the space before the next word stays.
    expect(f.label).toBe('a. b ')
    expect(cleanMark(field({ field: 'text', label: 'Your ' })).label).toBe('Your ')
    const sized = withSize(field({ field: 'text', width: 0.2, height: 0.04 }), 0.4)
    expect(sized.kind === 'field' && sized.height).toBeCloseTo(0.08)
    const list = field({ field: 'choice', options: [' A ', '', 'A', 'B'] })
    expect(cleanMark(list).options).toEqual(['A', 'B'])
    // A tick box goes square; back to text, it takes a text box's size.
    const check = asFieldKind(field({ field: 'text', label: 'X' }), 'check', LETTER)
    expect(check.width).toBeCloseTo(check.height)
    expect(check.label).toBe('X')
    expect(fieldName(field({ field: 'text', label: ' a..b ' }))).toBe('a b')
  })
})
