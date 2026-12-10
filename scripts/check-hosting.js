/**
 * Guards the hosting config that serving Collated from its own origin
 * (collatedpdf.com, from the root) depends on. Each check is a shape that has broken a sibling tool before, and
 * every one of them fails quietly in production: the page still loads, so the
 * config *looks* fine.
 *
 * Runs as the first step of `npm run build`.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const BASE = '/'
/** Where Collated used to live, under mattblack.space; links to it must keep working. */
const OLD = '/tools/collated'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(join(root, file), 'utf8')
// An alternative vercel.json can be passed for the mutation tests.
const config = JSON.parse(
  process.argv[2] ? readFileSync(process.argv[2], 'utf8') : read('vercel.json'),
)
const problems = []

// 1. Built for the root of its own origin.
const vite = read('vite.config.ts')
if (!vite.includes("const BASE = '/'")) problems.push(`vite.config.ts must set base to ${BASE}.`)
if (!vite.includes("outDir: 'dist',")) problems.push('vite.config.ts must build to dist.')
if (config.outputDirectory !== 'dist') problems.push('vercel.json outputDirectory must be "dist".')

// 2. No app fallback (#183): the app lives at the root, and every other path
//    is a file or a page, or a 404 with dist/404.html (docs-site.ts), which
//    Vercel serves with status 404 when nothing else matches. A catch-all
//    rewrite to index.html once answered mistyped URLs with the home page
//    (a soft 404 to search engines) and missing assets with HTML under the
//    assets' immutable caching, which a module worker can't run ("The PDF
//    export failed to start", #42). The one rewrite left is the share
//    target's /share, which the service worker answers; without one (a
//    cleared cache) it opens the app.
const SHARE_SOURCE = `${BASE}share`
const rewrites = config.rewrites ?? []
const toApp = rewrites.filter((r) => r.destination === `${BASE}index.html`)
if (toApp.length !== 1 || toApp[0].source !== SHARE_SOURCE) {
  problems.push(
    `Only ${SHARE_SOURCE} may rewrite to ${BASE}index.html: anything wider answers mistyped URLs and missing files with the app (missing files must 404).`,
  )
}
// The old address keeps working: every path under it goes to the same path
// here. Absolute, because mattblack.space proxies that path to this project:
// a relative Location would land back on the portfolio.
const ORIGIN = 'https://collatedpdf.com'
const redirects = config.redirects ?? []
if (
  !redirects.some((r) => r.source === OLD && r.destination === `${ORIGIN}/` && r.permanent) ||
  !redirects.some(
    // "(.*)", not ":path*": the latter doesn't match paths ending in "/".
    (r) => r.source === `${OLD}/(.*)` && r.destination === `${ORIGIN}/$1` && r.permanent,
  )
) {
  problems.push(`Missing permanent redirects ${OLD} -> ${ORIGIN}/ and ${OLD}/(.*) -> ${ORIGIN}/$1.`)
}
// Docs and task pages are folders; a URL typed without the slash would
// otherwise get the app from the fallback. Every task page (#120) is named.
const taskSlugs = [...read('src/components/tasks.ts').matchAll(/^\s+slug: '([a-z0-9-]+)',$/gm)].map(
  (m) => m[1],
)
// Written any other way, a task would be missed here: say so instead.
const slugLines = read('src/components/tasks.ts').match(/^\s+slug:(?! string)/gm)?.length ?? 0
if (taskSlugs.length === 0 || taskSlugs.length !== slugLines) {
  problems.push(
    "Couldn't read every task slug in src/components/tasks.ts (write each as `    slug: 'name',`).",
  )
}
const SLASH_SOURCE = `${BASE}:page(${['docs', 'docs/[^/.]+', 'privacy', 'terms', 'tools', 'es', 'es/[^/.]+', ...taskSlugs].join('|')})`
if (
  !(config.redirects ?? []).some(
    (r) => r.source === SLASH_SOURCE && r.destination === `${BASE}:page/`,
  )
) {
  problems.push(`Missing redirect ${SLASH_SOURCE} -> ${BASE}:page/ adding the slash to page URLs.`)
}
for (const key of ['cleanUrls', 'trailingSlash', 'routes']) {
  if (key in config) problems.push(`"${key}" is set; it has silently disabled rewrites before.`)
}

