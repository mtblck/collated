import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'

/**
 * Ships the licence texts the bundled libraries require with the built site,
 * under `<base>licenses/`, so the deployed copy carries them and
 * THIRD-PARTY-NOTICES.md can link to them. The texts are copied from the
 * installed packages, so they're the upstream files, not retyped.
 */
const require = createRequire(import.meta.url)
/** Vendored: the C libraries compiled into tesseract.js-core (see its README). */
const vendored = (file: string) => join(import.meta.dirname, 'licenses', file)

export const TESSERACT_CORE_LICENSES = [
  'README.md',
  'leptonica.txt',
  'libtiff.txt',
  'libpng.txt',
  'zlib-README.txt',
  'libjpeg-README.txt',
  'libwebp.txt',
  'libwebp-PATENTS.txt',
  'giflib.txt',
  'openlibm.txt',
] as const
/** Where a package's notice ships: `@scope/name` as `scope-name-LICENSE.txt`. */
export const noticeName = (pkg: string) => `${pkg.replace('/', '-').replace('@', '')}-LICENSE.txt`

/** Packages whose notice ships as `noticeName(pkg)`, with the file it's in. */
export const NOTICE_PACKAGES: readonly (readonly [string, string])[] = [
  ['react', 'LICENSE'],
  ['react-dom', 'LICENSE'],
  ['scheduler', 'LICENSE'],
  ['@dnd-kit/react', 'LICENSE'],
  ['@dnd-kit/dom', 'LICENSE'],
  ['@dnd-kit/abstract', 'LICENSE'],
  ['@dnd-kit/collision', 'LICENSE'],
  ['@dnd-kit/geometry', 'LICENSE'],
  ['@dnd-kit/state', 'LICENSE'],
  ['@preact/signals-core', 'LICENSE'],
  ['tipjar', 'LICENSE'],
  ['peepless', 'LICENSE'],
  ['@cantoo/pdf-lib', 'LICENSE.md'],
  ['fflate', 'LICENSE'],
  ['culori', 'LICENSE'],
  ['html-entities', 'LICENSE'],
  ['node-html-better-parser', 'LICENSE'],
  ['tslib', 'LICENSE.txt'],
  ['regenerator-runtime', 'LICENSE'],
]
/** A file in an installed package (some export no package.json: they sit in node_modules). */
const fromPackage = (pkg: string, file: string) => {
  try {
    return join(dirname(require.resolve(`${pkg}/package.json`)), file)
  } catch {
    return join(import.meta.dirname, 'node_modules', pkg, file)
  }
}

export const LICENSE_FILES: Record<string, string> = {
  // libheif's own licence file: LGPL-3.0 followed by the GPL-3.0 it
  // incorporates. libde265, compiled into the same .wasm, is LGPL-3.0 too.
  'LGPL-3.0-and-GPL-3.0.txt': fromPackage('libheif-js', 'libheif-wasm/LICENSE'),
  'Apache-2.0.txt': fromPackage('tesseract.js-core', 'LICENSE'),
  'idb-keyval-NOTICE.txt': fromPackage('idb-keyval', 'LICENCE'),
  // The TIFF decoder and its inflate (#113): MIT, with no notice in the bundle.
  'UTIF-LICENSE.txt': fromPackage('utif2', 'LICENSE'),
  'pako-LICENSE.txt': fromPackage('pako', 'LICENSE'),
  // Checking digital signatures (#220): BSD-3-Clause and MIT, notices to keep.
  'pkijs-LICENSE.txt': fromPackage('pkijs', 'LICENSE'),
  'asn1js-LICENSE.txt': fromPackage('asn1js', 'LICENSE'),
  'bytestreamjs-LICENSE.txt': fromPackage('bytestreamjs', 'LICENSE'),
  // @noble/hashes doesn't export its package.json; it sits beside the others.
  'noble-hashes-LICENSE.txt': join(
    dirname(fromPackage('pkijs', 'package.json')),
    '..',
    '@noble',
    'hashes',
    'LICENSE',
  ),
  'peculiar-utils-LICENSE.txt': fromPackage('@peculiar/utils', 'LICENSE'),
  // MIT and 0BSD notices for the code in the app and its workers: the
  // minifier drops the copyright comments, so the texts ship here instead.
  ...Object.fromEntries(
    NOTICE_PACKAGES.map(([pkg, file]) => [noticeName(pkg), fromPackage(pkg, file)]),
  ),
  // The interface's typefaces (src/assets/fonts), vendored.
  'geist-OFL.txt': vendored('geist-OFL.txt'),
  'dancing-script-OFL.txt': vendored('dancing-script-OFL.txt'),
  // Arimo, embedded in PDF/A exports (#116), vendored with scripts/make-archive-font.py.
  'arimo-OFL.txt': vendored('arimo-OFL.txt'),
  'tesseract-worker-NOTICES.txt': fromPackage('tesseract.js', 'dist/worker.min.js.LICENSE.txt'),
  'THIRD-PARTY-NOTICES.md': join(import.meta.dirname, 'THIRD-PARTY-NOTICES.md'),
  ...Object.fromEntries(
    TESSERACT_CORE_LICENSES.map((name) => [
      `tesseract-core/${name}`,
      vendored(`tesseract-core/${name}`),
    ]),
  ),
}

export const licenseFiles = (): Plugin => ({
  name: 'collated-licenses',
  apply: 'build',
  generateBundle() {
    for (const [name, file] of Object.entries(LICENSE_FILES)) {
      this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source: readFileSync(file) })
    }
  },
})
