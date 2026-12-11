import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiffWord } from '../core/pdfDiff'
import type { HiddenFile } from '../hooks/useHiddenData'
import { changePlace, compareSummary } from './compareCopy'
import { PdfCompare } from './PdfCompare'

const BOX = { x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.12 }
const words = (text: string): DiffWord[] => {
  let page = 0
  const out: DiffWord[] = []
  for (const w of text.split(' ').filter(Boolean)) {
    if (w === '|') page += 1
    else out.push({ text: w, page, box: BOX })
  }
  return out
}
const file = (bytesId: string, name: string): HiddenFile => ({
  bytesId,
  name,
  format: 'pdf',
  converted: false,
  unlocked: false,
})
const TEXT: Record<string, string> = {
  a: 'rent is twelve hundred | pets allowed',
  b: 'rent is fifteen hundred | pets not allowed',
  scan: '',
}

const setup = (files: HiddenFile[], text = TEXT) => {
  const readWords = vi.fn((id: string) =>
    Promise.resolve({ pages: 2, words: words(text[id] ?? '') }),
  )
  const drawPage = vi.fn(() =>
    Promise.resolve({ blob: new Blob(['png']), width: 600, height: 800 }),
  )
  const onAddFiles = vi.fn()
  const onClose = vi.fn()
  const view = render(
    <PdfCompare
      open
      onClose={onClose}
      files={files}
      readWords={readWords}
      drawPage={drawPage}
      onAddFiles={onAddFiles}
    />,
  )
  return { readWords, drawPage, onAddFiles, view, user: userEvent.setup() }
}
const summary = () => document.querySelector('[data-compare-summary]')?.textContent ?? ''
const listed = () =>
  [...document.querySelectorAll('[data-compare-change]')].map((b) =>
    b.textContent.replace(/\s+/g, ' ').trim(),
  )

// jsdom has no object URLs: the drawn pages get a stand-in.
beforeEach(() => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:page')
      static override revokeObjectURL = vi.fn()
    },
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Compare two PDFs (#217)', () => {
  it('compares the first two PDFs and lists each change by page', async () => {
    const { drawPage } = setup([file('a', 'lease v1.pdf'), file('b', 'lease v2.pdf')])
    await waitFor(() => {
      expect(summary()).toBe('2 changes on 2 pages of the newer version.')
    })
    expect(listed()).toEqual(['Page 1 Was: twelve Now: fifteen', 'Page 2 Put in: not'])
    // The first change's pages are drawn, and it's marked on both.
    await waitFor(() => {
      expect(document.querySelectorAll('[data-compare-figure] img')).toHaveLength(2)
    })
    expect(drawPage.mock.calls).toEqual([
      ['a', 0],
      ['b', 0],
    ])
    expect(document.querySelectorAll('[data-compare-mark="chosen"]')).toHaveLength(2)
    expect(
      screen.getByRole('img', {
        name: 'Older, page 1, the part round the change, with what changed marked',
      }),
    ).toBeVisible()
    // Whole pages shows all of each.
    await userEvent.setup().click(screen.getByRole('button', { name: 'Whole pages' }))
    expect(screen.getByRole('button', { name: 'Whole pages' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByRole('img', { name: 'Older, page 1, with what changed marked' }),
    ).toBeVisible()
  })

  it('shows a chosen change’s pages, and Swap turns the comparison round', async () => {
    const { user, drawPage } = setup([file('a', 'v1.pdf'), file('b', 'v2.pdf')])
    await waitFor(() => {
      expect(listed()).toHaveLength(2)
    })
    await user.click(screen.getByRole('button', { name: /Put in: not/ }))
    expect(screen.getByRole('button', { name: /Put in: not/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await waitFor(() => {
      expect(drawPage).toHaveBeenCalledWith('b', 1)
    })
    expect(screen.getByText('Newer, page 2')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Swap' }))
    await waitFor(() => {
      expect(listed()).toEqual(['Page 1 Was: fifteen Now: twelve', 'Page 2 Taken out: not'])
    })
    expect(screen.getByLabelText('Older version')).toHaveValue('b')
  })

  it('says what’s missing: a second file, two different ones, or any words', async () => {
    const one = setup([file('a', 'v1.pdf')])
    expect(summary()).toBe('Add the other version as a PDF to compare it with this one.')
    await one.user.click(screen.getByRole('button', { name: 'Add files…' }))
    expect(one.onAddFiles).toHaveBeenCalled()
    one.view.unmount()

    const blank = setup([file('a', 'v1.pdf'), file('scan', 'scan.pdf')])
    await waitFor(() => {
      expect(summary()).toMatch(/^scan\.pdf has no text to compare, like a scan\./)
    })
    await blank.user.selectOptions(screen.getByLabelText('Newer version'), 'a')
    expect(summary()).toBe('Choose two different files.')
    blank.view.unmount()

    setup([file('a', 'v1.pdf'), file('b', 'v2.pdf')], { a: 'same words', b: 'same words' })
    await waitFor(() => {
      expect(summary()).toBe('No differences in the words.')
    })
  })

  it('says when a file can’t be read, and reads each file once', async () => {
    const { readWords, view } = setup([file('a', 'v1.pdf'), file('b', 'v2.pdf')])
    await waitFor(() => {
      expect(listed()).toHaveLength(2)
    })
    await act(async () => {
      await userEvent.setup().click(screen.getByRole('button', { name: 'Swap' }))
    })
    expect(readWords).toHaveBeenCalledTimes(2)
    view.unmount()

    const failing = vi.fn(() => Promise.reject(new Error('broken')))
    vi.spyOn(console, 'error').mockImplementation(vi.fn())
    render(
      <PdfCompare
        open
        onClose={vi.fn()}
        files={[file('a', 'v1.pdf'), file('b', 'v2.pdf')]}
        readWords={failing}
        drawPage={vi.fn()}
        onAddFiles={vi.fn()}
      />,
    )
    await waitFor(() => {
      expect(summary()).toMatch(/^The comparison couldn’t finish/)
    })
    expect(within(screen.getByRole('dialog')).queryByRole('list')).toBeNull()
  })

  it('compares again when it was closed before it finished', async () => {
    const held: (() => void)[] = []
    const props = {
      onClose: vi.fn(),
      files: [file('a', 'v1.pdf'), file('b', 'v2.pdf')],
      readWords: vi.fn(
        (id: string) =>
          new Promise<{ pages: number; words: DiffWord[] }>((resolve) => {
            held.push(() => {
              resolve({ pages: 2, words: words(TEXT[id] ?? '') })
            })
          }),
      ),
      drawPage: vi.fn(() => Promise.resolve({ blob: new Blob(['png']), width: 600, height: 800 })),
      onAddFiles: vi.fn(),
    }
    const view = render(<PdfCompare open {...props} />)
    expect(summary()).toBe('Comparing…')
    view.rerender(<PdfCompare open={false} {...props} />)
    view.rerender(<PdfCompare open {...props} />)
    await act(async () => {
      for (const go of held) go()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(summary()).toBe('2 changes on 2 pages of the newer version.')
    })
    // Each file was read once, not again on reopening.
    expect(props.readWords).toHaveBeenCalledTimes(2)
  })

  it('words where each change is and what they come to', () => {
    const change = { removed: [], added: [], olderPage: 1, newerPage: 2 }
    expect(changePlace(change)).toBe('Page 3 (page 2 before)')
    expect(changePlace({ ...change, olderPage: 2 })).toBe('Page 3')
    expect(compareSummary([])).toBe('No differences in the words.')
    expect(compareSummary([change])).toBe('1 change on 1 page of the newer version.')
  })
})
