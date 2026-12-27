/**
 * The All tools page's search (#203), built alone into /tool-search.js by
 * docs-site.ts (the page carries no app code). It shows the search field,
 * which the static page keeps hidden, and filters the tools as you type: a
 * tool stays when every word typed is in its name, its line, its page's
 * description or its search words (`Task.keywords`). `/` focuses the field, Escape clears it. Without this script
 * the page is the whole list, grouped by job.
 */

/** Lower case, without accents or curly quotes, so "resume" finds "résumé". */
export const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase()

/** Whether every word of `query` is in `text` (already folded). An empty query matches all. */
export const matches = (query: string, text: string) =>
  fold(query)
    .split(/[\s,]+/)
    .filter(Boolean)
    .every((word) => text.includes(word))

const count = (shown: number, all: number) =>
  shown === all
    ? `${String(all)} tools`
    : shown === 0
      ? 'No tools match'
      : `${String(shown)} of ${String(all)} tools match`

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

export const startToolSearch = (doc: Document = document) => {
  const box = doc.querySelector<HTMLElement>('[data-tool-search]')
  const input = box?.querySelector('input')
  const status = doc.querySelector<HTMLElement>('[data-tool-count]')
  const none = doc.querySelector<HTMLElement>('[data-tool-none]')
  if (!box || !input || !status || !none) return
  const tools = [...doc.querySelectorAll<HTMLElement>('[data-tool]')].map((el) => ({
    el,
    text: fold(el.dataset.tool ?? ''),
  }))
  const groups = [...doc.querySelectorAll<HTMLElement>('[data-tool-group]')]

  const filter = () => {
    let shown = 0
    for (const tool of tools) {
      const on = matches(input.value, tool.text)
      tool.el.hidden = !on
      if (on) shown += 1
    }
    for (const group of groups) group.hidden = !group.querySelector('[data-tool]:not([hidden])')
    none.hidden = shown > 0
    status.textContent = count(shown, tools.length)
  }

  box.hidden = false
  input.addEventListener('input', filter)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault()
      input.value = ''
      filter()
    }
  })
  doc.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
    if (typing(event.target)) return
    event.preventDefault()
    input.focus()
  })
  // A query kept by the browser on Back runs again.
  if (input.value) filter()
}
