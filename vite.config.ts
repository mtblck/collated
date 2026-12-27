/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { docsSite } from './docs-site'
import { licenseFiles } from './licenses'
import { ocrAssets } from './ocr-assets'
import { serviceWorker } from './service-worker'

/** Collated has its own origin (collatedpdf.com, #25): served from the root. */
const BASE = '/'

interface VercelHeaderBlock {
  source: string
  headers: { key: string; value: string }[]
}

// `vite preview` serves the same security headers as production (read from
// vercel.json), so a CSP regression shows up locally and in the verify script
// rather than only after deploying.
const productionHeaders = Object.fromEntries(
  (
    JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
      headers: VercelHeaderBlock[]
    }
  ).headers
    .filter((block) => block.source === '/(.*)')
    .flatMap((block) => block.headers)
    .map((h) => [h.key, h.value]),
)

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    tailwindcss(),
    ocrAssets(BASE),
    licenseFiles(),
    docsSite(BASE),
    serviceWorker(),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    // The export worker carries pdf-lib (~570 kB, ~200 kB gzip) and loads only
    // on export; the main bundle is React + dnd-kit.
    chunkSizeWarningLimit: 700,
  },
  worker: { format: 'es' },
  // pdf-lib's SVG drawing and XFA reading, which Collated never uses, pull in
  // an HTML parser and a colour library: stubs keep them out of the export
  // worker (ADR 0062). Tests use the same stubs (pdf-lib inlined below).
  resolve: {
    alias: {
      culori: fileURLToPath(new URL('./src/export/unused/culori.ts', import.meta.url)),
      'node-html-better-parser': fileURLToPath(
        new URL('./src/export/unused/htmlParser.ts', import.meta.url),
      ),
    },
  },
  preview: { port: 4174, strictPort: true, headers: productionHeaders },
  test: {
    environment: 'jsdom',
    // Inlined, so its imports go through the aliases above, as in the build.
    server: { deps: { inline: ['@cantoo/pdf-lib'] } },
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    css: false,
    // Every source file counts, tested or not, so untested code shows as 0%.
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.d.ts'],
    },
  },
})
