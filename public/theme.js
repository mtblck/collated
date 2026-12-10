/*
 * Runs before first paint (a blocking script in <head>) so the right palette is
 * on <html> before anything renders; doing it in React would flash light for
 * anyone on the dark theme. A file, not inline: the CSP is script-src 'self'.
 * The `mb-theme` key is the one mattblack.space uses; Collated has its own
 * origin now, so the choice is its own.
 *
 * It also works the theme switch on pages with no app behind them (docs, task
 * and 404 pages, and the home page until the app replaces it): any button with
 * `data-theme-toggle` flips the theme and keeps the choice.
 */
;(function () {
  try {
    var stored = localStorage.getItem('mb-theme')
    var theme =
      stored === 'light' || stored === 'dark'
        ? stored
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
    document.documentElement.dataset.theme = theme
  } catch {
    /* storage can throw in private mode; the light default already applies */
  }
})()

document.addEventListener('click', function (event) {
  var target = event.target
  var button = target instanceof Element ? target.closest('[data-theme-toggle]') : null
  if (!button) return
  var root = document.documentElement
  var next = root.dataset.theme === 'dark' ? 'light' : 'dark'
  root.dataset.theme = next
  try {
    localStorage.setItem('mb-theme', next)
  } catch {
    /* private mode: the choice lasts for this page only */
  }
})
