---
public: true
---

# 0039: Task pages take files and hand them to the app through the inbox

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** [#192](https://github.com/mtblck/collated/pull/192)

## Context

A task page (ADR 0029) was a heading, a lead and two lists, with one button
into the app, where the person chose their files a second time. Search
visitors land on these pages, so the audit asked for a drop zone where they
land. The pages are static and carry no app code; the app lives at `/`.
Files can't go to the app in its address, and an upload is out (nothing
leaves the device).

## Decision

Each task page has a drop zone, and `/task-drop.js` (src/taskDrop.ts, built
alone by `docs-site.ts`, 1.5 kB) makes its button open a file picker and
takes files dropped anywhere on the page. It puts them in the Cache Storage
inbox the share target uses (ADR 0007), under their own `/drop-inbox/`
prefix, and opens `/?task=<slug>&drop=<id>`. The app takes them out
(`lib/incoming.ts`) and adds them as if opened with Collated: straight
away, joining kept work, with the task readied. Share ids and drop ids can't
stand in for each other, so a share from another app is still asked about.
Scan to PDF keeps a plain link (the scanner is in the app). Without the
script or the Cache API, the button is a plain link, as before.

## Consequences

One choice instead of two from search. The pages now run one small script
of ours (same origin, under the CSP as it is). Anything that changes the
inbox's names in sw/routes.ts changes the task pages too: they import them.
docs/privacy.md says files wait in Cache Storage for the moment it takes
the app to open. Each carries when it was put in; the app deletes drops
older than ten minutes when it starts (`sweepDrops`), and the page removes
what it wrote if the rest can't be kept, and takes one choice at a time.
