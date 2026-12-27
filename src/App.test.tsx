import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { asset } from '../tests/helpers'
import { App, type AppDeps } from './App'
import { ImportError } from './import/importFile'
import { ExportCancelled } from './export/exportPdf'
import { createWorkStore, memoryBackend } from './state/workStore'
import type { Incoming } from './lib/incoming'
import type { OutlineItem } from './core/outline'
import { TASKS } from './components/tasks'
import { renderToStaticMarkup } from 'react-dom/server'
import { LandingShell } from './components/Chrome'
import { BRIEF_MS } from './components/notice'
import { PHONE } from './hooks/useMediaQuery'

// Counts (lib/track) are checked by what the app asks to count; peepless itself sends nothing off the live site.
const counted = vi.hoisted(() => ({ trackAll: vi.fn(), trackOnce: vi.fn() }))
vi.mock('./lib/track', async (actual) => ({ ...(await actual<object>()), ...counted }))

// Opening a digital ID (#220) waits on each test's own deferred result.
const idOpens = vi.hoisted(() => [] as ((id: unknown) => void)[])
vi.mock('./core/digitalId', async (actual) => ({
  ...(await actual<object>()),
  openDigitalId: () =>
    new Promise((resolve) => {
      idOpens.push(resolve)
    }),
}))
const digitalId = (signer: string) => ({
  key: {},
  chain: [],
  signer,
  issuer: signer,
  selfMade: true,
  notBefore: new Date(0),
  notAfter: new Date(4e12),
})

const file = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' })

const setup = (overrides: Partial<AppDeps> = {}) => {
  let n = 0
  const store = new Map<string, string>()
  const deps: Partial<AppDeps> = {
    newId: () => `id${++n}`,
    locale: 'en-US',
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => {
        store.set(k, v)
      },
    },
    importFile: vi.fn((f: File, newId: () => string) => {
      if (f.name.endsWith('.txt')) return Promise.reject(new ImportError('Not an image.'))
      // A ".pdf" stands in for a three-page PDF sharing one set of bytes.
      const pages = f.name.endsWith('.pdf') ? 3 : 1
      const bytesId = newId()
      const assets = Array.from({ length: pages }, (_, i) =>
        asset(newId(), {
          bytesId,
          name: pages > 1 ? `${f.name} · p${i + 1}` : f.name,
          width: f.name.includes('tall') ? 100 : 300,
          height: 200,
          ...(pages > 1 ? { format: 'pdf' as const, pdfPage: i } : {}),
          // A PDF named "form…" has a form on its first page (#216).
          ...(f.name.startsWith('form') && i === 0 ? { form: true as const } : {}),
        }),
      )
      return Promise.resolve({ assets, files: [{ id: bytesId, bytes: new Uint8Array([1]) }] })
    }),
    exportPdf: vi.fn(() =>
      Promise.resolve({
        blob: new Blob(['%PDF'], { type: 'application/pdf' }),
        compression: null,
        fits: true,
      }),
    ),
    download: vi.fn(),
    // "blank" pages have no lines to go by; every other page is 2.5° out.
    estimateSkew: vi.fn((a: { name: string }) =>
      Promise.resolve(a.name.includes('blank') ? null : { angle: -2.5, confidence: 2 }),
    ),
    // Pages named "empty" look blank (#68).
    detectBlank: vi.fn((a: { name: string }) => Promise.resolve(a.name.includes('empty'))),
    // Photos named "paper…" show a sheet the detector finds; others don't.
    findPaper: vi.fn((a: { name: string }) =>
      Promise.resolve(
        a.name.startsWith('paper')
          ? ([
              { x: 0.1, y: 0.2 },
              { x: 0.9, y: 0.1 },
              { x: 0.8, y: 0.9 },
              { x: 0.2, y: 0.8 },
            ] as const)
          : null,
      ),
    ),
    // PDF pages named "layers" hide a layer, so they'd be exported drawn.
    drawnPage: vi.fn((a: { name: string }) =>
      Promise.resolve(a.name.startsWith('layers') ? new Uint8Array([0xff, 0xd8, 7]) : null),
    ),
    // PDF pages named "picture" have no text of their own (#194).
    pictureOnlyPage: vi.fn((a: { name: string }) =>
      Promise.resolve(
        a.name.startsWith('picture')
          ? () => Promise.resolve(new Uint8Array([0xff, 0xd8, 8]))
          : null,
      ),
    ),
    recognizeText: vi.fn(() =>
      Promise.resolve([{ text: 'Hello', x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.15, baseline: 0.15 }]),
    ),
    leave: vi.fn(),
    readForm: vi.fn(() =>
      Promise.resolve([
        {
          kind: 'text' as const,
          name: 'applicant.name',
          label: 'Full name',
          pages: [0],
          readOnly: false,
          widgets: [{ id: '1R' }],
          value: '',
          multiline: false,
        },
        {
          kind: 'check' as const,
          name: 'pets',
          label: 'Pets',
          pages: [0],
          readOnly: false,
          widgets: [{ id: '2R' }],
          value: false,
        },
        // On a page that isn't in the document: not shown.
        {
          kind: 'text' as const,
          name: 'elsewhere',
          label: 'Elsewhere',
          pages: [7],
          readOnly: false,
          widgets: [{ id: '3R' }],
          value: '',
          multiline: false,
        },
      ]),
    ),
    fillForm: vi.fn((_bytes: Uint8Array, answers: Record<string, unknown>) =>
      answers['applicant.name'] === 'Łukasz'
        ? Promise.reject(new Error('This form’s font can’t show some of the letters you typed.'))
        : Promise.resolve({
            bytes: new Uint8Array([9, 9]),
            thumbs: [new Blob(['a']), new Blob(['b']), new Blob(['c'])],
          }),
    ),
    ...overrides,
  }
  const user = userEvent.setup()
  render(<App deps={deps} />)
  const upload = async (...names: string[]) => {
    await user.upload(screen.getByTestId('file-input'), names.map(file))
  }
  return { user, deps, store, upload }
}

/** The app's own live region (dnd-kit adds another for drag announcements). */
const status = () => screen.getAllByRole('status').find((el) => el.id === 'status')

/** The Export button at the foot of the export popover (usable while it's closed). */
const exportButton = () =>
  screen.getByRole('button', { name: /^Export (locked )?PDF$/, hidden: true })
/** The toolbar button that opens it. */
const exportMenu = () => screen.getByRole('button', { name: /^Export · / })
/** The toolbar buttons that open popovers (the test setup shims them; see tests/setup.ts). */
const findExportMenu = () => screen.findByRole('button', { name: /^Export · / })
const findPageSetup = () => screen.findByRole('button', { name: /^Page setup/ })

const pageLabels = () =>
  within(screen.getByRole('list', { name: /pages?$/ }))
    .getAllByRole('button', { name: /^Page \d+:/ })
    .map((b) => b.getAttribute('aria-label'))

