/**
 * A PDF's own form (#216, ADR 0049): its fields as Collated shows them, read
 * from what pdf.js says about each widget, and the values to give pdf.js to
 * fill them. Pure, so it's tested without a browser; import/pdfForm.ts does
 * the reading and saving with pdf.js.
 */

/** What pdf.js gives for one widget annotation (the parts used here). */
export interface WidgetData {
  id: string
  subtype?: string
  fieldName?: string
  /** 'Tx' text, 'Btn' check box, radio or push button, 'Ch' choice, 'Sig' signature. */
  fieldType?: string
  fieldValue?: unknown
  alternativeText?: string
  checkBox?: boolean
  radioButton?: boolean
  pushButton?: boolean
  /** A radio button's own value. */
  buttonValue?: string
  /** A check box's value when ticked. */
  exportValue?: string
  options?: readonly { exportValue?: unknown; displayValue?: unknown }[]
  multiLine?: boolean
  maxLen?: number
  readOnly?: boolean
  hidden?: boolean
  combo?: boolean
  multiSelect?: boolean
}

export type FieldValue = string | boolean | readonly string[]

/** A choice's values (Array.isArray alone would make them `any[]`). */
export const isList = (value: FieldValue): value is readonly string[] => Array.isArray(value)

interface FieldBase {
  /** The field's full name in the PDF: answers are keyed by it. */
  name: string
  /** What the person reads: the field's description (TU), else its name made readable. */
  label: string
  /** Zero-based pages its widgets are on, in order. */
  pages: number[]
  /** Shown, but can't be changed. */
  readOnly: boolean
  /** Widget ids and what each stands for (a radio button's value), for filling. */
  widgets: { id: string; value?: string }[]
}

export type FormField =
  | (FieldBase & { kind: 'text'; value: string; multiline: boolean; maxLength?: number })
  | (FieldBase & { kind: 'check'; value: boolean })
  | (FieldBase & { kind: 'radio'; value: string; options: { value: string; label: string }[] })
  | (FieldBase & {
      kind: 'choice'
      value: readonly string[]
      multiple: boolean
      options: { value: string; label: string }[]
    })

