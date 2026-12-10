/**
 * Regenerates the form fixture (#216): node tests/fixtures/make-form-pdf.mjs
 *
 * form.pdf, two US Letter pages of a rental application with a real form:
 * 1. "Full name" (text, described as "Your full name"), "Email" (text, already filled
 *    in: "ana@example.com"), "Pets" (check box), "Bedrooms" (radio: 1, 2, 3),
 *    "Move in" (dropdown: March, April, May), "Reference" (read only:
 *    "R-1042").
 * 2. "Anything else" (text over several lines) and "Pets" again, the same
 *    field as on page 1.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from '@cantoo/pdf-lib'

const here = import.meta.dirname
const doc = await PDFDocument.create()
const font = await doc.embedFont(StandardFonts.Helvetica)
const form = doc.getForm()
const label = (page, s, x, y) => page.drawText(s, { x, y, size: 12, font, color: rgb(0, 0, 0) })
// On the widget too: pdf.js reads a description from the widget's own dictionary.
const describe = (field, text) => {
  field.acroField.dict.set(PDFName.of('TU'), PDFString.of(text))
  for (const w of field.acroField.getWidgets()) w.dict.set(PDFName.of('TU'), PDFString.of(text))
}

const one = doc.addPage([612, 792])
label(one, 'Rental application', 72, 720)
label(one, 'Full name', 72, 670)
const name = form.createTextField('applicant.full_name')
name.addToPage(one, { x: 200, y: 662, width: 300, height: 24, font })
describe(name, 'Your full name')
label(one, 'Email', 72, 630)
const email = form.createTextField('applicant.email')
email.setText('ana@example.com')
email.addToPage(one, { x: 200, y: 622, width: 300, height: 24, font })
label(one, 'Pets', 72, 590)
const pets = form.createCheckBox('pets')
pets.addToPage(one, { x: 200, y: 586, width: 18, height: 18 })
label(one, 'Bedrooms', 72, 550)
const rooms = form.createRadioGroup('bedrooms')
for (const [i, v] of ['1', '2', '3'].entries()) {
  rooms.addOptionToPage(v, one, { x: 200 + i * 50, y: 546, width: 18, height: 18 })
  label(one, v, 222 + i * 50, 550)
}
label(one, 'Move in', 72, 510)
const month = form.createDropdown('move_in')
month.addOptions(['March', 'April', 'May'])
month.addToPage(one, { x: 200, y: 502, width: 150, height: 24, font })
label(one, 'Reference', 72, 470)
const ref = form.createTextField('reference')
ref.setText('R-1042')
ref.enableReadOnly()
ref.addToPage(one, { x: 200, y: 462, width: 150, height: 24, font })

const two = doc.addPage([612, 792])
label(two, 'Anything else', 72, 720)
const notes = form.createTextField('notes')
notes.enableMultiline()
notes.addToPage(two, { x: 72, y: 560, width: 468, height: 140, font })
label(two, 'Pets (again)', 72, 520)
pets.addToPage(two, { x: 200, y: 516, width: 18, height: 18 })

// A size of their own, as forms made by authoring tools have (pdf-lib would
// otherwise write the size it picks for an empty field, 123 pt for notes).
for (const field of [name, email, ref, notes, month]) field.setFontSize(12)
form.updateFieldAppearances(font)
writeFileSync(join(here, 'form.pdf'), await doc.save({ useObjectStreams: false }))
