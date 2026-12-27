# Review focus

Read by Proofmark's `review` skill (from the base branch) on top of CLAUDE.md.

## Project type

- Web app: React + Vite + TypeScript, client-only, installable (service worker in `src/sw/`), with static
  docs and task pages built by `docs-site.ts`.

## Size and structure

- `scripts/verify.mjs` may be long: it is one end-to-end sequence that later steps build on.
- `src/components/tasks.ts` may be long: it is the task pages' copy, as data. The app imports only
  `src/core/taskCatalog.ts`; importing `components/tasks` from app code is 🔴 (it puts the copy in the main chunk).
- `src/App.tsx` is being split into hooks (`src/hooks/use*.ts`): the digital ID, forms, auto tools,
  export, reports, reading added files (`useReadFiles`) and kept work (`useKeptWork`) are out, and the
  page inspectors share `components/pageActions.ts`. New feature state goes in a hook or component of its
  own, never into App; net growth in App is 🔴. Lint caps files at 600 lines of code, and the few
  past it (App, MarkEditor, Chrome, PdfCompare, docs-site.ts) at their size now: lower a cap when a split
  frees lines, never raise one.
- New export features go in a step under `src/core/build/`, never back into `buildPdf`.
- New Export options get their own section component; new mark kinds get their own panel in
  `MarkOptions.tsx` and their gesture maths in `core/markGestures.ts`.
- New pixel maths goes in `core/` with tests, not in `lib/filterCanvas.ts`.

## What matters most here

- Nothing a person adds leaves the device. Any new request is classed by `classify` in `lib/sentLog.ts`,
  and the report's copy updated.
- Black-outs remove what they cover, through the export's one black-out path; a check that can't read
  something must fail safe (draw the page, report the word), never copy what it couldn't check.
- Kept work (`state/workStore.ts`): a change must not lose or silently overwrite someone's saved
  document.

## Always check

- Touch targets are at least 44 px under `pointer: coarse` (ADR 0034), checked by verify step 52.
- Copy in the guide, `docs/privacy.md` and the task pages stays true to the code.