describe('App', () => {
  it('starts empty and offers to choose images', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Many pages in.')
    expect(screen.getByRole('button', { name: 'Choose files' })).toBeEnabled()
  })

  it('starts out as index.html’s prerendered landing view, word for word (#180)', () => {
    setup()
    const shell = document.createElement('div')
    shell.innerHTML = renderToStaticMarkup(<LandingShell />)
    // Wide, without touch, as jsdom is: the phone's dock is hidden by CSS there.
    for (const el of shell.querySelectorAll('.sm\\:hidden')) el.remove()
    const text = (root: ParentNode) =>
      (root.querySelector('main')?.textContent ?? '').replace(/\s+/g, ' ').trim()
    expect(text(shell)).toBe(text(document))
    expect(text(shell).split(' ').length).toBeGreaterThan(300)
    const links = (root: ParentNode) =>
      [...root.querySelectorAll('header a, main a')].map((a) => a.getAttribute('href'))
    expect(links(shell)).toEqual(links(document))
  })

  it('carries the phone’s dock in the prerendered landing view, the same as App’s (#180)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === PHONE,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    try {
      setup()
      const shell = document.createElement('div')
      shell.innerHTML = renderToStaticMarkup(<LandingShell />)
      const dock = (root: ParentNode) => {
        const group = root.querySelector('[role="group"][aria-label="Add pages"]')
        return {
          text: group?.textContent,
          links: [...(group?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href')),
          buttons: [...(group?.querySelectorAll('button') ?? [])].map(
            (b) => b.getAttribute('aria-label') ?? b.textContent,
          ),
        }
      }
      expect(dock(document).text).toBeTruthy()
      expect(dock(shell)).toEqual(dock(document))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('shows the advanced features on the landing view, each linked to its guide page', () => {
    setup()
    const section = screen.getByRole('region', { name: 'The tools you’d usually pay for' })
    const features = within(section).getAllByRole('heading', { level: 3 })
    expect(features.map((h) => h.textContent)).toContain('Fill in and sign')
    for (const link of within(section).getAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^\/docs\/[a-z-]+\/$/)
    }
    expect(within(section).getAllByRole('link')).toHaveLength(features.length)
  })

  it('imports files as pages, reports failures by name, and selects the first page', async () => {
    const { upload } = setup()
    await upload('a.jpg', 'notes.txt', 'b.jpg')
    expect(await screen.findByRole('list', { name: '2 pages' })).toBeInTheDocument()
    expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg'])
    expect(screen.getByRole('alert')).toHaveTextContent('notes.txt: Not an image.')
    expect(status()).toHaveTextContent('Added 2 pages. 1 file could not be added.')
    expect(screen.getByRole('heading', { level: 2, name: 'a.jpg' })).toBeInTheDocument()
  })

  it('asks for a locked PDF’s password, again when it’s wrong, and skips it on Skip', async () => {
    const asked: boolean[] = []
    const { user, upload } = setup({
      importFile: async (f, newId, options) => {
        if (!f.name.startsWith('locked')) {
          const id = newId()
          return {
            assets: [asset(id, { name: f.name })],
            files: [{ id, bytes: new Uint8Array([1]) }],
          }
        }
        // Stands in for pdf.js: "secret" opens it.
        for (let wrong = false; ; wrong = true) {
          asked.push(wrong)
          const given = await options?.askPassword?.(wrong)
          if (given === null || given === undefined)
            throw new ImportError('Not added: it needs a password to open.')
          if (given === 'secret') break
        }
        const id = newId()
        return {
          assets: [asset(id, { name: f.name })],
          files: [{ id, bytes: new Uint8Array([1]) }],
        }
      },
    })
    await upload('locked-statement.pdf', 'a.jpg', 'locked-payslip.pdf')
    const prompt = await screen.findByRole('dialog', { name: 'Password for locked-statement.pdf' })
    expect(within(prompt).getByRole('button', { name: 'Open' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await user.type(within(prompt).getByLabelText('Password'), 'guess{Enter}')
    const again = await screen.findByRole('dialog', { name: 'Password for locked-statement.pdf' })
    expect(within(again).getByRole('alert')).toHaveTextContent('That password didn’t open it.')
    expect(within(again).getByLabelText('Password')).toHaveValue('')
    await user.click(within(again).getByRole('button', { name: 'Show password' }))
    expect(within(again).getByLabelText('Password')).toHaveAttribute('type', 'text')
    await user.type(within(again).getByLabelText('Password'), 'secret')
    await user.click(within(again).getByRole('button', { name: 'Open' }))
    const next = await screen.findByRole('dialog', { name: 'Password for locked-payslip.pdf' })
    await user.click(within(next).getByRole('button', { name: 'Skip this file' }))
    expect(await screen.findByRole('list', { name: '2 pages' })).toBeInTheDocument()
    expect(pageLabels()).toEqual(['Page 1: locked-statement.pdf', 'Page 2: a.jpg'])
    expect(asked).toEqual([false, true, false])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'locked-payslip.pdf: Not added: it needs a password to open.',
    )
  })

  describe('from a task page (#120)', () => {
    const task = (slug: string) => {
      const found = TASKS.find((t) => t.slug === slug)
      if (!found) throw new Error(slug)
      return found
    }

    it('says the task on the drop target, and is the plain app once files are in', async () => {
      const forgetTask = vi.fn()
      const { upload } = setup({ task: task('merge-pdf'), forgetTask })
      expect(screen.getByText('Drop the PDFs to merge here')).toBeInTheDocument()
      await upload('a.pdf')
      expect(await screen.findByRole('list', { name: '3 pages' })).toBeInTheDocument()
      expect(forgetTask).toHaveBeenCalledOnce()
      expect(status()).toHaveTextContent('Added 3 pages.')
      await upload('b.jpg')
      expect(await screen.findByRole('list', { name: '4 pages' })).toBeInTheDocument()
      expect(forgetTask).toHaveBeenCalledOnce()
    })

    it('Sign a PDF focuses the first page’s Sign button', async () => {
      const { upload } = setup({ task: task('sign-pdf'), forgetTask: vi.fn() })
      expect(screen.getByRole('button', { name: 'Choose a PDF to sign' })).toBeEnabled()
      await upload('lease.pdf')
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Sign this page…' })).toHaveFocus()
      })
      expect(status()).toHaveTextContent(
        'Choose Sign this page to sign it, or select another page first.',
      )
    })

    it('Compress a PDF sets image quality to Small, and says so', async () => {
      const { upload, store } = setup({ task: task('compress-pdf'), forgetTask: vi.fn() })
      await upload('big.pdf')
      expect(await screen.findByRole('list', { name: '3 pages' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Image quality is set to Small')
      // For this work only: the next visit starts as before (#186).
      await waitFor(() => {
        expect(store.get('collated:settings')).toBeDefined()
      })
      expect(JSON.parse(store.get('collated:settings') ?? '{}')).not.toMatchObject({
        quality: 'small',
      })
    })

    it('Black out a PDF focuses the first page’s Black out button (#186)', async () => {
      const { upload } = setup({ task: task('redact-pdf'), forgetTask: vi.fn() })
      await upload('statement.pdf')
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Black out part of the page…' })).toHaveFocus()
      })
      expect(status()).toHaveTextContent('Choose Black out part of the page to hide something')
    })

    it.each([
      ['ocr-pdf', 'Make text searchable is on', 'Make text searchable (OCR)', 'ocr'],
      ['pdf-to-pdfa', 'PDF/A is on', 'PDF/A, for archiving', 'pdfa'],
    ])(
      '%s turns its setting on for this work, and says so (#186)',
      async (slug, note, label, key) => {
        const { user, upload, store } = setup({ task: task(slug), forgetTask: vi.fn() })
        await upload('a.jpg')
        expect(await screen.findByRole('list', { name: '1 page' })).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent(note)
        await user.click(await findExportMenu())
        const box = screen.getByRole('checkbox', { name: label, hidden: true })
        expect(box).toBeChecked()
        // Not remembered for the next visit, until the person chooses it.
        const stored = () =>
          (JSON.parse(store.get('collated:settings') ?? '{}') as Record<string, unknown>)[key]
        await waitFor(() => {
          expect(stored()).toBe(false)
        })
        await user.click(box)
        await user.click(box)
        await waitFor(() => {
          expect(stored()).toBe(true)
        })
      },
    )

    it.each([
      ['pdf-to-jpg', 'JPG', 'Export saves each page as a JPG'],
      ['pdf-to-png', 'PNG', 'Export saves each page as a PNG'],
      ['pdf-to-word', 'Word', 'Export saves a Word document'],
      ['pdf-to-excel', 'Excel', 'Export saves an Excel workbook'],
      ['split-pdf', 'Split by page ranges', 'Export splits by page ranges'],
      ['pdf-booklet', 'Booklet', 'Export prints the pages as a booklet'],
    ])('%s chooses %s in Export, and says so (#186)', async (slug, radio, note) => {
      const { user, upload } = setup({ task: task(slug), forgetTask: vi.fn() })
      await upload('a.pdf')
      expect(await screen.findByRole('list', { name: '3 pages' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(note)
      await user.click(await findExportMenu())
      expect(screen.getByRole('radio', { name: radio, hidden: true })).toBeChecked()
    })

    it('every related task exists, and none is the task itself (#186)', () => {
      for (const t of TASKS) {
        expect(t.related.length, t.slug).toBeGreaterThan(0)
        expect(new Set(t.related).size).toBe(t.related.length)
        for (const slug of t.related) {
          expect(slug).not.toBe(t.slug)
          expect(
            TASKS.some((other) => other.slug === slug),
            `${t.slug} → ${slug}`,
          ).toBe(true)
        }
        // And every page is in another's More tools.
        expect(
          TASKS.some((other) => other.related.includes(t.slug)),
          t.slug,
        ).toBe(true)
      }
    })

    it('Scan to PDF puts Scan pages first where it can open, and explains where it can’t', () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(pointer: coarse)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }))
      try {
        setup({ task: task('scan-to-pdf'), canScan: true })
        const offered = new Set(['Scan pages', 'Choose photos', 'Take photo'])
        const buttons = screen
          .getAllByRole('button')
          .map((b) => b.textContent)
          .filter((name) => offered.has(name))
        expect(buttons).toEqual(['Scan pages', 'Choose photos', 'Take photo'])
      } finally {
        vi.unstubAllGlobals()
      }
      cleanup()
      setup({ task: task('scan-to-pdf'), canScan: false })
      expect(screen.getByText(/Scanning needs a phone or tablet/)).toBeInTheDocument()
    })
  })

  it('offers Take photo only on touch devices', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Take photo' })).not.toBeInTheDocument()
    expect(screen.getByTestId('camera-input')).toHaveAttribute('capture', 'environment')
  })

  it('adds camera shots after the last page, named by when they were taken', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    try {
      const { user, upload } = setup()
      const camera = screen.getByTestId('camera-input')
      const click = vi.spyOn(camera, 'click')
      await user.click(screen.getByRole('button', { name: 'Take photo' }))
      expect(click).toHaveBeenCalledOnce()
      await upload('a.jpg')
      // iOS calls every shot "image.jpg".
      const at = new Date(2026, 9, 24, 14, 3, 22).getTime()
      const shot = new File([new Uint8Array([1, 2, 3])], 'image.jpg', {
        type: 'image/jpeg',
        lastModified: at,
      })
      await user.click(await screen.findByRole('button', { name: 'Take photo' }))
      expect(click).toHaveBeenCalledTimes(2)
      await user.upload(camera, shot)
      expect(await screen.findByRole('list', { name: '2 pages' })).toBeInTheDocument()
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: Photo 14.03.22.jpg'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('on a phone, puts add and export in a dock and the page tools in a sheet', async () => {
    // A phone: narrower than sm (so lg too), touch.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.startsWith('(width <') || query === '(pointer: coarse)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    try {
      const { user, upload } = setup()
      // The landing view's dock: the ways in, and the Support heart.
      const landing = screen.getByRole('group', { name: 'Add pages' })
      expect(within(landing).getByRole('button', { name: 'Choose files' })).toBeInTheDocument()
      expect(within(landing).getByRole('button', { name: 'Take photo' })).toBeInTheDocument()
      expect(
        within(landing).getByRole('link', { name: 'Support Collated (opens in a new tab)' }),
      ).toHaveAttribute('target', '_blank')
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      // The header keeps setup, undo, redo and More; the dock adding and export.
      const top = screen.getByRole('toolbar', { name: 'Document' })
      expect(within(top).getByRole('button', { name: /^Page setup/ })).toBeInTheDocument()
      expect(within(top).getByRole('button', { name: /^Undo \(/ })).toBeInTheDocument()
      expect(within(top).queryByRole('button', { name: /^Export · / })).not.toBeInTheDocument()
      const dock = screen.getByRole('toolbar', { name: 'Add and export' })
      expect(within(dock).getByRole('button', { name: 'Add pages' })).toBeInTheDocument()
      expect(within(dock).getByRole('button', { name: /^Export · 2 pages/ })).toBeInTheDocument()
      // The inspector waits for a tap on a page, then opens as a sheet over
      // the rest, which is out of reach until it closes.
      expect(screen.queryByRole('dialog', { name: 'Selected page' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Page 2: b.jpg' }))
      const sheet = screen.getByRole('dialog', { name: 'Selected page' })
      expect(sheet).toHaveAttribute('aria-modal', 'true')
      expect(within(sheet).getByRole('heading', { level: 2, name: 'b.jpg' })).toBeInTheDocument()
      expect(within(sheet).getByRole('button', { name: 'Close page tools' })).toHaveFocus()
      expect(screen.getByRole('region', { name: 'Pages', hidden: true })).toHaveAttribute('inert')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog', { name: 'Selected page' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Page 2: b.jpg' })).toHaveFocus()
      // Its button closes it too; Select mode taps toggle pages, no sheet.
      await user.click(screen.getByRole('button', { name: 'Page 1: a.jpg' }))
      await user.click(screen.getByRole('button', { name: 'Close page tools' }))
      expect(screen.getByRole('button', { name: 'Page 1: a.jpg' })).toHaveFocus()
      await user.click(screen.getByRole('button', { name: 'Select' }))
      await user.click(screen.getByRole('button', { name: 'Page 2: b.jpg' }))
      expect(screen.queryByRole('dialog', { name: 'Selected page' })).not.toBeInTheDocument()
      // Edit opens it for the selection.
      await user.click(screen.getByRole('button', { name: 'Edit the selected pages' }))
      expect(
        within(screen.getByRole('dialog', { name: 'Selected page' })).getByRole('heading', {
          name: '2 pages selected',
        }),
      ).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('on a phone, the page tools’ sheet closes for good with its page', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.startsWith('(width <'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    try {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      await user.click(screen.getByRole('button', { name: 'Page 2: b.jpg' }))
      const sheet = screen.getByRole('dialog', { name: 'Selected page' })
      await user.click(within(sheet).getByRole('button', { name: 'Remove' }))
      expect(screen.queryByRole('dialog', { name: 'Selected page' })).not.toBeInTheDocument()
      // Undo brings the page back, not the sheet.
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg'])
      expect(screen.queryByRole('dialog', { name: 'Selected page' })).not.toBeInTheDocument()
      // It follows Duplicate to the copy, and closes when the copy goes.
      await user.click(screen.getByRole('button', { name: 'Page 1: a.jpg' }))
      await user.click(
        within(screen.getByRole('dialog', { name: 'Selected page' })).getByRole('button', {
          name: 'Duplicate',
        }),
      )
      const copy = screen.getByRole('dialog', { name: 'Selected page' })
      expect(within(copy).getByText(/^Page 02/)).toBeInTheDocument()
      await user.click(within(copy).getByRole('button', { name: 'Remove' }))
      expect(screen.queryByRole('dialog', { name: 'Selected page' })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('turns a PDF into one page per PDF page, shown as vector in the inspector', async () => {
    const { user, upload } = setup()
    await upload('lease.pdf', 'a.jpg')
    expect(await screen.findByRole('list', { name: '4 pages' })).toBeInTheDocument()
    expect(pageLabels()).toEqual([
      'Page 1: lease.pdf · p1',
      'Page 2: lease.pdf · p2',
      'Page 3: lease.pdf · p3',
      'Page 4: a.jpg',
    ])
    await user.click(screen.getByRole('button', { name: 'Page 2: lease.pdf · p2' }))
    const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
    expect(panel.getByText('Vector, any size')).toBeInTheDocument()
    expect(panel.getByText(/PDF page 2/)).toBeInTheDocument()
  })

  it('removes a page and brings it back with undo', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg')
    await user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
    expect(pageLabels()).toEqual(['Page 1: b.jpg'])
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg'])
    await user.click(screen.getByRole('button', { name: /^Redo/ }))
    expect(pageLabels()).toEqual(['Page 1: b.jpg'])
  })

  it('says so on screen when a page is removed, with an Undo that brings it back', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg', 'c.jpg')
    await user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
    // Not an alert: the status line has said it.
    expect(screen.getByText('Removed page 1.')).not.toHaveAttribute('role', 'alert')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg', 'Page 3: c.jpg'])
    expect(screen.queryByText('Removed page 1.')).toBeNull()
  })

  it('takes the Undo notice down after any other change, so it never undoes that', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg', 'c.jpg')
    await user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
    expect(screen.getByText('Removed page 1.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove page 1' }))
    // The newest removal has its own notice; the first one's is gone.
    expect(screen.getByText('Removed page 1.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Rotate page 1 right/ }))
    expect(screen.queryByText('Removed page 1.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  describe('keep work across a reload (#74)', () => {
    const device = (quotaBytes?: number) => {
      const backend = memoryBackend(quotaBytes === undefined ? {} : { quotaBytes })
      const local = new Map<string, string>()
      const storage: AppDeps['storage'] = {
        getItem: (k) => local.get(k) ?? null,
        setItem: (k, v) => {
          local.set(k, v)
        },
      }
      // A fresh store per visit, as after a reload: it knows only what's stored.
      return {
        backend,
        local,
        visit: (more: Partial<AppDeps> = {}) =>
          setup({ work: createWorkStore(backend), storage, ...more }),
      }
    }
    const reload = () => {
      cleanup()
    }
    const saved = (backend: ReturnType<typeof memoryBackend>) =>
      waitFor(async () => {
        expect((await backend.getDoc())?.history.present.pages.length).toBeGreaterThan(0)
      })

    it('offers the last document, and restores it with its undo history', async () => {
      const { backend, visit } = device()
      const first = visit()
      await first.upload('a.jpg', 'b.jpg')
      await first.user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
      await waitFor(async () => {
        expect((await backend.getDoc())?.history.present.pages).toHaveLength(1)
      })
      reload()

      const { user } = visit()
      const offer = await screen.findByRole('region', { name: 'Restore your last document?' })
      expect(offer).toHaveTextContent('1 page, saved on this device today at')
      await user.click(within(offer).getByRole('button', { name: 'Restore' }))
      expect(await screen.findByRole('list', { name: /pages?$/ })).toBeInTheDocument()
      expect(pageLabels()).toEqual(['Page 1: b.jpg'])
      expect(status()).toHaveTextContent('Restored 1 page.')
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg'])
    })

    it('Discard deletes the saved copy once its Undo has gone', async () => {
      const { backend, visit } = device()
      await visit().upload('a.jpg')
      await saved(backend)
      reload()
      const { user } = visit()
      await user.click(await screen.findByRole('button', { name: 'Discard' }))
      expect(screen.queryByRole('region', { name: /Restore/ })).toBeNull()
      // Still there behind the notice's Undo, which brings the offer back.
      expect(await backend.getDoc()).toBeDefined()
      await user.click(screen.getByRole('button', { name: 'Undo' }))
      // Focus goes to Restore, as the Discard button it came from had gone.
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Restore' })).toHaveFocus()
      })
      await user.click(await screen.findByRole('button', { name: 'Discard' }))
      expect(screen.getByText('Discarded the saved document.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Dismiss' }))
      await waitFor(async () => {
        expect(await backend.getDoc()).toBeUndefined()
      })
      expect(backend.bytes.size).toBe(0)
    })

    it('Discard stands when its notice goes by itself', async () => {
      const { backend, visit } = device()
      await visit().upload('a.jpg')
      await saved(backend)
      reload()
      visit()
      const discard = await screen.findByRole('button', { name: 'Discard' })
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        fireEvent.click(discard)
        act(() => {
          vi.advanceTimersByTime(BRIEF_MS + 100)
        })
      } finally {
        vi.useRealTimers()
      }
      expect(screen.queryByText('Discarded the saved document.')).toBeNull()
      await waitFor(async () => {
        expect(await backend.getDoc()).toBeUndefined()
      })
    })

    it('Discard stands when the page is left', async () => {
      const { backend, visit } = device()
      await visit().upload('a.jpg')
      await saved(backend)
      reload()
      const { user } = visit()
      await user.click(await screen.findByRole('button', { name: 'Discard' }))
      act(() => {
        window.dispatchEvent(new Event('pagehide'))
      })
      // Taken down with it, so no Undo is offered for a copy that's gone.
      expect(screen.queryByText('Discarded the saved document.')).toBeNull()
      await waitFor(async () => {
        expect(await backend.getDoc()).toBeUndefined()
      })
    })

    describe('files shared to Collated or opened with it (#73)', () => {
      /** Stands in for lib/incoming: holds what arrives until the app listens. */
      const source = () => {
        let listener: ((incoming: Incoming) => void) | undefined
        const waiting: Incoming[] = []
        return {
          incoming: (fn: (incoming: Incoming) => void) => {
            listener = fn
            for (const incoming of waiting.splice(0)) fn(incoming)
            return () => {
              if (listener === fn) listener = undefined
            }
          },
          send: (incoming: Incoming) => {
            act(() => {
              if (listener) listener(incoming)
              else waiting.push(incoming)
            })
          },
        }
      }

      it('opened from the desktop, become pages of a new document when nothing was kept', async () => {
        const { incoming, send } = source()
        send({ files: [file('opened.jpg'), file('scan.pdf')], from: 'launch' })
        setup({ incoming })
        expect(await screen.findByRole('list', { name: '4 pages' })).toBeInTheDocument()
        expect(pageLabels()[0]).toBe('Page 1: opened.jpg')
        expect(screen.queryByRole('dialog')).toBeNull()
      })

      it('shared, are added only once the person says so', async () => {
        const { incoming, send } = source()
        const { user } = setup({ incoming })
        send({
          files: ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => file(`${n}.jpg`)),
          from: 'share',
        })
        const ask = await screen.findByRole('dialog', {
          name: 'Add 6 files shared with Collated?',
        })
        expect(ask).toHaveTextContent('a.jpgb.jpgc.jpgd.jpgand 2 files more')
        expect(screen.queryByRole('list', { name: /pages?$/ })).toBeNull()
        await user.click(within(ask).getByRole('button', { name: 'Don’t add' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByRole('list', { name: /pages?$/ })).toBeNull()
        expect(status()).toHaveTextContent('The shared files were not added.')

        send({ files: [file('mine.jpg')], from: 'share' })
        await user.click(await screen.findByRole('button', { name: 'Add 1 file' }))
        expect(await screen.findByRole('list', { name: '1 page' })).toBeInTheDocument()
        expect(pageLabels()).toEqual(['Page 1: mine.jpg'])
      })

      it('join the kept document instead of replacing it', async () => {
        const { backend, visit } = device()
        await visit().upload('a.jpg', 'b.jpg')
        await saved(backend)
        reload()

        const { incoming, send } = source()
        // Shared while the app is still looking for the kept document.
        send({ files: [file('shared.jpg')], from: 'share' })
        // Ids unlike the first visit's, as random ones would be.
        let n = 0
        const { user } = visit({ incoming, newId: () => `later${++n}` })
        await user.click(await screen.findByRole('button', { name: 'Add 1 file' }))
        await waitFor(() => {
          expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg', 'Page 3: shared.jpg'])
        })
        expect(screen.queryByRole('region', { name: /Restore/ })).toBeNull()
        // And once open, files opened from the desktop are added to it.
        send({ files: [file('later.jpg')], from: 'launch' })
        await waitFor(() => {
          expect(pageLabels()).toHaveLength(4)
        })
      })

      it('chosen on a task page, are added straight away, and joined to kept work (#185)', async () => {
        const { backend, visit } = device()
        await visit().upload('a.jpg')
        await saved(backend)
        reload()
        const { incoming, send } = source()
        send({ files: [file('chosen.jpg')], from: 'page' })
        let n = 0
        visit({ incoming, newId: () => `later${++n}` })
        await waitFor(() => {
          expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: chosen.jpg'])
        })
        expect(screen.queryByRole('dialog')).toBeNull()
        // Not counted as arriving from another app.
        expect(counted.trackOnce).not.toHaveBeenCalledWith('shared_in')
      })

      it('chosen on a task page, still ready the task when they join kept work (#185)', async () => {
        const { backend, visit } = device()
        await visit().upload('a.jpg')
        await saved(backend)
        reload()
        const { incoming, send } = source()
        send({ files: [file('big.jpg')], from: 'page' })
        const compress = TASKS.find((t) => t.slug === 'compress-pdf') ?? null
        let n = 0
        visit({ incoming, newId: () => `later${++n}`, task: compress, forgetTask: vi.fn() })
        await waitFor(() => {
          expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: big.jpg'])
        })
        expect(screen.getByRole('alert')).toHaveTextContent('Image quality is set to Small')
      })

      it('says so when files chosen on a task page didn’t come through', async () => {
        const { incoming, send } = source()
        setup({ incoming })
        send({ empty: 'page' })
        expect(await screen.findByRole('alert')).toHaveTextContent(
          'The files you chose didn’t come through. Choose them again here.',
        )
      })

      it('says so when a share carried nothing it could add', async () => {
        const { incoming, send } = source()
        setup({ incoming })
        send({ empty: 'share' })
        expect(await screen.findByRole('alert')).toHaveTextContent(
          'Nothing was shared that Collated could add.',
        )
      })
    })

    it('Start over deletes the saved copy', async () => {
      const { backend, visit } = device()
      const clearInbox = vi.fn(() => Promise.resolve())
      const { user, upload } = visit({ clearInbox })
      await upload('a.jpg')
      await saved(backend)
      await user.click(screen.getByRole('button', { name: 'More' }))
      await user.click(screen.getByRole('button', { name: 'Start over…', hidden: true }))
      const dialog = screen.getByRole('dialog', { name: 'Start over?' })
      expect(dialog).toHaveAccessibleDescription(/deletes the copy kept on this device/)
      expect(clearInbox).not.toHaveBeenCalled()
      await user.click(within(dialog).getByRole('button', { name: 'Start over' }))
      await waitFor(async () => {
        expect(await backend.getDoc()).toBeUndefined()
      })
      expect(backend.bytes.size).toBe(0)
      // And whatever was shared or dropped that never made it in (ADR 0060).
      await waitFor(() => {
        expect(clearInbox).toHaveBeenCalledOnce()
      })
    })

    describe('the wordmark goes back to the landing view', () => {
      it('saves the document first, so the landing view offers it back', async () => {
        const { backend, visit } = device()
        const { user, upload, deps } = visit()
        await upload('a.jpg', 'b.jpg')
        await user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
        // Straight away: not waiting for the save that follows each change.
        await user.click(screen.getByRole('link', { name: 'Collated home', hidden: true }))
        await waitFor(() => {
          expect(deps.leave).toHaveBeenCalledWith('/')
        })
        expect((await backend.getDoc())?.history.present.pages).toHaveLength(1)
        expect(screen.queryByRole('dialog')).toBeNull()
      })

      it('asks first when the document isn’t kept, and Stay keeps it', async () => {
        const { visit } = device()
        const { user, upload, deps } = visit()
        await upload('a.jpg', 'b.jpg')
        await user.click(await screen.findByRole('button', { name: 'More' }))
        await user.click(
          screen.getByRole('switch', { name: 'Keep work after a reload', hidden: true }),
        )
        await user.click(screen.getByRole('link', { name: 'Collated home', hidden: true }))
        const dialog = await screen.findByRole('dialog', { name: 'Leave this document?' })
        expect(dialog).toHaveAccessibleDescription(
          'Keep work after a reload is off, so 2 pages won’t be here when you come back.',
        )
        await user.click(within(dialog).getByRole('button', { name: 'Stay' }))
        expect(deps.leave).not.toHaveBeenCalled()
        expect(pageLabels()).toHaveLength(2)

        await user.click(screen.getByRole('link', { name: 'Collated home', hidden: true }))
        await user.click(
          within(await screen.findByRole('dialog', { name: 'Leave this document?' })).getByRole(
            'button',
            { name: 'Leave' },
          ),
        )
        await waitFor(() => {
          expect(deps.leave).toHaveBeenCalledWith('/')
        })
      })

      it('leaves a new tab to the browser', async () => {
        const { user, upload, deps } = setup()
        await upload('a.jpg')
        const link = await screen.findByRole('link', { name: 'Collated home', hidden: true })
        expect(link).toHaveAttribute('href', '/')
        await user.keyboard('{Control>}')
        await user.click(link)
        await user.keyboard('{/Control}')
        expect(deps.leave).not.toHaveBeenCalled()
      })
    })

    it('can be turned off, which deletes the copy and is remembered', async () => {
      const { backend, local, visit } = device()
      const { user, upload } = visit()
      await upload('a.jpg')
      await saved(backend)
      await user.click(screen.getByRole('button', { name: 'More' }))
      const keep = screen.getByRole('switch', { name: 'Keep work after a reload', hidden: true })
      expect(keep).toBeChecked()
      await user.click(keep)
      expect(keep).not.toBeChecked()
      expect(local.get('collated:keep-work')).toBe('off')
      await waitFor(async () => {
        expect(await backend.getDoc()).toBeUndefined()
      })
      await upload('b.jpg')
      await new Promise((resolve) => setTimeout(resolve, 600))
      expect(await backend.getDoc()).toBeUndefined()
      reload()
      visit()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByRole('region', { name: /Restore/ })).toBeNull()
    })

    it('adding files instead starts a new document that replaces the saved one', async () => {
      const { backend, visit } = device()
      await visit().upload('a.jpg')
      await saved(backend)
      reload()
      const { upload } = visit()
      await screen.findByRole('region', { name: 'Restore your last document?' })
      await upload('b.jpg')
      expect(pageLabels()).toEqual(['Page 1: b.jpg'])
      await waitFor(async () => {
        const doc = await backend.getDoc()
        expect(Object.values(doc?.history.present.assets ?? {}).map((a) => a.name)).toEqual([
          'b.jpg',
        ])
      })
    })

    it('files added before the saved copy is found still get saved', async () => {
      const { backend, visit } = device()
      await visit().upload('a.jpg')
      await saved(backend)
      reload()
      const store = createWorkStore(backend)
      // The saved copy is found only after the files are added.
      let answer = () => undefined as unknown
      const work = {
        ...store,
        peek: () =>
          new Promise<Awaited<ReturnType<typeof store.peek>>>((resolve) => {
            answer = () => {
              resolve(store.peek())
            }
          }),
      }
      const { upload } = setup({ work, storage: { getItem: () => null, setItem: () => undefined } })
      await upload('b.jpg')
      answer()
      await waitFor(async () => {
        const doc = await backend.getDoc()
        expect(Object.values(doc?.history.present.assets ?? {}).map((a) => a.name)).toEqual([
          'b.jpg',
        ])
      })
      expect(screen.queryByRole('region', { name: /Restore/ })).toBeNull()
    })

    it('says so once when the document is too big to keep', async () => {
      // Each fake file is 1 byte: the third doesn't fit.
      const { visit } = device(2)
      const { upload } = visit()
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      expect(
        await screen.findByText(/too large for this browser to keep on this device/),
      ).toBeInTheDocument()
      await upload('d.jpg')
      await new Promise((resolve) => setTimeout(resolve, 600))
      expect(screen.getAllByText(/too large for this browser/)).toHaveLength(1)
    })

    it('keeps the next document after Start over, once one was too big', async () => {
      const { backend, visit } = device(2)
      const { user, upload } = visit()
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByText(/too large for this browser to keep on this device/)
      await user.click(screen.getByRole('button', { name: 'More' }))
      await user.click(screen.getByRole('button', { name: 'Start over…', hidden: true }))
      const dialog = screen.getByRole('dialog', { name: 'Start over?' })
      await user.click(within(dialog).getByRole('button', { name: 'Start over' }))
      await upload('d.jpg')
      await waitFor(async () => {
        expect((await backend.getDoc())?.history.present.pages).toHaveLength(1)
      })
    })
  })

  describe('blank pages (#68)', () => {
    it('badges blank pages and says so, but never removes them on its own', async () => {
      const { upload } = setup()
      await upload('a.jpg', 'empty1.jpg', 'b.jpg', 'empty2.jpg')
      await waitFor(() => {
        expect(pageLabels()).toEqual([
          'Page 1: a.jpg',
          'Page 2: empty1.jpg, looks blank',
          'Page 3: b.jpg',
          'Page 4: empty2.jpg, looks blank',
        ])
      })
      expect(screen.getAllByText('Looks blank')).toHaveLength(2)
      expect(screen.getByText('2 pages look blank')).toBeInTheDocument()
      await waitFor(() => {
        expect(status()).toHaveTextContent('2 pages look blank.')
      })
    })

    it('removes only the blank pages, as one undo step', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'empty1.jpg', 'b.jpg', 'empty2.jpg')
      // Pages are checked one at a time in the background: slow on a busy runner.
      const remove = await screen.findByRole(
        'button',
        { name: 'Remove 2 blank pages' },
        { timeout: 5000 },
      )
      await user.click(remove)
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg'])
      expect(status()).toHaveTextContent('Removed 2 blank pages. Undo to bring them back.')
      expect(screen.queryByText(/look blank/)).toBeNull()
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(pageLabels()).toHaveLength(4)
      expect(screen.getByRole('button', { name: 'Remove 2 blank pages' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(screen.queryByRole('list', { name: /pages?$/ })).toBeNull()
    })

    it('selects the blank pages, to check them or keep one', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'empty1.jpg', 'empty2.jpg')
      await user.click(
        await screen.findByRole('button', { name: 'Select them' }, { timeout: 5000 }),
      )
      expect(status()).toHaveTextContent('2 pages selected.')
      const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
      expect(panel.getByRole('heading', { level: 2 })).toHaveTextContent('2 pages')
    })
  })

  describe('start over (#29)', () => {
    const startOver = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole('button', { name: 'More' }))
      await user.click(screen.getByRole('button', { name: 'Start over…', hidden: true }))
      return screen.getByRole('dialog', { name: 'Start over?' })
    }

    it('asks first, and Cancel keeps everything and returns focus to More', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      const dialog = await startOver(user)
      expect(dialog).toHaveAccessibleDescription(/removes all 2 pages .* can't be undone/)
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('dialog', { name: 'Start over?' })).toBeNull()
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg'])
      expect(screen.getByRole('button', { name: 'More' })).toHaveFocus()
    })

    it('clears the pages, undo history, password, title and kept bytes, not page setup', async () => {
      const { user, upload } = setup()
      const { assetStore } = await import('./import/assetStore')
      await upload('a.jpg')
      await user.type(await screen.findByLabelText('Password to open'), 'hunter2')
      await user.type(screen.getByLabelText('Title & filename'), 'Taxes')
      await user.click(screen.getByRole('radio', { name: 'mm', hidden: true }))
      // Removed and brought back: the bytes are kept for undo.
      await user.click(screen.getByRole('button', { name: 'Remove page 1' }))
      await user.keyboard('{Control>}z{/Control}')
      expect(pageLabels()).toEqual(['Page 1: a.jpg'])
      expect(assetStore.has('id1')).toBe(true)
      const dialog = await startOver(user)
      await user.click(within(dialog).getByRole('button', { name: 'Start over' }))

      expect(screen.queryByRole('list', { name: /pages?$/ })).toBeNull()
      expect(assetStore.has('id1')).toBe(false)
      expect(status()).toHaveTextContent('Started over: removed 1 page and the undo history.')
      expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
      // Nothing to undo back to.
      await user.keyboard('{Control>}z{/Control}')
      expect(screen.queryByRole('list', { name: /pages?$/ })).toBeNull()

      await upload('b.jpg')
      expect(await screen.findByLabelText('Password to open')).toHaveValue('')
      expect(screen.getByLabelText('Title & filename')).toHaveValue('')
      expect(screen.getByRole('radio', { name: 'mm', hidden: true })).toBeChecked()
      expect(screen.getByRole('button', { name: /^Undo \(/ })).toBeEnabled()
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      // One undo empties it: the old document isn't underneath.
      expect(screen.queryByRole('list', { name: /pages?$/ })).toBeNull()
    })

    it('ignores files pasted while it asks, and waits while straightening', async () => {
      let finish: (skew: { angle: number; confidence: number }) => void = () => undefined
      const { user, upload } = setup({
        estimateSkew: () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      })
      await upload('a.jpg')
      await startOver(user)
      const paste = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
        clipboardData: { files: File[] }
      }
      Object.defineProperty(paste, 'clipboardData', { value: { files: [file('late.png')] } })
      act(() => {
        window.dispatchEvent(paste)
      })
      await user.keyboard('{Escape}')
      expect(pageLabels()).toEqual(['Page 1: a.jpg'])

      const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
      await user.click(panel.getByRole('button', { name: 'Auto-straighten' }))
      await user.click(screen.getByRole('button', { name: 'More' }))
      expect(screen.getByRole('button', { name: 'Start over…', hidden: true })).toHaveAttribute(
        'aria-disabled',
        'true',
      )
      await act(async () => {
        finish({ angle: 1, confidence: 2 })
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    })

    it('waits while an export is running', async () => {
      let finish: () => void = () => undefined
      const exportPdf = vi.fn<AppDeps['exportPdf']>(
        () =>
          new Promise((resolve) => {
            finish = () => {
              resolve({ blob: new Blob(['%PDF']), compression: null, fits: true })
            }
          }),
      )
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg')
      await user.click(exportButton())
      await user.click(screen.getByRole('button', { name: 'More' }))
      const item = screen.getByRole('button', { name: 'Start over…', hidden: true })
      expect(item).toHaveAttribute('aria-disabled', 'true')
      await user.click(item)
      expect(screen.queryByRole('dialog', { name: 'Start over?' })).toBeNull()
      await act(async () => {
        finish()
        await Promise.resolve()
      })
    })
  })

  it('undoes with the keyboard shortcut, but not while typing in a field', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg')
    await user.click(await screen.findByRole('button', { name: 'Remove page 2' }))
    await user.click(exportMenu())
    await user.click(screen.getByLabelText('Title & filename'))
    await user.keyboard('{Control>}z{/Control}')
    expect(pageLabels()).toHaveLength(1)
    await user.click(exportMenu()) // closes it again
    await user.click(screen.getByRole('heading', { level: 2 }))
    await user.keyboard('{Control>}z{/Control}')
    expect(pageLabels()).toHaveLength(2)
  })

  it('undoes a typed author in one step, and opens its fold when it comes back (#211)', async () => {
    const { user, upload } = setup()
    await upload('a.jpg')
    await user.click(exportMenu())
    await user.click(screen.getByText('Author, subject and keywords'))
    await user.type(screen.getByLabelText('Author'), 'Jordan')
    const fold = () => screen.getByText('Author, subject and keywords').closest('details')
    await user.click(screen.getByText('Author, subject and keywords'))
    expect(fold()).not.toHaveAttribute('open')
    await user.click(exportMenu()) // closes it
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(screen.getByLabelText('Author')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: /^Redo/ }))
    expect(screen.getByLabelText('Author')).toHaveValue('Jordan')
    expect(fold()).toHaveAttribute('open')
  })

  it('moves the selected page with the inspector’s buttons', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg', 'c.jpg')
    await user.click(await screen.findByRole('button', { name: 'Page 1: a.jpg' }))
    expect(screen.getByRole('button', { name: 'Move page earlier' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move page later' }))
    expect(pageLabels()).toEqual(['Page 1: b.jpg', 'Page 2: a.jpg', 'Page 3: c.jpg'])
    expect(status()).toHaveTextContent('Moved to position 2 of 3.')
  })

  it('rotates, straightens and scales the selected page', async () => {
    const { user, upload } = setup()
    await upload('a.jpg')
    const panel = await screen.findByRole('complementary', { name: 'Selected page' })
    const page = within(panel)
    await user.click(page.getByRole('button', { name: 'Right' }))
    // jsdom has no range keyboard behaviour; the verify script covers that in Chromium.
    fireEvent.change(page.getByLabelText('Straighten'), { target: { value: '1' } })
    expect(page.getByText('+1.0°')).toBeInTheDocument()
    await user.click(page.getByRole('radio', { name: 'Fill' }))
    expect(page.getByRole('radio', { name: 'Fill' })).toBeChecked()
    expect(page.getByRole('button', { name: 'Reset' })).toBeEnabled()
    await user.click(page.getByRole('button', { name: 'Reset' }))
    expect(page.getByText('0.0°')).toBeInTheDocument()
    // Unavailable but still focused, rather than disabled out from under focus.
    expect(page.getByRole('button', { name: 'Reset' })).toHaveAttribute('aria-disabled', 'true')
    expect(page.getByRole('button', { name: 'Reset' })).toHaveFocus()
  })

  it('sets a filter per page, explains the re-encode, and disables it for PDF pages', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'scan.pdf')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('radio', { name: 'B&W' }))
    expect(panel.getByRole('radio', { name: 'B&W' })).toBeChecked()
    expect(panel.getByText(/re-encoded for the filter/)).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Reset' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Page 2: scan.pdf · p1' }))
    expect(panel.getByRole('radio', { name: 'B&W' })).toBeDisabled()
    expect(panel.getByRole('radio', { name: 'Original' })).toBeChecked()
    expect(panel.getByText('PDF pages keep their original vector content.')).toBeInTheDocument()
  })

  it('auto-straightens a page, or all of them in one undo step', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg', 'blank.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Auto-straighten' }))
    expect(await panel.findByText('-2.5°')).toBeInTheDocument()
    expect(status()).toHaveTextContent('Straightened by -2.5°.')

    await user.click(panel.getByRole('button', { name: 'All pages' }))
    await waitFor(() => {
      expect(status()).toHaveTextContent(
        'Straightened 2 of 3 pages. 1 page had no clear lines and was left as it is.',
      )
    })
    // One undo returns every page to where the batch started.
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(panel.getByText('-2.5°')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(panel.getByText('0.0°')).toBeInTheDocument()
  })

  it('says so when a page has no lines to straighten by', async () => {
    const { user, upload } = setup()
    await upload('blank.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Auto-straighten' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No clear lines found')
    expect(panel.getByText('0.0°')).toBeInTheDocument()
  })

  it('crops to the paper with keyboard-movable corners, and removes the crop', async () => {
    const { user, upload } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Crop to the page' }))
    const corner = dialog.getByRole('button', { name: 'Top-left corner' })
    expect(corner).toHaveAccessibleDescription('0% across, 0% down')
    corner.focus()
    await user.keyboard('{Shift>}{ArrowRight}{ArrowDown}{/Shift}{ArrowRight}')
    // The name stays put; the position is in the description, and announced
    // once the keys settle.
    expect(corner).toHaveAccessibleName('Top-left corner')
    expect(corner).toHaveAccessibleDescription('5.5% across, 5% down')
    expect(
      await dialog.findByText('Top-left corner, 5.5% across, 5% down.', {}, { timeout: 2000 }),
    ).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Apply crop' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(panel.getByRole('button', { name: 'Adjust corners…' })).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Reset' })).toBeEnabled()
    await user.click(panel.getByRole('button', { name: 'Remove crop' }))
    expect(panel.getByRole('button', { name: 'Crop to the page…' })).toBeInTheDocument()
  })

  it('fills in a PDF’s own form, undoably, keeping answers it can’t hold (#216)', async () => {
    const { user, upload, deps } = setup()
    await upload('form.pdf')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Fill in the form…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Fill in the form' }))
    const name = await dialog.findByRole('textbox', { name: 'Full name' })
    expect(name).toHaveFocus()
    expect(dialog.queryByRole('textbox', { name: 'Elsewhere' })).not.toBeInTheDocument()
    await user.type(name, 'Łukasz')
    await user.click(dialog.getByRole('checkbox', { name: 'Pets' }))
    await user.click(dialog.getByRole('button', { name: 'Fill in 2 answers' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('can’t show some of the letters')
    expect(name).toHaveValue('Łukasz')
    await user.clear(name)
    await user.type(name, 'Ana')
    await user.click(dialog.getByRole('button', { name: 'Fill in 2 answers' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(deps.fillForm).toHaveBeenLastCalledWith(
      expect.any(Uint8Array),
      { 'applicant.name': 'Ana', pets: true },
      [0, 1, 2],
    )
    expect(status()).toHaveTextContent('Filled in the form in form.pdf.')
    // Every page of the file now comes from the filled PDF; undo brings the old ones back.
    const thumbs = () =>
      [...document.querySelectorAll<HTMLImageElement>('[data-page-id] img')].map((i) => i.src)
    const filled = thumbs()
    expect(filled.length).toBeGreaterThanOrEqual(3)
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(thumbs()).not.toEqual(filled)
  })

  it('the form task says when the PDF has no form, instead of pointing at a missing button (#216)', async () => {
    const { upload } = setup({ task: TASKS.find((t) => t.slug === 'fill-pdf-form') ?? null })
    await upload('flat.pdf')
    await waitFor(() => {
      expect(status()).toHaveTextContent('These pages have no form fields.')
    })
    expect(status()).not.toHaveTextContent('Choose Fill in the form')
  })

  it('blacks out part of a page with the keyboard, undoably (#77)', async () => {
    const { user, upload } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Black out part of the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Black out' }))
    await user.click(dialog.getByRole('button', { name: 'Add a box' }))
    const box = dialog.getByRole('button', { name: 'Box 1' })
    expect(box).toHaveFocus()
    expect(box).toHaveAccessibleDescription('30% across, 46% down, 40% wide, 8% high')
    await user.keyboard('{Shift>}{ArrowUp}{ArrowLeft}{/Shift}')
    expect(box).toHaveAccessibleDescription('25% across, 41% down, 40% wide, 8% high')
    dialog.getByRole('button', { name: 'Box 1 size' }).focus()
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
    expect(box).toHaveAccessibleDescription('25% across, 41% down, 45% wide, 8% high')
    // A second box, removed again with Delete.
    await user.click(dialog.getByRole('button', { name: 'Add a box' }))
    await user.keyboard('{Delete}')
    expect(dialog.queryByRole('button', { name: 'Box 2' })).not.toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Apply' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(panel.getByRole('button', { name: 'Edit 1 blacked-out area…' })).toBeInTheDocument()
    expect(document.querySelectorAll('[data-redactions] polygon').length).toBeGreaterThan(0)
    // Reset leaves it; undo takes it away.
    expect(panel.getByRole('button', { name: 'Reset' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(panel.getByRole('button', { name: 'Black out part of the page…' })).toBeInTheDocument()
    expect(document.querySelector('[data-redactions]')).toBeNull()
  })

  it('opens the crop editor on the paper it finds, applying nothing until asked', async () => {
    const { user, upload } = setup()
    await upload('paper.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Crop to the page' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      /^The corners are on the paper found in the photo\. Check them, then apply\./,
    )
    expect(dialog.getByRole('button', { name: 'Top-left corner' })).toHaveAccessibleDescription(
      '10% across, 20% down',
    )
    expect(dialog.getByRole('button', { name: 'Bottom-right corner' })).toHaveAccessibleDescription(
      '80% across, 90% down',
    )
    // Cancel leaves the page uncropped.
    await user.click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(panel.getByRole('button', { name: 'Crop to the page…' })).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Reset' })).toHaveAttribute('aria-disabled', 'true')

    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    await user.click(await screen.findByRole('button', { name: 'Apply crop' }))
    expect(await panel.findByRole('button', { name: 'Adjust corners…' })).toBeInTheDocument()
  })

  it('opens the crop editor on the whole image when no paper is found', async () => {
    const { user, upload } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Crop to the page' }))
    expect(dialog.queryByText(/found in the photo/)).not.toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Bottom-right corner' })).toHaveAccessibleDescription(
      '100% across, 100% down',
    )
  })

  it('auto-crops all pages in one undo step, keeping crops already made', async () => {
    const { user, upload, deps } = setup()
    await upload('paper-1.jpg', 'paper-2.jpg', 'plain.jpg', 'paper-3.jpg', 'scan.pdf')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    // Page 4 is cropped by hand first.
    await user.click(screen.getByRole('button', { name: 'Page 4: paper-3.jpg' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    await user.click(await screen.findByRole('button', { name: 'Whole image' }))
    const corner = screen.getByRole('button', { name: 'Top-left corner' })
    corner.focus()
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
    await user.click(screen.getByRole('button', { name: 'Apply crop' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    vi.mocked(deps.findPaper)?.mockClear()
    await user.click(panel.getByRole('button', { name: 'Auto-crop all pages' }))
    await waitFor(() => {
      expect(status()).toHaveTextContent(
        'Cropped 2 of 3 pages to the paper. 1 page had no clear edges and was left as it is. 1 page you had already cropped was kept.',
      )
    })
    // PDF pages and the page already cropped aren't looked at.
    expect(deps.findPaper).toHaveBeenCalledTimes(3)
    await user.click(screen.getByRole('button', { name: 'Page 1: paper-1.jpg' }))
    expect(panel.getByRole('button', { name: 'Adjust corners…' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Page 3: plain.jpg' }))
    expect(panel.getByRole('button', { name: 'Crop to the page…' })).toBeInTheDocument()

    // One undo takes every auto-crop back; the hand crop stays.
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    await user.click(screen.getByRole('button', { name: 'Page 1: paper-1.jpg' }))
    expect(panel.getByRole('button', { name: 'Crop to the page…' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Page 4: paper-3.jpg' }))
    expect(panel.getByRole('button', { name: 'Adjust corners…' })).toBeInTheDocument()
  })

  it('crops a turned page as it is shown, and stores the corners upright (#43)', async () => {
    const { user, upload, deps } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Right' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Crop to the page' }))
    expect(dialog.getByRole('img')).toHaveAccessibleName(/turned as on the page/)
    // The edge handle moves the whole top side, as seen, straight down 5%.
    const top = dialog.getByRole('button', { name: 'Top edge' })
    expect(top).toHaveAccessibleDescription(
      /top-left and top-right corners together\. 50% across, 0% down/,
    )
    top.focus()
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{/Shift}') // sideways moves nothing
    expect(top).toHaveAccessibleDescription(/50% across, 5% down$/)
    expect(dialog.getByRole('button', { name: 'Top-left corner' })).toHaveAccessibleDescription(
      '0% across, 5% down',
    )
    await user.click(dialog.getByRole('button', { name: 'Apply crop' }))
    await user.click(exportButton())
    const exported = deps.exportPdf ? vi.mocked(deps.exportPdf).mock.calls[0]?.[0] : undefined
    // Turned clockwise once, the top you see is the photo's left side.
    const corners = exported?.pages[0]?.corners
    expect(corners?.map((c) => [Math.round(c.x * 100), Math.round(c.y * 100)])).toEqual([
      [5, 0],
      [100, 0],
      [100, 100],
      [5, 100],
    ])
  })

  it('opens the page larger from the inspector, zooms by button and key (#45)', async () => {
    const { user, upload } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    const open = panel.getByRole('button', { name: 'View page 1 larger' })
    await user.click(open)
    const dialog = within(await screen.findByRole('dialog', { name: 'Page 1: photo.jpg' }))
    const zoomLevel = () => document.querySelector('[data-zoom-level]')?.textContent
    expect(zoomLevel()).toBe('100%')
    await user.click(dialog.getByRole('button', { name: /^Zoom in/ }))
    expect(zoomLevel()).toBe('150%')
    await user.keyboard('+')
    expect(zoomLevel()).toBe('200%')
    await user.keyboard('-')
    expect(zoomLevel()).toBe('150%')
    await user.keyboard('0')
    expect(zoomLevel()).toBe('100%')
    // Zoom out at fit stays focusable but does nothing.
    expect(dialog.getByRole('button', { name: /^Zoom out/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    // Each step is announced once, not every frame of a pinch.
    expect(dialog.getByRole('status')).toHaveTextContent('100%')
    await user.click(dialog.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('refuses crossed corners', async () => {
    const { user, upload } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Crop to the page' }))
    // Drag the top-left corner past the top-right one.
    dialog.getByRole('button', { name: 'Top-left corner' }).focus()
    for (let i = 0; i < 21; i++) await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(dialog.getByRole('alert')).toHaveTextContent('cross over')
    expect(dialog.getByRole('button', { name: 'Apply crop' })).toBeDisabled()
  })

  it('duplicates a page and selects the copy', async () => {
    const { user, upload } = setup()
    await upload('a.jpg')
    await user.click(await screen.findByRole('button', { name: 'Duplicate' }))
    expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: a.jpg'])
    expect(screen.getByRole('button', { name: 'Page 2: a.jpg' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Page 1: a.jpg' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('reports the printed resolution and the page size in the chosen unit', async () => {
    const { user, upload } = setup()
    await upload('tall.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    expect(panel.getByText('8.5 in × 11 in')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'mm', hidden: true }))
    expect(panel.getByText('215.9 mm × 279.4 mm')).toBeInTheDocument()
  })

  it('cancels a long export from Export options, saving nothing', async () => {
    let signal: AbortSignal | undefined
    const exportPdf = vi.fn<AppDeps['exportPdf']>(
      (_doc, _progress, options) =>
        new Promise((_, reject) => {
          signal = options?.signal
          signal?.addEventListener('abort', () => {
            reject(new ExportCancelled())
          })
        }),
    )
    const { user, deps, upload } = setup({ exportPdf })
    await upload('a.jpg')
    await user.click(await findExportMenu())
    await user.click(exportButton())
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    // The button shows the progress now; it still opens the options.
    await user.click(screen.getByRole('button', { name: /^Building.*, options$/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel export' }))
    expect(signal?.aborted).toBe(true)
    await waitFor(() => {
      expect(status()).toHaveTextContent('Export cancelled. Nothing was saved.')
    })
    expect(deps.download).not.toHaveBeenCalled()
    // Not reported as a failure.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(exportMenu()).toHaveAccessibleName('Export · 1 page, options')
  })

  it('exports with the current document and names the file from the title', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({
        blob: new Blob(['%PDF'], { type: 'application/pdf' }),
        compression: null,
        fits: true,
      }),
    )
    const { user, deps, store, upload } = setup({ exportPdf })
    // No support note, which would show in the notice's place.
    store.set('collated:support-prompt', 'off')
    await upload('a.jpg')
    await user.click(await findExportMenu())
    await user.type(screen.getByLabelText('Title & filename'), 'Lease 2026')
    expect(exportMenu()).toHaveAccessibleName('Export · 1 page, options')
    await user.click(exportButton())
    await waitFor(() => {
      expect(deps.download).toHaveBeenCalledWith(expect.any(Blob), 'Lease-2026.pdf')
    })
    const [doc] = exportPdf.mock.calls[0] ?? []
    expect(doc?.pages).toHaveLength(1)
    expect(doc?.settings.title).toBe('Lease 2026')
    // Counted as a saved PDF, and the first pages added; never the title.
    expect(counted.trackOnce).toHaveBeenCalledWith('files_added')
    expect(counted.trackAll).toHaveBeenLastCalledWith(['exported'])
    expect(status()).toHaveTextContent('Saved Lease-2026.pdf (4 B, original images).')
    // And on screen, for anyone who doesn't hear the status line.
    expect(screen.getByText('Saved Lease-2026.pdf (4 B).')).toBeInTheDocument()
  })

  it('lowers the estimate when a smaller quality is chosen, and remembers it', async () => {
    const { user, store, upload } = setup({
      importFile: (f, newId) => {
        const id = newId()
        return Promise.resolve({
          assets: [asset(id, { name: f.name, width: 4000, height: 3000, byteLength: 4_000_000 })],
          files: [{ id, bytes: new Uint8Array([1]) }],
        })
      },
    })
    await upload('photo.jpg')
    await screen.findByRole('list', { name: '1 page' })
    const estimate = () =>
      screen.getByText('Estimated size', { selector: 'dt' }).parentElement?.querySelector('dd')
        ?.textContent
    expect(estimate()).toMatch(/≈\s*3\.8 MB/)
    // The panel stays closed; its controls are queried directly. The browser
    // verify opens the real popover.
    await user.click(screen.getByRole('radio', { name: /Small/, hidden: true }))
    // 4000 px across 11 in is ~364 dpi; capping at 150 dpi leaves ~17% of
    // the pixels, so the estimate drops from megabytes to kilobytes.
    expect(estimate()).toMatch(/≈\s*\d+ KB/)
    expect(JSON.parse(store.get('collated:settings') ?? '{}')).toMatchObject({ quality: 'small' })
  })

  it('warns when a size limit could not be met, and still saves', async () => {
    const { user, deps, upload } = setup({
      exportPdf: () =>
        Promise.resolve({
          blob: new Blob([new Uint8Array(3 * 1024 * 1024)]),
          compression: { dpi: 96, quality: 0.6 },
          fits: false,
        }),
    })
    await upload('a.jpg')
    await user.click(await findExportMenu())
    const limit = screen.getByLabelText(/^Keep the file under/)
    expect(limit).toHaveAccessibleName('Keep the file under (megabytes)')
    await user.type(limit, '1{Enter}')
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t get under 1.0 MB: the smallest version is 3.0 MB at 96 dpi. It was saved anyway.',
    )
    expect(deps.download).toHaveBeenCalled()
  })

  it('forgets a digital ID that finishes opening after Start over (#220)', async () => {
    idOpens.length = 0
    const { user, upload } = setup()
    await upload('a.jpg')
    const openId = async (name: string) => {
      await user.click(await findExportMenu())
      const input = document.querySelector<HTMLInputElement>('[data-sign-file]')
      if (!input) throw new Error('no ID picker')
      await user.upload(input, new File([new Uint8Array([1])], name))
      await user.type(screen.getByLabelText('Its password'), 'secret')
      const open = document.querySelector<HTMLButtonElement>('[data-sign-open]')
      if (!open) throw new Error('no open button')
      await user.click(open)
    }
    // One that finishes in time is used.
    await openId('first.p12')
    await waitFor(() => {
      expect(idOpens).toHaveLength(1)
    })
    await act(async () => {
      idOpens[0]?.(digitalId('Ben Okafor'))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(document.querySelector('[data-sign-as]')).toHaveTextContent('Signs as Ben Okafor.')
    })
    await user.click(screen.getByRole('button', { name: 'Remove ID', hidden: true }))

    // Start over while one is still opening: it never comes back.
    await openId('second.p12')
    expect(document.querySelector('[data-sign-open]')).toHaveTextContent('Opening…')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(screen.getByRole('button', { name: 'Start over…', hidden: true }))
    const dialog = screen.getByRole('dialog', { name: 'Start over?' })
    await user.click(within(dialog).getByRole('button', { name: 'Start over' }))
    await waitFor(() => {
      expect(idOpens).toHaveLength(2)
    })
    await act(async () => {
      idOpens[1]?.(digitalId('Ana Garcia'))
      await Promise.resolve()
    })
    await upload('b.jpg')
    await user.click(await findExportMenu())
    expect(document.querySelector('[data-sign-open]')).toHaveTextContent('Use this ID')
    expect(document.querySelector('[data-sign-as]')).toBeNull()
  })

  it('passes the password to the export but never stores it', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, store, upload } = setup({ exportPdf })
    await upload('a.jpg')
    await user.click(await findExportMenu())
    await user.type(screen.getByLabelText('Password to open'), 'hunter2')
    // Both buttons say the PDF will be locked.
    expect(exportMenu()).toHaveAccessibleName('Export · 1 page, locked with a password, options')
    await user.click(screen.getByRole('button', { name: 'Export locked PDF', hidden: true }))
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    expect(exportPdf.mock.calls[0]?.[2]).toEqual({
      password: 'hunter2',
      signal: expect.any(AbortSignal) as unknown,
    })
    expect(status()).toHaveTextContent('password-protected')
    expect(JSON.stringify([...store.values()])).not.toContain('hunter2')
  })

  it('exports PDF/A without the password typed, and says so (#116)', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, upload } = setup({ exportPdf })
    await upload('a.jpg')
    await user.click(await findExportMenu())
    await user.type(screen.getByLabelText('Password to open'), 'hunter2')
    await user.click(screen.getByRole('checkbox', { name: 'PDF/A, for archiving' }))
    // The field gives way to why there's no password.
    expect(screen.queryByLabelText('Password to open')).not.toBeInTheDocument()
    expect(screen.getByText(/a PDF\/A file can’t have a password/)).toHaveTextContent(
      'The password you typed isn’t used.',
    )
    expect(exportMenu()).toHaveAccessibleName('Export · 1 page, options')
    await user.click(screen.getByRole('button', { name: 'Export PDF/A', hidden: true }))
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    expect(exportPdf.mock.calls[0]?.[0].settings.pdfa).toBe(true)
    expect(exportPdf.mock.calls[0]?.[2]).toEqual({ signal: expect.any(AbortSignal) as unknown })
    expect(status()).toHaveTextContent('PDF/A')
    expect(status()).not.toHaveTextContent('password-protected')
    // Off again, the password is back in use.
    await user.click(exportMenu())
    await user.click(screen.getByRole('checkbox', { name: 'PDF/A, for archiving' }))
    expect(screen.getByLabelText('Password to open')).toHaveValue('hunter2')
  })

  it('shows page numbers on the pages when switched on', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg')
    const pages = await screen.findByRole('list', { name: '2 pages' })
    // Drawn from the attribute, as generated content (see PagePreview).
    const said = () =>
      [...pages.querySelectorAll('[data-margin-text]')].map((e) =>
        e.getAttribute('data-margin-text'),
      )
    expect(said()).toEqual([])
    await user.click(exportMenu())
    await user.click(screen.getByRole('checkbox', { name: 'Page numbers' }))
    await user.clear(screen.getByLabelText('Start at'))
    await user.type(screen.getByLabelText('Start at'), '7{Enter}')
    expect(said()).toEqual(['7', '8'])
  })

  it('shows a footer and Bates numbers on the pages (#212)', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg')
    const pages = await screen.findByRole('list', { name: '2 pages' })
    const said = () =>
      [...pages.querySelectorAll('[data-margin-text]')].map((e) =>
        e.getAttribute('data-margin-text'),
      )
    await user.click(exportMenu())
    await user.click(screen.getByRole('checkbox', { name: 'Header and footer' }))
    const footer = within(screen.getByRole('group', { name: 'Footer' }))
    await user.type(footer.getByLabelText('Centre'), 'Page {{page} of {{pages}')
    await user.click(screen.getByRole('checkbox', { name: 'Bates numbers' }))
    await user.type(screen.getByLabelText('Prefix'), 'ABC')
    expect(screen.getByText('ABC000001')).toBeInTheDocument()
    expect(said()).toEqual(['Page 1 of 2', 'ABC000001', 'Page 2 of 2', 'ABC000002'])
    // Typed in one field, undone in one step.
    await user.click(exportMenu())
    await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
    expect(said()).toEqual(['Page 1 of 2', '000001', 'Page 2 of 2', '000002'])
  })

  it('stamps a watermark on the pages, or just the chosen ones', async () => {
    const { user, upload } = setup()
    await upload('a.jpg', 'b.jpg')
    const pages = await screen.findByRole('list', { name: '2 pages' })
    // The text is drawn from the attribute, as generated content.
    const stamped = (root: Element = pages) =>
      root.querySelectorAll('[data-watermark="Copy for Acme"]').length
    await user.click(exportMenu())
    await user.click(screen.getByRole('checkbox', { name: 'Watermark' }))
    await user.type(screen.getByLabelText('Text'), 'Copy for Acme')
    expect(stamped()).toBe(2)
    // Typing is one undo step.
    await user.click(screen.getByRole('button', { name: /^Undo \(/, hidden: true }))
    expect(pages.querySelector('[data-watermark]')).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Redo/, hidden: true }))
    expect(stamped()).toBe(2)

    await user.click(screen.getByRole('button', { name: 'Page 2: b.jpg', hidden: true }))
    const options = within(screen.getByRole('group', { name: 'Watermark options', hidden: true }))
    await user.click(options.getByRole('radio', { name: 'Selected pages (1)', hidden: true }))
    expect(stamped()).toBe(1)
    expect(stamped(screen.getByRole('button', { name: 'Page 2: b.jpg', hidden: true }))).toBe(1)
    expect(options.getByRole('radio', { name: '1 page chosen', hidden: true })).toBeChecked()
    await user.click(options.getByRole('radio', { name: 'All pages', hidden: true }))
    expect(stamped()).toBe(2)
  })

  it('sizes pages to their image when "Match image" is chosen', async () => {
    const { user, upload } = setup()
    await upload('a.jpg')
    await user.click(await findPageSetup())
    await user.selectOptions(screen.getByLabelText('Page size'), 'image')
    // 300 x 200 px at the default 300 dpi is 1 x 0.67 in.
    const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
    expect(panel.getByText('1 in × 0.67 in')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Portrait', hidden: true })).toBeDisabled()
    await user.clear(screen.getByLabelText('Image dpi'))
    await user.type(screen.getByLabelText('Image dpi'), '100{Enter}')
    expect(panel.getByText('3 in × 2 in')).toBeInTheDocument()
  })

  it('reads text on image pages (not PDF pages) before exporting when OCR is on', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, deps, upload } = setup({ exportPdf })
    await upload('scan.jpg', 'form.pdf')
    await user.click(
      await screen.findByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
    )
    expect(exportMenu()).toHaveAccessibleName('Export · 4 pages, options')
    await user.click(exportButton())
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    expect(deps.recognizeText).toHaveBeenCalledTimes(1)
    const text = exportPdf.mock.calls[0]?.[2]?.text ?? {}
    expect(Object.values(text)).toEqual([[expect.objectContaining({ text: 'Hello' })]])
    expect(status()).toHaveTextContent('searchable')
    expect(counted.trackAll).toHaveBeenLastCalledWith(['exported', 'searchable'])
  })

  it('reads text in the language chosen in the export options (#79)', async () => {
    const { user, deps, upload } = setup()
    await upload('scan.jpg')
    // The picker shows once OCR is on, starting at the visitor's language.
    expect(screen.queryByLabelText('Language of the text')).not.toBeInTheDocument()
    await user.click(
      await screen.findByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
    )
    const picker = screen.getByLabelText('Language of the text')
    expect(picker).toHaveValue('eng')
    await user.selectOptions(picker, 'fra')
    expect(screen.getByText(/downloads about 2 MB/)).toBeInTheDocument()
    await user.click(exportButton())
    await waitFor(() => {
      expect(deps.recognizeText).toHaveBeenCalled()
    })
    expect(vi.mocked(deps.recognizeText ?? vi.fn()).mock.calls[0]?.[2]).toBe('fra')
    expect(deps.storage?.getItem('collated:settings')).toContain('"ocrLanguage":"fra"')
  })

  it('asks nothing about drawn pages when OCR is off', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, deps, upload } = setup({ exportPdf })
    await upload('layers.pdf')
    await user.click(exportButton())
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    expect(deps.drawnPage).not.toHaveBeenCalled()
    expect(exportPdf.mock.calls[0]?.[2]?.readDrawn).toBeUndefined()
  })

  it('reads text on PDF pages exported as drawings, from the drawing (#52)', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, deps, upload } = setup({ exportPdf })
    await upload('scan.jpg', 'layers.pdf', 'form.pdf')
    await user.click(
      await screen.findByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
    )
    await user.click(exportButton())
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    // The image page and the three drawn pages; not form.pdf's vector pages.
    const calls = vi.mocked(deps.recognizeText ?? vi.fn()).mock.calls
    expect(calls).toHaveLength(4)
    expect(calls.filter(([, , , drawn]) => drawn instanceof Uint8Array)).toHaveLength(3)
    expect(Object.keys(exportPdf.mock.calls[0]?.[2]?.text ?? {})).toHaveLength(4)
    // And pages drawn only because the export asks are read too.
    const readDrawn = exportPdf.mock.calls[0]?.[2]?.readDrawn
    const formAsset = Object.values(vi.mocked(exportPdf).mock.calls[0]?.[0].assets ?? {}).find(
      (a) => a.name.startsWith('form.pdf'),
    )
    expect(readDrawn).toBeDefined()
    if (readDrawn && formAsset) {
      const words = await act(() => readDrawn(formAsset.id, new Uint8Array([0xff, 0xd8])))
      expect(Object.keys(words)).toHaveLength(1)
      // Then back to building: the status doesn't stay on reading.
      expect(status()).toHaveTextContent('Building PDF…')
    }
  })

  it('reads PDF pages that are only pictures, from a drawing, and still copies them (#194)', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, deps, upload } = setup({ exportPdf })
    await upload('picture-scan.pdf', 'form.pdf')
    await user.click(
      await screen.findByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
    )
    await user.click(exportButton())
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    // picture-scan.pdf's three pages are read, from a drawing; form.pdf's text is its own.
    const calls = vi.mocked(deps.recognizeText ?? vi.fn()).mock.calls
    expect(calls).toHaveLength(3)
    expect(calls.map((call) => (call[0] as { name: string }).name.slice(0, 7))).toEqual([
      'picture',
      'picture',
      'picture',
    ])
    expect(calls.every((call) => typeof call[3] === 'function')).toBe(true)
    expect(Object.keys(exportPdf.mock.calls[0]?.[2]?.text ?? {})).toHaveLength(3)
  })

  it('exports a picture-only PDF page without words if it can’t be read (#194)', async () => {
    const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
      Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
    )
    const { user, upload } = setup({
      exportPdf,
      recognizeText: vi.fn(() => Promise.reject(new Error('canvas too big'))),
    })
    await upload('picture-scan.pdf')
    await user.click(
      await screen.findByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
    )
    await user.click(exportButton())
    await waitFor(() => {
      expect(exportPdf).toHaveBeenCalled()
    })
    expect(Object.values(exportPdf.mock.calls[0]?.[2]?.text ?? {})).toEqual([[], [], []])
  })

  it('shows an error if the export fails and stays usable', async () => {
    const { user, upload } = setup({ exportPdf: () => Promise.reject(new Error('disk full')) })
    await upload('a.jpg')
    await screen.findByRole('list', { name: '1 page' })
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('disk full')
    expect(exportButton()).toBeEnabled()
  })

  it('remembers page setup (not the title) between visits', async () => {
    const { user, store, upload } = setup()
    await upload('a.jpg')
    await user.selectOptions(await screen.findByLabelText('Page size'), 'a4')
    await user.type(screen.getByLabelText('Title & filename'), 'secret')
    const saved = JSON.parse(store.get('collated:settings') ?? '{}') as Record<string, unknown>
    expect(saved.size).toBe('a4')
    expect(saved).not.toHaveProperty('title')
  })

  it('adds pasted images', async () => {
    setup()
    const event = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
      clipboardData: { files: File[] }
    }
    Object.defineProperty(event, 'clipboardData', { value: { files: [file('pasted.png')] } })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(await screen.findByRole('list', { name: '1 page' })).toBeInTheDocument()
    expect(event.defaultPrevented).toBe(true)
  })

  describe('several pages at once (#65)', () => {
    const card = (n: number) => screen.getByRole('button', { name: new RegExp(`^Page ${n}:`) })
    const withKey = async (
      user: ReturnType<typeof userEvent.setup>,
      key: 'Shift' | 'Control',
      n: number,
    ) => {
      await user.keyboard(`{${key}>}`)
      await user.click(card(n))
      await user.keyboard(`{/${key}}`)
    }
    const turns = () =>
      within(screen.getByRole('list', { name: /pages?$/ }))
        .getAllByRole('button', { name: /^Page \d+:/ })
        .map((b) => b.getAttribute('aria-current'))

    it('selects a range with Shift, toggles with Ctrl, all with Ctrl+A, and Escape clears', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg')
      await screen.findByRole('list', { name: '4 pages' })
      await user.click(card(2))
      await withKey(user, 'Shift', 4)
      expect(turns()).toEqual([null, 'true', 'true', 'true'])
      expect(status()).toHaveTextContent('3 pages selected.')
      const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
      expect(panel.getByRole('heading', { level: 2, name: '3 pages selected' })).toBeInTheDocument()
      expect(panel.getByText(/Pages 02–04/)).toBeInTheDocument()

      await withKey(user, 'Control', 3)
      expect(turns()).toEqual([null, 'true', null, 'true'])
      expect(panel.getByText(/Pages 02, 04/)).toBeInTheDocument()

      // From the keyboard too: Ctrl+Enter toggles, Shift+Enter extends.
      card(1).focus()
      await user.keyboard('{Control>}{Enter}{/Control}')
      expect(turns()).toEqual(['true', 'true', null, 'true'])
      await user.keyboard('{Control>}{Enter}{/Control}')
      expect(turns()).toEqual([null, 'true', null, 'true'])

      await user.keyboard('{Control>}a{/Control}')
      expect(turns()).toEqual(['true', 'true', 'true', 'true'])
      expect(status()).toHaveTextContent('All 4 pages selected.')

      await user.keyboard('{Escape}')
      // Back to the anchor: page 3 was toggled off, so the nearest page still selected.
      expect(turns()).toEqual([null, 'true', null, null])
      expect(panel.getByRole('heading', { level: 2, name: 'b.jpg' })).toBeInTheDocument()
      expect(status()).toHaveTextContent('Selection cleared.')
    })

    it('interleaves and reverses just the selected pages (#67)', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      // Two separate groups: 1–2 are fronts, 4–5 backs.
      await user.click(card(1))
      await withKey(user, 'Shift', 2)
      await withKey(user, 'Control', 4)
      await withKey(user, 'Control', 5)
      await user.click(screen.getByRole('button', { name: 'More' }))
      expect(screen.getByText('For the 4 selected pages')).toBeInTheDocument()
      await user.click(
        screen.getByRole('button', { name: 'Interleave fronts and backs…', hidden: true }),
      )
      const dialog = screen.getByRole('dialog', { name: 'Interleave fronts and backs' })
      expect(dialog).toHaveTextContent('Fronts: a.jpg and others (2 pages).')
      await user.click(within(dialog).getByRole('button', { name: 'Interleave' }))
      expect(pageLabels()).toEqual([
        'Page 1: a.jpg',
        'Page 2: e.jpg',
        'Page 3: c.jpg',
        'Page 4: b.jpg',
        'Page 5: d.jpg',
      ])
      // The same four pages are still selected; reverse them in their places.
      await user.click(screen.getByRole('button', { name: 'Reverse page order', hidden: true }))
      expect(pageLabels()).toEqual([
        'Page 1: d.jpg',
        'Page 2: b.jpg',
        'Page 3: c.jpg',
        'Page 4: e.jpg',
        'Page 5: a.jpg',
      ])
      expect(status()).toHaveTextContent('Reversed the selected pages.')
    })

    it('auto-rotates only the selected pages, and reports a failed start', async () => {
      const detectOrientation = vi
        .fn<AppDeps['detectOrientation']>()
        .mockResolvedValue({ degrees: 270, confidence: 12 })
      const { user, upload } = setup({ detectOrientation })
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(1))
      await withKey(user, 'Control', 3)
      await user.click(
        screen.getByRole('button', { name: 'Auto-rotate 2 selected pages', hidden: true }),
      )
      await waitFor(() => {
        expect(status()).toHaveTextContent('Turned pages 1 and 3 the right way up.')
      })
      expect(detectOrientation).toHaveBeenCalledTimes(2)

      detectOrientation.mockRejectedValueOnce(
        new Error(
          'Finding which way up the pages are couldn’t start. Check the connection and try again.',
        ),
      )
      await user.click(
        screen.getByRole('button', { name: 'Auto-rotate 2 selected pages', hidden: true }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t start/)
    })

    it('rotates and removes the selected pages, each as one undo step', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(1))
      await withKey(user, 'Control', 3)
      const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
      await user.click(panel.getByRole('button', { name: 'Right' }))
      expect(panel.getByRole('button', { name: 'Reset' })).toBeEnabled()
      await user.click(panel.getByRole('button', { name: 'Remove' }))
      expect(pageLabels()).toEqual(['Page 1: b.jpg'])
      expect(status()).toHaveTextContent('Removed 2 pages. Undo to bring them back.')
      expect(card(1)).toHaveFocus()
      expect(card(1)).toHaveAttribute('aria-current', 'true')

      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: removed 2 pages.')
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: b.jpg', 'Page 3: c.jpg'])
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: edited 2 pages.')
      expect(screen.getByRole('button', { name: /^Undo \(/ })).toBeEnabled()
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      // Back past the import: one step each.
      expect(screen.queryByRole('list', { name: /pages?$/ })).not.toBeInTheDocument()
    })

    it('filters only the image pages, duplicates, and moves the group', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'scan.pdf', 'b.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      await user.click(card(1))
      await withKey(user, 'Shift', 2)
      const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
      expect(panel.getByText(/Applies to the 1 image page/)).toBeInTheDocument()
      await user.click(panel.getByRole('radio', { name: 'B&W' }))
      expect(panel.getByRole('radio', { name: 'B&W' })).toBeChecked()

      // Mixed values show no option and say "Mixed".
      await withKey(user, 'Control', 5)
      expect(panel.getByRole('radio', { name: 'B&W' })).not.toBeChecked()
      expect(panel.getByRole('radio', { name: 'Original' })).not.toBeChecked()
      expect(panel.getByLabelText('Scale')).toHaveAttribute('aria-valuetext', '100 percent')

      await user.click(panel.getByRole('button', { name: 'Move pages later' }))
      expect(pageLabels()).toEqual([
        'Page 1: scan.pdf · p2',
        'Page 2: a.jpg',
        'Page 3: scan.pdf · p1',
        'Page 4: scan.pdf · p3',
        'Page 5: b.jpg',
      ])
      await user.click(panel.getByRole('button', { name: 'Move pages later' }))
      expect(pageLabels().slice(2)).toEqual([
        'Page 3: a.jpg',
        'Page 4: scan.pdf · p1',
        'Page 5: b.jpg',
      ])
      expect(panel.getByRole('button', { name: 'Move pages later' })).toHaveAttribute(
        'aria-disabled',
        'true',
      )

      await user.click(panel.getByRole('button', { name: 'Duplicate' }))
      expect(screen.getByRole('list', { name: '8 pages' })).toBeInTheDocument()
      expect(panel.getByRole('heading', { level: 2, name: '3 pages selected' })).toBeInTheDocument()
      expect(panel.getByText(/Pages 04, 06, 08/)).toBeInTheDocument()
    })

    it('has a select mode where a tap toggles a page, for touch', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      const select = screen.getByRole('button', { name: 'Select' })
      await user.click(select)
      expect(select).toHaveAttribute('aria-pressed', 'true')
      expect(card(1)).toHaveAttribute('aria-pressed', 'true')
      await user.click(card(3))
      expect(card(3)).toHaveAttribute('aria-pressed', 'true')
      await user.click(card(1))
      expect(card(1)).toHaveAttribute('aria-pressed', 'false')
      expect(status()).toHaveTextContent('1 page selected.')
      await user.click(screen.getByRole('button', { name: 'Select all' }))
      expect(status()).toHaveTextContent('All 3 pages selected.')
      await user.click(screen.getByRole('button', { name: 'Select none' }))
      expect(screen.getByText(/Select a page to rotate/)).toBeInTheDocument()
      await user.click(select)
      expect(card(1)).not.toHaveAttribute('aria-pressed')
    })
  })

  describe('several pictures on one page (#76)', () => {
    const card = (n: number) => screen.getByRole('button', { name: new RegExp(`^Page ${n}:`) })
    const panel = () => within(screen.getByRole('complementary', { name: 'Selected page' }))
    const selectAllPages = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(card(1))
      await user.keyboard('{Control>}a{/Control}')
    }

    it('combines the selection onto one page, changes its layout, and splits it back', async () => {
      const { user, upload } = setup()
      await upload('front.jpg', 'back.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(1))
      await user.keyboard('{Shift>}')
      await user.click(card(2))
      await user.keyboard('{/Shift}')
      await user.click(panel().getByRole('button', { name: 'ID card' }))

      expect(pageLabels()).toEqual(['Page 1: ID card: front.jpg, back.jpg', 'Page 2: c.jpg'])
      expect(status()).toHaveTextContent('Combined 2 pictures onto one page.')
      expect(card(1)).toHaveFocus()
      expect(panel().getByRole('heading', { level: 2, name: 'ID card' })).toBeInTheDocument()
      expect(panel().getByText(/real card size, 3.37 in × 2.13 in/)).toBeInTheDocument()

      await user.click(panel().getByRole('radio', { name: '2' }))
      expect(pageLabels()[0]).toBe('Page 1: 2 per page: front.jpg, back.jpg')

      await user.click(panel().getByRole('button', { name: 'Split' }))
      expect(pageLabels()).toEqual(['Page 1: front.jpg', 'Page 2: back.jpg', 'Page 3: c.jpg'])
      expect(status()).toHaveTextContent('Split page 1 into 2 pages.')
      expect(
        panel().getByRole('heading', { level: 2, name: '2 pages selected' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: split page 1.')
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: combined 2 pages.')
      expect(pageLabels()).toEqual(['Page 1: front.jpg', 'Page 2: back.jpg', 'Page 3: c.jpg'])
    })

    it('fills as many pages as it takes, and a 3-picture page keeps the grid', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      await selectAllPages(user)
      expect(panel().getByText('Combine onto shared pages')).toBeInTheDocument()
      await user.click(panel().getByRole('button', { name: '4 per page' }))
      expect(pageLabels()).toEqual([
        'Page 1: 4 per page: a.jpg, b.jpg, c.jpg, d.jpg',
        'Page 2: 4 per page: e.jpg',
      ])
      expect(status()).toHaveTextContent('Combined 5 pictures onto 2 pages.')

      await user.click(card(1))
      // Four pictures only fit the grid.
      expect(panel().getByRole('radio', { name: '2' })).toBeDisabled()
      expect(panel().getByText(/4 pictures need the 4-per-page layout/)).toBeInTheDocument()
    })

    it('rotates, duplicates and removes a combined page as one page', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      await selectAllPages(user)
      await user.click(panel().getByRole('button', { name: '2 per page' }))
      await user.click(panel().getByRole('button', { name: 'Right' }))
      expect(status()).not.toHaveTextContent('Undone')
      await user.click(panel().getByRole('button', { name: 'Duplicate' }))
      expect(pageLabels()).toHaveLength(2)
      expect(card(2)).toHaveAttribute('aria-current', 'true')
      await user.click(panel().getByRole('button', { name: 'Remove' }))
      expect(pageLabels()).toEqual(['Page 1: 2 per page: a.jpg, b.jpg'])
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: removed page 2.')
    })

    it('moves a combined page, keeping focus on a button that still works', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(1))
      await user.keyboard('{Shift>}')
      await user.click(card(2))
      await user.keyboard('{/Shift}')
      await user.click(panel().getByRole('button', { name: '2 per page' }))
      await user.click(panel().getByRole('button', { name: 'Move page later' }))
      expect(pageLabels()).toEqual(['Page 1: c.jpg', 'Page 2: 2 per page: a.jpg, b.jpg'])
      expect(status()).toHaveTextContent('Moved to position 2 of 2.')
      // Now last, so Later is disabled: focus moved to Earlier.
      expect(panel().getByRole('button', { name: 'Move page later' })).toBeDisabled()
      expect(panel().getByRole('button', { name: 'Move page earlier' })).toHaveFocus()
      await user.click(panel().getByRole('button', { name: 'Move page earlier' }))
      expect(panel().getByRole('button', { name: 'Move page later' })).toHaveFocus()
      await user.click(panel().getByRole('button', { name: 'Left' }))
      expect(pageLabels()[0]).toBe('Page 1: 2 per page: a.jpg, b.jpg')
    })

    it('auto-rotates each picture on a combined page by its own text (#70)', async () => {
      const detectOrientation = vi.fn<AppDeps['detectOrientation']>((a) =>
        Promise.resolve(
          a.name.startsWith('back')
            ? { degrees: 180, confidence: 20 }
            : { degrees: 0, confidence: 20 },
        ),
      )
      const { user, upload, deps } = setup({ detectOrientation })
      await upload('front.jpg', 'back.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      await user.click(card(1))
      await user.keyboard('{Shift>}')
      await user.click(card(2))
      await user.keyboard('{/Shift}')
      await user.click(panel().getByRole('button', { name: 'ID card' }))
      await user.click(screen.getByRole('button', { name: 'Auto-rotate pages', hidden: true }))
      await waitFor(() => {
        expect(status()).toHaveTextContent('Turned the page the right way up.')
      })
      expect(detectOrientation).toHaveBeenCalledTimes(2)
      await user.click(exportButton())
      const { exportPdf } = deps
      if (!exportPdf) throw new Error('no exportPdf')
      const sheet = vi.mocked(exportPdf).mock.lastCall?.[0].pages[0]?.sheet
      expect(sheet?.slots.map((s) => s.turns)).toEqual([0, 2])
    })

    it('leaves combined pages out of Auto-crop all pages', async () => {
      const { user, upload, deps } = setup()
      await upload('paper-1.jpg', 'paper-2.jpg', 'paper-3.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(1))
      await user.keyboard('{Shift>}')
      await user.click(card(2))
      await user.keyboard('{/Shift}')
      await user.click(panel().getByRole('button', { name: '2 per page' }))
      await user.click(card(2))
      vi.mocked(deps.findPaper)?.mockClear()
      await user.click(panel().getByRole('button', { name: 'Auto-crop all pages' }))
      await waitFor(() => {
        expect(status()).toHaveTextContent(/Cropped 1 of 1 page/)
      })
      expect(deps.findPaper).toHaveBeenCalledTimes(1)
      expect(vi.mocked(deps.findPaper)?.mock.calls[0]?.[0].name).toBe('paper-3.jpg')
    })

    it('filters a combined page’s photos but not its PDF pages', async () => {
      const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
        Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
      )
      const { user, upload } = setup({ exportPdf })
      await upload('form.pdf', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      // The PDF page first, so the combined page's own asset is the PDF.
      await user.click(card(1))
      await user.keyboard('{Control>}')
      await user.click(card(4))
      await user.keyboard('{/Control}')
      await user.click(panel().getByRole('button', { name: '2 per page' }))
      await user.click(card(1))
      await user.keyboard('{Control>}')
      await user.click(card(4))
      await user.keyboard('{/Control}')
      await user.click(panel().getByRole('radio', { name: 'B&W' }))
      await user.click(exportButton())
      await waitFor(() => {
        expect(exportPdf).toHaveBeenCalled()
      })
      const [doc] = exportPdf.mock.calls[0] ?? []
      expect(doc?.pages[0]?.sheet?.slots.map((s) => s.filter)).toEqual(['original', 'bw'])
      expect(doc?.pages[3]?.filter).toBe('bw')
    })

    it('enhances every photo on a combined page', async () => {
      const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
        Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
      )
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(1))
      await user.keyboard('{Control>}')
      await user.click(card(2))
      await user.keyboard('{/Control}')
      await user.click(panel().getByRole('button', { name: '2 per page' }))
      await user.click(card(1))
      await user.keyboard('{Control>}')
      await user.click(card(2))
      await user.keyboard('{/Control}')
      await user.click(panel().getByRole('radio', { name: 'Enhance' }))
      await user.click(exportButton())
      await waitFor(() => {
        expect(exportPdf).toHaveBeenCalled()
      })
      const [doc] = exportPdf.mock.calls[0] ?? []
      expect(doc?.pages[0]?.sheet?.slots.map((s) => s.filter)).toEqual(['enhance', 'enhance'])
      expect(doc?.pages[1]?.filter).toBe('enhance')
    })

    it('exports the combined page, reading text from each picture', async () => {
      const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
        Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
      )
      const { user, deps, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      await selectAllPages(user)
      await user.click(panel().getByRole('button', { name: '2 per page' }))
      await user.click(
        await screen.findByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
      )
      expect(exportMenu()).toHaveAccessibleName('Export · 1 page, options')
      await user.click(exportButton())
      await waitFor(() => {
        expect(exportPdf).toHaveBeenCalled()
      })
      expect(deps.recognizeText).toHaveBeenCalledTimes(2)
      const [doc, , options] = exportPdf.mock.calls[0] ?? []
      const [sheet] = doc?.pages ?? []
      expect(sheet?.sheet?.slots).toHaveLength(2)
      expect(Object.keys(options?.text ?? {})).toEqual([
        `${sheet?.id ?? ''}/0`,
        `${sheet?.id ?? ''}/1`,
      ])
    })
  })

  describe('split and extract (#66)', () => {
    const card = (n: number) => screen.getByRole('button', { name: new RegExp(`^Page ${n}:`) })
    const exportN = (n: number) =>
      screen.getByRole('button', { name: `Export ${String(n)} PDFs`, hidden: true })
    const exportMock = (type: string) =>
      vi.fn<AppDeps['exportPdf']>(() =>
        Promise.resolve({ blob: new Blob(['PK'], { type }), compression: null, fits: true }),
      )
    /** Page ids as their file names, from what the export was given. */
    const named = (
      doc:
        | { pages: { id: string; assetId: string }[]; assets: Record<string, { name: string }> }
        | undefined,
      ids: string[] = doc?.pages.map((p) => p.id) ?? [],
    ) =>
      ids.map((id) => {
        const page = doc?.pages.find((p) => p.id === id)
        return page ? doc?.assets[page.assetId]?.name : id
      })

    it('exports only the selected pages, as one PDF', async () => {
      const exportPdf = exportMock('application/pdf')
      const { user, deps, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg')
      await screen.findByRole('list', { name: '4 pages' })
      await user.click(card(2))
      await user.keyboard('{Control>}')
      await user.click(card(4))
      await user.keyboard('{/Control}')
      await user.click(
        screen.getByRole('radio', { name: /^Selected pages\s*\(2\)$/, hidden: true }),
      )
      expect(exportMenu()).toHaveAccessibleName('Export · 2 pages, options')
      expect(screen.getByText('Pages 2, 4, as one PDF.')).toBeInTheDocument()
      await user.click(exportButton())
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalledWith(
          expect.any(Blob),
          expect.stringMatching(/\.pdf$/),
        )
      })
      const [doc, , options] = exportPdf.mock.calls[0] ?? []
      expect(named(doc)).toEqual(['b.jpg', 'd.jpg'])
      expect(options?.parts).toBeUndefined()
    })

    it('splits by ranges into one ZIP, reading text only on the pages used', async () => {
      const exportPdf = exportMock('application/zip')
      const { user, deps, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      await user.click(await findExportMenu())
      await user.type(screen.getByLabelText('Title & filename'), 'Bills')
      await user.click(screen.getByRole('checkbox', { name: /OCR/, hidden: true }))
      await user.click(screen.getByRole('checkbox', { name: 'Page numbers', hidden: true }))
      await user.click(screen.getByRole('radio', { name: 'Split by page ranges', hidden: true }))
      await user.type(screen.getByLabelText('Page ranges'), '1-2, 4-')
      expect(screen.getByText('2 PDFs in one ZIP: pages 1–2 · 4–5.')).toBeInTheDocument()
      expect(exportMenu()).toHaveAccessibleName('Export · 2 files, options')
      await user.selectOptions(screen.getByLabelText('In each file'), 'continue')
      await user.click(exportN(2))
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalledWith(expect.any(Blob), 'Bills.zip')
      })
      const [doc, , options] = exportPdf.mock.calls[0] ?? []
      expect(options?.parts?.map((p) => [p.name, named(doc, p.pageIds), p.start])).toEqual([
        ['Bills-part-1.pdf', ['a.jpg', 'b.jpg'], 1],
        ['Bills-part-2.pdf', ['d.jpg', 'e.jpg'], 3],
      ])
      // Page 3 isn't in any part: it isn't sent, or read.
      expect(named(doc)).toEqual(['a.jpg', 'b.jpg', 'd.jpg', 'e.jpg'])
      expect(deps.recognizeText).toHaveBeenCalledTimes(4)
      expect(status()).toHaveTextContent(
        'Saved Bills.zip (2 PDFs, 2 B, original images, searchable).',
      )
    })

    it('says what’s wrong with the ranges, and Export takes you there', async () => {
      const { user, deps, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      await user.click(await findExportMenu())
      await user.click(screen.getByRole('radio', { name: 'Split by page ranges', hidden: true }))
      const ranges = screen.getByLabelText('Page ranges')
      expect(screen.getByText('Enter page ranges, like 1-3, 4-10.')).toBeInTheDocument()
      await user.type(ranges, '1-3')
      expect(ranges).toHaveAccessibleDescription('There’s no page 3: the document has 2 pages.')
      expect(ranges).toBeInvalid()
      await user.click(exportButton())
      expect(ranges).toHaveFocus()
      expect(deps.exportPdf).not.toHaveBeenCalled()
    })

    it('splits every N pages', async () => {
      const exportPdf = exportMock('application/zip')
      const { user, deps, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(await findExportMenu())
      await user.click(screen.getByRole('radio', { name: 'Split every few pages', hidden: true }))
      expect(exportMenu()).toHaveAccessibleName('Export · 3 files, options')
      const every = screen.getByLabelText('Every')
      await user.clear(every)
      await user.type(every, '2{Enter}')
      await user.click(exportN(2))
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalled()
      })
      const [doc, , options] = exportPdf.mock.calls[0] ?? []
      expect(options?.parts?.map((p) => named(doc, p.pageIds))).toEqual([
        ['a.jpg', 'b.jpg'],
        ['c.jpg'],
      ])
    })

    it('bookmarks named sections and files, each part under its section (#75)', async () => {
      const exportPdf = exportMock('application/zip')
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(card(2))
      await user.type(screen.getByLabelText('Section starts here'), 'Receipts')
      await user.tab()
      expect(
        screen.getByRole('button', { name: /^Page 2: b\.jpg, starts section Receipts/ }),
      ).toBeInTheDocument()
      // Typed as one undo step.
      await user.keyboard('{Control>}z{/Control}')
      expect(screen.getByLabelText('Section starts here')).toHaveValue('')
      await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
      expect(screen.getByLabelText('Section starts here')).toHaveValue('Receipts')
      await user.click(await findExportMenu())
      await user.click(
        screen.getByRole('checkbox', { name: 'Bookmark each imported file', hidden: true }),
      )
      await user.click(screen.getByRole('radio', { name: 'Split by page ranges', hidden: true }))
      await user.type(screen.getByLabelText('Page ranges'), '1-2, 3')
      await user.click(exportN(2))
      await waitFor(() => {
        expect(exportPdf).toHaveBeenCalled()
      })
      const [doc, , options] = exportPdf.mock.calls[0] ?? []
      const titles = (items: OutlineItem[] = []): unknown[] =>
        items.map((item) => [item.title, named(doc, [item.pageId])[0], titles(item.children)])
      expect(options?.parts?.map((p) => titles(p.outline))).toEqual([
        [
          ['a', 'a.jpg', []],
          ['Receipts', 'b.jpg', [['b', 'b.jpg', []]]],
        ],
        [['Receipts', 'c.jpg', [['c', 'c.jpg', []]]]],
      ])
    })
  })

  describe('booklets and posters (#119)', () => {
    const pdfMock = () =>
      vi.fn<AppDeps['exportPdf']>(() =>
        Promise.resolve({
          blob: new Blob(['%PDF'], { type: 'application/pdf' }),
          compression: null,
          fits: true,
        }),
      )

    it('prints five pages as a booklet on A3, saying how it folds', async () => {
      const exportPdf = pdfMock()
      const { user, deps, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      await user.click(await findExportMenu())
      const booklet = screen.getByRole('radio', { name: 'Booklet', hidden: true })
      await user.click(booklet)
      expect(
        screen.getByRole('group', { name: 'Print as', hidden: true }),
      ).toHaveAccessibleDescription(
        /5 pages on 2 sheets, two a side, with 3 blank pages at the end\. Print on both sides, flipping on the short edge/,
      )
      await user.selectOptions(screen.getByLabelText('Paper'), 'A3')
      await user.click(exportButton())
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalled()
      })
      const [doc, , options] = exportPdf.mock.calls[0] ?? []
      expect(doc?.pages).toHaveLength(5)
      expect(options?.print?.kind).toBe('booklet')
      expect(options?.print?.paper.height).toBeCloseTo(1190.55, 1)
    })

    it('tiles a poster across the chosen sheets, and leaves it off for images', async () => {
      const exportPdf = pdfMock()
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg')
      await screen.findByRole('list', { name: '1 page' })
      await user.click(await findExportMenu())
      await user.click(screen.getByRole('radio', { name: 'Poster', hidden: true }))
      await user.selectOptions(screen.getByLabelText('Sheets across'), '3')
      await user.click(
        screen.getByRole('checkbox', { name: 'Cut marks and sheet labels', hidden: true }),
      )
      expect(
        screen.getByRole('group', { name: 'Print as', hidden: true }),
      ).toHaveAccessibleDescription(/The page across up to 3 × 2 sheets\. No bookmarks/)
      await user.click(exportButton())
      await waitFor(() => {
        expect(exportPdf).toHaveBeenCalled()
      })
      const [, , options] = exportPdf.mock.calls[0] ?? []
      expect(options?.print).toMatchObject({ kind: 'poster', across: 3, down: 2, cutMarks: false })
      // Images are each page as it is: no print layout to choose.
      await user.click(screen.getByRole('radio', { name: 'JPG', hidden: true }))
      expect(screen.queryByRole('radio', { name: 'Poster', hidden: true })).toBeNull()
    })
  })

  describe('save pages as images (#117)', () => {
    const card = (n: number) => screen.getByRole('button', { name: new RegExp(`^Page ${n}:`) })
    const jpeg = (n: number) => new Blob([new Uint8Array(n)], { type: 'image/jpeg' })
    const imageDeps = (pages: number) => ({
      pdfToImages: vi.fn<AppDeps['pdfToImages']>(() =>
        Promise.resolve(Array.from({ length: pages }, () => jpeg(10))),
      ),
      zipImages: vi.fn<AppDeps['zipImages']>(() =>
        Promise.resolve(new Blob(['PK'], { type: 'application/zip' })),
      ),
      canShare: vi.fn<AppDeps['canShare']>(() => true),
      share: vi.fn<AppDeps['share']>(() => Promise.resolve()),
    })

    it('exports the selected pages as JPGs in one ZIP, without the PDF-only options', async () => {
      const images = imageDeps(2)
      const { user, deps, upload } = setup(images)
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(await findExportMenu())
      await user.type(screen.getByLabelText('Title & filename'), 'Receipts')
      await user.click(screen.getByRole('radio', { name: 'Split by page ranges', hidden: true }))
      await user.type(screen.getByLabelText('Page ranges'), '1-2')
      await user.type(screen.getByLabelText('Password to open'), 'secret')
      await user.click(screen.getByRole('radio', { name: 'JPG', hidden: true }))
      // Images are one per page: the split modes, password, OCR and size limit go.
      expect(
        screen.queryByRole('radio', { name: 'Split by page ranges', hidden: true }),
      ).not.toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'All pages', hidden: true })).toBeChecked()
      expect(screen.queryByLabelText('Password to open')).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: /OCR/, hidden: true })).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/Keep the file under/)).not.toBeInTheDocument()
      expect(exportMenu()).toHaveAccessibleName('Export · 3 JPGs, options')
      expect(screen.getByText('3 JPGs, one per page, in one ZIP.')).toBeInTheDocument()

      await user.keyboard('{Escape}')
      await user.click(card(1))
      await user.keyboard('{Control>}')
      await user.click(card(3))
      await user.keyboard('{/Control}')
      await user.click(
        screen.getByRole('radio', { name: /^Selected pages\s*\(2\)$/, hidden: true }),
      )
      expect(screen.getByText('Pages 1, 3, as 2 JPGs in one ZIP.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Export 2 JPGs', hidden: true }))
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalledWith(expect.any(Blob), 'Receipts.zip')
      })
      const [doc, , options] =
        (deps.exportPdf ? vi.mocked(deps.exportPdf).mock.calls[0] : undefined) ?? []
      const sent = doc ? doc.pages.map((p) => doc.assets[p.assetId]?.name) : []
      expect(sent).toEqual(['a.jpg', 'c.jpg'])
      // Pictures kept as they are (compressed once, as images); no lock, limit or text.
      expect(doc?.settings.quality).toBe('original')
      expect(doc?.settings.maxBytes).toBeNull()
      expect(options).toEqual({ signal: expect.any(AbortSignal) as unknown })
      expect(images.pdfToImages).toHaveBeenCalledWith(
        expect.any(Blob),
        { format: 'jpg', dpi: 300, quality: 0.92 },
        expect.any(Function),
      )
      expect(images.zipImages.mock.calls[0]?.[0].map((f) => f.name)).toEqual([
        'Receipts-page-1.jpg',
        'Receipts-page-2.jpg',
      ])
      expect(status()).toHaveTextContent('Saved Receipts.zip (2 JPGs, 2 B, 300 dpi).')
      // Not on a phone: no share sheet.
      expect(images.share).not.toHaveBeenCalled()
    })

    it('downloads one page as a PNG at the quality’s resolution', async () => {
      const images = imageDeps(1)
      const { user, deps, upload } = setup(images)
      await upload('a.jpg')
      await screen.findByRole('list', { name: '1 page' })
      await user.click(await findExportMenu())
      await user.type(screen.getByLabelText('Title & filename'), 'Scan')
      await user.click(screen.getByRole('radio', { name: 'PNG', hidden: true }))
      await user.click(screen.getByRole('radio', { name: /^Small/, hidden: true }))
      await user.click(screen.getByRole('button', { name: 'Export PNG', hidden: true }))
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalledWith(expect.any(File), 'Scan.png')
      })
      expect(images.pdfToImages).toHaveBeenCalledWith(
        expect.any(Blob),
        { format: 'png', dpi: 150, quality: 0.7 },
        expect.any(Function),
      )
      expect(images.zipImages).not.toHaveBeenCalled()
      expect(counted.trackAll).toHaveBeenLastCalledWith(['images_saved'])
    })

    it('on a phone, offers the share sheet with the images themselves, or the ZIP', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(pointer: coarse)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }))
      try {
        const images = imageDeps(2)
        const { user, deps, upload } = setup(images)
        counted.trackAll.mockClear()
        await upload('a.jpg', 'b.jpg')
        await screen.findByRole('list', { name: '2 pages' })
        await user.click(await findExportMenu())
        await user.type(screen.getByLabelText('Title & filename'), 'Trip')
        await user.click(screen.getByRole('radio', { name: 'JPG', hidden: true }))
        await user.click(screen.getByRole('button', { name: 'Export 2 JPGs', hidden: true }))
        const dialog = await screen.findByRole('dialog', { name: '2 JPGs ready' })
        expect(deps.download).not.toHaveBeenCalled()
        await user.click(within(dialog).getByRole('button', { name: 'Share…' }))
        expect(images.share).toHaveBeenCalledOnce()
        expect(images.share.mock.calls[0]?.[0].map((f) => f.name)).toEqual([
          'Trip-page-1.jpg',
          'Trip-page-2.jpg',
        ])
        expect(screen.queryByRole('dialog', { name: '2 JPGs ready' })).not.toBeInTheDocument()
        // Counted once shared, not when the images were made.
        await waitFor(() => {
          expect(counted.trackAll).toHaveBeenCalledExactlyOnceWith(['images_saved'])
        })

        // Sharing failing (not cancelled) asks again, offering Download: a
        // download long after the tap could be blocked.
        images.share.mockRejectedValueOnce(new DOMException('No', 'NotAllowedError'))
        await user.click(await findExportMenu())
        await user.click(screen.getByRole('button', { name: 'Export 2 JPGs', hidden: true }))
        await user.click(
          within(await screen.findByRole('dialog', { name: '2 JPGs ready' })).getByRole('button', {
            name: 'Share…',
          }),
        )
        const retry = await screen.findByRole('dialog', { name: '2 JPGs ready' })
        expect(retry).toHaveAccessibleDescription(/Sharing didn’t work/)
        expect(within(retry).queryByRole('button', { name: 'Share…' })).not.toBeInTheDocument()
        expect(deps.download).not.toHaveBeenCalled()
        await user.click(within(retry).getByRole('button', { name: 'Download ZIP' }))
        expect(deps.download).toHaveBeenCalledWith(expect.any(Blob), 'Trip.zip')

        // Not now drops them.
        await user.click(await findExportMenu())
        await user.click(screen.getByRole('button', { name: 'Export 2 JPGs', hidden: true }))
        await user.click(
          within(await screen.findByRole('dialog', { name: '2 JPGs ready' })).getByRole('button', {
            name: 'Not now',
          }),
        )
        expect(status()).toHaveTextContent('The images were not saved.')
        expect(deps.download).toHaveBeenCalledOnce()
        // The shared ones and the downloaded ZIP; not the failed share or Not now.
        expect(counted.trackAll).toHaveBeenCalledTimes(2)

        // Download skips the share sheet.
        await user.click(await findExportMenu())
        await user.click(screen.getByRole('button', { name: 'Export 2 JPGs', hidden: true }))
        await user.click(
          within(await screen.findByRole('dialog', { name: '2 JPGs ready' })).getByRole('button', {
            name: 'Download ZIP',
          }),
        )
        expect(deps.download).toHaveBeenCalledTimes(2)
        expect(images.share).toHaveBeenCalledTimes(2)
      } finally {
        vi.unstubAllGlobals()
      }
    })
  })

  describe('save the text (#214)', () => {
    const textDeps = (words: string) => ({
      pdfToText: vi.fn<AppDeps['pdfToText']>(() => Promise.resolve(words)),
      canShare: vi.fn<AppDeps['canShare']>(() => true),
      share: vi.fn<AppDeps['share']>(() => Promise.resolve()),
    })

    it('reads every picture page, leaves out what’s added to pages, and saves a .txt', async () => {
      const text = textDeps('Hello\n')
      const { user, deps, upload } = setup(text)
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      await user.click(await findExportMenu())
      await user.type(screen.getByLabelText('Title & filename'), 'Notes')
      await user.click(screen.getByRole('radio', { name: 'TXT', hidden: true }))
      // One file of words: no split, quality, page numbers, watermark, password or OCR switch.
      expect(
        screen.queryByRole('radio', { name: 'Split by page ranges', hidden: true }),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('radio', { name: /^Small/, hidden: true })).toBeNull()
      expect(screen.queryByRole('checkbox', { name: 'Page numbers', hidden: true })).toBeNull()
      expect(screen.queryByRole('checkbox', { name: 'Watermark', hidden: true })).toBeNull()
      expect(screen.queryByLabelText('Password to open')).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: /OCR/, hidden: true })).toBeNull()
      expect(screen.getByLabelText('Language of the text')).toBeInTheDocument()
      expect(exportMenu()).toHaveAccessibleName('Export · text file, options')
      await user.click(screen.getByRole('button', { name: 'Export text', hidden: true }))
      await waitFor(() => {
        expect(deps.download).toHaveBeenCalledWith(expect.any(File), 'Notes.txt')
      })
      // Both pictures read, though the OCR switch is off.
      expect(deps.recognizeText).toHaveBeenCalledTimes(2)
      const [doc, , options] =
        (deps.exportPdf ? vi.mocked(deps.exportPdf).mock.calls[0] : undefined) ?? []
      expect(doc?.settings).toMatchObject({
        ocr: true,
        pdfa: false,
        watermark: { show: false },
        pageNumbers: { show: false },
      })
      expect(Object.keys(options?.text ?? {})).toHaveLength(2)
      expect(text.pdfToText).toHaveBeenCalledOnce()
      const [saved] = (deps.download ? vi.mocked(deps.download).mock.calls[0] : undefined) ?? []
      expect(await saved?.text()).toBe('Hello\n')
      expect(status()).toHaveTextContent('Saved Notes.txt (6 B).')
    })

    it('cancelled while the text is read back, saves nothing and stays cancelled', async () => {
      let progress: ((done: number, total: number) => void) | undefined
      let finish: ((words: string) => void) | undefined
      const pdfToText = vi.fn<AppDeps['pdfToText']>(
        (_blob, onProgress) =>
          new Promise((resolve) => {
            progress = onProgress
            finish = resolve
          }),
      )
      const { user, deps, upload } = setup({ pdfToText })
      await upload('a.jpg')
      await screen.findByRole('list', { name: '1 page' })
      await user.click(await findExportMenu())
      await user.click(screen.getByRole('radio', { name: 'TXT', hidden: true }))
      await user.click(screen.getByRole('button', { name: 'Export text', hidden: true }))
      await waitFor(() => {
        expect(pdfToText).toHaveBeenCalled()
      })
      await user.click(screen.getByRole('button', { name: 'Cancel export', hidden: true }))
      // Its late progress and its words change nothing.
      act(() => {
        progress?.(1, 3)
        finish?.('Hello\n')
      })
      await waitFor(() => {
        expect(status()).toHaveTextContent('Export cancelled. Nothing was saved.')
      })
      expect(deps.download).not.toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: 'Cancel export', hidden: true })).toBeNull()
      expect(screen.getByRole('button', { name: 'Export text', hidden: true })).toBeEnabled()
    })

    it('says so, and saves nothing, when there are no words', async () => {
      const { user, deps, upload } = setup(textDeps(''))
      await upload('a.jpg')
      await screen.findByRole('list', { name: '1 page' })
      await user.click(await findExportMenu())
      await user.click(screen.getByRole('radio', { name: 'TXT', hidden: true }))
      await user.click(screen.getByRole('button', { name: 'Export text', hidden: true }))
      expect(await screen.findByText(/No text was found on this page/)).toBeInTheDocument()
      expect(deps.download).not.toHaveBeenCalled()
    })

    it('on a phone, offers the share sheet for the text file', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(pointer: coarse)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }))
      try {
        const text = textDeps('Hi\n')
        const { user, deps, upload } = setup(text)
        await upload('a.jpg')
        await screen.findByRole('list', { name: '1 page' })
        await user.click(await findExportMenu())
        await user.type(screen.getByLabelText('Title & filename'), 'Memo')
        await user.click(screen.getByRole('radio', { name: 'TXT', hidden: true }))
        await user.click(screen.getByRole('button', { name: 'Export text', hidden: true }))
        const dialog = await screen.findByRole('dialog', { name: 'Text file ready' })
        expect(dialog).toHaveAccessibleDescription(/save to Files/)
        await user.click(within(dialog).getByRole('button', { name: 'Share…' }))
        expect(text.share.mock.calls[0]?.[0].map((f) => f.name)).toEqual(['Memo.txt'])
        expect(deps.download).not.toHaveBeenCalled()
      } finally {
        vi.unstubAllGlobals()
      }
    })
  })

  describe('focus and announcements', () => {
    it('moves focus to the next page (else the previous) after removing one', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg', 'c.jpg')
      await user.click(await screen.findByRole('button', { name: 'Remove page 2' }))
      expect(screen.getByRole('button', { name: 'Page 2: c.jpg' })).toHaveFocus()
      await user.click(screen.getByRole('button', { name: 'Remove page 2' }))
      expect(screen.getByRole('button', { name: 'Page 1: a.jpg' })).toHaveFocus()
      // The last page: focus goes to the import button that replaces the grid.
      await user.click(screen.getByRole('button', { name: 'Remove page 1' }))
      expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
    })

    it('selects and focuses the next page when the inspector removes the selected one', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      await user.click(panel.getByRole('button', { name: 'Remove' }))
      const next = screen.getByRole('button', { name: 'Page 1: b.jpg' })
      expect(next).toHaveFocus()
      expect(next).toHaveAttribute('aria-current', 'true')
      expect(panel.getByRole('heading', { level: 2, name: 'b.jpg' })).toBeInTheDocument()
    })

    it('moves focus to the other reorder button at either end', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await user.click(await screen.findByRole('button', { name: 'Page 2: b.jpg' }))
      await user.click(screen.getByRole('button', { name: 'Move page earlier' }))
      expect(screen.getByRole('button', { name: 'Move page earlier' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Move page later' })).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(screen.getByRole('button', { name: 'Move page earlier' })).toHaveFocus()
    })

    it('announces undo and redo, naming what changed, every time', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: removed page 1.')
      await user.click(screen.getByRole('button', { name: /^Redo/ }))
      expect(status()).toHaveTextContent('Redone: removed page 1.')
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      await user.click(screen.getByRole('button', { name: 'Rotate page 1 left' }))
      await user.click(screen.getByRole('button', { name: 'Rotate page 1 left' }))
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()?.textContent).toBe('Undone: edited page 1.')
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      // Same words again: the text still changes, so it's spoken again.
      expect(status()?.textContent).toBe('Undone: edited page 1.\u00a0')
    })

    it('puts focus on the import button when undo empties the document', async () => {
      const { user, upload } = setup()
      await upload('a.jpg')
      await user.click(await screen.findByRole('button', { name: 'Rotate page 1 left' }))
      const undoButton = screen.getByRole('button', { name: /^Undo \(/ })
      await user.click(undoButton)
      await user.click(undoButton) // undoes the import too
      // The grid is gone; focus lands on the import button rather than the page.
      expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
    })

    it('focuses the page in its place when undo removes the focused page', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await user.click(await screen.findByRole('button', { name: 'Page 2: b.jpg' }))
      await user.click(screen.getByRole('button', { name: 'Duplicate' }))
      screen.getByRole('button', { name: 'Page 3: b.jpg' }).focus()
      await user.keyboard('{Control>}z{/Control}')
      expect(pageLabels()).toHaveLength(2)
      expect(screen.getByRole('button', { name: 'Page 2: b.jpg' })).toHaveFocus()
      expect(screen.getByRole('button', { name: 'Page 2: b.jpg' })).toHaveAttribute(
        'aria-current',
        'true',
      )
    })

    it('ignores undo shortcuts while the crop dialog is open', async () => {
      const { user, upload } = setup()
      await upload('photo.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
      const dialog = await screen.findByRole('dialog', { name: 'Crop to the page' })
      within(dialog).getByRole('button', { name: 'Top-left corner' }).focus()
      await user.keyboard('{Control>}z{/Control}')
      expect(pageLabels()).toEqual(['Page 1: photo.jpg'])
      expect(dialog).toBeInTheDocument()
    })

    it('shows progress on the export menu button, which keeps focus, while busy', async () => {
      let finish: (value: Awaited<ReturnType<AppDeps['exportPdf']>>) => void = () => undefined
      const exportPdf = vi.fn<AppDeps['exportPdf']>(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg', 'b.jpg')
      const menu = exportMenu()
      expect(menu).toHaveAccessibleName('Export · 2 pages, options')
      menu.focus()
      await user.click(exportButton())
      menu.focus()
      expect(menu).toHaveAccessibleName(/^Building \d\/2…/)
      // Still a working button, so focus on it isn't dropped.
      expect(menu).toBeEnabled()
      expect(menu).toHaveFocus()
      // While it runs, Export can't start another (but stays reachable).
      expect(exportButton()).toHaveAttribute('aria-disabled', 'true')
      await user.click(exportButton())
      expect(exportPdf).toHaveBeenCalledTimes(1)
      await act(async () => {
        finish({ blob: new Blob(['%PDF']), compression: null, fits: true })
        await Promise.resolve()
      })
      await waitFor(() => {
        expect(menu).toHaveAccessibleName('Export · 2 pages, options')
      })
    })

    it('keeps auto-straighten focusable and inactive while it runs', async () => {
      let finish: (value: { angle: number; confidence: number } | null) => void = () => undefined
      const { user, upload } = setup({
        estimateSkew: () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      })
      await upload('a.jpg', 'b.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      const auto = panel.getByRole('button', { name: 'Auto-straighten' })
      await user.click(auto)
      expect(auto).toHaveFocus()
      expect(auto).toHaveAttribute('aria-disabled', 'true')
      expect(panel.getByRole('button', { name: 'All pages' })).toHaveAttribute(
        'aria-disabled',
        'true',
      )
      await act(async () => {
        finish({ angle: 1, confidence: 2 })
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
      expect(auto).not.toHaveAttribute('aria-disabled')
      expect(auto).toHaveFocus()
    })

    it('holds the crop editor while auto-crop runs, so its result cannot overwrite a new crop', async () => {
      let finish: (value: null) => void = () => undefined
      const { user, upload } = setup({
        findPaper: () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      })
      await upload('a.jpg', 'b.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      await user.click(panel.getByRole('button', { name: 'Auto-crop all pages' }))
      const crop = panel.getByRole('button', { name: 'Crop to the page…' })
      expect(crop).toHaveAttribute('aria-disabled', 'true')
      await user.click(crop)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await act(async () => {
        finish(null)
        await new Promise((resolve) => setTimeout(resolve, 10))
        finish(null)
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
      expect(crop).not.toHaveAttribute('aria-disabled')
    })

    it('says "no clear lines" once, as a notice, not again in the status', async () => {
      const { user, upload } = setup()
      await upload('blank.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      await user.click(panel.getByRole('button', { name: 'Auto-straighten' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('No clear lines found')
      expect(status()?.textContent).toBe('')
    })
  })

  describe('support note after an export', () => {
    const note = () => screen.queryByRole('region', { name: 'Thanks for using Collated' })

    it('asks once, quietly, with links to Ko-fi and GitHub Sponsors', async () => {
      const { user, store, upload } = setup({ now: () => 5_000 })
      await upload('a.jpg')
      await user.click(await findExportMenu())
      await user.click(exportButton())
      const region = await screen.findByRole('region', { name: 'Thanks for using Collated' })
      // Not an alert, and it leaves focus where it was.
      expect(within(region).queryByRole('alert')).not.toBeInTheDocument()
      expect(region).not.toContainElement(document.activeElement as HTMLElement)
      expect(within(region).getByRole('link', { name: /Ko-fi/ })).toHaveAttribute(
        'href',
        'https://ko-fi.com/mtblck',
      )
      const sponsors = within(region).getByRole('link', { name: /GitHub Sponsors/ })
      expect(sponsors).toHaveAttribute('href', 'https://github.com/sponsors/mtblck')
      expect(sponsors).toHaveAttribute('rel', 'noopener noreferrer')
      expect(store.get('collated:support-prompt')).toBe('5000')
      await user.click(within(region).getByRole('button', { name: 'Close' }))
      expect(note()).not.toBeInTheDocument()
      // Not again this visit.
      await user.click(exportButton())
      await waitFor(() => {
        expect(status()).toHaveTextContent('Saved')
      })
      expect(note()).not.toBeInTheDocument()
    })

    it('waits a month after it was last shown, and never after Don’t ask again', async () => {
      const { user, store, upload } = setup({ now: () => 10_000 })
      store.set('collated:support-prompt', '9000')
      await upload('a.jpg')
      await user.click(await findExportMenu())
      await user.click(exportButton())
      await waitFor(() => {
        expect(status()).toHaveTextContent('Saved')
      })
      expect(note()).not.toBeInTheDocument()
      cleanup()

      const later = setup({ now: () => 9_000 + 31 * 24 * 60 * 60 * 1000 })
      later.store.set('collated:support-prompt', '9000')
      await later.upload('a.jpg')
      await later.user.click(await findExportMenu())
      await later.user.click(exportButton())
      const region = await screen.findByRole('region', { name: 'Thanks for using Collated' })
      await later.user.click(within(region).getByRole('button', { name: 'Don’t ask again' }))
      expect(note()).not.toBeInTheDocument()
      expect(later.store.get('collated:support-prompt')).toBe('off')
    })

    it('stays away when the export comes with a problem', async () => {
      const { user, upload } = setup({
        exportPdf: () =>
          Promise.resolve({
            blob: new Blob([new Uint8Array(3 * 1024 * 1024)]),
            compression: { dpi: 96, quality: 0.6 },
            fits: false,
          }),
      })
      await upload('a.jpg')
      await user.click(await findExportMenu())
      await user.type(screen.getByLabelText(/^Keep the file under/), '1{Enter}')
      await user.click(exportButton())
      await screen.findByRole('alert')
      expect(note()).not.toBeInTheDocument()
    })

    it('isn’t used up while an earlier notice is still showing', async () => {
      const { user, store, upload } = setup()
      await upload('a.jpg', 'notes.txt')
      await screen.findByRole('alert')
      await user.click(await findExportMenu())
      await user.click(exportButton())
      await waitFor(() => {
        expect(status()).toHaveTextContent('Saved')
      })
      expect(note()).not.toBeInTheDocument()
      expect(store.get('collated:support-prompt')).toBeUndefined()
      // No Saved word over the earlier message: it stays the one shown.
      await user.click(screen.getByRole('button', { name: 'Dismiss' }))
      expect(note()).not.toBeInTheDocument()
    })

    it('goes for good once a support link is followed, and Escape closes it', async () => {
      const { user, store, upload } = setup()
      await upload('a.jpg')
      await user.click(await findExportMenu())
      await user.click(exportButton())
      let region = await screen.findByRole('region', { name: 'Thanks for using Collated' })
      fireEvent.click(within(region).getByRole('link', { name: /Ko-fi/ }))
      expect(note()).not.toBeInTheDocument()
      expect(store.get('collated:support-prompt')).toBe('off')
      cleanup()

      const again = setup()
      await again.upload('a.jpg')
      await again.user.click(await findExportMenu())
      await again.user.click(exportButton())
      region = await screen.findByRole('region', { name: 'Thanks for using Collated' })
      screen.getByRole('button', { name: /^Export · / }).focus()
      await again.user.keyboard('{Escape}')
      expect(note()).not.toBeInTheDocument()
    })
  })

  describe('notices', () => {
    it('shows the latest with a count of the rest, and Escape dismisses it', async () => {
      const { user, upload } = setup()
      await upload('one.txt', 'two.txt', 'three.txt')
      expect(await screen.findByRole('alert')).toHaveTextContent('three.txt')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect(screen.getByText('and 2 earlier messages')).toBeInTheDocument()
      screen.getByRole('button', { name: 'Choose files' }).focus()
      await user.keyboard('{Escape}')
      expect(screen.getByRole('alert')).toHaveTextContent('two.txt')
      expect(screen.getByText('and 1 earlier message')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Dismiss all' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      // Focus goes somewhere sensible, not to the page.
      expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
    })

    it('leaves notices alone when Escape is pressed in a field', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'notes.txt')
      await user.click(await findExportMenu())
      await user.click(screen.getByLabelText('Title & filename'))
      await user.keyboard('{Escape}')
      expect(screen.getByRole('alert')).toHaveTextContent('notes.txt')
    })
  })

  describe('fields', () => {
    it('keeps the default dpi valid and steps it with the arrow keys', async () => {
      const { user, upload } = setup()
      await upload('a.jpg')
      await user.click(await findPageSetup())
      await user.selectOptions(screen.getByLabelText('Page size'), 'image')
      const dpi = screen.getByLabelText('Image dpi')
      expect(dpi).toHaveValue(300)
      expect(dpi).toBeValid()
      expect(dpi).toHaveAttribute('step', 'any')
      await user.click(dpi)
      await user.keyboard('{ArrowUp}')
      expect(dpi).toHaveValue(310)
      await user.keyboard('{ArrowDown}{ArrowDown}')
      expect(dpi).toHaveValue(290)
    })

    it('steps an off-grid value onto the grid, like the browser', async () => {
      const { user, upload } = setup()
      await upload('tall.jpg')
      await user.click(await findPageSetup())
      await user.click(screen.getByRole('radio', { name: 'mm' }))
      const margin = screen.getByLabelText(/^Margin/)
      expect(margin).toHaveAccessibleName('Margin in millimetres')
      await user.clear(margin)
      await user.type(margin, '12.7{Enter}')
      expect(margin).toBeValid()
      await user.keyboard('{ArrowUp}')
      expect(margin).toHaveValue(13)
      await user.click(screen.getByRole('radio', { name: 'in' }))
      expect(screen.getByLabelText(/^Margin/)).toHaveAccessibleName('Margin in inches')
    })
  })

  describe('password', () => {
    it('has a show toggle that keeps focus and switches the field type', async () => {
      const { user, upload } = setup()
      await upload('a.jpg')
      await user.click(await findExportMenu())
      const field = screen.getByLabelText('Password to open')
      expect(field).toHaveAttribute('type', 'password')
      expect(field).toHaveAttribute('autocomplete', 'off')
      expect(field).toHaveAttribute('data-1p-ignore')
      expect(field).toHaveAttribute('data-lpignore', 'true')
      const show = screen.getByRole('button', { name: 'Show password' })
      expect(show).toHaveAttribute('aria-pressed', 'false')
      await user.click(show)
      expect(show).toHaveAttribute('aria-pressed', 'true')
      expect(show).toHaveFocus()
      expect(field).toHaveAttribute('type', 'text')
    })

    it('normalises the password before export', async () => {
      const exportPdf = vi.fn<AppDeps['exportPdf']>(() =>
        Promise.resolve({ blob: new Blob(['%PDF']), compression: null, fits: true }),
      )
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg')
      // "e" + combining acute, and a full-width A: NFKC makes them "é" and "A".
      fireEvent.change(await screen.findByLabelText('Password to open'), {
        target: { value: 'caféＡ' },
      })
      await user.click(exportButton())
      await waitFor(() => {
        expect(exportPdf).toHaveBeenCalled()
      })
      expect(exportPdf.mock.calls[0]?.[2]).toEqual({
        password: 'caféA',
        signal: expect.any(AbortSignal) as unknown,
      })
    })

    it('refuses a password longer than a PDF can hold, saying why', async () => {
      const exportPdf = vi.fn<AppDeps['exportPdf']>()
      const { user, upload } = setup({ exportPdf })
      await upload('a.jpg')
      await user.click(await findExportMenu())
      const field = screen.getByLabelText('Password to open')
      // 64 two-byte letters: 128 bytes, one over.
      fireEvent.change(field, { target: { value: 'é'.repeat(64) } })
      expect(field).toHaveAttribute('aria-invalid', 'true')
      expect(field).toHaveAccessibleDescription(/Too long: a PDF password can use at most 127/)
      // Export says why it waits, and takes you to the field.
      expect(exportButton()).toHaveAccessibleDescription(/Too long/)
      await user.click(exportButton())
      expect(exportPdf).not.toHaveBeenCalled()
      expect(field).toHaveFocus()
      fireEvent.change(field, { target: { value: 'é'.repeat(63) } })
      expect(field).not.toHaveAttribute('aria-invalid')
    })

    it('tells the truth about what the password and OCR do', async () => {
      const { upload } = setup()
      await upload('a.jpg')
      expect(await screen.findByLabelText('Password to open')).toHaveAccessibleDescription(
        /name \(from the title\) and its number of pages aren’t hidden/,
      )
      expect(
        screen.getByRole('checkbox', { name: 'Make text searchable (OCR)', hidden: true }),
      ).toHaveAccessibleDescription(/added to the PDF invisibly, so anyone with the file/)
    })
  })

  it('places a picked crop corner where the image is tapped', async () => {
    const { user, upload } = setup()
    await upload('photo.jpg')
    const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
    await user.click(panel.getByRole('button', { name: 'Crop to the page…' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Crop to the page' }))
    const corner = dialog.getByRole('button', { name: 'Bottom-right corner' })
    // Pick it (Enter clicks, as a tap does).
    corner.focus()
    await user.keyboard('{Enter}')
    expect(corner).toHaveAttribute('aria-pressed', 'true')
    expect(dialog.getByText(/Bottom-right corner picked/)).toBeInTheDocument()
    const image = dialog.getByRole('img', { name: /The whole of/ })
    const stage = image.parentElement
    if (!stage) throw new Error('stage')
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 50, width: 300, height: 200 }),
    )
    fireEvent.pointerDown(image, { clientX: 340, clientY: 210 })
    fireEvent.pointerUp(image, { clientX: 341, clientY: 210 })
    expect(corner).toHaveAccessibleDescription('80.3% across, 80% down')
    expect(corner).toHaveAttribute('aria-pressed', 'false')
    expect(
      dialog.getByText('Bottom-right corner moved to 80.3% across, 80% down.'),
    ).toBeInTheDocument()
  })

  it('loads the export code once there are pages, not before (#42)', async () => {
    const prepareExport = vi.fn()
    const { upload } = setup({ prepareExport })
    expect(prepareExport).not.toHaveBeenCalled()
    await upload('a.jpg')
    await screen.findByRole('button', { name: 'Page 1: a.jpg' })
    expect(prepareExport).toHaveBeenCalledTimes(1)
    await upload('b.jpg')
    await screen.findByRole('button', { name: 'Page 2: b.jpg' })
    expect(prepareExport).toHaveBeenCalledTimes(1)
  })

  it('says to reload when code from an older build can’t load', async () => {
    const { upload } = setup({
      importFile: () =>
        Promise.reject(new TypeError('Failed to fetch dynamically imported module: /x.js')),
    })
    await upload('a.jpg')
    expect(await screen.findByRole('alert')).toHaveTextContent(/updated since this page was opened/)
  })

  describe('header and toolbar', () => {
    it('links to all tools, the docs and the source, not to the portfolio', () => {
      setup()
      const nav = screen.getByRole('navigation', { name: 'About Collated' })
      const hrefs = within(nav)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'))
      expect(hrefs).toEqual(['/tools/', '/docs/', 'https://github.com/mtblck/collated'])
      for (const link of within(nav)
        .getAllByRole('link')
        .filter((a) => a.getAttribute('href')?.startsWith('https:'))) {
        expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      }
      expect(document.querySelector('a[href*="mattblack.space"]')).toBeNull()
      expect(screen.queryByText(/one pdf$/i, { selector: 'header *' })).toBeNull()
    })

    it('asks for support with one floating tipjar button on the landing view only', async () => {
      const { upload } = setup()
      // jsdom drops the space before tipjar's screen-reader words; verify checks the real name.
      const tip = screen.getByRole('link', { name: /Collated on Ko-fi \(opens in a new tab\)$/ })
      expect(tip).toHaveTextContent('Support Collated on Ko-fi (opens in a new tab)')
      expect(tip).toHaveClass('tipjar')
      expect(tip).toHaveAttribute('href', 'https://ko-fi.com/mtblck')
      expect(tip).toHaveAttribute('target', '_blank')
      expect(tip).toHaveAttribute('rel', 'noopener')
      // No inline style, so the CSP needs nothing new.
      expect(tip).not.toHaveAttribute('style')
      expect(document.querySelectorAll('.tipjar')).toHaveLength(1)
      await upload('a.jpg')
      expect(document.querySelector('.tipjar')).toBeNull()
    })

    it('is one toolbar with one Tab stop; arrow keys, Home and End move along it', async () => {
      const { user, upload } = setup()
      await upload('a.jpg')
      const bar = await screen.findByRole('toolbar', { name: 'Document' })
      const tabbable = within(bar)
        .getAllByRole('button')
        .filter((b) => b.tabIndex === 0)
      expect(tabbable).toHaveLength(1)
      expect(tabbable[0]).toHaveAccessibleName(/^Page setup/)
      tabbable[0]?.focus()
      await user.keyboard('{ArrowRight}')
      expect(document.activeElement).toHaveAccessibleName(/^Undo/)
      await user.keyboard('{End}')
      expect(document.activeElement).toHaveAccessibleName('More')
      await user.keyboard('{ArrowRight}')
      expect(document.activeElement).toHaveAccessibleName(/^Page setup/)
      await user.keyboard('{ArrowLeft}{Home}')
      expect(document.activeElement).toHaveAccessibleName(/^Page setup/)
      // The last one used stays the Tab stop.
      await user.keyboard('{End}')
      expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute('tabindex', '0')
      expect(screen.getByRole('button', { name: /^Page setup/ })).toHaveAttribute('tabindex', '-1')
    })

    it('Alt+T jumps to the toolbar', async () => {
      const { user, upload } = setup()
      await upload('a.jpg')
      await screen.findByRole('toolbar', { name: 'Document' })
      await user.click(screen.getByRole('button', { name: 'Page 1: a.jpg' }))
      await user.keyboard('{Alt>}t{/Alt}')
      expect(document.activeElement).toHaveAccessibleName(/^Page setup/)
    })

    it('shows the page setup at a glance on its button', async () => {
      const { user, upload } = setup()
      await upload('a.jpg')
      const button = await screen.findByRole('button', { name: /^Page setup/ })
      expect(button).toHaveTextContent(/US Letter · Auto · 0 in margin|A4 · Auto · 0 mm margin/)
      await user.selectOptions(screen.getByLabelText('Page size'), 'a5')
      expect(button).toHaveTextContent(/^Page setup:?A5 · /)
    })

    it('interleaves a two-sided scan from the More menu, as one undo step (#67)', async () => {
      const { user, upload } = setup()
      await upload('fronts.pdf', 'backs.pdf')
      await screen.findByRole('list', { name: '6 pages' })
      await user.click(screen.getByRole('button', { name: 'More' }))
      await user.click(
        screen.getByRole('button', { name: 'Interleave fronts and backs…', hidden: true }),
      )
      const dialog = screen.getByRole('dialog', { name: 'Interleave fronts and backs' })
      expect(dialog).toHaveTextContent('Fronts: fronts.pdf (3 pages). Backs: backs.pdf (3 pages).')
      expect(within(dialog).getByLabelText(/Backs are in reverse order/)).toBeChecked()
      await user.click(within(dialog).getByRole('button', { name: 'Interleave' }))
      expect(pageLabels()).toEqual([
        'Page 1: fronts.pdf · p1',
        'Page 2: backs.pdf · p3',
        'Page 3: fronts.pdf · p2',
        'Page 4: backs.pdf · p2',
        'Page 5: fronts.pdf · p3',
        'Page 6: backs.pdf · p1',
      ])
      expect(status()).toHaveTextContent('Interleaved 6 pages.')
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(pageLabels()[1]).toBe('Page 2: fronts.pdf · p2')
      expect(status()).toHaveTextContent(/^Undone: moved \d+ pages\./)
    })

    it('says where the extra pages went when the piles differ', async () => {
      const { user, upload } = setup()
      await upload('fronts.pdf')
      await upload('b1.jpg', 'b2.jpg')
      await screen.findByRole('list', { name: '5 pages' })
      await user.click(screen.getByRole('button', { name: 'More' }))
      await user.click(
        screen.getByRole('button', { name: 'Interleave fronts and backs…', hidden: true }),
      )
      const dialog = screen.getByRole('dialog', { name: 'Interleave fronts and backs' })
      expect(dialog).toHaveTextContent('Backs: b1.jpg and others (2 pages).')
      await user.click(within(dialog).getByLabelText(/Backs are in reverse order/))
      await user.click(within(dialog).getByRole('button', { name: 'Interleave' }))
      expect(pageLabels()).toEqual([
        'Page 1: fronts.pdf · p1',
        'Page 2: b1.jpg',
        'Page 3: fronts.pdf · p2',
        'Page 4: b2.jpg',
        'Page 5: fronts.pdf · p3',
      ])
      expect(screen.getByRole('alert')).toHaveTextContent(
        'There were 3 fronts and 2 backs: the extra front is at the end.',
      )
    })

    it('reverses and sorts the pages from the More menu', async () => {
      const { user, upload } = setup()
      await upload('scan 10.jpg', 'scan 2.jpg', 'scan 1.jpg')
      await screen.findByRole('list', { name: '3 pages' })
      await user.click(screen.getByRole('button', { name: 'Sort by file name', hidden: true }))
      expect(pageLabels()).toEqual([
        'Page 1: scan 1.jpg',
        'Page 2: scan 2.jpg',
        'Page 3: scan 10.jpg',
      ])
      await user.click(screen.getByRole('button', { name: 'Reverse page order', hidden: true }))
      expect(pageLabels()).toEqual([
        'Page 1: scan 10.jpg',
        'Page 2: scan 2.jpg',
        'Page 3: scan 1.jpg',
      ])
      expect(status()).toHaveTextContent('Reversed the page order.')
    })

    it('inserts a blank page after the selected page, or at the end (#80)', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await screen.findByRole('list', { name: '2 pages' })
      const insert = () => screen.getByRole('button', { name: 'Insert blank page', hidden: true })
      // The first page is selected after an import: after it.
      expect(screen.getByText('After page 1, sized by page setup.')).toBeInTheDocument()
      await user.click(insert())
      expect(pageLabels()).toEqual(['Page 1: a.jpg', 'Page 2: Blank page', 'Page 3: b.jpg'])
      expect(status()).toHaveTextContent('Inserted a blank page at position 2.')
      // The new page is selected, with its own inspector.
      const panel = within(screen.getByRole('complementary', { name: 'Selected page' }))
      expect(panel.getByRole('heading', { name: 'Blank page' })).toBeInTheDocument()
      await user.click(panel.getByRole('radio', { name: 'Landscape' }))
      expect(panel.getByRole('radio', { name: 'Landscape' })).toBeChecked()

      await user.click(screen.getByRole('button', { name: /^Page 3:/ }))
      await user.click(insert())
      expect(pageLabels()).toEqual([
        'Page 1: a.jpg',
        'Page 2: Blank page',
        'Page 3: b.jpg',
        'Page 4: Blank page',
      ])
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(status()).toHaveTextContent('Undone: added blank page 4.')
      expect(pageLabels()).toHaveLength(3)
    })

    it('rotates every page from the More menu', async () => {
      const { user, upload } = setup()
      await upload('a.jpg', 'b.jpg')
      await user.click(
        await screen.findByRole('button', { name: 'Rotate all pages right', hidden: true }),
      )
      // Undo is available only once something changed.
      expect(screen.getByRole('button', { name: /^Undo \(/ })).not.toHaveAttribute('aria-disabled')
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      expect(document.getElementById('status')).toHaveTextContent(/Undone: .*2 pages/)
      const trigger = screen.getByRole('button', { name: 'More' })
      const more = document.getElementById(trigger.getAttribute('popovertarget') ?? '')
      if (!more) throw new Error('no More panel')
      expect(
        within(more).getByRole('link', { name: /Support Collated/, hidden: true }),
      ).toHaveAttribute('href', 'https://ko-fi.com/mtblck')
    })

    it('leaves a page turned by hand while auto-rotate was reading it', async () => {
      let finish: () => void = () => undefined
      const detectOrientation = vi.fn<AppDeps['detectOrientation']>(
        () =>
          new Promise((resolve) => {
            finish = () => {
              resolve({ degrees: 180, confidence: 20 })
            }
          }),
      )
      const { user, upload, deps } = setup({ detectOrientation })
      await upload('a.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      await user.click(screen.getByRole('button', { name: 'Auto-rotate pages', hidden: true }))
      await user.click(panel.getByRole('button', { name: 'Right' }))
      await act(async () => {
        finish()
        await Promise.resolve()
      })
      await waitFor(() => {
        expect(status()).toHaveTextContent(
          '1 page you turned while it was reading was kept as you left it.',
        )
      })
      await user.click(exportButton())
      const { exportPdf } = deps
      if (!exportPdf) throw new Error('no exportPdf')
      expect(vi.mocked(exportPdf).mock.lastCall?.[0].pages[0]?.turns).toBe(1)
    })

    it('auto-rotates pages by their text, as one undo step, naming the pages turned (#70)', async () => {
      // "upside" pages need a half turn, "left" ones a quarter turn right;
      // "photo" has no text to go by.
      const detectOrientation = vi.fn<AppDeps['detectOrientation']>((a) =>
        Promise.resolve(
          a.name.startsWith('upside')
            ? { degrees: 180, confidence: 20 }
            : a.name.startsWith('left')
              ? { degrees: 90, confidence: 9 }
              : a.name.startsWith('photo')
                ? null
                : { degrees: 0, confidence: 25 },
        ),
      )
      const { user, upload, deps } = setup({ detectOrientation })
      await upload('a.jpg', 'upside.jpg', 'photo.jpg', 'left.jpg')
      const panel = within(await screen.findByRole('complementary', { name: 'Selected page' }))
      // Page 4 was already turned by hand: the detected turn adds to it.
      await user.click(screen.getByRole('button', { name: 'Page 4: left.jpg' }))
      await user.click(panel.getByRole('button', { name: 'Right' }))
      const item = screen.getByRole('button', { name: 'Auto-rotate pages', hidden: true })
      expect(item).toHaveAccessibleDescription(/Downloads about 6 MB the first time/)
      await user.click(item)
      await waitFor(() => {
        expect(status()).toHaveTextContent(
          'Turned pages 2 and 4 the right way up. 1 page had too little text to tell and was left as it is.',
        )
      })
      // Each page is read as it's shown, turns included.
      expect(detectOrientation).toHaveBeenCalledTimes(4)
      expect(detectOrientation.mock.calls[3]?.[1]).toMatchObject({ turns: 1 })

      await user.click(exportButton())
      const { exportPdf } = deps
      if (!exportPdf) throw new Error('no exportPdf')
      const turns = () => vi.mocked(exportPdf).mock.lastCall?.[0].pages.map((p) => p.turns)
      expect(turns()).toEqual([0, 2, 0, 2])
      // One undo takes the auto-rotate back, leaving the hand turn.
      await user.click(screen.getByRole('button', { name: /^Undo \(/ }))
      await user.click(exportButton())
      expect(turns()).toEqual([0, 0, 0, 1])
    })
  })
})
