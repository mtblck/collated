// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { afterAll, describe, expect, it } from 'vitest'
import { asset, fixture, page, settings } from '../../tests/helpers'
import { layoutPage, layoutSheet, type Layout } from './geometry'
import { DEFAULT_TRANSFORM, blankPage } from './model'
import { bookletSheets, posterSheets, type Imposition, type Placement, type Size } from './impose'
import type {
  Asset,
  ImageMark,
  Mark,
  StampMark,
  TextMark,
  Page,
  PageTransform,
  Settings,
  SheetKind,
  Slot,
} from './model'
import { TEXT_LINE_HEIGHT, markBox, newLabel, vectorMark } from './marks'
import { passthrough } from './imageInfo'
import { pdfFilename } from './filename'
import {
  FLATTEN_MIN_SCALE,
  buildPdf,
  imageJob,
  pageTurns,
  placement,
  visibleBox,
  type BuildInput,
  type FlattenJob,
  type ImageJob,
} from './pdf'
import { NO_WATERMARK, watermarkMark } from './watermark'
import { NO_BATES, NO_HEADER_FOOTER, marginMarks } from './margins'
import { commentShape, inkFrom, newHighlight, newNote } from './comments'
import type { NumberMark } from './pageNumbers'

const NOW = new Date('2026-10-21T12:00:00Z')

/**
 * An asset backed by a real fixture file, sized from its own header. A PDF is
 * named `file.pdf#n` for its n-th page (from 0), sized as pdf.js would show
 * it: the visible box, turned by /Rotate.
 */
const fileAsset = async (key: string): Promise<{ meta: Asset; bytes: Uint8Array }> => {
  const [name = key, pageIndex] = key.split('#')
  const bytes = fixture(name)
  if (name.endsWith('.pdf')) {
    const src = await PDFDocument.load(bytes, { password: '' })
    const srcPage = src.getPage(Number(pageIndex ?? 0))
    const box = visibleBox(srcPage)
    const turns = pageTurns(srcPage)
    const w = box.right - box.left
    const h = box.top - box.bottom
    return {
      bytes,
      meta: asset(key, {
        bytesId: name,
        pdfPage: Number(pageIndex ?? 0),
        format: 'pdf',
        storedTurns: turns,
        width: turns % 2 ? h : w,
        height: turns % 2 ? w : h,
      }),
    }
  }
  const info = passthrough(bytes)
  if (!info.ok) throw new Error(`${name} is not passthrough`)
  return {
    bytes,
    meta: asset(key, {
      width: info.width,
      height: info.height,
      format: info.format,
      storedTurns: info.storedTurns,
    }),
  }
}

const build = async (
  s: Settings,
  items: { file: string; page?: Partial<Page> }[],
  extra: Partial<BuildInput> = {},
) => {
  const files = new Map(
    await Promise.all(items.map(async ({ file }) => [file, await fileAsset(file)] as const)),
  )
  const assets = Object.fromEntries([...files].map(([k, v]) => [k, v.meta]))
  const bytesById = new Map([...files.values()].map((v) => [v.meta.bytesId, v.bytes]))
  const pages = items.map(({ file, page: p }, i) => page(`p${i}`, file, p))
  const bytes = await buildPdf(
    { settings: s, pages, assets, ...extra },
    {
      getBytes: (id) => bytesById.get(id) ?? new Uint8Array(),
      // Stands in for the worker's canvas: decodes upright (EXIF applied),
      // keeps the job's part, resizes and encodes. Filters aren't applied, so
      // placement (not pixels) is what's under test.
      processImage: (bytes, job) => Promise.resolve(canvasStandIn(bytes, job)),
      now: NOW,
    },
  )
  return { bytes, assets, pages }
}

const STAND_IN = `
import io, json, sys
from PIL import Image, ImageOps
job = json.loads(sys.argv[1])
im = ImageOps.exif_transpose(Image.open(io.BytesIO(sys.stdin.buffer.read()))).convert('RGB')
part = job.get('part')
if part:
    w, h = im.size
    im = im.crop((round(part['x0'] * w), round(part['y0'] * h), round(part['x1'] * w), round(part['y1'] * h)))
im = im.resize((job['width'], job['height']))
out = io.BytesIO()
im.save(out, 'PNG' if job['format'] == 'png' else 'JPEG', quality=90)
sys.stdout.buffer.write(out.getvalue())
`

/** What lib/filterCanvas.ts does, minus filters and corners, via Pillow. */
const canvasStandIn = (bytes: Uint8Array, job: ImageJob) =>
  new Uint8Array(
    execFileSync('python3', ['-c', STAND_IN, JSON.stringify(job)], { input: Buffer.from(bytes) }),
  )

