---
public: false
---

# 0016: Count exports through mattblack.space

- **Status:** Superseded by [0036](0036-count-through-peepless.md)
- **Date:** 2026-10-26
- **PR:** [#103](https://github.com/mtblck/collated/pull/103)

## Context

Page views (ADR 0015) say who opened Collated, not who made a PDF. Vercel's
free plan has no custom events. Boards runs one shared counter for every app
(`mattblack.space/boards/api/events`, mtblck/boards ADR 0003) that keeps per-day
totals and nothing about visitors. Collated's CSP is `connect-src 'self'` and
its tests fail on any request to another site.

## Decision

After each export the page beacons `exported` to `/_mb/events` on its own site,
which `vercel.json` rewrites to the shared counter. The body is the project and
event name only (`src/lib/track.ts`).

## Consequences

- The CSP and the "talks only to its own site" test are unchanged.
- Nothing is sent off collatedpdf.com, so local runs, previews and tests never count.
- The privacy notice, guide, README and CONTRIBUTING now say "page views and exports".
- 2026-10-27: Page views go to the same counter too, from `public/analytics.js`
  (mtblck/boards ADR 0005), because Vercel's query API isn't open on this plan. The
  first page of an arrival from another site adds that site's hostname, which
  Boards turns into a kind (search, LinkedIn, other) and drops.
- 2026-12-04: Superseded by ADR 0036: both counts now go through the peepless package, with
  engaged visits, page kinds and ten actions.
