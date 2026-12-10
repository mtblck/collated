/**
 * The page's only script tag (#184). index.html already carries the landing
 * view (#180); this lets the browser paint it before the app's bundle is
 * parsed and run, which on a slow phone can take longer than the network.
 * The app starts once the text has been drawn, at once in a background tab,
 * and after 1.5 s at most.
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
/**
 * Where the browser reports it (Chromium), the first largest paint: the
 * prerendered page has been drawn, so the app replacing it can't take its
 * place (a busy phone can paint later than the font and two frames).
 */
const firstPaint = () =>
  new Promise<void>((resolve) => {
    if (!PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')) {
      resolve()
      return
    }
    const observer = new PerformanceObserver(() => {
      observer.disconnect()
      resolve()
    })
    observer.observe({ type: 'largest-contentful-paint', buffered: true })
  })
// Text isn't drawn until its face is in (font-display: optional; the page
// preloads it), so wait for Geist: the first paint then has the words.
document.fonts
  .load("1rem 'Geist Variable'")
  .catch(() => undefined)
  .then(firstPaint)
  .then(afterPaint, afterPaint)
// A tab opened in the background doesn't draw, so it starts straight away;
// the cap is only a safety net.
if (document.visibilityState === 'hidden') start()
setTimeout(start, 1500)