const hasTool = (tool: string) => {
  try {
    execFileSync(tool, ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    try {
      execFileSync(tool, ['-v'], { stdio: 'ignore' })
      return true
    } catch {
      return false
    }
  }
}
const hasQpdf = hasTool('qpdf')
const hasPdftotext = hasTool('pdftotext')

/** Page texts separated by form feeds, or null without poppler. */
const extractText = (bytes: Uint8Array): string | null =>
  hasPdftotext
    ? execFileSync('pdftotext', ['-layout', '-', '-'], { input: Buffer.from(bytes) }).toString()
    : null

const buildWithPassword = async (password: string) => {
  const { meta, bytes } = await fileAsset('quad-landscape.jpg')
  return {
    bytes: await buildPdf(
      { settings: settings(), pages: [page('p', meta.id)], assets: { [meta.id]: meta }, password },
      { getBytes: () => bytes },
    ),
  }
}

describe('buildPdf', () => {
  it('makes one page per page, at the laid-out size, with metadata', async () => {
    const { bytes } = await build(
      settings({ size: 'letter', orientation: 'auto', title: 'Tax 2026' }),
      [
        { file: 'quad-landscape.jpg' },
        { file: 'quad-portrait.jpg' },
        { file: 'quad-landscape.png', page: { turns: 1 } },
      ],
    )
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPages().map((p) => [p.getWidth(), p.getHeight()])).toEqual([
      [792, 612],
      [612, 792],
      [612, 792],
    ])
    expect(pdf.getTitle()).toBe('Tax 2026')
    expect(pdf.getCreator()).toBe('Collated')
  })

  it('writes the author, subject and keywords typed in Export, trimmed', async () => {
    const { bytes } = await build(
      settings({ author: ' Jordan Lee ', subject: 'Receipts for Q3', keywords: 'tax, 2026' }),
      [{ file: 'quad-exif6.jpg' }],
    )
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
    expect(pdf.getAuthor()).toBe('Jordan Lee')
    expect(pdf.getSubject()).toBe('Receipts for Q3')
    expect(pdf.getKeywords()).toBe('tax, 2026')
  })

  it('says only what the user chose: no default title, no URL, no time of day', async () => {
    const { bytes } = await build(settings(), [{ file: 'quad-exif6.jpg' }])
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
    expect(pdf.getTitle()).toBeUndefined()
    expect(pdf.getAuthor()).toBeUndefined()
    expect(pdf.getSubject()).toBeUndefined()
    expect(pdf.getKeywords()).toBeUndefined()
    expect(pdf.getProducer()).toBe('Collated')
    expect(pdf.getCreator()).toBe('Collated')
    expect(pdf.getCreationDate()?.toISOString()).toBe('2026-10-21T00:00:00.000Z')
    expect(pdf.getModificationDate()?.toISOString()).toBe('2026-10-21T00:00:00.000Z')
    expect(pdf.catalog.get(PDFName.of('Lang'))?.toString()).toBe('(en)')
    // The photo's EXIF (camera, time, GPS) isn't in the file.
    expect(Buffer.from(bytes).includes(Buffer.from('Exif\0'))).toBe(false)
  })

  it('embeds a JPEG byte-for-byte instead of re-encoding it', async () => {
    const jpeg = fixture('quad-landscape.jpg')
    const { bytes } = await build(settings(), [{ file: 'quad-landscape.jpg' }])
    expect(Buffer.from(bytes).includes(Buffer.from(jpeg))).toBe(true)
  })

  it('embeds a shared image once when a page is duplicated', async () => {
    const one = await build(settings(), [{ file: 'quad-landscape.jpg' }])
    const two = await build(settings(), [
      { file: 'quad-landscape.jpg' },
      { file: 'quad-landscape.jpg' },
    ])
    // A second copy of the image would add its full size again.
    expect(two.bytes.length - one.bytes.length).toBeLessThan(
      fixture('quad-landscape.jpg').length / 2,
    )
  })

  it('fails clearly when a page has no image', async () => {
    await expect(
      buildPdf(
        { settings: settings(), pages: [page('p', 'missing')], assets: {} },
        { getBytes: () => new Uint8Array() },
      ),
    ).rejects.toThrow(/Page 1/)
  })

  it('embeds PDF pages as vectors, parsing a shared source once', async () => {
    const { bytes } = await build(settings(), [
      { file: 'quad-3pages.pdf#0' },
      { file: 'quad-3pages.pdf#2' },
      { file: 'quad-landscape.jpg' },
    ])
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(3)
    // No raster image was made from the PDF pages: only the JPEG is an image.
    expect(
      Buffer.from(bytes)
        .toString('latin1')
        .match(/\/Subtype\s*\/Image/g),
    ).toHaveLength(1)
  })

  it('runs filtered images through processImage once per image and filter', async () => {
    const { meta, bytes } = await fileAsset('quad-landscape.jpg')
    const calls: string[] = []
    const out = await buildPdf(
      {
        settings: settings(),
        pages: [
          page('a', meta.id, { filter: 'grey' }),
          page('b', meta.id, { filter: 'grey' }),
          page('c', meta.id, { filter: 'bw' }),
          page('d', meta.id),
        ],
        assets: { [meta.id]: meta },
      },
      {
        getBytes: () => bytes,
        processImage: (_bytes, job) => {
          calls.push(job.filter)
          return Promise.resolve(
            fixture(job.format === 'png' ? 'quad-landscape.png' : 'quad-landscape.jpg'),
          )
        },
      },
    )
    expect(calls).toEqual(['grey', 'bw'])
    // Original JPEG still passes through for the unfiltered page.
    expect(Buffer.from(out).includes(Buffer.from(bytes))).toBe(true)
  })

  it('fails clearly if a page needs a filter and none is available', async () => {
    const { meta, bytes } = await fileAsset('quad-landscape.jpg')
    await expect(
      buildPdf(
        {
          settings: settings(),
          pages: [page('a', meta.id, { filter: 'bw' })],
          assets: { [meta.id]: meta },
        },
        { getBytes: () => bytes },
      ),
    ).rejects.toThrow(/re-encode/)
  })

  it('sizes "match image" pages from the image at its dpi, and PDF pages as they are', async () => {
    const { bytes } = await build(settings({ size: 'image', imageDpi: 96 }), [
      { file: 'quad-landscape.jpg' },
      { file: 'quad-landscape.jpg', page: { turns: 1 } },
      { file: 'quad-3pages.pdf#0' },
    ])
    const sizes = (await PDFDocument.load(bytes))
      .getPages()
      .map((p) => [p.getWidth(), p.getHeight()])
    // 240 x 160 px at 96 dpi is 2.5 x 1.67 in = 180 x 120 pt; turned, 120 x 180.
    expect(sizes).toEqual([
      [180, 120],
      [120, 180],
      [300, 200],
    ])
  })

  // Needs pdftotext (poppler), which CI installs: skipped, and said so, without it.
  it.skipIf(!hasPdftotext)(
    'prints page numbers as real text, counting from the start number',
    async () => {
      const { bytes } = await build(
        settings({ pageNumbers: { show: true, position: 'bottom-right', start: 7 } }),
        [{ file: 'quad-landscape.jpg' }, { file: 'quad-3pages.pdf#1' }],
      )
      const text = extractText(bytes) ?? ''
      expect(text.split('\f').map((t) => t.trim())).toEqual(['7', '8', ''])
    },
  )

  it('makes a blank page (#80) with nothing on it but its number', async () => {
    const { meta, bytes: jpeg } = await fileAsset('quad-landscape.jpg')
    const build = (numbers: boolean) =>
      buildPdf(
        {
          settings: settings({
            size: 'letter',
            pageNumbers: { show: numbers, position: 'bottom-center', start: 1 },
          }),
          pages: [
            page('p0', meta.id),
            blankPage('b1'),
            { ...blankPage('b2'), turns: 1 },
            { ...blankPage('b3'), section: 'Back' },
          ],
          assets: { [meta.id]: meta },
        },
        { getBytes: () => jpeg, now: NOW },
      )
    // Every operator the page draws, decoded from its content streams.
    const operators = (p: PDFPage) => {
      const contents = p.node.Contents()
      const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : []
      return streams
        .map((ref) => p.doc.context.lookup(ref))
        .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
        .map((s) => new TextDecoder().decode(decodePDFRawStream(s).decode()))
        .join('\n')
    }
    const xObjects = (p: PDFPage) =>
      p.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)?.keys().length ?? 0

    const numbered = await PDFDocument.load(await build(true))
    const pages = numbered.getPages()
    // Letter, portrait unless turned (orientation Auto).
    expect(pages.map((p) => [p.getWidth(), p.getHeight()])).toEqual([
      [792, 612],
      [612, 792],
      [792, 612],
      [612, 792],
    ])
    const [photo, ...blanks] = pages
    if (!photo) throw new Error('no pages')
    expect(xObjects(photo)).toBe(1)
    for (const [i, blank] of blanks.entries()) {
      expect(xObjects(blank)).toBe(0)
      const ops = operators(blank)
      // Only the page number: one text block, nothing drawn outside it.
      expect(ops).toContain(`<${Buffer.from(String(i + 2)).toString('hex')}> Tj`)
      expect(ops.replace(/BT[\s\S]*?ET/g, '').trim()).toBe('q\n\nQ')
    }
    const text = extractText(await build(true))
    if (text !== null)
      expect(text.split('\f').map((t) => t.trim())).toEqual(['1', '2', '3', '4', ''])

    // Without numbers a blank page draws nothing at all.
    const bare = await PDFDocument.load(await build(false))
    for (const blank of bare.getPages().slice(1)) {
      expect(xObjects(blank)).toBe(0)
      expect(operators(blank).trim()).toBe('')
    }
  })

  it('encrypts with the password so the file only opens with it', async () => {
    const plain = await build(settings(), [{ file: 'quad-landscape.jpg' }])
    const { bytes } = await buildWithPassword('correct horse')
    await expect(PDFDocument.load(bytes)).rejects.toThrow()
    const opened = await PDFDocument.load(bytes, { password: 'correct horse' })
    expect(opened.getPageCount()).toBe(1)
    expect(plain.bytes.length).toBeGreaterThan(0)
    if (hasQpdf) {
      const path = join(work, 'locked.pdf')
      writeFileSync(path, bytes)
      const info = execFileSync('qpdf', [
        '--password=correct horse',
        '--show-encryption',
        path,
      ]).toString()
      expect(info).toMatch(/AESv3|256/)
    }
  })

  it.skipIf(!hasQpdf)('opens with the password however its accents were typed', async () => {
    // Decomposed (e + combining acute, as macOS often types) vs composed.
    const { bytes } = await buildWithPassword('cafe\u0301 ﬁle')
    const path = join(work, 'accents.pdf')
    writeFileSync(path, bytes)
    const opens = (password: string) => {
      try {
        execFileSync('qpdf', [`--password=${password}`, '--check', path], { stdio: 'ignore' })
        return true
      } catch {
        return false
      }
    }
    expect(opens('caf\u00e9 file')).toBe(true) // NFKC: composed é, "ﬁ" ligature → "fi"
    expect(opens('cafe')).toBe(false)
  })

  it('refuses a password PDF readers would cut short', async () => {
    await expect(buildWithPassword('a'.repeat(128))).rejects.toThrow(/too long/)
    await expect(buildWithPassword('a'.repeat(127))).resolves.toBeDefined()
    // Bytes, not characters: 43 three-byte characters is 129 bytes.
    await expect(buildWithPassword('€'.repeat(43))).rejects.toThrow(/too long/)
  })

  it('reports progress per page', async () => {
    const seen: number[] = []
    const { meta, bytes } = await fileAsset('quad-landscape.jpg')
    await buildPdf(
      {
        settings: settings(),
        pages: [page('a', meta.id), page('b', meta.id)],
        assets: { [meta.id]: meta },
      },
      { getBytes: () => bytes, onProgress: (done) => seen.push(done) },
    )
    expect(seen).toEqual([1, 2])
  })
})

describe('placement', () => {
  it('puts an unrotated image’s corner at bottom-left of its box in PDF space', () => {
    const layout = layoutPage(
      settings({ size: 'letter', orientation: 'portrait' }),
      asset('a', { width: 200, height: 100 }),
      page('p', 'a'),
    )
    const at = placement(layout, 0)
    expect(at.x).toBeCloseTo(0)
    expect(at.y).toBeCloseTo(396 - 153)
    expect(at.rotate).toBeCloseTo(0)
  })

  it('swaps the stored size for a sideways-stored JPEG', () => {
    const layout = layoutPage(settings(), asset('a', { width: 200, height: 100 }), page('p', 'a'))
    const at = placement(layout, 1)
    expect(at.width).toBeCloseTo(layout.image.height)
    expect(at.height).toBeCloseTo(layout.image.width)
    expect(at.rotate).toBeCloseTo(-90)
  })
})

describe('pdfFilename', () => {
  it('slugs the title and falls back to a dated name', () => {
    expect(pdfFilename('Tax return — 2026 (signed)')).toBe('Tax-return-2026-signed.pdf')
    expect(pdfFilename('Café receipts.pdf')).toBe('Cafe-receipts.pdf')
    expect(pdfFilename('   ', NOW)).toBe('scans-2026-10-21.pdf')
  })
})

