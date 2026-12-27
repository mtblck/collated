import { describe, expect, it } from 'vitest'
import { pdfDateOf, pdfNumber, rounded } from './pdfValues'

describe('pdfValues', () => {
  it('rounds numbers for content streams to the places asked', () => {
    expect(pdfNumber(1 / 3, 3)).toBe('0.333')
    expect(pdfNumber(2.5e-7, 6)).toBe('0')
    expect(pdfNumber(-12.345678, 2)).toBe('-12.35')
    expect(rounded(0.1 + 0.2, 3)).toBe(0.3)
  })

  it('writes a PDF date in UTC, to the second', () => {
    expect(pdfDateOf(new Date('2026-12-11T00:15:00.250Z'))).toBe('D:20261211001500Z')
  })
})
