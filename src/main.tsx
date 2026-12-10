import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { registerServiceWorker, startIncoming } from './lib/incoming'
import { startCounting } from './lib/track'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')

// Before React: a share or a launch can be waiting already (#73).
startIncoming()
startCounting()
if (import.meta.env.PROD) registerServiceWorker()

// index.html carries the landing view until now (#180). If someone has
// tabbed into it, put focus back on the same control once the app replaces it.
const focused = document.activeElement
const refocus =
  focused instanceof HTMLElement && root.contains(focused)
    ? {
        tag: focused.tagName,
        href: focused.getAttribute('href'),
        label: focused.getAttribute('aria-label'),
        text: focused.textContent,
      }
    : null

const app = createRoot(root)
// Synchronously, so the new control is there to take focus straight away.
flushSync(() => {
  app.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})

if (refocus && !root.contains(document.activeElement)) {
  const same = [...root.querySelectorAll<HTMLElement>(refocus.tag)].find(
    (el) =>
      el.getAttribute('href') === refocus.href &&
      el.getAttribute('aria-label') === refocus.label &&
      el.textContent === refocus.text,
  )
  same?.focus()
}