/*
 * The real test of the geometry: render the exported PDF with poppler and
 * check that each coloured quadrant of the image lands where the layout (and
 * therefore the on-screen preview) says it should. Skipped if pdftoppm isn't
 * installed; CI installs it.
 */
const hasPdftoppm = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

// Quadrant centres catch rotation; points near each corner catch content that
// is the wrong size or offset (e.g. a PDF's media box embedded instead of its
// crop box), which can leave the centres looking right.
const QUADRANTS = {
  tl: { at: [0.25, 0.25], rgb: [220, 30, 30] },
  tr: { at: [0.75, 0.25], rgb: [30, 170, 60] },
  bl: { at: [0.25, 0.75], rgb: [30, 60, 220] },
  br: { at: [0.75, 0.75], rgb: [240, 200, 20] },
  'tl corner': { at: [0.06, 0.06], rgb: [220, 30, 30] },
  'tr corner': { at: [0.94, 0.06], rgb: [30, 170, 60] },
  'bl corner': { at: [0.06, 0.94], rgb: [30, 60, 220] },
  'br corner': { at: [0.94, 0.94], rgb: [240, 200, 20] },
} as const

const DPI = 36 // 0.5 px per point
const work = mkdtempSync(join(tmpdir(), 'collated-raster-'))
afterAll(() => {
  rmSync(work, { recursive: true, force: true })
})

/** Renders a page (1-based) and returns a pixel reader in PDF points (top-left origin). */
const rasterise = (bytes: Uint8Array, n = 1) => {
  const pdfPath = join(work, `${String(Math.random()).slice(2)}.pdf`)
  writeFileSync(pdfPath, bytes)
  const prefix = pdfPath.replace(/\.pdf$/, '')
  execFileSync('pdftoppm', [
    '-r',
    String(DPI),
    '-f',
    String(n),
    '-l',
    String(n),
    '-singlefile',
    pdfPath,
    prefix,
  ])
  const file = readdirSync(work).find((f) => join(work, f).startsWith(prefix) && f.endsWith('.ppm'))
  if (!file) throw new Error('pdftoppm produced nothing')
  const ppm = readFileSync(join(work, file))
  // P6\n<w> <h>\n255\n<rgb...>
  const header = ppm.subarray(0, 50).toString('latin1').split(/\s+/)
  const w = Number(header[1])
  const offset = ppm.indexOf('255\n', 0, 'latin1') + 4
  return (xPt: number, yPt: number) => {
    const x = Math.round((xPt * DPI) / 72)
    const y = Math.round((yPt * DPI) / 72)
    const i = offset + (y * w + x) * 3
    return [ppm[i], ppm[i + 1], ppm[i + 2]] as number[]
  }
}

const close = (a: readonly number[], b: readonly number[]) =>
  a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 40)

/**
 * Checks a rendered page against one picture's layout: the fixture's four
 * coloured quadrants where the layout puts them, white where it puts none
 * inside the picture's printable area (its cell, on a combined page).
 */
const expectDrawn = (pixel: (x: number, y: number) => number[], layout: Layout) => {
  const { cx, cy, width, height, rotation } = layout.image
  const r = (rotation * Math.PI) / 180
  for (const [quadrant, { at, rgb }] of Object.entries(QUADRANTS)) {
    const dx = (at[0] - 0.5) * width
    const dy = (at[1] - 0.5) * height
    // Clockwise rotation in y-down screen space — what CSS rotate() does.
    const x = cx + dx * Math.cos(r) - dy * Math.sin(r)
    const y = cy + dx * Math.sin(r) + dy * Math.cos(r)
    const inside =
      x > layout.content.x + 2 &&
      x < layout.content.x + layout.content.width - 2 &&
      y > layout.content.y + 2 &&
      y < layout.content.y + layout.content.height - 2
    const got = pixel(x, y)
    if (inside)
      expect(
        close(got, rgb),
        `${quadrant} at ${x.toFixed(0)},${y.toFixed(0)} was ${got.join(',')}`,
      ).toBe(true)
  }
  // A grid over the printable area, each point checked against the colour
  // the layout puts there: catches content shifted or scaled by a little.
  const quadrantColour = (u: number, v: number) =>
    u < 0.5
      ? v < 0.5
        ? QUADRANTS.tl.rgb
        : QUADRANTS.bl.rgb
      : v < 0.5
        ? QUADRANTS.tr.rgb
        : QUADRANTS.br.rgb
  const band = 0.04
  for (let gx = 1; gx < 16; gx++) {
    for (let gy = 1; gy < 16; gy++) {
      const x = layout.content.x + (layout.content.width * gx) / 16
      const y = layout.content.y + (layout.content.height * gy) / 16
      const dx = x - cx
      const dy = y - cy
      const u = (dx * Math.cos(r) + dy * Math.sin(r)) / width + 0.5
      const v = (-dx * Math.sin(r) + dy * Math.cos(r)) / height + 0.5
      // Skip points near an edge or a quadrant boundary, where resampling blurs.
      const near = (n: number) =>
        Math.abs(n) < band || Math.abs(n - 0.5) < band || Math.abs(n - 1) < band
      if (near(u) || near(v)) continue
      const want = u < 0 || u > 1 || v < 0 || v > 1 ? [255, 255, 255] : quadrantColour(u, v)
      const got = pixel(x, y)
      expect(
        close(got, want),
        `grid ${gx},${gy} (u ${u.toFixed(2)}, v ${v.toFixed(2)}) was ${got.join(',')}`,
      ).toBe(true)
    }
  }
  // Margins (and gaps between cells) stay blank: the image is clipped to
  // its printable area.
  const { x, y, height: h } = layout.content
  const off = Math.min(8, x / 2)
  if (x > 4) {
    const got = pixel(x - off, y + h / 2)
    expect(
      close(got, [255, 255, 255]),
      `left of ${String(x)},${String(y)} was ${got.join(',')}`,
    ).toBe(true)
  }
}

describe.skipIf(!hasPdftoppm)('rendered output matches the layout', () => {
  const cases: { name: string; file: string; s?: Partial<Settings>; p?: Partial<Page> }[] = [
    // The filter fake returns an upright PNG; EXIF turns must not apply twice.
    { name: 'filtered EXIF 6 photo', file: 'quad-exif6.jpg', p: { filter: 'grey', turns: 1 } },
    { name: 'upright JPEG', file: 'quad-landscape.jpg' },
    { name: 'PDF page', file: 'quad-3pages.pdf#1' },
    { name: 'PDF page with /Rotate 90', file: 'quad-rotate90.pdf#0' },
    {
      name: 'PDF /Rotate 90 + turn + angle',
      file: 'quad-rotate90.pdf#0',
      p: { turns: 1, angle: 15 },
    },
    { name: 'PDF crop box off the origin', file: 'quad-cropbox.pdf#0', s: { margin: 30 } },
    { name: 'owner-locked PDF', file: 'quad-owner-locked.pdf#2', p: { turns: 2 } },
    { name: 'quarter turn', file: 'quad-landscape.jpg', p: { turns: 1 } },
    { name: 'half turn + straighten', file: 'quad-landscape.jpg', p: { turns: 2, angle: 12 } },
    { name: 'EXIF 6, no user turn', file: 'quad-exif6.jpg' },
    { name: 'EXIF 6 + three turns + angle', file: 'quad-exif6.jpg', p: { turns: 3, angle: -20 } },
    { name: 'EXIF 3', file: 'quad-exif3.jpg' },
    {
      name: 'PNG, scaled down, margin',
      file: 'quad-landscape.png',
      s: { margin: 50 },
      p: { scale: 0.6 },
    },
    {
      name: 'portrait page, cover',
      file: 'quad-landscape.jpg',
      s: { orientation: 'portrait' },
      p: { fit: 'cover', scale: 0.7 },
    },
    // Hidden parts aren't stored: these keep only the visible part.
    { name: 'Fill, cropped to the page', file: 'quad-landscape.jpg', p: { fit: 'cover' } },
    {
      name: 'scaled past 100%, straightened',
      file: 'quad-landscape.jpg',
      s: { margin: 40 },
      p: { scale: 1.5, angle: 10 },
    },
    {
      name: 'EXIF 6, turned and scaled past 100%',
      file: 'quad-exif6.jpg',
      p: { turns: 1, scale: 1.4, angle: -7 },
    },
    { name: 'PNG filled onto a portrait page', file: 'quad-landscape.png', p: { fit: 'cover' } },
  ]

  it.each(cases)('$name', async ({ file, s, p }) => {
    const docSettings = settings({ size: 'letter', ...s })
    const { bytes, assets, pages } = await build(docSettings, [{ file, ...(p ? { page: p } : {}) }])
    const pageModel = pages[0]
    const meta = assets[file]
    if (!pageModel || !meta) throw new Error('setup')
    const layout = layoutPage(docSettings, meta, pageModel)
    const pixel = rasterise(bytes)
    expectDrawn(pixel, layout)
  })
})

