import { beforeEach, describe, expect, it } from 'vitest'
import { fold, matches, startToolSearch } from './toolSearch'

const one = (selector: string) => {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) throw new Error(`no ${selector}`)
  return el
}

describe('matches', () => {
  it('needs every word, in any order, and ignores case and accents', () => {
    const text = fold('Merge PDF files Combine several PDFs and images')
    expect(matches('', text)).toBe(true)
    expect(matches('combine pdf', text)).toBe(true)
    expect(matches('PDF  Combine', text)).toBe(true)
    expect(matches('combine password', text)).toBe(false)
    expect(fold('Résumé’s')).toBe("resume's")
  })
})

describe('startToolSearch', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div data-tool-search hidden><input id="q" type="search" /><p data-tool-count role="status">3 tools</p></div>
      <section data-tool-group id="a"><ul>
        <li data-tool="Merge PDF files combine"><a href="/merge-pdf/">Merge</a></li>
        <li data-tool="Split a PDF"><a href="/split-pdf/">Split</a></li>
      </ul></section>
      <section data-tool-group id="b"><ul>
        <li data-tool="Password-protect a PDF"><a href="/password-protect-pdf/">Password</a></li>
      </ul></section>
      <p data-tool-none hidden>None</p>
      <textarea id="t"></textarea>`
    startToolSearch()
  })
  const input = () => one('#q') as HTMLInputElement
  const type = (value: string) => {
    input().value = value
    input().dispatchEvent(new Event('input'))
  }
  const hidden = (selector: string) => one(selector).hidden

  it('shows the field and filters tools and groups as you type, saying how many match', () => {
    expect(hidden('[data-tool-search]')).toBe(false)
    type('combine')
    expect(hidden('li[data-tool^="Split"]')).toBe(true)
    expect(hidden('li[data-tool^="Merge"]')).toBe(false)
    expect(hidden('#b')).toBe(true)
    expect(one('[data-tool-count]').textContent).toBe('1 of 3 tools match')
    type('nothing like it')
    expect(hidden('#a')).toBe(true)
    expect(hidden('[data-tool-none]')).toBe(false)
    expect(one('[data-tool-count]').textContent).toBe('No tools match')
  })

  it('clears on Escape and shows everything again', () => {
    type('split')
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input().value).toBe('')
    expect(document.querySelectorAll('[data-tool]:not([hidden])')).toHaveLength(3)
    expect(one('[data-tool-count]').textContent).toBe('3 tools')
  })

  it('focuses the field on /, but not while typing elsewhere', () => {
    const slash = (target: EventTarget) => {
      const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    const area = one('#t')
    area.focus()
    expect(slash(area)).toBe(false)
    expect(document.activeElement).toBe(area)
    expect(slash(document.body)).toBe(true)
    expect(document.activeElement).toBe(input())
  })
})
