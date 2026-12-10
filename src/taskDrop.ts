/**
 * The task pages' drop zone (#185), built alone into /task-drop.js by
 * docs-site.ts (the pages carry no app code). Files chosen with the page's
 * button, or dropped anywhere on it, are put in the inbox the share target
 * uses (under their own prefix) and the app opens on them at
 * `?task=<slug>&drop=<id>`, so the task is readied as from its button.
 * Nothing leaves the device: the Cache API is local storage.
 * Without this script, or without the Cache API, the button is a plain
 * link to the app.
 */
import { DROP_PARAM, INBOX_CACHE, NAME_HEADER, inboxKey } from './sw/routes'

const ACCEPT = 'image/*,.heic,.heif,.tif,.tiff,application/pdf,.pdf'

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

export const startTaskDrop = (doc: Document = document) => {
  const button = doc.querySelector<HTMLAnchorElement>('a[data-task-drop]')
  const zone = doc.querySelector<HTMLElement>('[data-drop-zone]')
  if (!button || !zone || typeof caches === 'undefined' || !('randomUUID' in crypto)) return

  const input = doc.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.accept = ACCEPT
  input.hidden = true
  input.tabIndex = -1
  button.after(input)
  button.setAttribute('role', 'button')

  const open = (files: readonly File[]) => {
    const kept = files.filter((file) => file.size > 0)
    if (kept.length === 0) return
    const id = crypto.randomUUID()
    zone.setAttribute('aria-busy', 'true')
    const to = new URL(button.href)
    void caches
      .open(INBOX_CACHE)
      .then((inbox) =>
        Promise.all(
          kept.map((file, i) =>
            inbox.put(
              inboxKey(id, i, 'drop'),
              new Response(file, {
                headers: {
                  'Content-Type': file.type || 'application/octet-stream',
                  [NAME_HEADER]: encodeURIComponent(file.name),
                },
              }),
            ),
          ),
        ),
      )
      .then(
        () => {
          to.searchParams.set(DROP_PARAM, id)
        },
        () => undefined, // The app still opens, ready for them to choose again.
      )
      .then(() => {
        doc.defaultView?.location.assign(to.href)
      })
  }

  button.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    input.click()
  })
  input.addEventListener('change', () => {
    open([...(input.files ?? [])])
  })

  // Anywhere on the page, as in the app.
  let depth = 0
  const over = (on: boolean) => {
    zone.toggleAttribute('data-over', on)
  }
  doc.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return
    depth += 1
    over(true)
  })
  doc.addEventListener('dragleave', (event) => {
    if (!hasFiles(event)) return
    depth = Math.max(0, depth - 1)
    if (depth === 0) over(false)
  })
  doc.addEventListener('dragover', (event) => {
    if (hasFiles(event)) event.preventDefault()
  })
  doc.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    depth = 0
    over(false)
    open([...(event.dataTransfer?.files ?? [])])
  })
}
