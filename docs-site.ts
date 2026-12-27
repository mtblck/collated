import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { Marked, type Tokens } from 'marked'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Plugin } from 'vite'
import {
  APP_URL,
  CHECK_URL,
  COMPARE_URL,
  DOCS_URL,
  FOOTER,
  ORIGIN,
  PRIVACY_URL,
  SHARE_IMAGE,
  SOURCE_URL,
  TERMS_URL,
  TOOLS_URL,
} from './src/components/links'
import { HEADER_RULE, HEADER_STICKY, THEME_COLOR } from './src/components/brand'
import { LandingShell, ProofStrip, SiteRow } from './src/components/Chrome'
import {
  TASKS,
  TOOL_GROUPS,
  taskAppUrl,
  taskQuestions,
  taskUrl,
  type Task,
} from './src/components/tasks'
import { appData, jsonLd, jsonText, taskData } from './src/components/structuredData'
import { COUNTER, ROUTES } from './src/lib/track'

/**
 * The docs site: static pages built from `docs/*.md`, the same files Boards
 * shows, so there's one copy of every doc. No framework and no script beyond
 * the theme file and the counter every page loads: the pages fall under the app's CSP as
 * they are, and render with the app's stylesheet (its `.doc` styles).
 *
 * The task pages (#120, src/components/tasks.ts) and the sitemap are built
 * here too, with the same header, footer and rules; task pages also load
 * Vercel's page views (ADR 0015), since search is how people reach them.
 * Every page loads peepless's drop-in build, copied from the package to
 * /peepless.js, for the dashboard's daily totals (src/lib/track.ts, ADR 0036).
 *
 * Only the files listed in PAGES are published. Anything else in docs/
 * (research notes) stays internal. Relative links between published docs
 * become site URLs; links to other repo files point at GitHub.
 */
const ROOT = import.meta.dirname

/** peepless's drop-in build, served same-origin so the CSP needs nothing new. */
const PEEPLESS_JS = join(ROOT, 'node_modules/peepless/dist/peepless.js')
/** Starts it as the app does (`startCounting`): same project, site, counter and page kinds. */
const COUNTER_SCRIPT = `<script src="${APP_URL}peepless.js" data-project="${COUNTER.project}" data-host="${COUNTER.host}" data-endpoint="${COUNTER.endpoint}" data-ignore-param="${COUNTER.ignoreParam}" data-routes="${ROUTES.join(' ')}" defer></script>`
const REPO_BLOB = `${SOURCE_URL}/blob/main/`

interface PageSpec {
  /** Path under docs/. */
  source: string
  /** Published URL (under the base). */
  url: string
  /** Sidebar label; the page's own `#` heading is its title. */
  label: string
  group: 'Guide' | 'Legal'
}

export const PAGES: readonly PageSpec[] = [
  { source: 'guide.md', url: DOCS_URL, label: 'Using Collated', group: 'Guide' },
  ...(
    [
      ['getting-started', 'Getting started'],
      ['adding-pages', 'Adding pages'],
      ['arranging-pages', 'Arranging pages'],
      ['signing', 'Filling in and signing a page'],
      ['comparing', 'Comparing two PDFs'],
      ['page-setup', 'Page setup'],
      ['exporting', 'Exporting'],
      ['keyboard', 'Keyboard'],
      ['privacy-and-security', 'Privacy and security'],
      ['check-it-yourself', 'Check it yourself'],
      ['troubleshooting', 'Troubleshooting'],
      ['accessibility', 'Accessibility'],
      ['about', 'Who makes Collated'],
      ['compare', 'Collated and the upload sites'],
      ['is-it-safe-to-upload', 'Is it safe to upload PDFs?'],
      ['for-renters', 'PDF tools for renters'],
      ['for-students', 'PDF tools for students'],
      ['for-small-offices', 'PDF tools for small offices'],
    ] as const
  ).map(([slug, label]) => ({
    source: `guide/${slug}.md`,
    url: `${DOCS_URL}${slug}/`,
    label,
    group: 'Guide' as const,
  })),
  { source: 'privacy.md', url: PRIVACY_URL, label: 'Privacy notice', group: 'Legal' },
  { source: 'terms.md', url: TERMS_URL, label: 'Terms of use', group: 'Legal' },
]

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )

/**
 * Open Graph and Twitter card tags (#181), so a shared link shows its title,
 * description and the brand kit's picture. index.html carries the same set.
 */
