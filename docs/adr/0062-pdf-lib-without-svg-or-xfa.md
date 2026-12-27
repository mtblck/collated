---
public: false
---

# 0062: The export worker leaves out pdf-lib's SVG and XFA readers, and Word, Excel and text load on use

- **Status:** Accepted
- **Date:** 2026-12-27
- **PR:** <https://github.com/mtblck/collated/pull/274>

## Context

`@cantoo/pdf-lib` imports `node-html-better-parser` (for `embedSvg` and its XFA
template readers) and `culori` (to read colour strings for SVG) at module
level, so the export worker carried about 85 kB of minified code Collated never
runs: it never draws SVG and never reads XFA scripts or signatures. Separately,
`App.tsx` imported the Word, Excel and text exporters statically, so their
layout and writers sat in the main chunk for every visit.

## Decision

`vite.config.ts` aliases `culori` and `node-html-better-parser` to stubs in
`src/export/unused/` that throw if ever called; tests use the same stubs. The
Word, Excel and text exporters are dynamic imports in `defaultDeps`, loaded on
the first such export.

## Consequences

The export worker drops from about 692 to 609 kB minified (about 27 kB gzip),
and the main chunk by about 36 kB. Using `embedSvg`, `drawSvg`, `colorString`,
`getXFAJavaScripts` or `getSignatureFields` (which reads XFA) would now throw:
anything that needs them must take the alias out, in a new ADR. A pdf-lib
upgrade that imports either package from somewhere new shows up as a test or
verify failure, not silently.
