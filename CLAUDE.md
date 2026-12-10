# Collated

Images → one PDF, client-only, at https://collatedpdf.com/ (own Vercel project and origin, #25; the old mattblack.space/tools/collated/ address redirects there, from both this project and mb-portfolio). Public, MIT. `design_notes.md` has the design notes; read them before changing placement or import.

## Commands

`npm run check` (prettier, eslint strict-type-checked, changelog check, tsc, vitest) · `npm run build` (hosting:check + tsc + vite) ·
`npm run verify` after a build (Chromium E2E + axe + preview≡PDF pixel check) · `npm run release -- x.y.z`
(the release PR; ADR 0031). In Claude's sandbox:
`CHROME_PATH=$(ls -d /opt/pw-browsers/chromium-*/chrome-linux/chrome | head -1)`.

PRs: open as drafts and mark them ready only when the work is done. Before marking one ready, run
`/pr-review:review <n>` and fix what it finds; the `pr-review` plugin holds the PR at draft until then.
Marking it ready also triggers the Claude review workflow.

## Load-bearing decisions

- **`layoutPage` is the only placement logic.** Preview (CSS) and export (pdf-lib) both draw from it. pdf.test.ts rasterises with pdftoppm to prove it; don't bypass it.
- **Combined pages** (#76, ADR 0005): `Page.sheet.slots` hold the pictures; `layoutSheet` places each through `layoutPage` in its cell. `page.assetId` is only the first picture: walk content with `picturesOf(page)`.
- **Blank pages** (#80, ADR 0012): `Page.blank` with `assetId: ''`; `picturesOf` gives none. Sized in `layoutSheet` from page setup; with Match image pass `sizeModel(pages, i)` as `like`.
- **Black-outs remove, never cover** (#77, ADR 0009): `redactions` are rectangles of the upright image (like `corners`). `filterCanvas` paints them on the source before crop/filter; a PDF picture with any is never copied as vectors (`NeedsDrawing`); `wordsClear` drops OCR words under them. Keep all three when touching export.
- **Redaction check** (#209, ADR 0042): `import/leakCheck.ts` draws each PDF page with pdf.js and reports every listed word with no ink of its own where it should be (pure rules in `core/leaks.ts`), plus words inside unapplied Redact annotations; Black out what was found adds `redactions` through `transformPages`, so the export's black-out does the removing. Don't add a second removal path.
- **Hidden-data report** (#210, ADR 0043): `core/hiddenData.ts` (EXIF, revisions, info rows) and `import/hiddenData.ts` (pdf.js) read what files carry; each row's `after` says what the export has instead, so change it whenever the export writes or leaves out something new (verify step 68 checks the saved PDF). The report never strips anything itself.
- **Marks on the page** (#111, #112; ADR 0020, 0023): `Page.marks` are placed in fractions of the page (size too). Signatures are PNG assets; text and ticks are vectors laid out once by `vectorMark` (core/marks.ts) for the SVG preview, the PDF (real Helvetica text, stroked paths) and the burn-in canvas. Rubber stamps (`label`, #213, ADR 0046) are laid out by `labelLayout` into the same text vector mark (framed); pictures (`picture`) are `ImageMark`s from `import/pictureMark.ts` (a PNG of the pixels only). Add new kinds to the `Mark` union and `MarkEditor`, not a second placement model.
- **Margins** (#212, ADR 0045): page numbers, header and footer text and Bates numbers are laid out only by `marginMarks` (core/margins.ts), which the preview and `buildPdf` both draw; Bates numbers count on across split parts. Header, footer and Bates settings are per document (never in `saveSettings`).
- **JPEG passthrough + `storedTurns`.** EXIF-rotated JPEGs keep their bytes; the export adds the rotation. Upright dims in `Asset`, stored dims derived.
- **pdf-lib only in the worker.** Never import `core/pdf.ts` from UI code (that's why `core/filename.ts` exists).
- **TIFF** (#113, ADR 0019): UTIF in `import/tiff.worker.ts`; 1-bit pages are 1-bit PNGs that `embedGreyPng` embeds as their own Flate data (pdf-lib would expand them to RGB). `Asset.dpi` beats `imageDpi` for Match image; `Asset.fileId` groups a file's pages.
- **Pages as images** (#117, ADR 0024): the PDF is built as usual (Original, no OCR/password/limit/bookmarks), then `export/exportImages.ts` draws each page with pdf.js. Don't draw images any other way, or they stop matching the PDF.
- **Text export** (#214, ADR 0047): `export/exportText.ts` reads the words back from the PDF built for it (OCR on, no watermark or margin text) with pdf.js; don't gather text from the sources a second way, or black-outs stop applying.
- **PDF/A** (#116, ADR 0027): `settings.pdfa` makes PDF/A-2b in `buildPdf` — visible text in the embedded Arimo subset (`core/pdfa.ts`, `scripts/make-archive-font.py`), every OCR word glyphless, every PDF page drawn (`NeedsDrawing`), XMP + sRGB intent + ID last, never a password. Keep `VERAPDF=scripts/verapdf.sh npm test` passing when the export writes anything new.
- **PDF pages are assets sharing a `bytesId`;** `/Rotate` rides `storedTurns`, export embeds `visibleBox` (crop ∩ media). pdf.js = **legacy build** (modern one needs `Map#getOrInsertComputed`), dynamic-imported; its worker is `.mjs`, so any server must send `text/javascript` for it.
- **HEIC:** native decode first; else `import/heic.worker.ts` runs libheif-js (LGPL, separate chunk — keep THIRD-PARTY-NOTICES accurate).
- **OCR** (tesseract.js) reads the page _as displayed_; `OcrWord` fractions are of the rotated image bounds, so text-layer placement has no rotation term. Runtime files are emitted to `ocr/` by `ocr-assets.ts` (no CDN, `workerBlobURL: false`). Auto-rotate (#70, ADR 0004) is a second worker: legacy core + `osd` data, never the LSTM one. Languages (#79, ADR 0011) are `core/ocrLanguages.ts`. The text layer sets Windows-1252 words in standard Helvetica and every other word in our embedded glyphless font (`core/glyphless.ts`, #94, ADR 0025). Right-to-left lines go in page order with each word reversed (`visualOrder` in `core/scripts.ts`), Chinese/Japanese neighbours are joined unspaced (`arrangeLine`, #139, ADR 0030); check both in pdf.js and pdftotext (`textScripts.test.ts`).
- **Docs** are `docs/*.md` (shared with Boards), built to static pages by `docs-site.ts`; only files in its `PAGES` list are published. Keep the guide and `docs/privacy.md` true to the code.
- **Task pages** (#120, ADR 0029): `/jpg-to-pdf/` and friends are static pages from `src/components/tasks.ts`, rendered by `docs-site.ts` with `sitemap.xml`; their button opens `/?task=<slug>`, which tailors the drop target and readies the task when the first files come in (`ready`), then drops the query. A new task needs its slug in vercel.json's slash redirect (hosting:check reads tasks.ts). What each `ready` sets or focuses is `state/taskReady.ts` (#186), said in a notice or the status line; settings it sets are for that work only (App's `taskSet` keeps the stored value); its `related` tasks are the page's More tools, and its route must be in mtblck/dashboard's `pageTypes`. Keep their copy true to the app. Their drop zone (#185, ADR 0039) is `/task-drop.js` (src/taskDrop.ts, built alone by docs-site.ts): files go to the share inbox under `/drop-inbox/` and the app opens at `?task=…&drop=<id>`; never let a drop id read a share's files.
- **Home page prerendered** (#180, ADR 0037): `LandingShell` (Chrome.tsx) is rendered into index.html's `#root` at build time by `docs-site.ts`; React replaces it (no hydration); `src/boot.ts`, index.html's only script, starts `main.tsx` once the page has painted (#184). Keep it the same as App's landing tree (App.test.tsx compares words and links; verify step 56 checks it before the app runs and that nothing moves when it does). Every other page outside the workspace carries the same header row, `SiteRow`, rendered to static HTML by `docs-site.ts` (`siteHeader`); its theme switch works through theme.js (`data-theme-toggle`). Don't hand-write a page header (verify step 59).
- **Scan camera** (#118, ADR 0026): `getUserMedia` in `ScanCamera.tsx`, 320 px frames to the paper worker (`paperInFrame`), when to shoot in `core/shutter.ts`; shots go through `addFiles` with their outline as `corners`. Permissions-Policy `camera=(self)`, nothing wider. Take photo stays the no-permission default.
- **Booklets and posters** (#119, ADR 0028): `buildPdf` builds the pages as usual, then `core/imposePdf.ts` turns each into a form XObject drawn on sheets where `core/impose.ts` (pure, tested) puts them. Don't impose any other way. Chosen with the split (`SplitOptions.print`); bookmarks are left out.
- **Bytes outside React state** (`import/assetStore.ts`); undo history holds metadata only.
- **Work kept on the device** (`state/workStore.ts`, #74, ADR 0002): IndexedDB `collated-work` holds the history, bytes once per `bytesId` and thumbnails per asset. Never the password. Start over, Discard and the Keep work switch clear it; nothing saves while the restore offer is pending.
- **Service worker** (#73, ADR 0007): `src/sw/sw.ts`, built alone into classic `/sw.js` by `service-worker.ts` (never import app code that would make it a chunk). Pages network first; shell precached; HEIC/OCR cached on first use (the plugin fails the build if they stop matching). Share target posts to `/share`, answered only by the worker; `lib/incoming.ts` hands shared/opened files to the app; shared ones wait for `ShareConfirm` (any site can post to /share), then kept work is restored before adding them. sw.js is `no-cache` (hosting:check).
- **Paths:** base `/`, outDir `dist`, theme.js by absolute path; no app fallback: unknown paths get `dist/404.html` with status 404 (#183, ADR 0038), and the only rewrite to index.html is `/share`; `/tools/collated/(.*)` redirects permanently to `https://collatedpdf.com/$1` (absolute: the portfolio proxies that path here). CSP `script-src 'self' 'wasm-unsafe-eval'` (HEIC only), `worker-src 'self'` — never `blob:`; `hosting:check` guards it.
- **Counting** (ADR 0036): `src/lib/track.ts` is the only place that counts, through `peepless` (mtblck/peepless): `startCounting` in main.tsx, and the docs/task pages load `/peepless.js` (copied by docs-site.ts) with the same `COUNTER` and `ROUTES`. Its `Action`s and `ROUTES` must match `collated`'s `events` and `pageTypes` in mtblck/dashboard's projects.json (at most 10 events). Send names only, never a title, filename or setting; keep docs/privacy.md's list true. Nothing is sent off collatedpdf.com or in automated browsers; `?mb-ignore` opts a device out.
- **What the page sends** (#201, ADR 0041): `lib/sentLog.ts` tallies requests from Resource Timing and the service worker's reports (`SENT_MESSAGE`, address and method only), classed by `classify`: counts, same-origin GETs, and anything else as unknown, which is never shown as 0 bytes. A feature that sends anything new must update `classify` and the report's copy.
- **Button sizes are a prop**, not class overrides (two padding utilities resolve by stylesheet order; it once squashed icons to 6px).
- `@dnd-kit/*` is 0.x and pinned exactly; check announcements and keyboard reorder in verify after upgrading.

The full reasoning behind these, and every other decision worth keeping, is in
`docs/adr/` (one short record per decision; copy `0000-template.md`). Reversing
one means a new ADR that supersedes it, in the same PR.

**Changelog:** like seedkin and tinkerkit, a PR people using Collated would notice adds its line under
**Unreleased** in `CHANGELOG.md` (`### Added` + `- line for people using Collated (#123).`), in the
same PR. If it conflicts after another merge, rebase and keep both lines. No `changelog.d/` (ADR 0022).

**Releases** (ADR 0031, like seedkin): don't push tags or publish releases. A release is a PR from
`npm run release -- x.y.z`; merge it only on Matt's go, and `release.yml` checks, tags the merge commit
and publishes the GitHub release from the changelog. Only a release PR changes `version`.

Tickets: GitHub Issues here (shown at mattblack.space/boards/collated). Commit as `mtblck <105079242+mtblck@users.noreply.github.com>`.
