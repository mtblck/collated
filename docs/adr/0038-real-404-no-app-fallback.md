---
public: true
---

# 0038: Unknown addresses get a real 404, not the app

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** [#190](https://github.com/mtblck/collated/pull/190)

## Context

vercel.json rewrote every extensionless path to `index.html`, so a mistyped
URL such as `/jpg-to-pdff/` came back as the home page with status 200.
Search engines treat that as a soft 404, and people get no hint the link is
wrong. The app only lives at `/` (tasks are `/?task=`, shares `/?share=`), so
the fallback served nothing real except `/share`, the share target, which the
service worker answers.

## Decision

We drop the catch-all rewrite and keep one, `/share` → `/index.html`, for an
installed app whose service worker is gone. `docs-site.ts` builds
`dist/404.html` (noindex, not counted, absolute URLs, links home and to every
task page), which Vercel serves with status 404 for any path nothing else
matches. Offline, the service worker answers an unknown page with the cached
`/404.html` the same way. `hosting:check` allows no other rewrite to the app.

## Consequences

Missing assets still 404 (#42), now with the HTML page rather than nothing.
Any new app route has to be a real page or a query on `/`, or be added as a
rewrite in vercel.json and to `hosting:check`. Verify's local server answers
as Vercel does.
