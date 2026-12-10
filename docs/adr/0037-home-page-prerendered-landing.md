---
public: true
---

# 0037: The home page ships the landing view as static HTML

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** [#187](https://github.com/mtblck/collated/pull/187)

## Context

`index.html` held an empty `#root`: before JavaScript ran, the home page was
17 words, with no `h1` and no `main`. Crawlers that don't run scripts, link
previews and phones still downloading the 200 kB app bundle all saw an empty
page (SEO audit, Dec 2026: 4.5/10). Hydrating server-rendered markup would
tie the first render to browser-only state (theme, touch, width, kept work),
and a framework or server is out (ADR 0007, 0029).

## Decision

We render `LandingShell` (Chrome.tsx), the landing view's header, main and
footer, to static markup at build time in `docs-site.ts` and put it in
`#root`. React's `createRoot` replaces it on mount; there is no hydration.
The width isn't known at build time, so the shell carries both the phone dock
(`sm:hidden`) and the wide buttons (`max-sm:hidden`), and the dock's room
at the page's end applies only below `sm`. The theme switch carries both
icons and theme.js's `data-theme` shows one. Touch-only buttons (Take photo,
Scan) come in with the app. `main.tsx` mounts synchronously and gives focus
back to the control that had it.

## Consequences

The home page reads in full without scripts. `LandingShell` must match App's
landing tree: App.test.tsx compares their words and links, wide and on a
phone, and verify step 56 holds the app's script back, checks the page, then
checks that nothing moves and focus stays when the app takes over. The
prerendered buttons do nothing until then. A `?task=` visit or kept work still changes the view when the app
mounts. Moving to hydration would need App's first render to be the same on
the server, which this leaves for later.

## Amendment (#184)

`src/boot.ts` is now index.html's only script: it brings the stylesheet and
starts the app (`import('./main')`) only once Geist has loaded and two frames
have painted (where the browser reports it, once the first largest paint is in), at once in a background tab, or after 1.5 s at most, so the prerendered page is the largest
paint on a phone. The app's chunk downloads after that, so the window in which
the prerendered buttons do nothing is longer than when the app's script ran
straight away: up to that wait plus the chunk's download. We accept it: a tap
in that window is lost, not misread, and the page then works as usual. If it
proves a problem, the boot script can fetch the chunk while it waits.
