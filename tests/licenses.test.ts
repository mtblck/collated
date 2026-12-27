// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { LICENSE_FILES, NOTICE_PACKAGES, TESSERACT_CORE_LICENSES, noticeName } from '../licenses'

describe('shipped licence texts', () => {
  it('resolve to the upstream texts', () => {
    const text = (name: string) => readFileSync(LICENSE_FILES[name] ?? '', 'utf8')
    expect(text('LGPL-3.0-and-GPL-3.0.txt')).toContain('GNU LESSER GENERAL PUBLIC LICENSE')
    expect(text('LGPL-3.0-and-GPL-3.0.txt')).toContain('GNU GENERAL PUBLIC LICENSE')
    expect(text('Apache-2.0.txt')).toContain('Apache License')
    expect(text('idb-keyval-NOTICE.txt')).toContain('Apache License')
    expect(text('tesseract-worker-NOTICES.txt')).toContain('zlib.js')
    expect(text('THIRD-PARTY-NOTICES.md')).toContain('# Third-party notices')
    expect(text('UTIF-LICENSE.txt')).toContain('Photopea')
    expect(text('pako-LICENSE.txt')).toContain('Vitaly Puzrin')
  })

  it('include the C libraries compiled into tesseract.js-core, for the installed version', () => {
    const text = (name: string) =>
      readFileSync(LICENSE_FILES[`tesseract-core/${name}`] ?? '', 'utf8')
    const { version } = createRequire(import.meta.url)('tesseract.js-core/package.json') as {
      version: string
    }
    // Upgrading tesseract.js-core means re-checking its third_party/ commits.
    expect(text('README.md')).toContain(`tesseract.js-core **${version}**`)
    expect(text('leptonica.txt')).toContain('Leptonica')
    expect(text('libtiff.txt')).toContain('Sam Leffler')
    expect(text('libpng.txt')).toContain('PNG Reference Library License')
    expect(text('zlib-README.txt')).toContain('Jean-loup Gailly and Mark Adler')
    expect(text('libjpeg-README.txt')).toContain('Independent JPEG Group')
    expect(text('libwebp.txt')).toContain('Google Inc')
    expect(text('libwebp-PATENTS.txt')).toContain('patent')
    expect(text('giflib.txt')).toContain('Eric S. Raymond')
    expect(text('openlibm.txt')).toContain('OpenLibm')
    // Every vendored file is listed in the README.
    for (const name of TESSERACT_CORE_LICENSES.filter((n) => n !== 'README.md')) {
      expect(text('README.md')).toContain(`\`${name}\``)
    }
  })
})

describe('notices for the bundled libraries', () => {
  it('ship each one’s own licence text', () => {
    for (const [pkg] of NOTICE_PACKAGES) {
      const text = readFileSync(LICENSE_FILES[noticeName(pkg)] ?? '', 'utf8')
      expect(text, pkg).toMatch(/Permission (is hereby granted|to use, copy)/)
    }
    expect(readFileSync(LICENSE_FILES['geist-OFL.txt'] ?? '', 'utf8')).toContain('Vercel')
    expect(readFileSync(LICENSE_FILES['dancing-script-OFL.txt'] ?? '', 'utf8')).toContain(
      'SIL OPEN FONT LICENSE Version 1.1',
    )
  })

  it('cover every runtime package, the ones pulled in by others too', () => {
    const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
      packages: Record<string, { dev?: boolean }>
    }
    const runtime = new Set(
      Object.entries(packages)
        .filter(([path, entry]) => path !== '' && entry.dev !== true)
        .map(([path]) => path.replace(/^.*node_modules\//, '')),
    )
    // Shipped under a notice of their own in LICENSE_FILES, or in the OCR
    // worker's notices (tesseract-core/README.md).
    const elsewhere = [
      'asn1js',
      'bytestreamjs',
      'pkijs',
      '@noble/hashes',
      '@peculiar/utils',
      'libheif-js',
      'pdfjs-dist',
      'tesseract.js',
      'tesseract.js-core',
      'utif2',
      'pako',
      'idb-keyval',
      'wasm-feature-detect',
      'zlibjs',
      'bmp-js',
      'is-url',
    ]
    // Never in the browser: Node-only optional dependencies of pdf.js and tesseract.js.
    const nodeOnly = [
      '@napi-rs/canvas',
      'node-fetch',
      'whatwg-url',
      'tr46',
      'webidl-conversions',
      'opencollective-postinstall',
    ]
    for (const pkg of runtime) {
      if (pkg.startsWith('@tesseract.js-data/')) continue
      if (elsewhere.includes(pkg) || nodeOnly.includes(pkg)) continue
      expect(
        NOTICE_PACKAGES.some(([p]) => p === pkg),
        pkg,
      ).toBe(true)
    }
  })
})
