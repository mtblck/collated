/**
 * The page's only script tag (#184). index.html already carries the landing
 * view (#180); this lets the browser paint it before the app's bundle is
 * parsed and run, which on a slow phone can take longer than the network.
 * The app starts once the text has been drawn, or after 600 ms if no frame
 * comes (a tab opened in the background doesn't draw).
 */

// The stylesheet comes with this script, not the app, so the page is styled
// from the start.
import './index.css'

let started = false
const start = () => {
  if (started) return
  started = true
  void import('./main')
}
/** Two frames on: the page has been drawn. */
const afterPaint = () => {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      setTimeout(start, 0)
    })
  })
}
// Text isn't drawn until its face is in (font-display: optional; the page
// preloads it), so wait for Geist: the first paint then has the words.
document.fonts.load("1rem 'Geist Variable'").then(afterPaint, afterPaint)
setTimeout(start, 600)
