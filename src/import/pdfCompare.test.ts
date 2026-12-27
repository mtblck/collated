// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { compareWords, wordsText } from '../core/pdfDiff'
import { readPdfWords } from './pdfCompare'

// In Node, pdf.js runs its worker in-process: point it at the real file.
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({
  default: pathToFileURL(
    createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  ).href,
}))

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '../../tests/fixtures', name)))

describe('readPdfWords (#217)', () => {
  it('reads each page’s words with boxes inside the page', async () => {
    const { pages, words } = await readPdfWords(fixture('lease-v1.pdf'))
    expect(pages).toBe(2)
    expect(words.length).toBeGreaterThan(20)
    expect(new Set(words.map((w) => w.page))).toEqual(new Set([0, 1]))
    for (const { box } of words) {
      expect(box.x0).toBeGreaterThanOrEqual(0)
      expect(box.y0).toBeGreaterThanOrEqual(0)
      expect(box.x1).toBeLessThanOrEqual(1)
      expect(box.y1).toBeLessThanOrEqual(1)
      expect(box.x1).toBeGreaterThan(box.x0)
      expect(box.y1).toBeGreaterThan(box.y0)
    }
  })

  it('finds exactly the lease’s changes, and none for curly quotes or a split word', async () => {
    const older = await readPdfWords(fixture('lease-v1.pdf'))
    const newer = await readPdfWords(fixture('lease-v2.pdf'))
    const changes = compareWords(older.words, newer.words)
    expect(changes).not.toBeNull()
    const said = (changes ?? []).map((c) => [wordsText(c.removed), wordsText(c.added)])
    expect(said).toContainEqual(['twelve', 'fifteen'])
    expect(said).toContainEqual(['', 'not'])
    expect(said.some(([removed]) => /parking/i.test(removed ?? ''))).toBe(true)
    expect(said.some(([r, a]) => /agree/i.test(`${r ?? ''}${a ?? ''}`))).toBe(false)
    expect(said).toHaveLength(3)
  })

  it('finds no words in a scan, so it is compared as pictures', async () => {
    expect((await readPdfWords(fixture('lease-scan-v1.pdf'))).words).toHaveLength(0)
  })
})
