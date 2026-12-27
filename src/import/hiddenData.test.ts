// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { inspectPdf } from './hiddenData'

// In Node, pdf.js runs its worker in-process: point it at the real file.
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({
  default: pathToFileURL(
    createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  ).href,
}))

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '../../tests/fixtures', name)))

describe('inspectPdf (#210)', () => {
  it('finds everything hidden.pdf carries besides its one line of text', async () => {
    const items = await inspectPdf(fixture('hidden.pdf'))
    const value = (label: string) => items.find((i) => i.label === label)?.value
    expect(value('Author')).toBe('Jordan Rivera')
    expect(items.map((i) => i.label)).toEqual(
      expect.arrayContaining([
        'XMP metadata',
        'Comments and markups',
        'Form fields',
        'Attached files',
        'Scripts',
      ]),
    )
    expect(value('Attached files')).toContain('figures')
    expect(items.every((i) => i.after.length > 0)).toBe(true)
  })

  it('finds no comments, fields, files or scripts in a plain PDF', async () => {
    const labels = (await inspectPdf(fixture('quad-3pages.pdf'))).map((i) => i.label)
    for (const label of ['Comments and markups', 'Form fields', 'Attached files', 'Scripts'])
      expect(labels).not.toContain(label)
  })
})
