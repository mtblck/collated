import { afterEach, describe, expect, it, vi } from 'vitest'
import { AT_HEADER, INBOX_CACHE, NAME_HEADER } from './sw/routes'
import { startTaskDrop } from './taskDrop'

const page = () => {
  document.body.innerHTML = `
    <div data-drop-zone class="task-drop">
      <a href="/?task=jpg-to-pdf" data-task-drop>Choose images</a>
      <p data-drop-status role="status"></p>
    </div>`
  const put = vi.fn<(key: string, response: Response) => Promise<void>>(() => Promise.resolve())
  const remove = vi.fn<(key: string) => Promise<boolean>>(() => Promise.resolve(true))
  const open = vi.fn(() => Promise.resolve({ put, delete: remove }))
  vi.stubGlobal('caches', { open })
  // jsdom's File can't be the body of Node's Response: keep what was given.
  vi.stubGlobal(
    'Response',
    class {
      headers: Headers
      constructor(
        readonly body: Blob,
        init: ResponseInit,
      ) {
        this.headers = new Headers(init.headers)
      }
    },
  )
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('1-2-3-4-5')
  const assign = vi.fn()
  vi.spyOn(window, 'location', 'get').mockReturnValue({ assign } as unknown as Location)
  startTaskDrop(document)
  const button = document.querySelector<HTMLAnchorElement>('a[data-task-drop]')
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')
  if (!button || !input) throw new Error('no drop zone')
  return { button, input, put, remove, open, assign }
}

const file = (name: string) => new File([new Uint8Array([1])], name, { type: 'image/jpeg' })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('task page drop zone (#185)', () => {
  it('opens a file picker from the button, as a button', () => {
    const { button, input } = page()
    const pick = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    expect(button.getAttribute('role')).toBe('button')
    expect(input.hidden).toBe(true)
    button.click()
    expect(pick).toHaveBeenCalledOnce()
  })

  it('puts chosen files in the inbox and opens the app on them, task and all', async () => {
    const { input, put, open, assign } = page()
    Object.defineProperty(input, 'files', { value: [file('a.jpg'), file('b.jpg')] })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith('http://localhost:3000/?task=jpg-to-pdf&drop=1-2-3-4-5')
    })
    expect(open).toHaveBeenCalledWith(INBOX_CACHE)
    expect(put.mock.calls.map(([key]) => key)).toEqual([
      '/drop-inbox/1-2-3-4-5/0000',
      '/drop-inbox/1-2-3-4-5/0001',
    ])
    expect(put.mock.calls[1]?.[1].headers.get(NAME_HEADER)).toBe('b.jpg')
    expect(Number(put.mock.calls[1]?.[1].headers.get(AT_HEADER))).toBeGreaterThan(0)
  })

  it('opens the picker on Space too, as a button does', () => {
    const { button, input } = page()
    const pick = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true })
    button.dispatchEvent(space)
    expect(space.defaultPrevented).toBe(true)
    expect(pick).toHaveBeenCalledOnce()
  })

  it('takes one choice at a time, and clears the picker for the next', async () => {
    const { input, put, button, assign } = page()
    let finish: () => void = () => undefined
    put.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    Object.defineProperty(input, 'files', { value: [file('a.jpg')], configurable: true })
    input.dispatchEvent(new Event('change'))
    expect(document.querySelector('[data-drop-zone]')?.getAttribute('aria-busy')).toBe('true')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    await vi.waitFor(() => {
      expect(put).toHaveBeenCalledOnce()
    })
    input.dispatchEvent(new Event('change'))
    await Promise.resolve()
    expect(put).toHaveBeenCalledOnce()
    finish()
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledOnce()
    })
    // Back from the app, from the back-forward cache: ready again.
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    expect(document.querySelector('[data-drop-zone]')?.hasAttribute('aria-busy')).toBe(false)
  })

  it('removes what it wrote when the rest can’t be kept', async () => {
    const { input, put, remove, assign } = page()
    put.mockResolvedValueOnce().mockRejectedValueOnce(new Error('quota'))
    Object.defineProperty(input, 'files', { value: [file('a.jpg'), file('b.jpg')] })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith('http://localhost:3000/?task=jpg-to-pdf')
    })
    expect(remove.mock.calls.map(([key]) => key)).toEqual([
      '/drop-inbox/1-2-3-4-5/0000',
      '/drop-inbox/1-2-3-4-5/0001',
    ])
  })

  it('says so when nothing dropped can be read, such as a folder', () => {
    const { input, put, assign } = page()
    Object.defineProperty(input, 'files', { value: [new File([], 'Scans', { type: '' })] })
    input.dispatchEvent(new Event('change'))
    expect(put).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
    expect(document.querySelector('[data-drop-status]')?.textContent).toMatch(/couldn’t be read/)
  })

  it('takes files dropped anywhere on the page, and shows the zone while they’re over it', async () => {
    const { assign } = page()
    const zone = document.querySelector('[data-drop-zone]')
    const drag = (type: string, files: File[] = []) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files } })
      document.body.dispatchEvent(event)
      return event
    }
    drag('dragenter')
    expect(zone?.hasAttribute('data-over')).toBe(true)
    expect(drag('dragover').defaultPrevented).toBe(true)
    const drop = drag('drop', [file('scan.jpg')])
    expect(drop.defaultPrevented).toBe(true)
    expect(zone?.hasAttribute('data-over')).toBe(false)
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith('http://localhost:3000/?task=jpg-to-pdf&drop=1-2-3-4-5')
    })
  })

  it('still opens the app if the files can’t be kept', async () => {
    const { input, assign } = page()
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('quota')) })
    Object.defineProperty(input, 'files', { value: [file('a.jpg')] })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith('http://localhost:3000/?task=jpg-to-pdf')
    })
  })

  it('leaves a plain link where there’s no Cache API', () => {
    document.body.innerHTML = `<div data-drop-zone><a href="/?task=x" data-task-drop>Go</a></div>`
    vi.stubGlobal('caches', undefined)
    startTaskDrop(document)
    expect(document.querySelector('input')).toBeNull()
    expect(document.querySelector('a')?.hasAttribute('role')).toBe(false)
  })
})