describe.skipIf(!hasPdftoppm)('combined pages match the layout (#76)', () => {
  interface Picture {
    file: string
    look?: Partial<PageTransform>
  }
  const buildSheet = async (s: Settings, kind: SheetKind, pictures: Picture[]) => {
    const files = new Map(
      await Promise.all(pictures.map(async ({ file }) => [file, await fileAsset(file)] as const)),
    )
    const assets = Object.fromEntries([...files].map(([k, v]) => [k, v.meta]))
    const bytesById = new Map([...files.values()].map((v) => [v.meta.bytesId, v.bytes]))
    const slots: Slot[] = pictures.map(({ file, look }) => ({
      assetId: file,
      ...DEFAULT_TRANSFORM,
      ...look,
    }))
    const sheet: Page = {
      id: 'sheet',
      assetId: pictures[0]?.file ?? '',
      ...DEFAULT_TRANSFORM,
      sheet: { kind, slots },
    }
    const bytes = await buildPdf(
      { settings: s, pages: [sheet], assets },
      {
        getBytes: (id) => bytesById.get(id) ?? new Uint8Array(),
        processImage: (bytes, job) => Promise.resolve(canvasStandIn(bytes, job)),
        now: NOW,
      },
    )
    return { bytes, layout: layoutSheet(s, assets, sheet) }
  }

  const cases: { name: string; kind: SheetKind; s?: Partial<Settings>; pictures: Picture[] }[] = [
    {
      name: '2-up: a photo and an EXIF-rotated photo, turned',
      kind: 'two',
      pictures: [{ file: 'quad-landscape.jpg' }, { file: 'quad-exif6.jpg', look: { turns: 1 } }],
    },
    {
      name: '2-up, landscape, with a margin and a straightened PDF page',
      kind: 'two',
      s: { orientation: 'landscape', margin: 36 },
      pictures: [
        { file: 'quad-portrait.jpg' },
        { file: 'quad-rotate90.pdf#0', look: { angle: 8 } },
      ],
    },
    {
      name: '4-up: photo, PDF page, filled PNG, scaled EXIF photo',
      kind: 'four',
      pictures: [
        { file: 'quad-landscape.jpg' },
        { file: 'quad-3pages.pdf#1' },
        { file: 'quad-landscape.png', look: { fit: 'cover' } },
        { file: 'quad-exif6.jpg', look: { scale: 1.3, angle: -10 } },
      ],
    },
    {
      name: '4-up with three pictures, match-image page',
      kind: 'four',
      s: { size: 'image', margin: 20, imageDpi: 40 },
      pictures: [
        { file: 'quad-landscape.jpg' },
        { file: 'quad-portrait.jpg', look: { turns: 2 } },
        { file: 'quad-exif3.jpg' },
      ],
    },
    {
      name: 'ID card: both sides at card size, one filled',
      kind: 'id-card',
      pictures: [
        { file: 'quad-landscape.jpg', look: { fit: 'cover' } },
        { file: 'quad-exif6.jpg' },
      ],
    },
  ]

  it.each(cases)('$name', async ({ kind, s, pictures }) => {
    const docSettings = settings({ size: 'letter', ...s })
    const { bytes, layout } = await buildSheet(docSettings, kind, pictures)
    expect(layout.pictures).toHaveLength(pictures.length)
    const pixel = rasterise(bytes)
    for (const picture of layout.pictures) expectDrawn(pixel, picture)
    // Cells don't overlap: each picture is clipped to its own.
    for (const [i, a] of layout.pictures.entries()) {
      for (const b of layout.pictures.slice(i + 1)) {
        const apart =
          a.content.x + a.content.width <= b.content.x + 0.01 ||
          b.content.x + b.content.width <= a.content.x + 0.01 ||
          a.content.y + a.content.height <= b.content.y + 0.01 ||
          b.content.y + b.content.height <= a.content.y + 0.01
        expect(apart).toBe(true)
      }
    }
  })

  it('prints an ID card at 85.6 × 54 mm', async () => {
    const { bytes, layout } = await buildSheet(settings({ size: 'a4' }), 'id-card', [
      { file: 'quad-landscape.jpg', look: { fit: 'cover' } },
      { file: 'quad-landscape.png', look: { fit: 'cover' } },
    ])
    const mm = (pt: number) => (pt / 72) * 25.4
    for (const { content } of layout.pictures) {
      expect(mm(content.width)).toBeCloseTo(85.6, 1)
      expect(mm(content.height)).toBeCloseTo(54, 1)
    }
    // Filled to the card's edges, and nothing outside them.
    const pixel = rasterise(bytes)
    const [front] = layout.pictures
    if (!front) throw new Error('setup')
    const { x, y, width, height } = front.content
    expect(close(pixel(x + 3, y + 3), QUADRANTS.tl.rgb)).toBe(true)
    expect(close(pixel(x + width - 3, y + height - 3), QUADRANTS.br.rgb)).toBe(true)
    expect(close(pixel(x - 3, y + height / 2), [255, 255, 255])).toBe(true)
    expect(close(pixel(x + width / 2, y + height + 3), [255, 255, 255])).toBe(true)
  })
})

