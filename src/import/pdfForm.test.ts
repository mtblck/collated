// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFBool, PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { changedFields, formFields, readableName, type FormField } from '../core/formFields'
import { buildPdf } from '../core/pdf'
import { asset, page, settings } from '../../tests/helpers'
import { FormFillError, fieldsOf, filledBytes } from './pdfForm'

const FORM = new Uint8Array(
  readFileSync(join(import.meta.dirname, '../../tests/fixtures/form.pdf')),
)

const open = async (bytes: Uint8Array) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return getDocument({ data: bytes.slice(), verbosity: 0 }).promise
}

const byName = (fields: FormField[], name: string) => {
  const field = fields.find((f) => f.name === name)
  if (!field) throw new Error(`no field ${name}`)
  return field
}

describe('a PDF form (#216)', () => {
  it('reads every kind of field, once each, with its pages and value', async () => {
    const fields = await fieldsOf(await open(FORM))
    expect(fields.map((f) => [f.name, f.kind, f.label, f.pages, f.readOnly])).toEqual([
      ['applicant.full_name', 'text', 'Your full name', [0], false],
      ['applicant.email', 'text', 'Email', [0], false],
      ['pets', 'check', 'Pets', [0, 1], false],
      ['bedrooms', 'radio', 'Bedrooms', [0], false],
      ['move_in', 'choice', 'Move in', [0], false],
      ['reference', 'text', 'Reference', [0], true],
      ['notes', 'text', 'Notes', [1], false],
    ])
    expect(byName(fields, 'applicant.email').value).toBe('ana@example.com')
    expect(byName(fields, 'pets').value).toBe(false)
    const rooms = byName(fields, 'bedrooms')
    expect(rooms.kind === 'radio' && rooms.options.map((o) => o.value)).toEqual(['1', '2', '3'])
    const month = byName(fields, 'move_in')
    expect(month.kind === 'choice' && month.options.map((o) => o.label)).toEqual([
      'March',
      'April',
      'May',
    ])
    expect(byName(fields, 'notes')).toMatchObject({ kind: 'text', multiline: true })
  })

  it('writes the answers into the PDF, as a PDF reader would, and leaves the rest', async () => {
    const pdf = await open(FORM)
    const fields = await fieldsOf(pdf)
    const answers = {
      'applicant.full_name': 'Ana García',
      pets: true,
      bedrooms: '2',
      move_in: ['April'],
      notes: 'Two cats.\nNo smoking.',
      reference: 'changed',
    }
    expect(changedFields(fields, answers).map((f) => f.name)).toEqual([
      'applicant.full_name',
      'pets',
      'bedrooms',
      'move_in',
      'notes',
    ])
    const filled = await filledBytes(pdf, fields, answers)
    const form = (await PDFDocument.load(filled)).getForm()
    expect(form.getTextField('applicant.full_name').getText()).toBe('Ana García')
    expect(form.getTextField('applicant.email').getText()).toBe('ana@example.com')
    expect(form.getCheckBox('pets').isChecked()).toBe(true)
    expect(form.getRadioGroup('bedrooms').getSelected()).toBe('2')
    expect(form.getDropdown('move_in').getSelected()).toEqual(['April'])
    expect(form.getTextField('notes').getText()).toBe('Two cats.\nNo smoking.')
    // Read only stays as it was.
    expect(form.getTextField('reference').getText()).toBe('R-1042')
    // Read again, the answers are the fields' values.
    const again = await fieldsOf(await open(filled))
    expect(byName(again, 'applicant.full_name').value).toBe('Ana García')
    expect(byName(again, 'pets').value).toBe(true)
    expect(byName(again, 'bedrooms').value).toBe('2')
    expect(byName(again, 'move_in').value).toEqual(['April'])
  })

  it('the export draws the answers onto the page, as the preview shows them', async () => {
    const pdf = await open(FORM)
    const filled = await filledBytes(pdf, await fieldsOf(pdf), {
      'applicant.full_name': 'Ana Garcia',
      notes: 'Two cats',
    })
    const out = await buildPdf(
      {
        settings: settings({ size: 'image', margin: 0 }),
        pages: [page('p1', 'a1'), page('p2', 'a2')],
        assets: {
          a1: asset('a1', { format: 'pdf', bytesId: 'f', pdfPage: 0, width: 612, height: 792 }),
          a2: asset('a2', { format: 'pdf', bytesId: 'f', pdfPage: 1, width: 612, height: 792 }),
        },
      },
      { getBytes: () => filled },
    )
    const dir = mkdtempSync(join(tmpdir(), 'collated-form-'))
    try {
      writeFileSync(join(dir, 'out.pdf'), out)
      const text = execFileSync('pdftotext', [join(dir, 'out.pdf'), '-']).toString()
      expect(text).toContain('Ana Garcia')
      expect(text).toContain('ana@example.com')
      expect(text).toContain('Two cats')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    // Flattened: the export has no form of its own.
    expect((await PDFDocument.load(out)).getForm().getFields()).toEqual([])
  })

  it('refuses letters the form’s font can’t show, naming the field, rather than lose them', async () => {
    const pdf = await open(FORM)
    const fields = await fieldsOf(pdf)
    const filling = filledBytes(pdf, fields, { 'applicant.full_name': 'Łukasz 王', notes: 'ok' })
    await expect(filling).rejects.toBeInstanceOf(FormFillError)
    await expect(filling).rejects.toThrow('Your full name (Ł 王)')
  })

  it('fills a form that already asks readers to draw its fields', async () => {
    const doc = await PDFDocument.load(FORM)
    doc.getForm().acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True)
    const pdf = await open(await doc.save())
    const filled = await filledBytes(pdf, await fieldsOf(pdf), { 'applicant.full_name': 'Ana' })
    expect(
      (await PDFDocument.load(filled)).getForm().getTextField('applicant.full_name').getText(),
    ).toBe('Ana')
  })

  it('shows check boxes that share a name with different values, but leaves them be', () => {
    const box = (id: string, exportValue: string, fieldValue = 'Off') => ({
      id,
      subtype: 'Widget',
      fieldName: 'smoker',
      fieldType: 'Btn',
      checkBox: true,
      exportValue,
      fieldValue,
    })
    const [field] = formFields([[box('1R', 'Yes', 'No'), box('2R', 'No', 'No')]])
    expect(field).toMatchObject({ kind: 'check', readOnly: true, value: true })
    expect(changedFields(field ? [field] : [], { smoker: false })).toEqual([])
  })

  it('finds no fields in a PDF without a form', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    expect(await fieldsOf(await open(await doc.save()))).toEqual([])
  })
})

describe('readableName', () => {
  it('makes a field name readable when the PDF gives no description', () => {
    expect(readableName('applicant.first_name')).toBe('First name')
    expect(readableName('form1[0].page1[0].dateOfBirth[0]')).toBe('Date of birth')
    expect(readableName('Text1')).toBe('Text1')
    expect(readableName('...')).toBe('...')
  })
})