export const shareTags = ({
  title,
  description,
  url,
}: {
  title: string
  description: string
  url: string
}) =>
  [
    ['og:type', 'website'],
    ['og:site_name', 'Collated'],
    ['og:title', title],
    ['og:description', description],
    ['og:url', `${ORIGIN}${url}`],
    ['og:image', SHARE_IMAGE.url],
    ['og:image:width', String(SHARE_IMAGE.width)],
    ['og:image:height', String(SHARE_IMAGE.height)],
    ['og:image:alt', SHARE_IMAGE.alt],
  ]
    .map(
      ([property = '', content = '']) =>
        `<meta property="${property}" content="${escape(content)}" />`,
    )
    .concat(
      [
        ['twitter:card', 'summary_large_image'],
        ['twitter:title', title],
        ['twitter:description', description],
        ['twitter:image', SHARE_IMAGE.url],
        ['twitter:image:alt', SHARE_IMAGE.alt],
      ].map(([name = '', content = '']) => `<meta name="${name}" content="${escape(content)}" />`),
    )
    .join('\n    ')

const footerHtml = () =>
  FOOTER.map(
    (column) =>
      `<div><p class="label mb-3 text-ink-faint">${escape(column.title)}</p><ul class="flex flex-col gap-1">${column.links
        .map(
          (link) =>
            `<li><a class="inline-block py-1 text-sm text-ink-muted hover:text-ink" href="${link.href}"${link.external ? ' rel="noopener noreferrer"' : ''}>${escape(link.label)}</a></li>`,
        )
        .join('')}</ul></div>`,
  ).join('')

const FOOTER_GRID = 'mx-auto grid max-w-6xl grid-cols-2 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-4'

const BUTTON =
  'inline-flex items-center rounded-full bg-accent font-medium text-on-accent hover:bg-[color-mix(in_oklab,var(--c-accent),var(--c-ink)_14%)]'

const stripFrontmatter = (markdown: string) => markdown.replace(/^---\n[\s\S]*?\n---\n/, '')

/**
 * A meta description short enough that search results show it whole (#184):
 * whole sentences up to `max` characters, else the first one cut at a word.
 */
export const clip = (text: string, max = 160) => {
  if (text.length <= max) return text
  let out = ''
  for (const sentence of text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? []) {
    if ((out + sentence).trimEnd().length > max) break
    out += sentence
  }
  if (out.trim()) return out.trim()
  const cut = text.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`
}

/** A docs-relative link target → its site URL, or the file on GitHub. */
const resolveLink = (from: string, href: string) => {
  if (/^[a-z]+:|^#|^\//i.test(href)) return href
  const [path = '', hash] = href.split('#')
  const target = posix.normalize(posix.join(posix.dirname(from), path))
  const page = PAGES.find((p) => p.source === target)
  const url = page ? page.url : `${REPO_BLOB}${posix.normalize(posix.join('docs', target))}`
  return hash ? `${url}#${hash}` : url
}

/**
 * A heading's id from its markdown text, as GitHub slugs it: "What we count,
 * and why" → what-we-count-and-why. Only letters, digits, spaces, `_` and
 * `-` survive, so nothing from the heading can reach the attribute but those.
 */
export const headingId = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-')

export interface RenderedPage {
  url: string
  title: string
  html: string
}

/**
 * Geist and Geist Mono are `font-display: optional`: a face that isn't there
 * within ~100 ms is skipped for that page load, so the wordmark could come up
 * in the wider, bolder fallback on one page and in Geist on the next.
 * Preloading them makes them arrive in time. Matches the hashed asset names.
 */
const PRELOAD_FONT = /\/geist(-mono)?-latin-wght-normal-[\w-]+\.woff2$/