describe.skipIf(!hasPdftoppm)('a page that hides part of its image', () => {
  // gradient.png: red = how far across, green = how far down.
  const cases: { name: string; s?: Partial<Settings>; p: Partial<Page> }[] = [
    { name: 'Fill', p: { fit: 'cover' } },
    { name: 'scaled 150%, straightened, margin', s: { margin: 40 }, p: { scale: 1.5, angle: 10 } },
    { name: 'turned, scaled 180%', s: { orientation: 'portrait' }, p: { turns: 1, scale: 1.8 } },
  ]

  it.each(cases)('stores only what shows, in place ($name)', async ({ s, p }) => {
    const docSettings = settings({ size: 'letter', ...s })
    const { bytes, assets, pages } = await build(docSettings, [{ file: 'gradient.png', page: p }])
    const meta = assets['gradient.png']
    const pageModel = pages[0]
    if (!meta || !pageModel) throw new Error('setup')
    const layout = layoutPage(docSettings, meta, pageModel)

    // The stored image is the visible part, not the whole image.
    const listed = execFileSync('pdfimages', ['-list', '-'], { input: Buffer.from(bytes) })
      .toString()
      .split('\n')
      .slice(2)
      .filter(Boolean)
      .map((line) => line.trim().split(/\s+/).map(String))
    expect(listed).toHaveLength(1)
    const [, , , w = '0', h = '0'] = listed[0] ?? []
    expect(Number(w) * Number(h)).toBeLessThan(meta.width * meta.height * 0.9)

    // And it lands where the whole image would have: colour = position.
    const pixel = rasterise(bytes)
    const { cx, cy, width, height, rotation } = layout.image
    const r = (rotation * Math.PI) / 180
    let checked = 0
    for (let gx = 1; gx < 12; gx++) {
      for (let gy = 1; gy < 12; gy++) {
        const x = layout.content.x + (layout.content.width * gx) / 12
        const y = layout.content.y + (layout.content.height * gy) / 12
        const dx = x - cx
        const dy = y - cy
        const u = (dx * Math.cos(r) + dy * Math.sin(r)) / width + 0.5
        const v = (-dx * Math.sin(r) + dy * Math.cos(r)) / height + 0.5
        if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) continue
        const got = pixel(x, y)
        const want = [255 * u, 255 * v, 128]
        expect(
          got.every((c, i) => Math.abs(c - (want[i] ?? 0)) < 16),
          `at u ${u.toFixed(2)}, v ${v.toFixed(2)}: ${got.join(',')}`,
        ).toBe(true)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(40)
  })
})

describe('cropping a page’s hidden part', () => {
  it('crops on whole pixels, copies them 1:1, and keeps a PNG lossless', async () => {
    const jobs: ImageJob[] = []
    const { bytes, meta } = await fileAsset('gradient.png')
    const docSettings = settings({ size: 'letter' })
    await buildPdf(
      {
        settings: docSettings,
        pages: [page('p', meta.id, { scale: 1.37, angle: 3 })],
        assets: { [meta.id]: meta },
      },
      {
        getBytes: () => bytes,
        processImage: (b, job) => {
          jobs.push(job)
          return Promise.resolve(canvasStandIn(b, job))
        },
      },
    )
    const [job] = jobs
    if (!job?.part) throw new Error('expected a cropped job')
    const { x0, y0, x1, y1 } = job.part
    for (const [edge, size] of [
      [x0, meta.width],
      [x1, meta.width],
      [y0, meta.height],
      [y1, meta.height],
    ] as const) {
      expect(Number.isInteger(Math.round(edge * size * 1e6) / 1e6)).toBe(true)
    }
    // Output is exactly the cropped pixels: no resampling at 100%.
    expect(job.width).toBe(Math.round((x1 - x0) * meta.width))
    expect(job.height).toBe(Math.round((y1 - y0) * meta.height))
    expect(job.format).toBe('png')
  })

  it('re-encodes a cropped JPEG once, at 0.92', () => {
    const job = imageJob(
      asset('a', { width: 1000, height: 800 }),
      { filter: 'original' },
      500,
      null,
      {
        x0: 0.1,
        y0: 0,
        x1: 0.9,
        y1: 1,
      },
    )
    expect(job).toMatchObject({ format: 'jpeg', quality: 0.92, width: 800, height: 800 })
  })
})

describe('watermark (#78)', () => {
  const stamp = { ...NO_WATERMARK, show: true, text: 'Copy for Acme Bank only' }

  /** Words of page `n` (from 1) with their boxes, in points from the top-left. */
  const words = (bytes: Uint8Array, n: number) => {
    const xml = execFileSync('pdftotext', ['-f', String(n), '-l', String(n), '-bbox', '-', '-'], {
      input: Buffer.from(bytes),
    }).toString()
    return [
      ...xml.matchAll(
        /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
      ),
    ].map((m) => ({
      x0: Number(m[1]),
      y0: Number(m[2]),
      x1: Number(m[3]),
      y1: Number(m[4]),
      text: m[5] ?? '',
    }))
  }
  const union = (ws: ReturnType<typeof words>) => ({
    x0: Math.min(...ws.map((w) => w.x0)),
    y0: Math.min(...ws.map((w) => w.y0)),
    x1: Math.max(...ws.map((w) => w.x1)),
    y1: Math.max(...ws.map((w) => w.y1)),
  })

  it.skipIf(!hasPdftotext)('prints it as text where the layout puts it', async () => {
    const s = settings({
      size: 'letter',
      orientation: 'portrait',
      margin: 72,
      watermark: { ...stamp, position: 'footer' },
    })
    const { bytes } = await build(s, [{ file: 'quad-landscape.jpg' }])
    const ws = words(bytes, 1)
    expect(ws.map((w) => w.text).join(' ')).toBe('Copy for Acme Bank only')
    const mark = watermarkMark(s.watermark, 'p0', { width: 612, height: 792 }, 72, false)
    if (!mark) throw new Error('no mark')
    const box = union(ws)
    expect((box.x0 + box.x1) / 2).toBeCloseTo(mark.x, 0)
    // The baseline lies between the capitals' top and the descenders' foot.
    expect(box.y0).toBeLessThan(mark.baseline - mark.size * 0.6)
    expect(box.y1).toBeGreaterThan(mark.baseline)
    expect(box.y1).toBeLessThan(mark.baseline + mark.size * 0.35)
  })

  it.skipIf(!hasPdftotext)(
    'puts a header, footer and Bates number where marginMarks says (#212)',
    async () => {
      const s = settings({
        size: 'letter',
        orientation: 'portrait',
        margin: 72,
        title: 'Lease',
        headerFooter: {
          ...NO_HEADER_FOOTER,
          show: true,
          text: { ...NO_HEADER_FOOTER.text, 'top-left': '{file}', 'bottom-center': 'Page {page}' },
        },
        bates: { ...NO_BATES, show: true, prefix: 'ABC', start: 7 },
      })
      const { bytes } = await build(s, [{ file: 'quad-landscape.jpg' }])
      const ws = words(bytes, 1)
      const marks = marginMarks(
        s,
        0,
        { count: 1, file: 'Lease', date: '' },
        { width: 612, height: 792 },
        72,
      )
      expect(marks.map((m) => m.text)).toEqual(['Lease', 'Page 1', 'ABC000007'])
      const at = (text: string) => {
        const found = ws.filter((w) => text.split(' ').includes(w.text))
        if (!found.length) throw new Error(`no ${text}`)
        return union(found)
      }
      const [left, centre, right] = marks as [NumberMark, NumberMark, NumberMark]
      expect(at('Lease').x0).toBeCloseTo(left.x, 0)
      expect((at('Page 1').x0 + at('Page 1').x1) / 2).toBeCloseTo(centre.x, 0)
      expect(at('ABC000007').x1).toBeCloseTo(right.x, 0)
      for (const mark of marks) {
        const box = at(mark.text)
        expect(box.y0).toBeLessThan(mark.baseline)
        expect(box.y1).toBeGreaterThan(mark.baseline)
      }
    },
  )

  it('refuses header text its font can’t write', async () => {
    const s = settings({
      headerFooter: {
        ...NO_HEADER_FOOTER,
        show: true,
        text: { ...NO_HEADER_FOOTER.text, 'top-center': 'Лист {page}' },
      },
    })
    await expect(build(s, [{ file: 'quad-landscape.jpg' }])).rejects.toThrow(/can’t write/)
  })

  it.skipIf(!hasPdftotext)(
    'runs across the middle of the page, on the chosen pages only',
    async () => {
      const s = settings({ size: 'letter', watermark: { ...stamp, pageIds: ['p1'] } })
      const { bytes } = await build(s, [
        { file: 'quad-landscape.jpg', page: { turns: 1 } },
        { file: 'quad-landscape.jpg', page: { turns: 1 } },
      ])
      expect(words(bytes, 1)).toEqual([])
      const mark = watermarkMark(s.watermark, 'p1', { width: 612, height: 792 }, 0, false)
      if (!mark) throw new Error('no mark')
      // Every word sits on the diagonal through the centre, and the words
      // spread evenly either side of it.
      const r = (mark.angle * Math.PI) / 180
      const along: number[] = []
      for (const w of words(bytes, 2)) {
        const dx = (w.x0 + w.x1) / 2 - 306
        const dy = (w.y0 + w.y1) / 2 - 396
        expect(Math.abs(-Math.sin(r) * dx + Math.cos(r) * dy)).toBeLessThan(mark.size * 0.6)
        along.push(Math.cos(r) * dx + Math.sin(r) * dy)
      }
      expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(400)
      expect(Math.abs((Math.max(...along) + Math.min(...along)) / 2)).toBeLessThan(mark.size)
    },
  )

  it('refuses text the standard font can’t set, unless every page burns it in', async () => {
    const s = settings({ watermark: { ...stamp, text: 'Kopia dla Łukasza' } })
    await expect(build(s, [{ file: 'quad-landscape.jpg' }])).rejects.toThrow(
      /font has no Ł\. Use Latin letters, or burn it into the pages/,
    )
  })

  describe('burned in', () => {
    const flatten = async (s: Settings, files: string[]) => {
      const jobs: FlattenJob[] = []
      const loaded = await Promise.all(files.map(fileAsset))
      const bytes = await buildPdf(
        {
          settings: s,
          pages: loaded.map(({ meta }, i) => page(`p${String(i)}`, meta.id)),
          assets: Object.fromEntries(loaded.map(({ meta }) => [meta.id, meta])),
        },
        {
          getBytes: (id) =>
            loaded.find(({ meta }) => meta.bytesId === id)?.bytes ?? new Uint8Array(),
          processImage: (b, job) => Promise.resolve(canvasStandIn(b, job)),
          // Stands in for the canvas: a blank page of the asked size.
          flattenPage: (job) => {
            jobs.push(job)
            const w = Math.round(job.page.width * job.scale)
            const h = Math.round(job.page.height * job.scale)
            return Promise.resolve(
              new Uint8Array(
                execFileSync('python3', [
                  '-c',
                  `import sys; from PIL import Image; Image.new('RGB', (${String(w)}, ${String(h)}), 'white').save(sys.stdout.buffer, 'JPEG')`,
                ]),
              ),
            )
          },
          now: NOW,
        },
      )
      return { bytes, jobs }
    }

    it('draws image pages as one picture, leaving no text to delete', async () => {
      // Along the foot, so poppler reads the PDF page's words in order.
      const s = settings({
        size: 'letter',
        watermark: { ...stamp, position: 'footer', flatten: true },
      })
      const { bytes, jobs } = await flatten(s, ['quad-landscape.jpg', 'quad-3pages.pdf#0'])
      // The photo's page is one picture; the PDF page keeps it as text.
      expect(jobs).toHaveLength(1)
      const [job] = jobs
      expect(job?.pictures).toHaveLength(1)
      expect(job?.mark.text).toBe('Copy for Acme Bank only')
      expect(job?.scale).toBeGreaterThanOrEqual(FLATTEN_MIN_SCALE)
      expect(job?.pictures[0]?.image).toEqual(
        layoutPage(
          s,
          (await fileAsset('quad-landscape.jpg')).meta,
          page('p0', 'quad-landscape.jpg'),
        ).image,
      )
      if (!hasPdftotext) return
      expect(words(bytes, 1)).toEqual([])
      expect(words(bytes, 2).map((w) => w.text)).toEqual(['Copy', 'for', 'Acme', 'Bank', 'only'])
    })

    it('can burn in what the standard font can’t set', async () => {
      const s = settings({ watermark: { ...stamp, text: 'Kopia dla Łukasza', flatten: true } })
      const { jobs } = await flatten(s, ['quad-landscape.jpg'])
      expect(jobs[0]?.mark.text).toBe('Kopia dla Łukasza')
    })

    it('keeps the sharpness of a large photo, and its compression', async () => {
      const s = settings({
        size: 'letter',
        quality: 'balanced',
        watermark: { ...stamp, flatten: true },
      })
      const { jobs } = await flatten(s, ['doc-photo.jpg'])
      const [job] = jobs
      const picture = job?.pictures[0]
      if (!job || !picture) throw new Error('no job')
      // At least as many pixels per point as the embedded image would have had.
      expect(job.scale * picture.image.width).toBeGreaterThanOrEqual((picture.job?.width ?? 0) - 1)
      expect(job.quality).toBeLessThan(0.92)
    })
  })
})

describe('signatures (#111)', () => {
  /** A 300 × 100 PNG: transparent, with a magenta bar along its middle third. */
  const SIGNATURE = new Uint8Array(
    execFileSync('python3', [
      '-c',
      `import sys; from PIL import Image, ImageDraw
im = Image.new('RGBA', (300, 100), (0, 0, 0, 0))
ImageDraw.Draw(im).rectangle((0, 34, 299, 65), fill=(230, 0, 200, 255))
im.save(sys.stdout.buffer, 'PNG')`,
    ]),
  )
  const MAGENTA = [230, 0, 200]
  const signatureAsset = asset('signature-s1', {
    format: 'png',
    width: 300,
    height: 100,
    name: 'Signature',
  })
  const mark = (patch: Partial<ImageMark> = {}): ImageMark => ({
    id: 'm1',
    kind: 'signature',
    assetId: signatureAsset.id,
    x: 0.3,
    y: 0.9,
    width: 0.45,
    angle: 0,
    ...patch,
  })

  const signed = async (s: Settings, file: string, marks: Mark[], flatten?: FlattenJob[]) => {
    const { meta, bytes } = await fileAsset(file)
    const assets = { [meta.id]: meta, [signatureAsset.id]: signatureAsset }
    const pages = [page('p0', meta.id, { marks })]
    const out = await buildPdf(
      { settings: s, pages, assets },
      {
        getBytes: (id) => (id === signatureAsset.bytesId ? SIGNATURE : bytes),
        processImage: (b, job) => Promise.resolve(canvasStandIn(b, job)),
        flattenPage: (job) => {
          flatten?.push(job)
          return Promise.resolve(
            new Uint8Array(
              execFileSync('python3', [
                '-c',
                `import sys; from PIL import Image; Image.new('RGB', (${String(Math.round(job.page.width))}, ${String(Math.round(job.page.height))}), 'white').save(sys.stdout.buffer, 'JPEG')`,
              ]),
            ),
          )
        },
        now: NOW,
      },
    )
    const sheet = layoutSheet(s, assets, pages[0] ?? page('p0', meta.id))
    return { bytes: out, sheet, assets }
  }

  /** The magenta bar where `markBox` says, the page (not the PNG's box) round it. */
  const expectSigned = (pixel: (x: number, y: number) => number[], box: Layout['image']) => {
    const r = (box.rotation * Math.PI) / 180
    const at = (u: number, v: number) => {
      const dx = u * box.width
      const dy = v * box.height
      return [
        box.cx + dx * Math.cos(r) - dy * Math.sin(r),
        box.cy + dx * Math.sin(r) + dy * Math.cos(r),
      ] as const
    }
    // The bar's middle and its ends along the signature's own axis…
    for (const u of [-0.45, 0, 0.45]) {
      const [x, y] = at(u, 0)
      expect(close(pixel(x, y), MAGENTA), `bar at ${x.toFixed(0)},${y.toFixed(0)}`).toBe(true)
    }
    // …and above and below it, the transparent PNG shows what's under it.
    for (const v of [-0.4, 0.4]) {
      const [x, y] = at(0, v)
      expect(close(pixel(x, y), MAGENTA), `clear at ${x.toFixed(0)},${y.toFixed(0)}`).toBe(false)
    }
  }

  it.skipIf(!hasPdftoppm)(
    'draws it over a photo where the preview does, turned, in the margin too',
    async () => {
      const s = settings({ size: 'letter', orientation: 'portrait', margin: 72 })
      const m = mark({ x: 0.5, y: 0.95, angle: 12 })
      const { bytes, sheet } = await signed(s, 'quad-landscape.jpg', [m])
      const box = markBox(m, sheet.page, signatureAsset)
      const pixel = rasterise(bytes)
      expectSigned(pixel, box)
      // The photo is still there under the page's content.
      const picture = sheet.pictures[0]
      if (picture) expectDrawn(pixel, picture)
    },
  )

  it.skipIf(!hasPdftoppm)('draws it over a PDF page, keeping the page as vectors', async () => {
    const s = settings({ size: 'image' })
    const m = mark({ x: 0.6, y: 0.4, width: 0.3, angle: -20 })
    const { bytes, sheet } = await signed(s, 'quad-3pages.pdf#0', [m])
    expectSigned(rasterise(bytes), markBox(m, sheet.page, signatureAsset))
    const doc = await PDFDocument.load(bytes)
    const xobjects = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict)
    // The source page as a form, and the signature as an image.
    const subtypes = (xobjects?.keys() ?? []).map((k) =>
      String(
        (xobjects?.lookup(k) as PDFRawStream | undefined)?.dict.get(PDFName.of('Subtype')) ?? '',
      ),
    )
    expect(subtypes.toSorted()).toEqual(['/Form', '/Image'])
  })

  it('burns it into a flattened page, under the watermark', async () => {
    const s = settings({
      watermark: { ...NO_WATERMARK, show: true, text: 'Copy', flatten: true },
    })
    const jobs: FlattenJob[] = []
    // Small on the page, so its own pixels ask for more than 150 dpi.
    const m = mark({ width: 0.1 })
    const { sheet } = await signed(s, 'quad-landscape.jpg', [m], jobs)
    expect(jobs).toHaveLength(1)
    const box = markBox(m, sheet.page, signatureAsset)
    expect(jobs[0]?.marks).toEqual([{ kind: 'image', bytes: SIGNATURE, image: box }])
    // Drawn at no less than the signature's own resolution.
    expect((jobs[0]?.scale ?? 0) * box.width).toBeGreaterThanOrEqual(signatureAsset.width - 1e-6)
  })

  it('refuses a page whose signature is missing', async () => {
    const { meta, bytes } = await fileAsset('quad-landscape.jpg')
    await expect(
      buildPdf(
        {
          settings: settings(),
          pages: [page('p0', meta.id, { marks: [mark()] })],
          assets: { [meta.id]: meta },
        },
        { getBytes: () => bytes, now: NOW },
      ),
    ).rejects.toThrow(/Page 1 refers to missing content/)
  })
})

