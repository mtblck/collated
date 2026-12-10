// @vitest-environment node
/**
 * Mutation tests for scripts/check-hosting.js: each loosening of vercel.json
 * that the check exists to catch is applied to a copy, and the check must
 * fail on it, naming the problem.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const script = join(root, 'scripts', 'check-hosting.js')
const dir = mkdtempSync(join(tmpdir(), 'collated-hosting-'))

interface Header {
  key: string
  value: string
}
interface Config {
  headers: { source: string; headers: Header[] }[]
  redirects: { source: string; destination: string; permanent?: boolean }[]
  rewrites: { source: string; destination: string }[]
}
const original = readFileSync(join(root, 'vercel.json'), 'utf8')

const run = (mutate?: (config: Config) => void) => {
  const config = JSON.parse(original) as Config
  mutate?.(config)
  const file = join(dir, `vercel-${String(Math.random()).slice(2)}.json`)
  writeFileSync(file, JSON.stringify(config))
  const result = spawnSync(process.execPath, [script, file], { encoding: 'utf8' })
  return { status: result.status, output: result.stdout + result.stderr }
}

const headers = (config: Config) => {
  const block = config.headers.find((b) => b.source === '/(.*)')
  if (!block) throw new Error('no header block')
  return block.headers
}
const setHeader = (key: string, value: string | null) => (config: Config) => {
  const list = headers(config)
  const index = list.findIndex((h) => h.key === key)
  if (value === null) list.splice(index, 1)
  else if (index >= 0) list[index] = { key, value }
  else list.push({ key, value })
}
const csp = (edit: (policy: string) => string) => (config: Config) => {
  const header = headers(config).find((h) => h.key === 'Content-Security-Policy')
  if (!header) throw new Error('no CSP')
  header.value = edit(header.value)
}
const replace = (from: string, to: string) =>
  csp((policy) => {
    if (!policy.includes(from)) throw new Error(`CSP lacks ${from}`)
    return policy.replace(from, to)
  })

describe('hosting:check', () => {
  it('passes the real vercel.json', () => {
    expect(run()).toMatchObject({ status: 0 })
  })

  it.each([
    ['script-src gains unsafe-eval', replace("'wasm-unsafe-eval'", "'unsafe-eval'"), 'script-src'],
    [
      'script-src gains a host',
      replace("script-src 'self'", "script-src 'self' https://cdn.example"),
      'script-src',
    ],
    [
      'script-src gains unsafe-inline',
      replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
      'script-src',
    ],
    [
      'worker-src allows blob:',
      replace("worker-src 'self'", "worker-src 'self' blob:"),
      'worker-src',
    ],
    ['worker-src goes missing', replace("worker-src 'self'; ", ''), 'worker-src'],
    [
      'connect-src allows a host',
      replace("connect-src 'self'", "connect-src 'self' https:"),
      'connect-src',
    ],
    ['default-src widens', replace("default-src 'self'", 'default-src *'), 'default-src'],
    ['object-src is dropped', replace("; object-src 'none'", ''), 'object-src'],
    ['base-uri widens', replace("base-uri 'self'", 'base-uri *'), 'base-uri'],
    ['form-action allows self', replace("form-action 'none'", "form-action 'self'"), 'form-action'],
    [
      'frame-ancestors allows self',
      replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
      'frame-ancestors',
    ],
    ['img-src allows any https', replace('img-src', 'img-src https:'), 'img-src'],
    ['a new directive is added', csp((p) => `${p}; media-src *`), 'media-src'],
    ['a directive is repeated', csp((p) => `script-src *; ${p}`), 'twice'],
    [
      'the CSP header is removed',
      setHeader('Content-Security-Policy', null),
      'Content-Security-Policy',
    ],
    ['nosniff is removed', setHeader('X-Content-Type-Options', null), 'X-Content-Type-Options'],
    ['X-Frame-Options weakens', setHeader('X-Frame-Options', 'SAMEORIGIN'), 'X-Frame-Options'],
    ['Referrer-Policy weakens', setHeader('Referrer-Policy', 'unsafe-url'), 'Referrer-Policy'],
    [
      'COOP is removed',
      setHeader('Cross-Origin-Opener-Policy', null),
      'Cross-Origin-Opener-Policy',
    ],
    [
      'HSTS is shortened',
      setHeader('Strict-Transport-Security', 'max-age=60'),
      'Strict-Transport-Security',
    ],
    ['HSTS is removed', setHeader('Strict-Transport-Security', null), 'Strict-Transport-Security'],
    [
      'camera is allowed to every frame',
      setHeader('Permissions-Policy', 'camera=*, microphone=(), geolocation=()'),
      'camera',
    ],
    [
      'camera is allowed by default',
      setHeader('Permissions-Policy', 'microphone=(), geolocation=()'),
      'camera',
    ],
    [
      'a catch-all sends mistyped URLs to the app again (#183)',
      (config: Config) => {
        config.rewrites.push({ source: '/((?:[^/]*/)*[^./]*)', destination: '/index.html' })
      },
      'missing files must 404',
    ],
    [
      'the share target loses its rewrite',
      (config: Config) => {
        config.rewrites = config.rewrites.filter((r) => r.source !== '/share')
      },
      'Only /share may rewrite',
    ],
    [
      'a second rewrite sends files to the app',
      (config: Config) => {
        config.rewrites.push({
          source: '/assets/(.*)',
          destination: '/index.html',
        })
      },
      'missing files must 404',
    ],
    [
      'the old mattblack.space address stops redirecting',
      (config: Config) => {
        config.redirects = config.redirects.filter((r) => !r.source.startsWith('/tools/collated'))
      },
      'Missing permanent redirects',
    ],
    [
      'the old address redirects only temporarily',
      (config: Config) => {
        for (const r of config.redirects) if (r.source.startsWith('/tools/')) r.permanent = false
      },
      'Missing permanent redirects',
    ],
    [
      'docs URLs lose their slash redirect',
      (config: Config) => {
        config.redirects = config.redirects.filter((r) => !r.source.includes(':page('))
      },
      'adding the slash',
    ],
    [
      'a task page is left out of the slash redirect',
      (config: Config) => {
        for (const r of config.redirects) r.source = r.source.replace('|sign-pdf', '')
      },
      'adding the slash',
    ],
    [
      'a second block loosens the CSP',
      (config: Config) => {
        config.headers.push({
          source: '/:path*',
          headers: [{ key: 'Content-Security-Policy', value: 'default-src *' }],
        })
      },
      'security headers belong only',
    ],
    [
      'the assets block adds CORS',
      (config: Config) => {
        config.headers
          .find((b) => b.source === '/assets/(.*)')
          ?.headers.push({ key: 'Access-Control-Allow-Origin', value: '*' })
      },
      'Access-Control-Allow-Origin',
    ],
    [
      'sw.js loses its no-cache block',
      (config: Config) => {
        config.headers = config.headers.filter((b) => b.source !== '/sw.js')
      },
      'sw.js must be served with Cache-Control: no-cache',
    ],
    [
      'sw.js is cached for a day',
      (config: Config) => {
        const block = config.headers.find((b) => b.source === '/sw.js')
        if (block) block.headers = [{ key: 'Cache-Control', value: 'max-age=86400' }]
      },
      'sw.js must be served with Cache-Control: no-cache',
    ],
  ])('fails when %s', (_, mutate, mentions) => {
    const { status, output } = run(mutate)
    expect(status).toBe(1)
    expect(output).toContain(mentions)
  })
})