/** "applicant.first_name" → "First name": the last part, with its separators as spaces. */
export const readableName = (name: string) => {
  const last = name.split('.').pop() ?? name
  const words = last
    .replace(/\[\d+\]$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name
}

/** The field's own description, if it has one that isn't blank. */
const described = (w: WidgetData) => {
  const d = w.alternativeText?.trim()
  return d === '' ? undefined : d
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/**
 * The fields of a PDF from its pages' widgets (`pages[i]` is page i's), in
 * the order they come: by page, then as the PDF lists them. A field whose
 * widgets are on several pages is one field. Push buttons, signature fields
 * and hidden widgets are left out: there's nothing to type in them.
 */
export const formFields = (pages: readonly (readonly WidgetData[])[]): FormField[] => {
  const fields = new Map<string, FormField>()
  pages.forEach((widgets, page) => {
    for (const w of widgets) {
      if (w.subtype !== 'Widget' || !w.fieldName || w.hidden || w.pushButton) continue
      const kind =
        w.fieldType === 'Tx'
          ? 'text'
          : w.fieldType === 'Ch'
            ? 'choice'
            : w.fieldType === 'Btn' && w.radioButton
              ? 'radio'
              : w.fieldType === 'Btn' && w.checkBox
                ? 'check'
                : null
      if (!kind) continue
      const existing = fields.get(w.fieldName)
      if (existing) {
        if (!existing.pages.includes(page)) existing.pages.push(page)
        existing.widgets.push({ id: w.id, ...(w.buttonValue ? { value: w.buttonValue } : {}) })
        if (existing.kind === 'radio' && w.buttonValue) {
          if (!existing.options.some((o) => o.value === w.buttonValue)) {
            existing.options.push({ value: w.buttonValue, label: w.buttonValue })
          }
        }
        if (existing.kind === 'check') {
          // A check box ticked in any of its widgets is ticked.
          if (checked(w)) existing.value = true
          // Boxes sharing a name with different values (Yes and No) act as
          // a choice that pdf.js can't save one box at a time: shown, not changed.
          const first = existing.widgets[0]?.value
          if (w.exportValue !== undefined && first !== undefined && w.exportValue !== first) {
            existing.readOnly = true
          }
          existing.widgets[existing.widgets.length - 1] = {
            id: w.id,
            ...(w.exportValue ? { value: w.exportValue } : {}),
          }
        }
        continue
      }
      const base = {
        name: w.fieldName,
        label: described(w) ?? readableName(w.fieldName),
        pages: [page],
        readOnly: Boolean(w.readOnly),
      }
      if (kind === 'text') {
        fields.set(w.fieldName, {
          ...base,
          kind,
          widgets: [{ id: w.id }],
          value: text(w.fieldValue),
          multiline: Boolean(w.multiLine),
          ...(w.maxLen && w.maxLen > 0 ? { maxLength: w.maxLen } : {}),
        })
      } else if (kind === 'check') {
        fields.set(w.fieldName, {
          ...base,
          kind,
          widgets: [{ id: w.id, ...(w.exportValue ? { value: w.exportValue } : {}) }],
          value: checked(w),
        })
      } else if (kind === 'radio') {
        const value = w.buttonValue ?? ''
        fields.set(w.fieldName, {
          ...base,
          kind,
          widgets: [{ id: w.id, value }],
          value: text(w.fieldValue) === 'Off' ? '' : text(w.fieldValue),
          options: value ? [{ value, label: value }] : [],
        })
      } else {
        const options = (w.options ?? []).flatMap((o) => {
          const value = text(o.exportValue) || text(o.displayValue)
          return value ? [{ value, label: text(o.displayValue) || value }] : []
        })
        const current = Array.isArray(w.fieldValue)
          ? w.fieldValue.filter((v): v is string => typeof v === 'string')
          : typeof w.fieldValue === 'string' && w.fieldValue
            ? [w.fieldValue]
            : []
        fields.set(w.fieldName, {
          ...base,
          kind: 'choice',
          widgets: [{ id: w.id }],
          value: current,
          multiple: Boolean(w.multiSelect),
          options,
        })
      }
    }
  })
  // A radio group with fewer than two choices is a check box in all but name;
  // keep it, but it still needs a choice to show.
  return [...fields.values()].filter((f) => f.kind !== 'radio' || f.options.length > 0)
}

const checked = (w: WidgetData) =>
  typeof w.fieldValue === 'string' &&
  w.fieldValue !== 'Off' &&
  (w.exportValue === undefined || w.fieldValue === w.exportValue)

/** Answers keyed by field name. */
export type Answers = Readonly<Record<string, FieldValue>>

/** A field's value as the person left it, or as the PDF had it. */
export const answerOf = (field: FormField, answers: Answers): FieldValue => {
  const given = answers[field.name]
  if (given === undefined) return field.value
  switch (field.kind) {
    case 'text':
    case 'radio':
      return typeof given === 'string' ? given : field.value
    case 'check':
      return typeof given === 'boolean' ? given : field.value
    case 'choice':
      return isList(given) ? given : field.value
  }
}

const same = (a: FieldValue, b: FieldValue) =>
  isList(a) && isList(b) ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b

/** The fields whose answers differ from what the PDF holds. Read-only ones never do. */
export const changedFields = (fields: readonly FormField[], answers: Answers) =>
  fields.filter((f) => !f.readOnly && !same(answerOf(f, answers), f.value))

interface StorageValue {
  id: string
  value: string | boolean | string[]
}

/**
 * What to put in pdf.js's annotation storage, widget by widget, so its
 * `saveDocument` writes the answers (with their appearance) into the PDF:
 * text as a string, a check box as on or off, each radio button as whether
 * it's the one chosen, and a choice as the chosen values. Only changed fields.
 */
export const storageValues = (fields: readonly FormField[], answers: Answers): StorageValue[] =>
  changedFields(fields, answers).flatMap((field): StorageValue[] => {
    const answer = answerOf(field, answers)
    switch (field.kind) {
      case 'text': {
        const value = typeof answer === 'string' ? answer : ''
        const kept = field.maxLength ? value.slice(0, field.maxLength) : value
        return field.widgets.map((w) => ({ id: w.id, value: kept }))
      }
      case 'check':
        return field.widgets.map((w) => ({ id: w.id, value: answer === true }))
      case 'radio':
        return field.widgets.map((w) => ({ id: w.id, value: w.value === answer }))
      case 'choice': {
        const chosen = isList(answer) ? [...answer] : []
        return field.widgets.map((w) => ({ id: w.id, value: chosen }))
      }
    }
  })