/** `<link rel="preload">` tags for the faces every page sets text in. */
export const fontPreloads = (fonts: readonly string[]) =>
  fonts
    .map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin />`)
    .join('\n    ')

/**
 * The home page's header row (SiteRow) on a static page: the same wordmark,
 * note, links and theme switch, with a rule under it because content scrolls
 * beneath. On the guide's first page, Docs is the current page; on the All
 * tools page, Tools is.
 */
const siteHeader = ({ docs = false, tools = false }: { docs?: boolean; tools?: boolean } = {}) =>
  `<header class="${HEADER_STICKY} ${HEADER_RULE}">${renderToStaticMarkup(
    createElement(SiteRow, { static: true, home: false, docs, tools }),
  )}</header>`

/**
 * A docs page's Markdown, its title (its own `#` heading) and its first
 * sentence-like paragraph as plain text: the page's description, and its line
 * in llms.txt (#207).
 */
const pageText = (spec: PageSpec) => {
  const markdown = stripFrontmatter(readFileSync(join(ROOT, 'docs', spec.source), 'utf8'))
  const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim() ?? spec.label
  const description =
    markdown
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .find(
        // A sentence: not a heading, a date line, a table or a list.
        (block) => block && !/^(#|\||[-*] |\d+\. |[*_](Last updated|Checked) )/.test(block),
      )
      ?.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`]/g, '')
      .replace(/\s+/g, ' ') ?? `${spec.label}: Collated documentation.`
  return { markdown, title, description }
}

/** Renders one page's HTML; `css` is the app stylesheet's URL, `fonts` the faces to preload. */
export const renderPage = (
  spec: PageSpec,
  css: string,
  fonts: readonly string[] = [],
): RenderedPage => {
  const { markdown, title, description } = pageText(spec)

  const usedIds = new Set(['main'])
  const marked = new Marked({
    gfm: true,
    walkTokens: (token) => {
      if (token.type === 'link') {
        const link = token as Tokens.Link
        link.href = resolveLink(spec.source, link.href)
      }
    },
    renderer: {
      // An id on each heading, as GitHub makes them, so in-page links such as
      // the privacy notice's #what-the-hosting-sees land (#199).
      heading({ tokens, depth, text }) {
        const inner = this.parser.parseInline(tokens)
        // Repeats get -1, -2 as on GitHub; the page's own ids are taken.
        const base = headingId(text)
        let id = base
        for (let n = 1; usedIds.has(id); n++) id = `${base}-${String(n)}`
        usedIds.add(id)
        return `<h${String(depth)} id="${id}">${inner}</h${String(depth)}>\n`
      },
      // Column headers say they are, so a screen reader reads each cell with its column.
      tablecell({ tokens, header, align }) {
        const inner = this.parser.parseInline(tokens)
        const tag = header ? 'th' : 'td'
        const attrs = `${header ? ' scope="col"' : ''}${align ? ` align="${align}"` : ''}`
        return `<${tag}${attrs}>${inner}</${tag}>\n`
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens)
        const rel = /^https?:/i.test(href) ? ' rel="noopener noreferrer"' : ''
        return `<a href="${escape(href)}"${rel}>${inner}</a>`
      },
    },
  })
  const body = marked.parse(markdown, { async: false })
  const summary = clip(description)

  const nav = (['Guide', 'Legal'] as const)
    .map((group) => {
      const items = PAGES.filter((p) => p.group === group)
        .map((p) => {
          const current = p.url === spec.url
          return `<li><a href="${p.url}" class="doc-nav-link"${current ? ' aria-current="page"' : ''}>${escape(p.label)}</a></li>`
        })
        .join('')
      return `<p class="label mb-2 text-ink-faint">${group}</p><ul class="mb-8 flex flex-col gap-0.5">${items}</ul>`
    })
    .join('')

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="${THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    <title>${escape(title)} · Collated</title>
    <meta name="description" content="${escape(summary)}" />
    <link rel="icon" href="${APP_URL}favicon.svg" type="image/svg+xml" />
    <link rel="canonical" href="${ORIGIN}${spec.url}" />
    ${shareTags({ title: `${title} · Collated`, description: summary, url: spec.url })}
    <script src="${APP_URL}theme.js"></script>
    ${COUNTER_SCRIPT}
    ${fontPreloads(fonts)}
    <link rel="stylesheet" href="${css}" />
  </head>
  <body>
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2">Skip to content</a>
    ${siteHeader({ docs: spec.url === DOCS_URL })}
    <div class="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
      <details class="doc-menu mb-8 lg:hidden">
        <summary class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-rule px-4 text-sm text-ink hover:bg-ink/[0.06]"><span class="label text-ink-faint">Docs</span>${escape(spec.label)}</summary>
        <nav aria-label="Docs" class="mt-6">${nav}</nav>
      </details>
      <nav aria-label="Docs" class="hidden lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto">${nav}</nav>
      <main id="main" class="doc min-w-0">${body}</main>
    </div>
    <footer class="border-t border-rule">
      <div class="${FOOTER_GRID}">${footerHtml()}</div>
    </footer>
  </body>
</html>
`
  return { url: spec.url, title, html }
}

/**
 * One task page (#120): what it does, the button into the app with the task
 * ready, how to, the privacy promise, and the other tasks. Plain HTML, so it
 * reads without JavaScript and is indexed as it stands.
 */
// The button comes before the proof strip, on a phone's first screen; on a laptop the proof sits under the lead.
export const renderTaskPage = (
  task: Task,
  css: string,
  fonts: readonly string[] = [],
): RenderedPage => {
  const url = taskUrl(task)
  const app = taskAppUrl(task)
  const list = (items: readonly string[]) =>
    items.map((item) => `<li>${escape(item)}</li>`).join('')
  const others = task.related
    .map((slug) => {
      const other = TASKS.find((t) => t.slug === slug)
      if (!other || other === task) throw new Error(`${task.slug}: no related task ${slug}`)
      return other
    })
    .map(
      (t) =>
        `<li><a class="inline-flex min-h-11 items-center rounded-full border border-rule px-4 text-sm text-ink hover:bg-ink/[0.06]" href="${taskUrl(t)}">${escape(t.heading)}</a></li>`,
    )
    .join('')
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="${THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    <title>${escape(task.title)} · Collated</title>
    <meta name="description" content="${escape(task.description)}" />
    <link rel="icon" href="${APP_URL}favicon.svg" type="image/svg+xml" />
    <link rel="canonical" href="${ORIGIN}${url}" />
    ${jsonLd(taskData(task))}
    ${shareTags({ title: `${task.title} · Collated`, description: task.description, url })}
    <script src="${APP_URL}theme.js"></script>
    <script src="${APP_URL}analytics.js" defer></script>
    ${COUNTER_SCRIPT}${task.ready === 'scan' ? '' : `\n    <script src="${APP_URL}task-drop.js" defer></script>`}
    ${fontPreloads(fonts)}
    <link rel="stylesheet" href="${css}" />
  </head>
  <body>
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2">Skip to content</a>
    ${siteHeader()}
    <main id="main" class="mx-auto flex max-w-6xl flex-col gap-14 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <section class="grid items-center gap-x-14 gap-y-8 lg:grid-cols-2 lg:gap-y-6">
        <div class="flex flex-col items-start gap-6 lg:col-start-1 lg:self-end">
          <h1 class="text-display font-semibold text-ink">${escape(task.heading)}</h1>
          <p class="max-w-xl text-lg leading-relaxed text-ink-muted">${escape(task.lead)}</p>
        </div>
        <div${task.ready === 'scan' ? '' : ' data-drop-zone'} class="task-drop relative lg:col-start-2 lg:row-span-2 lg:row-start-1 flex flex-col items-center gap-5 overflow-hidden rounded-[1.75rem] border ${task.ready === 'scan' ? 'border-rule' : 'border-dashed border-control/70'} bg-[radial-gradient(ellipse_at_50%_35%,var(--c-glow),transparent_70%)] px-6 pt-10 pb-12 text-center sm:pt-12">
          ${SHEETS}
          <p class="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">${escape(task.ready === 'scan' ? 'Scan pages with your phone’s camera' : task.drop)}</p>
          <a href="${app}"${task.ready === 'scan' ? '' : ' data-task-drop'} class="min-h-12 px-6 text-base ${BUTTON}">${escape(task.ready === 'scan' ? 'Open the scanner' : task.action)}</a>
          ${task.ready === 'scan' ? '' : '<p class="label text-ink-faint">PDF · JPEG · PNG · HEIC · TIFF · WebP · AVIF · GIF</p>\n          <p data-drop-status role="status" class="text-sm text-ink-muted empty:hidden"></p>'}
        </div>
        <div class="lg:col-start-1 lg:row-start-2 lg:self-start">${renderToStaticMarkup(createElement(ProofStrip))}</div>
      </section>
      <section aria-labelledby="how" class="flex flex-col gap-6">
        <h2 id="how" class="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">How it works</h2>
        <ol class="grid gap-4 sm:grid-cols-2 ${task.steps.length > 3 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}">${task.steps
          .map(
            (step, i) =>
              `<li id="step-${String(i + 1)}" class="rounded-[1.125rem] bg-paper p-6 shadow-panel"><p class="label text-accent">${String(i + 1).padStart(2, '0')}</p><p class="mt-3 text-sm leading-relaxed text-ink">${escape(step)}</p></li>`,
          )
          .join('')}</ol>
      </section>
      <div class="grid gap-10 lg:grid-cols-2 lg:gap-14">
        <section aria-labelledby="know" class="doc">
          <h2 id="know">Good to know</h2>
          <ul>${list(task.notes)}</ul>
          <p>More in the guide: <a href="${DOCS_URL}${task.guide.slug}/">${escape(task.guide.label)}</a>.</p>
        </section>
        <section aria-labelledby="questions" class="doc">
          <h2 id="questions">Questions</h2>
          ${taskQuestions(task)
            .map(
              (q) =>
                `<details class="task-question"><summary>${escape(q.question)}</summary><p>${escape(q.answer)}</p></details>`,
            )
            .join('')}
        </section>
      </div>
      <section aria-labelledby="private" class="rounded-[1.125rem] bg-paper p-6 shadow-panel">
        <h2 id="private" class="text-lg font-semibold tracking-tight text-ink">Your files stay on this device</h2>
        <p class="mt-1.5 text-sm leading-relaxed text-ink-muted">Collated builds the PDF in your browser. Nothing you add is uploaded: there is no server that sees your files, no account and no cookies, only daily totals of visits and a few things done here, such as saving a PDF, with nothing about you. Once it has loaded it works offline, and it’s open source under the MIT licence, so anyone can check. <a class="py-[0.1875rem] underline" href="${PRIVACY_URL}">Privacy notice</a></p>
      </section>
      <nav aria-labelledby="more">
        <h2 id="more" class="label mb-3 text-ink-faint">More with Collated</h2>
        <ul class="flex flex-wrap gap-2">${others}</ul>
      </nav>
    </main>
    <footer class="border-t border-rule">
      <div class="${FOOTER_GRID}">${footerHtml()}</div>
    </footer>
  </body>
</html>
`
  return { url, title: task.title, html }
}

const TOOLS_TITLE = 'All tools'
const TOOLS_DESCRIPTION =
  'Every PDF and scan tool in Collated, grouped by job: convert, organise pages, scan, sign, protect and print. Free, in your browser, nothing uploaded.'

/**
 * The All tools page (#203): every task page, grouped by job, each with its
 * one-line summary. Plain HTML that reads without JavaScript; /tool-search.js
 * (src/toolSearch.ts) shows the search field and filters as you type.
 */
export const renderToolsPage = (css: string, fonts: readonly string[] = []): RenderedPage => {
  const groups = TOOL_GROUPS.map((group) => {
    const tasks = TASKS.filter((t) => t.group === group.id)
    if (!tasks.length) throw new Error(`docs-site: no tools in ${group.id}`)
    const items = tasks
      .map(
        (t) =>
          `<li data-tool="${escape([t.heading, t.summary, t.keywords ?? '', t.title, t.description, group.label, t.slug.replace(/-/g, ' ')].join(' '))}"><a class="tool-card flex h-full min-h-11 flex-col gap-1 rounded-[1.125rem] bg-paper p-5 shadow-panel hover:bg-[color-mix(in_oklab,var(--c-paper),var(--c-ink)_5%)]" href="${taskUrl(t)}"><span class="font-medium text-ink">${escape(t.heading)}</span><span class="text-sm leading-relaxed text-ink-muted">${escape(t.summary)}</span></a></li>`,
      )
      .join('')
    return `<section aria-labelledby="${group.id}" data-tool-group class="flex flex-col gap-4">
        <h2 id="${group.id}" class="text-xl font-semibold tracking-tight text-ink">${escape(group.label)}</h2>
        <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">${items}</ul>
      </section>`
  }).join('\n      ')
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="${THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    <title>${TOOLS_TITLE} · Collated</title>
    <meta name="description" content="${escape(TOOLS_DESCRIPTION)}" />
    <link rel="icon" href="${APP_URL}favicon.svg" type="image/svg+xml" />
    <link rel="canonical" href="${ORIGIN}${TOOLS_URL}" />
    ${shareTags({ title: `${TOOLS_TITLE} · Collated`, description: TOOLS_DESCRIPTION, url: TOOLS_URL })}
    <script src="${APP_URL}theme.js"></script>
    <script src="${APP_URL}analytics.js" defer></script>
    ${COUNTER_SCRIPT}
    <script src="${APP_URL}tool-search.js" defer></script>
    ${fontPreloads(fonts)}
    <link rel="stylesheet" href="${css}" />
  </head>
  <body>
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2">Skip to content</a>
    ${siteHeader({ tools: true })}
    <main id="main" class="mx-auto flex max-w-6xl flex-col gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div class="flex flex-col items-start gap-5">
        <h1 class="text-display font-semibold text-ink">${TOOLS_TITLE}</h1>
        <p class="max-w-2xl text-lg leading-relaxed text-ink-muted">Everything Collated does with PDFs, photos and scans. Each tool opens Collated ready for that job, and all of them run in your browser, so your files stay on this device.</p>
        <div data-tool-search hidden class="flex w-full max-w-md flex-col gap-2">
          <label for="tool-search" class="text-sm font-medium text-ink">Search tools</label>
          <input id="tool-search" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-keyshortcuts="/" aria-describedby="tool-count" class="tool-search min-h-12 w-full rounded-full border border-control bg-paper px-5 text-base text-ink placeholder:text-ink-faint" placeholder="Try “combine” or “HEIC”" />
          <p id="tool-count" data-tool-count role="status" class="text-sm text-ink-muted">${String(TASKS.length)} tools</p>
        </div>
      </div>
      ${groups}
      <p data-tool-none hidden class="text-ink-muted">Try other words, or <a class="underline" href="${DOCS_URL}">look in the guide</a>: some jobs are a setting rather than a tool of their own.</p>
      <p class="max-w-2xl text-sm leading-relaxed text-ink-muted">Can’t find what you need? See <a class="py-[0.1875rem] underline" href="${COMPARE_URL}#what-collated-doesnt-do-yet">what Collated doesn’t do yet</a>, and how it compares with the upload sites.</p>
    </main>
    <footer class="border-t border-rule">
      <div class="${FOOTER_GRID}">${footerHtml()}</div>
    </footer>
  </body>
</html>
`
  return { url: TOOLS_URL, title: TOOLS_TITLE, html }
}

/**
 * The page for an address that isn't one (#183), served by Vercel with
 * status 404 for any path nothing else matches, so at any depth: every URL
 * in it is absolute. Not counted and not indexed.
 */
export const renderNotFound = (css: string, fonts: readonly string[] = []): string => {
  const tasks = TASKS.map(
    (t) =>
      `<li><a class="inline-flex min-h-11 items-center rounded-full border border-rule px-4 text-sm text-ink hover:bg-ink/[0.06]" href="${taskUrl(t)}">${escape(t.heading)}</a></li>`,
  ).join('')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="${THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    <title>Page not found · Collated</title>
    <meta name="robots" content="noindex" />
    <link rel="icon" href="${APP_URL}favicon.svg" type="image/svg+xml" />
    <script src="${APP_URL}theme.js"></script>
    ${fontPreloads(fonts)}
    <link rel="stylesheet" href="${css}" />
  </head>
  <body>
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2">Skip to content</a>
    ${siteHeader()}
    <main id="main" class="mx-auto flex max-w-3xl flex-col gap-10 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <section class="flex flex-col items-start gap-6">
        <p class="label text-accent">404</p>
        <h1 class="text-display font-semibold text-ink">Page not found</h1>
        <p class="max-w-xl text-lg leading-relaxed text-ink-muted">There’s nothing at this address. The link may have a typo, or the page may have moved. Collated itself is one click away.</p>
        <a href="${APP_URL}" class="min-h-12 px-6 text-base ${BUTTON}">Open Collated</a>
      </section>
      <nav aria-labelledby="tools">
        <h2 id="tools" class="label mb-3 text-ink-faint">Or go straight to a tool</h2>
        <ul class="flex flex-wrap gap-2">${tasks}</ul>
      </nav>
      <p class="text-ink-muted">How everything works is in the <a class="py-[0.1875rem] underline" href="${DOCS_URL}">guide</a>.</p>
    </main>
    <footer class="border-t border-rule">
      <div class="${FOOTER_GRID}">${footerHtml()}</div>
    </footer>
  </body>
</html>
`
}

/** The drop zone's drawing: three sheets, as on the landing view (Chrome.tsx). */
const sheet = (place: string, lines: number) =>
  `<div class="sheet absolute flex flex-col gap-[6%] overflow-hidden p-[11%] ${place}">${[
    'w-[92%]',
    'w-full',
    'w-[86%]',
    'w-[97%]',
    'w-[74%]',
    'w-full',
    'w-[90%]',
    'w-[95%]',
    'w-[62%]',
    'w-full',
    'w-[88%]',
  ]
    .slice(0, lines)
    .map((w) => `<span class="h-[3%] min-h-1 rounded-full bg-[#2a2c31]/55 ${w}"></span>`)
    .join('')}</div>`
const SHEETS = `<div class="relative h-32 w-48 sm:h-52 sm:w-72" aria-hidden="true">${sheet('top-4 left-3 aspect-[17/22] h-[82%] -rotate-[9deg]', 11)}${sheet('top-6 right-2 aspect-[17/22] h-[82%] rotate-[8deg]', 8)}${sheet('top-0 left-1/2 aspect-[17/22] h-[92%] -translate-x-1/2', 11)}</div>`

/** Every public page, for search engines: the app, All tools, the task pages and the docs. */
export const sitemap = () => {
  const urls = [APP_URL, TOOLS_URL, ...TASKS.map(taskUrl), ...PAGES.map((p) => p.url)]
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${ORIGIN}${url}</loc></url>`).join('\n')}
</urlset>
`
}

/**
 * /llms.txt (#207, llmstxt.org): what Collated is and does, for AI search
 * tools, built from TASKS and PAGES like the sitemap, never kept by hand.
 * One line per tool under its All tools group, then the guide and the
 * notices, each with its own page's first sentence.
 */
export const llmsTxt = () => {
  // The guide's own contents list says what each guide page is for, better
  // than a page's first sentence: "- [Keyboard](guide/keyboard.md): every shortcut."
  const contents = new Map(
    [
      ...readFileSync(join(ROOT, 'docs', 'guide.md'), 'utf8').matchAll(
        /^- \[[^\]]+\]\(([^)]+\.md)\): (.+)$/gm,
      ),
    ].map(([, source = '', about = '']) => [
      source,
      about.charAt(0).toUpperCase() + about.slice(1),
    ]),
  )
  const line = (title: string, url: string, about: string) =>
    `- [${title}](${ORIGIN}${url}): ${about}`
  const tools = TOOL_GROUPS.map((group) =>
    [
      `## ${group.label}`,
      '',
      ...TASKS.filter((t) => t.group === group.id).map((t) =>
        line(t.heading, taskUrl(t), t.summary),
      ),
    ].join('\n'),
  )
  const docs = (['Guide', 'Legal'] as const).map((group) =>
    [
      `## ${group === 'Guide' ? 'Guide' : 'Privacy and terms'}`,
      '',
      ...PAGES.filter((p) => p.group === group).map((p) => {
        const { title, description } = pageText(p)
        // Every guide page is in the guide's contents (and says what it's for there).
        const about = contents.get(p.source)
        if (group === 'Guide' && p.url !== DOCS_URL && !about) {
          throw new Error(`docs-site: guide.md's contents have no line for ${p.source}`)
        }
        return line(title, p.url, about ?? clip(description))
      }),
    ].join('\n'),
  )
  return `# Collated

> Collated is a free, open-source PDF tool that works in the web browser: it turns photos, scans and PDFs into one PDF, and converts, organises, scans, signs, blacks out, protects and prints them. Files are never uploaded.

- **Files stay on the device.** Everything is done in the browser; nothing you add is uploaded, and the page may only connect to its own site. There is no account and no cookie, it costs nothing, and once loaded it works offline. [Check it yourself](${ORIGIN}${CHECK_URL}) shows how to see this in your own browser.
- **What is counted, and why.** Page views and visits (Vercel Web Analytics records the page, the referring site, the browser, the device type and the city, with no cookie), and which features are used, by name only, such as "a PDF saved", to learn whether people use Collated and what to work on next. Never files, their names, the words in them, settings or anything typed. See [what we count, and why](${ORIGIN}${PRIVACY_URL}#what-we-count-and-why).
- **Open source.** MIT licence, [source on GitHub](${SOURCE_URL}). Made by Matt Black.
- **Use it:** [${ORIGIN}${APP_URL}](${ORIGIN}${APP_URL}), or [All tools](${ORIGIN}${TOOLS_URL}) to find a job.

${[...tools, ...docs].join('\n\n')}
`
}

