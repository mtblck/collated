---
public: false
---

# 0061: What was just done shows briefly, with an Undo; Discard waits behind it

- **Status:** Accepted
- **Date:** 2026-12-27
- **Amends:** [0002](0002-keep-work-in-indexeddb.md) (Discard now deletes when its notice goes, not on the tap)
- **PR:** <https://github.com/mtblck/collated/pull/270>

## Context

Removing pages, saving a file and discarding the kept document were said only in
the status line, which screen readers hear and sighted people mostly don't see.
A slip (removing the wrong pages, Discard instead of Restore) had no visible way
back: Ctrl+Z and the toolbar Undo work for removals, but nothing for Discard,
which deleted the saved document on the tap. A long export (OCR of many pages,
PDF/A) could not be stopped short of closing the tab.

## Decision

Brief notices (`flash`, `src/hooks/useNotices.ts`) say what was just done for
ten seconds (`BRIEF_MS`), longer while the pointer or focus is on them, never
over a message that needs reading, and never as an alert (the status line says
it too). Removing pages and Discard offer an Undo on theirs. Discard waits
behind its Undo (`src/hooks/useDiscardWait.ts`): the offer is hidden and nothing
saves meanwhile, and the saved document is deleted when the notice goes by any
way but its Undo (dismissed, timed out, pushed out by a message) or when the
page is left (a page ended while hidden offers the document again next time). Adding files instead ends the wait without deleting, as
before. Cancel export (`src/hooks/useExportRun.ts`) aborts the run's signal:
the export worker building it is ended, nothing more is drawn or read, and late
progress, status and files from it are dropped.

## Consequences

The saved document can outlive the Discard tap by about ten seconds, or as long
as the notice is held; docs/privacy.md says so. Every change to the notices goes
through `useNotices`' `show`, so a notice's `onGone` always runs; a new way to
remove notices must go through it too. Phases that run on the page (pdf.js
reading back Word, Excel or text, drawing images) run to their end after
Cancel, unseen; their results are dropped.
