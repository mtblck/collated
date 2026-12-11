import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, degrees } from '@cantoo/pdf-lib'
import { afterAll, describe, expect, it } from 'vitest'
import { markUpPdf } from './markupPdf'
import { changeNotes, pictureNotes } from './markupNotes'
import type { Change } from './pdfDiff'

const hasPdftoppm = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

const work = mkdtempSync(join(tmpdir(), 'collated-markup-'))
afterAll(() => {
  rmSync(work, { recursive: true, force: true })
})

/** Renders page 1 at 72 dpi as shown (rotation included); reads a pixel at fractions of it. */
const rasterise = (bytes: Uint8Array) => {
  const pdfPath = join(work, `${String(Math.random()).slice(2)}.pdf`)
  writeFileSync(pdfPath, bytes)
  const prefix = pdfPath.replace(/\.pdf$/, '')
  execFileSync('pdftoppm', [
    '-r',
    '72',
    '-cropbox',
    '-f',
    '1',
    '-l',
    '1',
    '-singlefile',
    pdfPath,
    prefix,
  ])
  const file = readdirSync(work).find((f) => join(work, f).startsWith(prefix) && f.endsWith('.ppm'))
  if (!file) throw new Error('pdftoppm produced nothing')
  const ppm = readFileSync(join(work, file))
  const header = ppm.subarray(0, 50).toString('latin1').split(/\s+/)
  const w = Number(header[1])
  const h = Number(header[2])
  const offset = ppm.indexOf('255\n', 0, 'latin1') + 4
  return {
    w,
    h,
    at: (fx: number, fy: number) => {
      const i = offset + (Math.round(fy * h) * w + Math.round(fx * w)) * 3
      return [ppm[i], ppm[i + 1], ppm[i + 2]] as number[]
    },
  }
}

const word = (page: number, x0: number, y0: number, x1: number, y1: number, text = 'w') => ({
  text,
  page,
  box: { x0, y0, x1, y1 },
})

describe('The marked-up copy of a comparison (#217)', () => {
  it('notes each change on the newer version: words put in, and where words were taken out', () => {
    const changes: Change[] = [
      {
        removed: [word(0, 0.1, 0.1, 0.2, 0.12, 'twelve')],
        added: [word(0, 0.1, 0.1, 0.2, 0.12, 'fifteen')],
        olderPage: 0,
        newerPage: 0,
      },
      {
        removed: [],
        added: [word(1, 0.3, 0.5, 0.35, 0.52, 'not')],
        olderPage: 1,
        newerPage: 1,
      },
      {
        removed: [word(2, 0.1, 0.3, 0.2, 0.32, 'The'), word(2, 0.21, 0.3, 0.3, 0.32, 'tenant')],
        added: [],
        olderPage: 2,
        newerPage: 1,
        newerNear: { x0: 0.5, y0: 0.6, x1: 0.6, y1: 0.62 },
      },
    ]
    expect(changeNotes(changes)).toEqual([
      { page: 0, kind: 'put-in', boxes: [changes[0]?.added[0]?.box], text: 'Was: twelve' },
      { page: 1, kind: 'put-in', boxes: [changes[1]?.added[0]?.box], text: 'Put in: not' },
      {
        page: 1,
        kind: 'taken-out',
        boxes: [{ x0: 0.6, y0: 0.6, x1: 0.615, y1: 0.62 }],
        text: 'Taken out: The tenant',
      },
    ])
  })

  it('notes each place pictures differ, moved onto the newer page, and pages only it has', () => {
    const notes = pictureNotes([
      {
        older: 0,
        newer: 0,
        areas: [{ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 }],
        shift: { dx: 10, dy: -20 },
        width: 100,
        height: 200,
      },
      { older: 1, newer: null, areas: [], shift: { dx: 0, dy: 0 }, width: 100, height: 200 },
      { older: null, newer: 1, areas: [], shift: { dx: 0, dy: 0 }, width: 100, height: 200 },
    ])
    expect(notes).toHaveLength(2)
    expect(notes[0]?.boxes[0]?.x0).toBeCloseTo(0.2)
    expect(notes[0]?.boxes[0]?.y0).toBeCloseTo(0)
    expect(notes[0]?.text).toBe('Differs from page 1 of the older version.')
    expect(notes[1]).toMatchObject({ page: 1, text: 'This page is only in the newer version.' })
  })

  it('writes real PDF comments any reader lists, in any language', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([600, 800])
    const out = await markUpPdf(await doc.save(), [
      {
        page: 0,
        kind: 'put-in',
        boxes: [{ x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.12 }],
        text: 'Was: ½ месяц',
      },
      {
        page: 0,
        kind: 'taken-out',
        boxes: [{ x0: 0.5, y0: 0.5, x1: 0.52, y1: 0.52 }],
        text: 'Taken out: x',
      },
      { page: 3, kind: 'differs', boxes: [{ x0: 0, y0: 0, x1: 1, y1: 1 }], text: 'no such page' },
    ])
    const read = await PDFDocument.load(out)
    const annots = read.getPages()[0]?.node.Annots()
    expect(annots?.size()).toBe(2)
    const first = read.context.lookup(annots?.get(0), PDFDict)
    expect(first.get(PDFName.of('Subtype'))).toEqual(PDFName.of('Highlight'))
    expect(first.lookup(PDFName.of('Contents'), PDFHexString).decodeText()).toBe('Was: ½ месяц')
    expect(first.lookup(PDFName.of('Rect'), PDFArray).asRectangle()).toMatchObject({
      x: 60,
      y: 704,
      width: 120,
    })
    const second = read.context.lookup(annots?.get(1), PDFDict)
    expect(second.get(PDFName.of('Subtype'))).toEqual(PDFName.of('Square'))
  })

  it('marks up a file locked only against editing', async () => {
    const locked = readFileSync(
      join(import.meta.dirname, '../../tests/fixtures/quad-owner-locked.pdf'),
    )
    const out = await markUpPdf(new Uint8Array(locked), [
      { page: 0, kind: 'differs', boxes: [{ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 }], text: 'x' },
    ])
    const read = await PDFDocument.load(out)
    expect(read.getPages()[0]?.node.Annots()?.size()).toBe(1)
  })

  it.skipIf(!hasPdftoppm)('marks the place as shown, on turned and cropped pages too', async () => {
    for (const turn of [0, 90, 180, 270]) {
      const doc = await PDFDocument.create()
      const page = doc.addPage([600, 800])
      page.setCropBox(50, 100, 500, 600)
      page.setRotation(degrees(turn))
      const out = await markUpPdf(await doc.save(), [
        {
          page: 0,
          kind: 'put-in',
          boxes: [{ x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.25 }],
          text: 'Put in: here',
        },
      ])
      const shown = rasterise(out)
      // Wide or tall as shown, as turned.
      expect(shown.w > shown.h).toBe(turn % 180 !== 0)
      const [r = 0, g = 0, b = 0] = shown.at(0.2, 0.17)
      expect(b - r, `turned ${String(turn)}`).toBeGreaterThan(60)
      expect(g).toBeLessThan(230)
      // And nowhere else.
      expect(shown.at(0.8, 0.8), `turned ${String(turn)}`).toEqual([255, 255, 255])
      expect(shown.at(0.2, 0.8), `turned ${String(turn)}`).toEqual([255, 255, 255])
    }
  })
})