describe('text, ticks and crosses (#112)', () => {
  const text = (patch: Partial<TextMark> = {}): TextMark => ({
    id: 't1',
    kind: 'text',
    text: 'Avery Quinn',
    x: 0.5,
    y: 0.3,
    angle: 0,
    size: 24 / 612,
    colour: '#000000',
    ...patch,
  })
  const tick = (patch: Partial<StampMark> = {}): StampMark => ({
    id: 's1',
    kind: 'tick',
    x: 0.3,
    y: 0.7,
    angle: 0,
    width: 60 / 612,
    colour: '#c0262d',
    ...patch,
  })
  const build = async (
    marks: Mark[],
    s = settings({ size: 'letter', margin: 36 }),
    jobs?: FlattenJob[],
  ) => {
    const { meta, bytes } = await fileAsset('quad-landscape.jpg')
    const pages = [page('p0', meta.id, { marks })]
    const out = await buildPdf(
      { settings: s, pages, assets: { [meta.id]: meta } },
      {
        getBytes: () => bytes,
        processImage: (b, job) => Promise.resolve(canvasStandIn(b, job)),
        flattenPage: (job) => {
          jobs?.push(job)
          return Promise.resolve(
            new Uint8Array(
              execFileSync('python3', [
                '-c',
                `import sys; from PIL import Image; Image.new('RGB', (${String(Math.round(job.page.width))}, ${String(Math.round(job.page.height))}), 'white').save(sys.stdout.buffer, 'JPEG')`,
              ]),
            ),
          )
        },
        now: NOW,
      },
    )
    return {
      bytes: out,
      sheet: layoutSheet(s, { [meta.id]: meta }, pages[0] ?? page('p0', meta.id)),
    }
  }

  it.skipIf(!hasPdftotext)('writes text as real text, in the box the preview draws', async () => {
    const m = text({ text: 'Avery Quinn\n12 Elm Row' })
    const { bytes, sheet } = await build([m])
    const xml = execFileSync('pdftotext', ['-bbox', '-', '-'], {
      input: Buffer.from(bytes),
    }).toString()
    const found = [
      ...xml.matchAll(
        /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
      ),
    ].map((w) => ({ x0: Number(w[1]), y0: Number(w[2]), x1: Number(w[3]), text: w[5] }))
    expect(found.map((w) => w.text)).toEqual(['Avery', 'Quinn', '12', 'Elm', 'Row'])
    const box = vectorMark(m, sheet.page).box
    const left = box.cx - box.width / 2
    const top = box.cy - box.height / 2
    // Each line starts at the box's left; the second a line lower.
    expect(found[0]?.x0).toBeCloseTo(left, 0)
    expect(found[2]?.x0).toBeCloseTo(left, 0)
    expect((found[2]?.y0 ?? 0) - (found[0]?.y0 ?? 0)).toBeCloseTo(
      m.size * sheet.page.width * TEXT_LINE_HEIGHT,
      0,
    )
    expect(found[0]?.y0).toBeGreaterThan(top - 1)
    expect(found[1]?.x1).toBeLessThan(left + box.width + 1)
  })

  it.skipIf(!hasPdftoppm)('draws a tick as strokes where the preview does, turned', async () => {
    const m = tick({ angle: 20 })
    const { bytes, sheet } = await build([m])
    const pixel = rasterise(bytes)
    const box = vectorMark(m, sheet.page).box
    const r = (box.rotation * Math.PI) / 180
    const at = (u: number, v: number) => {
      const dx = (u - 0.5) * box.width
      const dy = (v - 0.5) * box.height
      return [
        box.cx + dx * Math.cos(r) - dy * Math.sin(r),
        box.cy + dx * Math.sin(r) + dy * Math.cos(r),
      ] as const
    }
    const RED = [192, 38, 45]
    // On the strokes: the elbow, and midway up the long arm…
    for (const [u, v] of [
      [0.4, 0.8],
      [0.64, 0.5],
    ] as const) {
      expect(close(pixel(...at(u, v)), RED), `stroke at ${u},${v}`).toBe(true)
    }
    // …and not in the empty corner above the short arm.
    expect(close(pixel(...at(0.15, 0.15)), RED)).toBe(false)
  })

  it('burns text and stamps into a flattened page, in order', async () => {
    const jobs: FlattenJob[] = []
    const s = settings({
      size: 'letter',
      watermark: { ...NO_WATERMARK, show: true, text: 'Copy', flatten: true },
    })
    const marks = [text(), tick({ kind: 'cross' })]
    const { sheet, bytes } = await build(marks, s, jobs)
    expect(jobs[0]?.marks).toEqual(marks.map((m) => vectorMark(m, sheet.page)))
    // Pixels only: no text of its own on the page.
    if (hasPdftotext) expect(extractText(bytes)?.trim()).toBe('')
  })

  it('refuses text its font can’t write', async () => {
    await expect(build([text({ text: 'Ωmega' })])).rejects.toThrow(/page 1 has Ω/)
  })

  it.skipIf(!hasPdftotext || !hasPdftoppm)(
    'stamps words in capitals, centred in a frame, with the date under them (#213)',
    async () => {
      // In black: the page's picture has no black of its own.
      const m = newLabel(
        'l1',
        { width: 612 },
        { x: 0.5, y: 0.4 },
        'Paid',
        'Dec 10, 2026',
        '#000000',
      )
      const { bytes, sheet } = await build([m])
      const xml = execFileSync('pdftotext', ['-bbox', '-', '-'], {
        input: Buffer.from(bytes),
      }).toString()
      const found = [
        ...xml.matchAll(
          /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
        ),
      ].map((w) => ({ x0: Number(w[1]), x1: Number(w[3]), text: w[5] }))
      expect(found.map((w) => w.text)).toEqual(['PAID', 'Dec', '10,', '2026'])
      const box = vectorMark(m, sheet.page).box
      // The words centred across the box.
      const paid = found[0]
      expect(((paid?.x0 ?? 0) + (paid?.x1 ?? 0)) / 2).toBeCloseTo(box.cx, 0)
      // The frame: black at the middle of its left edge, not just inside it.
      const pixel = rasterise(bytes)
      const BLACK = [0, 0, 0]
      const left = box.cx - box.width / 2
      const frame = m.size * 612 * 0.08
      expect(close(pixel(left + frame / 2, box.cy), BLACK)).toBe(true)
      expect(close(pixel(left + frame * 3, box.cy), BLACK)).toBe(false)
    },
  )
})

