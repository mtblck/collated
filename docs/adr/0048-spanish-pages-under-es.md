---
public: false
---

# 0048: Spanish pages live under /es/

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** (this PR)

## Context

Many people who search for PDF tools search in Spanish (#215). Collated's
pages outside the workspace (home, task pages, privacy notice) are what
search finds, and the app's own words are a much larger job. We want Spanish
search to find Collated now, without a second app or a framework for
translations.

## Decision

- Spanish pages are static pages under `/es/`, rendered by `docs-site.ts`
  like the English ones: `/es/` (a home with every tool, grouped as on All
  tools), `/es/<slug>/` for every task page (words in `tasks.es.ts`) and
  `/es/privacy/` (from `docs/es/privacy.md`, which says the English notice
  prevails). The guide and terms stay English only.
- The shared parts (`SiteRow`, `ProofStrip`, the footer's
  `LanguageSwitch`) take a `locale`; their words are in `i18n.ts` and
  `proof.ts`, the Spanish footer in `footer.es.ts`, kept out of the app's
  bundle.
- Each page with a twin names both with `hreflang` (en, es, and English as
  x-default); every page's footer has a language switch that goes to the
  twin, or to the other language's home. A link from a Spanish page to a
  page only in English carries `hreflang="en"` and says "(en inglés)" where
  it's a footer link.
- The app is still English: the Spanish pages say so beside the button.
  The task button opens the same `/?task=<slug>`, and the drop zone works the
  same, with its one message in Spanish (`data-unreadable`).
- Counting: every Spanish page is one page kind, `/es/*`, in `ROUTES` and the
  dashboard's `pageTypes` ("Spanish pages").

## Consequences

- A new task needs its Spanish words too; `tasks.es.test.ts` fails without
  them, and the build throws.
- The Spanish privacy notice must change with the English one. When the
  English notice changes, update `docs/es/privacy.md` in the same PR.
- The app's own words in Spanish are the second part of #215; when they
  come, the notes saying the app is in English go.