// 3. The tool owns its security headers, and the CSP is pinned exactly:
//    every directive at its intended value and no others (a directive added
//    later could only widen what default-src allows). Tightening one means
//    changing it here too, on purpose.
const block = (config.headers ?? []).find((b) => b.source === `${BASE}(.*)`)
// Vercel applies every block whose source matches, so another block could
// override or add to these. Other blocks may only set caching.
for (const other of config.headers ?? []) {
  if (other === block) continue
  for (const { key } of other.headers) {
    if (key.toLowerCase() !== 'cache-control') {
      problems.push(
        `Header block ${other.source} sets ${key}; security headers belong only in ${BASE}(.*).`,
      )
    }
  }
}
const header = (key) => block?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value
const POLICY = {
  'default-src': "'self'",
  // 'wasm-unsafe-eval' permits compiling WebAssembly and nothing else (not
  // eval of strings). Two decoders need it: libheif for HEIC photos and
  // tesseract.js-core for OCR. 'unsafe-eval', 'unsafe-inline', hashes, hosts
  // or blob: would all widen it.
  'script-src': "'self' 'wasm-unsafe-eval'",
  // The PDF export, HEIC decoder, OCR and pdf.js all run in workers from our
  // own origin. Never blob: (code built in the page could run as a worker).
  'worker-src': "'self'",
  // Inline style attributes (dnd-kit transforms, preview geometry).
  'style-src': "'self' 'unsafe-inline'",
  'font-src': "'self'",
  // Thumbnails are blob: object URLs.
  'img-src': "'self' blob: data:",
  // The app talks to nobody: wasm, OCR data and pdf.js are fetched from here.
  'connect-src': "'self'",
  'manifest-src': "'self'",
  'object-src': "'none'",
  'frame-ancestors': "'none'",
  'base-uri': "'self'",
  'form-action': "'none'",
}
const csp = header('Content-Security-Policy') ?? ''
if (!csp) problems.push(`No Content-Security-Policy header for ${BASE}(.*).`)
else {
  const seen = new Map()
  for (const part of csp.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/)
    if (!name) continue
    if (seen.has(name)) problems.push(`CSP ${name} appears twice (browsers use the first).`)
    else seen.set(name, values.join(' '))
  }
  for (const [name, want] of Object.entries(POLICY)) {
    const got = seen.get(name)
    if (got === undefined) problems.push(`CSP is missing ${name} ${want}.`)
    else if (got !== want) problems.push(`CSP ${name} must be exactly "${want}" (is "${got}").`)
  }
  for (const name of seen.keys()) {
    if (!(name in POLICY)) problems.push(`CSP has an unexpected directive ${name}.`)
  }
}
const exact = (key, want) => {
  const got = header(key)
  if (got !== want) problems.push(`${key} must be "${want}" (is ${got ? `"${got}"` : 'missing'}).`)
}
exact('X-Content-Type-Options', 'nosniff')
exact('X-Frame-Options', 'DENY')
exact('Cross-Origin-Opener-Policy', 'same-origin')
const referrer = header('Referrer-Policy')
if (
  !['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin'].includes(
    referrer,
  )
) {
  problems.push(`Referrer-Policy must be set to a strict policy (is ${referrer ?? 'missing'}).`)
}
const hsts = /max-age=(\d+)/.exec(header('Strict-Transport-Security') ?? '')
if (!hsts || Number(hsts[1]) < 31_536_000) {
  problems.push('Strict-Transport-Security must be set with max-age of at least a year.')
}
const permissions = header('Permissions-Policy') ?? ''
// The scan camera (#118) needs the camera on Collated's own pages, never in
// a frame from elsewhere; nothing needs the microphone or location.
for (const feature of ['camera=(self)', 'microphone=()', 'geolocation=()']) {
  if (!permissions.includes(feature)) problems.push(`Permissions-Policy must include ${feature}.`)
}

// 4. No inline scripts: under script-src 'self' the browser refuses to run
//    them, and the theme script was once inline and never ran.
const html = read('index.html')
for (const tag of html.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? []) {
  if (!/\ssrc=/.test(tag)) problems.push('index.html has an inline <script>; move it into public/.')
}
if (!html.includes(`src="${BASE}theme.js"`)) {
  problems.push(
    `index.html must load ${BASE}theme.js by absolute path (relative 404s on deep links).`,
  )
}

// 5. The installed app (#73). The service worker's script must be revalidated
//    on every check, or a deploy reaches installed copies only once a cached
//    sw.js expires; and it must never fall under the assets' immutable caching.
const swBlock = (config.headers ?? []).find((b) => b.source === `${BASE}sw.js`)
const swCaching = swBlock?.headers.find((h) => h.key.toLowerCase() === 'cache-control')?.value
if (!swCaching || !/\bno-cache\b/.test(swCaching)) {
  problems.push(`${BASE}sw.js must be served with Cache-Control: no-cache.`)
}
if (!html.includes(`<link rel="manifest" href="${BASE}manifest.webmanifest" />`)) {
  problems.push(`index.html must link ${BASE}manifest.webmanifest by absolute path.`)
}

if (problems.length) {
  console.error(`hosting:check failed:\n  - ${problems.join('\n  - ')}`)
  process.exit(1)
}
console.log('hosting:check ok')