describe.skipIf(!hasPdftoppm)('booklets and posters (#119)', () => {
  const A4 = { width: 595.28, height: 841.89 }
  /** A page's layout as drawn on a sheet: scaled, moved, and cut to the sheet. */
  const onSheet = (layout: Layout, at: Placement, sheet: Size): Layout => {
    const move = (x: number, y: number) => ({ x: at.x + x * at.scale, y: at.y + y * at.scale })
    const c = move(layout.content.x, layout.content.y)
    const x0 = Math.max(0, c.x)
    const y0 = Math.max(0, c.y)
    const x1 = Math.min(sheet.width, c.x + layout.content.width * at.scale)
    const y1 = Math.min(sheet.height, c.y + layout.content.height * at.scale)
    const centre = move(layout.image.cx, layout.image.cy)
    return {
      ...layout,
      content: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
      image: {
        ...layout.image,
        cx: centre.x,
        cy: centre.y,
        width: layout.image.width * at.scale,
        height: layout.image.height * at.scale,
      },
    }
  }

  it('folds five pages into the right order, two to a side, against the fold', async () => {
    const s = settings({ size: 'a4', orientation: 'portrait', margin: 20 })
    // Each page turned differently, so a page in the wrong slot shows.
    const items = ([0, 1, 2, 3, 0] as const).map((turns, i) => ({
      file: 'quad-landscape.jpg',
      page: { turns, angle: i === 4 ? 10 : 0 },
    }))
    const print: Imposition = { kind: 'booklet', paper: A4 }
    const { bytes, assets, pages } = await build(s, items, { print })
    const doc = await PDFDocument.load(bytes)
    // 5 pages pad to 8: two sheets, both sides.
    expect(doc.getPageCount()).toBe(4)
    const meta = assets['quad-landscape.jpg']
    if (!meta) throw new Error('setup')
    const layouts = pages.map((p) => layoutPage(s, meta, p))
    const sheets = bookletSheets(
      layouts.map((l) => l.page),
      A4,
    )
    expect(sheets.map((sheet) => sheet.pages.map((p) => p.page))).toEqual([[0], [1], [2], [3, 4]])
    for (const [i, sheet] of sheets.entries()) {
      const pixel = rasterise(bytes, i + 1)
      expect(doc.getPage(i).getSize().width).toBeCloseTo(A4.height, 1)
      for (const at of sheet.pages) {
        const layout = layouts[at.page]
        if (!layout) throw new Error('setup')
        expectDrawn(pixel, onSheet(layout, at, sheet.size))
      }
      // An empty slot (the padding) stays white.
      if (sheet.pages.length === 1) {
        const empty = sheet.pages[0]?.x === sheet.size.width / 2 ? 0.25 : 0.75
        expect(close(pixel(sheet.size.width * empty, sheet.size.height / 2), [255, 255, 255])).toBe(
          true,
        )
      }
    }
  })

  it('tiles a page across 2 × 2 sheets with overlap, cut marks and labels', async () => {
    const s = settings({ size: 'letter', orientation: 'auto', margin: 0 })
    const print: Extract<Imposition, { kind: 'poster' }> = {
      kind: 'poster',
      paper: A4,
      across: 2,
      down: 2,
      overlap: 28.35,
      cutMarks: true,
    }
    const { bytes, assets, pages } = await build(s, [{ file: 'quad-landscape.jpg' }], { print })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(4)
    const meta = assets['quad-landscape.jpg']
    const model = pages[0]
    if (!meta || !model) throw new Error('setup')
    const layout = layoutPage(s, meta, model)
    const sheets = posterSheets([layout.page], print)
    // A landscape page is bigger across landscape sheets.
    expect(sheets[0]?.size.width).toBeCloseTo(A4.height, 1)
    for (const [i, sheet] of sheets.entries()) {
      const pixel = rasterise(bytes, i + 1)
      const [at] = sheet.pages
      if (!at) throw new Error('setup')
      // The grid it checks misses the marks and the label, in the strips by the edges.
      expectDrawn(pixel, onSheet(layout, at, sheet.size))
      for (const cut of sheet.cuts) {
        const got = cut.axis === 'x' ? pixel(cut.at, 20) : pixel(20, cut.at)
        expect(close(got, [0, 0, 0]), `cut on sheet ${String(i + 1)} was ${got.join(',')}`).toBe(
          true,
        )
      }
    }
    expect(sheets.map((sheet) => sheet.cuts.length)).toEqual([0, 1, 1, 2])
    if (hasPdftotext) {
      const text = extractText(bytes) ?? ''
      for (const label of ['A1', 'A2', 'B1', 'B2']) expect(text).toContain(label)
    }
  })

  it('keeps one copy of a poster page however many sheets show it', async () => {
    const s = settings({ size: 'letter' })
    const print: Imposition = {
      kind: 'poster',
      paper: A4,
      across: 3,
      down: 3,
      overlap: 20,
      cutMarks: false,
    }
    const plain = await build(s, [{ file: 'quad-landscape.jpg' }])
    const poster = await build(s, [{ file: 'quad-landscape.jpg' }], { print })
    expect((await PDFDocument.load(poster.bytes)).getPageCount()).toBe(9)
    // The picture is stored once: nine sheets cost little more than one page.
    expect(poster.bytes.length).toBeLessThan(plain.bytes.length + 6_000)
  })
})