/**
 * A static page's own script as one classic file, as service-worker.ts
 * builds sw.js: the task pages' drop zone (#185, src/taskDrop.ts, which shares
 * the inbox's names with the app, sw/routes.ts) and All tools' search (#203).
 * They carry nothing else of the app.
 */
const buildScript = async (entry: string) => {
  const { rolldown } = await import('rolldown')
  const bundle = await rolldown({
    input: join(ROOT, 'src', entry),
    platform: 'browser',
    logLevel: 'warn',
  })
  try {
    const { output } = await bundle.generate({ format: 'iife', minify: true })
    const [chunk, ...rest] = output
    if (rest.some((o) => o.type === 'chunk')) {
      throw new Error(`docs-site: ${entry} must build to a single script`)
    }
    return chunk.code
  } finally {
    await bundle.close()
  }
}

export const buildTaskDrop = () => buildScript('taskDropEntry.ts')
export const buildToolSearch = () => buildScript('toolSearchEntry.ts')

const ROOT_DIV = '<div id="root"></div>'

/**
 * index.html with the landing view already in its root (#180): the heading,
 * the words and the links are there before any script runs, for search
 * engines, link previews and phones still loading the app. React replaces
 * it when it mounts.
 */
export const prerenderHome = (html: string) => {
  if (!html.includes(ROOT_DIV)) throw new Error('docs-site: index.html has no empty #root')
  return html.replace(
    ROOT_DIV,
    `<div id="root">${renderToStaticMarkup(createElement(LandingShell))}</div>`,
  )
}

