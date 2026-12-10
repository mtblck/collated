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
import { AT_HEADER, DROP_PARAM, INBOX_CACHE, NAME_HEADER, inboxKey } from './sw/routes'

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

  const status = doc.querySelector<HTMLElement>('[data-drop-status]')
  let busy = false
  const setBusy = (on: boolean) => {
    busy = on
    for (const [el, attr] of [
      [zone, 'aria-busy'],
      [button, 'aria-disabled'],
    ] as const) {
      if (on) el.setAttribute(attr, 'true')
      else el.removeAttribute(attr)
    }
  }

  const open = (files: readonly File[]) => {
    // One at a time: a second drop while big files are still being written
    // would leave the first copy behind.
    if (busy) return
    // The files the app keeps (filesFrom): a folder comes as neither.
    const kept = files.filter((file) => file.size > 0 || file.type !== '')
    if (status) status.textContent = ''
    if (kept.length === 0) {
      // The page's own words for it, where it gives them (the Spanish pages, #215).
      if (status)
        status.textContent =
          status.dataset.unreadable ?? 'Those couldn’t be read. Choose files instead of a folder.'
      return
    }
    const id = crypto.randomUUID()
    setBusy(true)
    const to = new URL(button.href)
    const keys = kept.map((_, i) => inboxKey(id, i, 'drop'))
    const at = String(Date.now())
    void caches
      .open(INBOX_CACHE)
      .then((inbox) =>
        Promise.all(
          kept.map((file, i) =>
            inbox.put(
              keys[i] ?? '',
              new Response(file, {
                headers: {
                  'Content-Type': file.type || 'application/octet-stream',
                  [NAME_HEADER]: encodeURIComponent(file.name),
                  [AT_HEADER]: at,
                },
              }),
            ),
          ),
        ).catch(async () => {
          // Nothing half written stays: the app opens, ready for them to choose again.
          await Promise.all(keys.map((key) => inbox.delete(key)))
          throw new Error('not kept')
        }),
      )
      .then(
        () => {
          to.searchParams.set(DROP_PARAM, id)
        },
        () => undefined,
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
    if (!busy) input.click()
  })
  // A link takes Enter; a button takes Space too.
  button.addEventListener('keydown', (event) => {
    if (event.key !== ' ') return
    event.preventDefault()
    if (!busy) input.click()
  })
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])]
    // So the same file can be chosen again after coming Back.
    input.value = ''
    open(files)
  })
  // Back from the app: the page comes from the back-forward cache as it was left.
  doc.defaultView?.addEventListener('pageshow', (event) => {
    if (event.persisted) setBusy(false)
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