describe('comments (#218)', () => {
  const LETTER = { width: 612, height: 792 }
  const highlight = { ...newHighlight('h1', LETTER, { x: 0.5, y: 0.25 }), text: 'Check «this»' }
  // As big as a note gets, so its sheet shows between the lines at 36 dpi.
  const note = {
    ...newNote('n1', LETTER, { x: 0.2, y: 0.5 }),
    width: 0.12,
    text: 'Ask Sam\nby Friday',
  }
  const ink = inkFrom(
    'i1',
    LETTER,
    [
      [
        { x: 0.3, y: 0.75 },
        { x: 0.7, y: 0.75 },
      ],
    ],
    '#1d3fb8',
  )
  if (!ink) throw new Error('no ink')
  const marks: Mark[] = [highlight, note, ink]

  const build = (s: Settings) =>
    buildPdf(
      { settings: s, pages: [{ ...blankPage('b'), marks }], assets: {} },
      { getBytes: () => new Uint8Array(), now: NOW },
    )

  const annotsOf = async (bytes: Uint8Array) => {
    const doc = await PDFDocument.load(bytes)
    const annots = doc.getPage(0).node.Annots()?.asArray() ?? []
    return annots.map((ref) => {
      const dict = doc.context.lookup(ref, PDFDict)
      const get = (key: string) => dict.get(PDFName.of(key))
      return {
        subtype: get('Subtype')?.toString(),
        contents: get('Contents'),
        hasLook: dict.lookupMaybe(PDFName.of('AP'), PDFDict)?.has(PDFName.of('N')) ?? false,
        quad: get('QuadPoints') !== undefined,
        inkList: get('InkList') !== undefined,
      }
    })
  }

  it('writes them as PDF comments with what they say and their own look', async () => {
    const bytes = await build(settings({ size: 'letter' }))
    const annots = await annotsOf(bytes)
    expect(annots.map((a) => a.subtype)).toEqual(['/Highlight', '/Text', '/Ink'])
    expect(annots.every((a) => a.hasLook)).toBe(true)
    expect(annots[0]?.quad).toBe(true)
    expect(annots[2]?.inkList).toBe(true)
    const said = annots.map((a) =>
      a.contents && 'decodeText' in a.contents
        ? (a.contents as { decodeText: () => string }).decodeText()
        : undefined,
    )
    expect(said).toEqual(['Check «this»', 'Ask Sam\nby Friday', undefined])
  })

  it.skipIf(!hasPdftoppm)('shows them where the preview puts them', async () => {
    const pixel = rasterise(await build(settings({ size: 'letter' })))
    const h = commentShape(highlight, LETTER).box
    // Yellow multiplied onto white is yellow; white round it.
    expect(close(pixel(h.cx, h.cy), [255, 228, 92])).toBe(true)
    expect(close(pixel(h.cx, h.cy - h.height * 2), [255, 255, 255])).toBe(true)
    expect(close(pixel(0.5 * 612, 0.75 * 792), [29, 63, 184])).toBe(true)
    const n = commentShape(note, LETTER).box
    expect(close(pixel(n.cx - n.width * 0.3, n.cy + n.width * 0.04), [255, 228, 92])).toBe(true)
    expect(close(pixel(n.cx, n.cy - n.width * 0.2), [58, 58, 58])).toBe(true)
  })

  it.skipIf(!hasPdftoppm)(
    'draws them into the page where a file can’t carry comments',
    async () => {
      const bytes = await build(settings({ size: 'letter', pdfa: true }))
      expect(await annotsOf(bytes)).toEqual([])
      const pixel = rasterise(bytes)
      const h = commentShape(highlight, LETTER).box
      expect(close(pixel(h.cx, h.cy), [255, 228, 92])).toBe(true)
      expect(close(pixel(0.5 * 612, 0.75 * 792), [29, 63, 184])).toBe(true)
    },
  )
})

describe('keeping a PDF’s own comments (#218)', () => {
  const kept = async (patch: Partial<Settings>) => {
    const { bytes } = await build(settings({ size: 'letter', ...patch }), [
      { file: 'comments.pdf#0' },
      { file: 'comments.pdf#1' },
    ])
    const doc = await PDFDocument.load(bytes)
    const pages = doc.getPages().map((p) =>
      (p.node.Annots()?.asArray() ?? []).map((ref) => {
        const dict = doc.context.lookup(ref, PDFDict)
        const said = (key: string) => {
          const v = dict.get(PDFName.of(key))
          return v && 'decodeText' in v ? (v as { decodeText: () => string }).decodeText() : null
        }
        const nums = (key: string) =>
          dict
            .lookupMaybe(PDFName.of(key), PDFArray)
            ?.asArray()
            .map((n) => Number(n.toString()))
        return {
          ref,
          subtype: dict.get(PDFName.of('Subtype'))?.toString(),
          contents: said('Contents'),
          author: said('T'),
          irt: dict.get(PDFName.of('IRT')),
          m: dict.get(PDFName.of('M'))?.toString(),
          look: dict.lookupMaybe(PDFName.of('AP'), PDFDict)?.has(PDFName.of('N')) ?? false,
          rect: nums('Rect') ?? [],
          ink: dict
            .lookupMaybe(PDFName.of('InkList'), PDFArray)
            ?.asArray()
            .map((s) =>
              s instanceof PDFArray ? s.asArray().map((n) => Number(n.toString())) : [],
            ),
        }
      }),
    )
    return { bytes, doc, pages }
  }

  it('leaves them drawn on, as before, unless they’re kept', async () => {
    const { pages, doc } = await kept({ keepForm: true })
    expect(pages.flat()).toEqual([])
    expect(doc.catalog.has(PDFName.of('AcroForm'))).toBe(false)
  })

  it('keeps comments with what they say, who wrote them and their replies', async () => {
    const { pages, doc } = await kept({ keepComments: true })
    const [one = [], two = []] = pages
    // Not the attached file, not the hidden square.
    expect(one.map((a) => a.subtype)).toEqual(['/Highlight', '/Text', '/Text'])
    expect(one.map((a) => [a.contents, a.author])).toEqual([
      ['Is this right?', 'Sam Lee'],
      ['Check the date', 'Sam Lee'],
      ['Done', 'Ana Garcia'],
    ])
    expect(one[2]?.irt).toBe(one[1]?.ref)
    // A date stays the bytes it was, not re-encoded as text.
    expect(one[0]?.m).toBe('(D:20261201120000Z)')
    expect(one[0]?.look && one[1]?.look).toBe(true)
    // Upright and unscaled on Letter: where it was.
    expect(one[0]?.rect).toEqual([72, 690, 272, 712])
    expect(two.map((a) => a.subtype)).toEqual(['/Ink'])
    // A form isn't made for comments alone.
    expect(doc.catalog.has(PDFName.of('AcroForm'))).toBe(false)
    // Turned with its page: the stroke runs up the landscape sheet, inside its rectangle.
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = two[0]?.rect ?? []
    const stroke = two[0]?.ink?.[0] ?? []
    expect(x1 - x0).toBeLessThan(y1 - y0)
    for (let i = 0; i < stroke.length; i += 2) {
      expect(stroke[i]).toBeGreaterThanOrEqual(x0)
      expect(stroke[i]).toBeLessThanOrEqual(x1)
      expect(stroke[i + 1]).toBeGreaterThanOrEqual(y0)
      expect(stroke[i + 1]).toBeLessThanOrEqual(y1)
    }
  })

  it.skipIf(!hasPdftoppm)('shows kept comments where the page showed them', async () => {
    const plain = await kept({})
    const kept2 = await kept({ keepComments: true })
    for (const n of [1, 2]) {
      const before = rasterise(plain.bytes, n)
      const after = rasterise(kept2.bytes, n)
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = kept2.pages[n - 1]?.[0]?.rect ?? []
      const height = n === 1 ? 792 : 612
      const at = [(x0 + x1) / 2, height - (y0 + y1) / 2] as const
      expect(close(after(...at), before(...at))).toBe(true)
      expect(close(after(...at), [255, 255, 255])).toBe(false)
    }
  })
})
