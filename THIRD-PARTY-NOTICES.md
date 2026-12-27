# Third-party notices

Collated's code is MIT-licensed. It ships these libraries in its built files. The
licence texts that must travel with them are published with the site under
[`licenses/`](https://collatedpdf.com/licenses/THIRD-PARTY-NOTICES.md)
(emitted by `licenses.ts` from the installed packages):
[LGPL-3.0 and GPL-3.0](https://collatedpdf.com/licenses/LGPL-3.0-and-GPL-3.0.txt),
[Apache-2.0](https://collatedpdf.com/licenses/Apache-2.0.txt),
[idb-keyval's notice](https://collatedpdf.com/licenses/idb-keyval-NOTICE.txt),
[UTIF.js's](https://collatedpdf.com/licenses/UTIF-LICENSE.txt) and [pako's](https://collatedpdf.com/licenses/pako-LICENSE.txt) MIT notices,
[PKI.js's](https://collatedpdf.com/licenses/pkijs-LICENSE.txt), [asn1js's](https://collatedpdf.com/licenses/asn1js-LICENSE.txt) and [bytestreamjs's](https://collatedpdf.com/licenses/bytestreamjs-LICENSE.txt) BSD-3-Clause notices,
[@noble/hashes's](https://collatedpdf.com/licenses/noble-hashes-LICENSE.txt) and [@peculiar/utils's](https://collatedpdf.com/licenses/peculiar-utils-LICENSE.txt) MIT notices,
the MIT (and tslib's 0BSD) notice of every library in the app and its workers, as `<name>-LICENSE.txt`
(for example [React's](https://collatedpdf.com/licenses/react-LICENSE.txt) and [pdf-lib's](https://collatedpdf.com/licenses/cantoo-pdf-lib-LICENSE.txt); the list is `NOTICE_PACKAGES` in `licenses.ts`),
the [Geist](https://collatedpdf.com/licenses/geist-OFL.txt) and [Dancing Script](https://collatedpdf.com/licenses/dancing-script-OFL.txt) font licences,
[the OCR worker's bundled notices](https://collatedpdf.com/licenses/tesseract-worker-NOTICES.txt),
and [the C libraries in the OCR engine](https://collatedpdf.com/licenses/tesseract-core/README.md).

| Library                                                                                                                                                                                                                                                                                                                     | Licence                        | Used for                                                                                                                                                   | Loaded                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [React](https://react.dev) (`react`, `react-dom`, `scheduler`)                                                                                                                                                                                                                                                              | MIT                            | UI                                                                                                                                                         | Always                                                        |
| [@dnd-kit](https://dndkit.com) (`react`, `dom`, `abstract`, `collision`, `geometry`, `state`)                                                                                                                                                                                                                               | MIT                            | Drag-and-drop reordering                                                                                                                                   | Always                                                        |
| [@preact/signals-core](https://github.com/preactjs/signals) (used by @dnd-kit)                                                                                                                                                                                                                                              | MIT                            | Drag-and-drop state                                                                                                                                        | Always                                                        |
| [tipjar](https://github.com/mtblck/tipjar)                                                                                                                                                                                                                                                                                  | MIT                            | The Support button on the home page                                                                                                                        | Always                                                        |
| [peepless](https://github.com/mtblck/peepless)                                                                                                                                                                                                                                                                              | MIT                            | Anonymous daily counts (docs/privacy.md)                                                                                                                   | Always                                                        |
| [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) ¹                                                                                                                                                                                                                                                               | MIT                            | Building the PDF                                                                                                                                           | On export (worker)                                            |
| [fflate](https://github.com/101arrowz/fflate), [culori](https://culorijs.org), [html-entities](https://github.com/mdevils/html-entities), [node-html-better-parser](https://github.com/Sharcoux/node-html-parser) (pdf-lib dependencies)                                                                                    | MIT                            | Compression and XML escaping in pdf-lib; culori and node-html-better-parser are installed with it but stubbed out of the build (ADR 0062), so ship no code | On export (worker)                                            |
| [fflate](https://github.com/101arrowz/fflate) (also used directly)                                                                                                                                                                                                                                                          | MIT                            | Packing a split export's PDFs into one ZIP                                                                                                                 | On a split export (worker)                                    |
| [tslib](https://github.com/microsoft/tslib) (pdf-lib dependency)                                                                                                                                                                                                                                                            | 0BSD                           | TypeScript helpers                                                                                                                                         | On export (worker)                                            |
| [pdf.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`)                                                                                                                                                                                                                                                                  | Apache-2.0                     | Reading dropped PDFs and drawing their thumbnails                                                                                                          | When a PDF is added                                           |
| [tesseract.js](https://github.com/naptha/tesseract.js)                                                                                                                                                                                                                                                                      | Apache-2.0                     | OCR; finding which way up pages are                                                                                                                        | When "Make text searchable" is on, at export; Auto-rotate     |
| [regenerator-runtime](https://github.com/facebook/regenerator) (in tesseract.js and its worker)                                                                                                                                                                                                                             | MIT                            | OCR                                                                                                                                                        | With OCR                                                      |
| In the OCR worker (`ocr/worker.min.js`): [idb-keyval](https://github.com/jakearchibald/idb-keyval), [wasm-feature-detect](https://github.com/GoogleChromeLabs/wasm-feature-detect)                                                                                                                                          | Apache-2.0                     | Caching OCR data; picking the engine variant                                                                                                               | With OCR                                                      |
| In the OCR worker: [zlib.js](https://github.com/imaya/zlib.js) (`zlibjs`), [bmp-js](https://github.com/shaozilee/bmp-js), [is-url](https://github.com/segmentio/is-url), [buffer](https://github.com/feross/buffer), [base64-js](https://github.com/beatgammit/base64-js)                                                   | MIT                            | Unpacking OCR data; reading images                                                                                                                         | With OCR                                                      |
| In the OCR worker: [ieee754](https://github.com/feross/ieee754)                                                                                                                                                                                                                                                             | BSD-3-Clause                   | Reading images                                                                                                                                             | With OCR                                                      |
| [tesseract.js-core](https://github.com/naptha/tesseract.js-core) ² (`ocr/core/*.wasm.js`)                                                                                                                                                                                                                                   | Apache-2.0                     | The OCR engine (Tesseract in WebAssembly)                                                                                                                  | With OCR                                                      |
| [Language data](https://github.com/naptha/tessdata) (`@tesseract.js-data/` `eng`, `ara`, `bul`, `ces`, `chi_sim`, `chi_tra`, `dan`, `deu`, `ell`, `fas`, `fin`, `fra`, `heb`, `hrv`, `hun`, `ita`, `jpn`, `kor`, `nld`, `nor`, `pol`, `por`, `ron`, `rus`, `slk`, `slv`, `spa`, `swe`, `tur`, `ukr`, `urd`; 4.0.0 best_int) | Apache-2.0 data, MIT package   | OCR, one language at a time                                                                                                                                | With OCR                                                      |
| [Orientation and script data](https://github.com/naptha/tessdata) (`@tesseract.js-data/osd`, 4.0.0 best_int)                                                                                                                                                                                                                | Apache-2.0 data, MIT package   | Auto-rotate pages                                                                                                                                          | With Auto-rotate pages                                        |
| [UTIF.js](https://github.com/photopea/UTIF.js) (`utif2`) ³ and [pako](https://github.com/nodeca/pako) (its Deflate decoder)                                                                                                                                                                                                 | MIT; pako MIT and Zlib         | Reading TIFF scans and faxes                                                                                                                               | When a TIFF file is added (worker)                            |
| [PKI.js](https://github.com/PeculiarVentures/PKI.js) (`pkijs`), [asn1js](https://github.com/PeculiarVentures/asn1js), [bytestreamjs](https://github.com/PeculiarVentures/ByteStream.js), [@peculiar/utils](https://github.com/PeculiarVentures/utils), [@noble/hashes](https://github.com/paulmillr/noble-hashes)           | BSD-3-Clause; the last two MIT | Checking digital signatures (with the browser's WebCrypto)                                                                                                 | When Check signatures opens                                   |
| [libheif](https://github.com/strukturag/libheif) and [libde265](https://github.com/strukturag/libde265) via [libheif-js](https://github.com/catdad-experiments/libheif-js)                                                                                                                                                  | LGPL-3.0                       | Decoding HEIC photos where the browser can't                                                                                                               | When a HEIC file is added in a browser without native support |

¹ pdf-lib also carries code of its own origin from pdf.js (encryption and
stream decoders, Apache-2.0), PDFKit (SVG paths, MIT), UPNG.js (PNG decoding,
MIT), html2canvas's base64 helper (MIT) and Adobe's standard-font metrics.

² tesseract.js-core compiles, unmodified apart from Tesseract itself, these C
libraries into each engine variant: [Tesseract](https://github.com/tesseract-ocr/tesseract)
(Apache-2.0), [Leptonica](http://www.leptonica.org) (BSD-2-Clause),
[libtiff](https://libtiff.gitlab.io/libtiff/) (libtiff licence, BSD-style),
[libpng](http://www.libpng.org/pub/png/libpng.html) (libpng licence),
[zlib](https://zlib.net) 1.2.12 (zlib licence), the
[Independent JPEG Group's libjpeg](https://ijg.org) (IJG licence),
[libwebp](https://chromium.googlesource.com/webm/libwebp) (BSD-3-Clause, with
Google's patent grant), [giflib](https://giflib.sourceforge.net) (MIT) and
[OpenLibm](https://openlibm.org) (MIT, ISC and BSD-style parts). Their licence
files, copied from each project's source at the commits tesseract.js-core
builds, are in
[`licenses/tesseract-core/`](https://collatedpdf.com/licenses/tesseract-core/README.md),
which lists the version of each. This software is based in part on the work of
the Independent JPEG Group.

³ UTIF.js carries a JPEG decoder of its own origin from pdf.js (`jpg.js`,
Apache-2.0), used for JPEG-compressed TIFF pages.

## libheif (LGPL-3.0)

libheif and the libde265 HEVC decoder compiled with it are used as an
unmodified, separately loaded component: its JavaScript glue and WebAssembly
binary are emitted as their own files (`assets/libheif-*.js`,
`assets/libheif-*.wasm`) and loaded at runtime by
`src/import/heic.worker.ts`. You can replace them with your own build of
libheif-js by changing the `libheif-js` dependency and rebuilding. The source
for the version used is at
[libheif-js](https://github.com/catdad-experiments/libheif-js),
[libheif](https://github.com/strukturag/libheif) and
[libde265](https://github.com/strukturag/libde265). The LGPL-3.0 text, and the
GPL-3.0 text it incorporates, ship with the site as
`licenses/LGPL-3.0-and-GPL-3.0.txt` (libheif's own licence file).

Typefaces (Geist, Geist Mono, and Dancing Script for typed signatures,
Copyright 2016 The Dancing Script Project Authors, Reserved Font Name
“Dancing Script”) are under the SIL Open Font License 1.1.

Arimo (Copyright 2020 The Arimo Project Authors, SIL Open Font License 1.1,
text in `licenses/arimo-OFL.txt`) is embedded in PDF/A exports for typed text,
the watermark and page numbers, cut to the Windows-1252 characters by
`scripts/make-archive-font.py`.

The blank font in searchable text (`CollatedGlyphless`, built by
`scripts/make-glyphless-font.py`) is Collated's own, under its MIT licence;
nothing in it is copied from another font. It's embedded in exported PDFs
that have text outside Windows-1252.
