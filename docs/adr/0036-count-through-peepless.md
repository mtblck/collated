---
public: false
---

# 0036: Count visits and what people do through peepless

- **Status:** Accepted (supersedes the counting parts of 0016)
- **Date:** 2026-12-04
- **PR:** [#172](https://github.com/mtblck/collated/pull/172)

## Context

Collated sent two hand-written beacons to the shared counter on mattblack.space: page views from
`public/analytics.js` and one `exported` event from `src/lib/track.ts` (ADR 0016). The counter
now expects apps to come through the `peepless` package (mtblck/peepless; mtblck/dashboard ADR
0033), which adds engaged visits (`human`), country on arrival, page kinds, the `?mb-ignore`
opt-out and guards against automated browsers. One `exported` said nothing about which of
Collated's features people actually use.

## Decision

- The app starts peepless in `main.tsx` (`startCounting` in `src/lib/track.ts`); the docs and task
  pages load its drop-in build, which `docs-site.ts` copies from the package to `/peepless.js` and
  starts with the same `COUNTER` and `ROUTES`. Same-origin through the existing `/_mb/events`
  rewrite, so the CSP is unchanged.
- Page kinds: the app (`/`), each task page, the guide (`/docs/*`), privacy and terms.
- Ten actions, matching projects.json's list for `collated`: `files_added`, `scanned` and
  `shared_in` (once a page load), `exported` (a PDF) and `images_saved`, and for a save,
  `searchable`, `booklet`, `signed` and `blacked_out` when the file was made that way
  (`madeWith`), and `support_opened` for a Ko-fi link in the app. Only names are sent.
- `public/analytics.js` keeps only Vercel Web Analytics.

## Consequences

- `exported` now means a PDF only; images count as `images_saved`. Earlier days mix both.
- Features are counted when a file is saved with them, not when they are tried, so the numbers
  say what ends up in people's files.
- Support links followed from the docs and task pages aren't counted (no script there to do it).
- The privacy notice lists every count, and the session-storage key `peepless:human`.