/** The home page's JSON-LD (#182), described in its own meta description. */
export const homeData = (html: string) => {
  const description = /<meta\s+name="description"\s+content="([^"]+)"/.exec(html)?.[1]
  if (!description) throw new Error('docs-site: index.html has no meta description')
  return {
    tag: 'script',
    attrs: { type: 'application/ld+json' },
    children: jsonText(appData(description.replace(/\s+/g, ' '))),
    injectTo: 'head' as const,
  }
}

/** The output file for a URL under the base: `docs/exporting/index.html`. */
const fileFor = (base: string, url: string) => `${url.slice(base.length)}index.html`

export const docsSite = (base: string): Plugin => {
  let cssUrl = `${base}src/index.css`
  const fontsIn = (bundle: Record<string, { fileName: string }>) =>
    Object.values(bundle)
      .map((file) => `${base}${file.fileName}`)
      .filter((url) => PRELOAD_FONT.test(url))
  return {
    name: 'collated-docs-site',
    // Rebuild when a doc changes in dev.
    configureServer(server) {
      server.watcher.add(join(ROOT, 'docs'))
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0]
        const page = PAGES.find((p) => p.url === path)
        const task = TASKS.find((t) => taskUrl(t) === path)
        if (path === `${base}peepless.js`) {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
          res.end(readFileSync(PEEPLESS_JS))
          return
        }
        const script =
          path === `${base}task-drop.js`
            ? buildTaskDrop
            : path === `${base}tool-search.js`
              ? buildToolSearch
              : null
        if (script) {
          void script().then((code) => {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
            res.end(code)
          }, next)
          return
        }
        if (path === `${base}llms.txt`) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end(llmsTxt())
          return
        }
        if (path === `${base}sitemap.xml`) {
          res.setHeader('Content-Type', 'application/xml; charset=utf-8')
          res.end(sitemap())
          return
        }
        if (path === TOOLS_URL) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(renderToolsPage(cssUrl).html)
          return
        }
        if (!page && !task) {
          next()
          return
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(page ? renderPage(page, cssUrl).html : task && renderTaskPage(task, cssUrl).html)
      })
    },
    // The app's own page preloads them too, and is built with the landing
    // view in it (only built pages: dev has no hashes, and renders fast). It
    // says what Collated is (#182) in dev too.
    transformIndexHtml: {
      order: 'post',
      handler: (html, { bundle }) => ({
        html: bundle ? prerenderHome(html) : html,
        tags: [
          ...(bundle
            ? fontsIn(bundle).map((href) => ({
                tag: 'link',
                attrs: { rel: 'preload', href, as: 'font', type: 'font/woff2', crossorigin: true },
                injectTo: 'head' as const,
              }))
            : []),
          homeData(html),
        ],
      }),
    },
    async generateBundle(_options, bundle) {
      // The site's stylesheet is the one index.html's own script brings
      // (src/boot.ts, #184); the app's chunk adds only tipjar's.
      const entry = Object.values(bundle).find((file) => file.type === 'chunk' && file.isEntry)
      const [css, ...more] =
        entry?.type === 'chunk' ? [...(entry.viteMetadata?.importedCss ?? [])] : []
      if (!css || more.length) this.error('docs-site: expected one stylesheet with the page script')
      cssUrl = `${base}${css}`
      const fonts = fontsIn(bundle)
      if (fonts.length !== 2)
        this.error(`docs-site: expected Geist and Geist Mono, found ${fonts.length}`)
      for (const page of PAGES) {
        this.emitFile({
          type: 'asset',
          fileName: fileFor(base, page.url),
          source: renderPage(page, cssUrl, fonts).html,
        })
      }
      for (const task of TASKS) {
        this.emitFile({
          type: 'asset',
          fileName: fileFor(base, taskUrl(task)),
          source: renderTaskPage(task, cssUrl, fonts).html,
        })
      }
      this.emitFile({
        type: 'asset',
        fileName: fileFor(base, TOOLS_URL),
        source: renderToolsPage(cssUrl, fonts).html,
      })
      this.emitFile({ type: 'asset', fileName: '404.html', source: renderNotFound(cssUrl, fonts) })
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() })
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: llmsTxt() })
      this.emitFile({ type: 'asset', fileName: 'task-drop.js', source: await buildTaskDrop() })
      this.emitFile({ type: 'asset', fileName: 'tool-search.js', source: await buildToolSearch() })
      this.emitFile({ type: 'asset', fileName: 'peepless.js', source: readFileSync(PEEPLESS_JS) })
    },
  }
}
