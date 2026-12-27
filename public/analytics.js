/*
 * Vercel Web Analytics: cookieless page views, for Vercel's own dashboard.
 *
 * Loaded only where peepless would count too (src/lib/track.ts, ADR 0036):
 * on collatedpdf.com itself (not localhost, where Vercel's script would 404,
 * nor preview deployments), never in an automated browser, and never on a
 * device that has opted out with ?mb-ignore (undone with ?mb-ignore=off),
 * which peepless keeps in localStorage as peepless:ignore.
 * A file rather than an inline script, because the CSP is script-src 'self'.
 * Counts page views only: no cookies, nothing about anyone's documents (docs/privacy.md).
 */
;(function () {
  if (location.hostname !== 'collatedpdf.com' && location.hostname !== 'www.collatedpdf.com') return
  if (navigator.webdriver) return
  var asked = new URLSearchParams(location.search).get('mb-ignore')
  var optedOut = false
  try {
    optedOut = localStorage.getItem('peepless:ignore') === '1'
  } catch {
    // No storage (blocked site data): only this page's address can say.
  }
  if (asked === null ? optedOut : asked !== 'off') return
  var s = document.createElement('script')
  s.defer = true
  s.src = '/_vercel/insights/script.js'
  document.head.appendChild(s)
})()
