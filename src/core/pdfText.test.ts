import { describe, expect, it } from 'vitest'
import { textFilename } from './filename'
import { documentText, pageText } from './pdfText'

describe('PDF to text (#214)', () => {
  it('joins items, breaking lines where pdf.js marks them', () => {
    expect(
      pageText([
        { str: 'Dear', hasEOL: false },
        { str: ' ', hasEOL: false },
        { str: 'Sam,', hasEOL: true },
        { type: 'beginMarkedContent' },
        { str: 'Thanks.', hasEOL: true },
      ]),
    ).toBe('Dear Sam,\nThanks.')
  })

  it('drops trailing spaces and runs of blank lines', () => {
    expect(
      pageText([
        { str: 'One  ', hasEOL: true },
        { str: '', hasEOL: true },
        { str: '', hasEOL: true },
        { str: '', hasEOL: true },
        { str: 'Two\r\nThree', hasEOL: true },
      ]),
    ).toBe('One\n\nTwo\nThree')
  })

  it('keeps right-to-left and Chinese text as pdf.js gives it', () => {
    expect(
      pageText([
        { str: 'שלום עולם', hasEOL: true },
        { str: '你好世界', hasEOL: false },
      ]),
    ).toBe('שלום עולם\n你好世界')
  })

  it('puts a blank line between pages and leaves out pages with no words', () => {
    expect(documentText(['Page one', '', 'Page three'])).toBe('Page one\n\nPage three\n')
    expect(documentText(['', ''])).toBe('')
  })

  it('names the file after the title', () => {
    expect(textFilename('Lease 2026')).toBe('Lease-2026.txt')
    expect(textFilename('', new Date(2026, 11, 10))).toBe('scans-2026-12-10.txt')
  })
})
