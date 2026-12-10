// @vitest-environment node
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  PAGES,
  clip,
  headingId,
  homeData,
  llmsTxt,
  prerenderHome,
  renderNotFound,
  renderPage,
  renderTaskPage,
  renderToolsPage,
  sitemap,
  spanishPages,
  taskUrlEs,
} from '../docs-site'
import { HEADER_ROW, THEME_COLOR, WORDMARK, WORDMARK_LINK } from '../src/components/brand'
import {
  CHECK_URL,
  ES_PRIVACY_URL,
  ES_URL,
  FOOTER,
  ORIGIN,
  PRIVACY_URL,
  SHARE_IMAGE,
  SOURCE_URL,
  TOOLS_URL,
} from '../src/components/links'
import { PROOF } from '../src/components/proof'
import {
  TASKS,
  TOOL_GROUPS,
  taskAppUrl,
  taskFrom,
  taskQuestions,
  taskUrl,
} from '../src/components/tasks'

const docs = join(import.meta.dirname, '..', 'docs')
const rendered = PAGES.map((page) => ({
  page,
  ...renderPage(page, '/assets/x.css'),
}))

describe('docs site', () => {
  it('publishes every guide page, and only the listed docs', () => {
    for (const page of PAGES) expect(existsSync(join(docs, page.source)), page.source).toBe(true)
    const guide = readdirSync(join(docs, 'guide')).map((f) => `guide/${f}`)
    for (const file of guide) {
      expect(
        PAGES.some((p) => p.source === file),
        `${file} isn't published`,
      ).toBe(true)
    }
    // Research notes stay internal.
    expect(PAGES.some((p) => p.source === 'research.md')).toBe(false)
  })

  it('turns links between docs into site URLs (a typo would point at GitHub)', () => {
    for (const { page, html } of rendered) {
      const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'))
      for (const [, href = ''] of main.matchAll(/href="([^"]+)"/g)) {
        expect(href, `${page.source} links to ${href}`).not.toMatch(/\.md(#|$)/)
        if (href.startsWith(SOURCE_URL)) expect(href).not.toContain('/docs/')
      }
    }
  })

  it('shares the home page header and preloads its fonts, so the name never shifts between pages', () => {
    const fonts = [
      '/assets/geist-latin-wght-normal-a1.woff2',
      '/assets/geist-mono-latin-wght-normal-b2.woff2',
    ]
    const pages = [
      ...PAGES.slice(0, 2).map((page) => renderPage(page, '/assets/x.css', fonts).html),
      ...TASKS.slice(0, 1).map((task) => renderTaskPage(task, '/assets/x.css', fonts).html),
      renderNotFound('/assets/x.css', fonts),
    ]
    expect(pages).toHaveLength(4)
    // The home page's row, as index.html carries it (#180).
    const home = prerenderHome('<div id="root"></div>')
    const homeRow = home.slice(home.indexOf('<header'), home.indexOf('</header>'))
    const wordmark = /<(span|a)\b[^>]*>Collated<\/\1>/
    expect(homeRow).toMatch(wordmark)
    for (const [i, html] of pages.entries()) {
      expect(html.match(/<header\b/g), `page ${String(i)}`).toHaveLength(1)
      const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'))
      // Everything but the wordmark is the home page's: note, Docs, Source, theme switch.
      const rest = (row: string) =>
        row
          .slice(row.indexOf('>', row.indexOf('<div')) + 1)
          .replace(wordmark, '')
          .replace(' aria-current="page"', '')
      expect(rest(header), `page ${String(i)}`).toBe(rest(homeRow))
      expect(header).toContain(`class="${HEADER_ROW} mx-auto flex max-w-6xl flex-wrap"`)
      expect(header).toContain('data-theme-toggle=""')
      // The same name, as a 44 px link home (#184).
      expect(header).toMatch(
        /<a href="\/" aria-label="Collated home" class="[^"]*min-h-11[^"]*">Collated<\/a>/,
      )
      expect(WORDMARK_LINK).toContain(WORDMARK)
      expect(WORDMARK_LINK).toContain('min-h-11')
      for (const href of fonts) {
        expect(html).toContain(
          `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin />`,
        )
      }
    }
    // Docs is the current page on the guide's first page only.
    expect(pages[0]).toContain('aria-current="page">Docs</a>')
    expect(pages[1]).not.toContain('aria-current="page">Docs</a>')
  })

  it('needs nothing the CSP forbids: no inline scripts, styles or event handlers', () => {
    for (const { page, html } of rendered) {
      const scripts = (html.match(/<script\b[^>]*>/gi) ?? []).map(
        (tag) => /\ssrc="([^"]+)"/.exec(tag)?.[1],
      )
      expect(scripts, page.source).toEqual(['/theme.js', '/peepless.js'])
      expect(html, page.source).not.toMatch(/\son[a-z]+=|<style|\sstyle=/i)
    }
  })

  it('gives each page a title, one h1, a description and lang', () => {
    for (const { page, html, title } of rendered) {
      expect(html).toContain(`<title>${title} · Collated</title>`)
      expect(html.match(/<h1[\s>]/g), page.source).toHaveLength(1)
      expect(html).toMatch(/<meta name="description" content="[^"|]{20,}"/)
      expect(html).toContain('<html lang="en">')
      expect(html).toContain('aria-current="page"')
    }
  })

  it('privacy notice names what is stored and what the host sees', () => {
    const privacy = readFileSync(join(docs, 'privacy.md'), 'utf8')
    for (const fact of ['collated:settings', 'mb-theme', 'IndexedDB', 'Vercel', 'no cookies']) {
      expect(privacy.toLowerCase()).toContain(fact.toLowerCase())
    }
  })
})

describe('task pages (#120)', () => {
  const tasks = TASKS.map((task) => ({ task, ...renderTaskPage(task, '/assets/x.css') }))

  it('each has its own title, description, canonical URL and one h1', () => {
    const seen = { titles: new Set<string>(), descriptions: new Set<string>() }
    for (const { task, html } of tasks) {
      expect(html).toContain(`<title>${task.title} · Collated</title>`)
      expect(html).toContain(
        `<link rel="canonical" href="https://collatedpdf.com/${task.slug}/" />`,
      )
      expect(html.match(/<h1[\s>]/g), task.slug).toHaveLength(1)
      // What a search result shows: long enough to say something, short enough not to be cut.
      expect(task.description.length, task.slug).toBeGreaterThan(80)
      expect(task.description.length, task.slug).toBeLessThanOrEqual(160)
      seen.titles.add(task.title)
      seen.descriptions.add(task.description)
    }
    expect(seen.titles.size).toBe(TASKS.length)
    expect(seen.descriptions.size).toBe(TASKS.length)
  })

  it('opens the app with its task, and the app knows every task', () => {
    for (const { task, html } of tasks) {
      expect(html).toContain(`href="${taskAppUrl(task)}"`)
      expect(taskFrom(new URL(taskAppUrl(task), 'https://collatedpdf.com').search)).toBe(task)
    }
    expect(taskFrom('?task=nonsense')).toBeNull()
    expect(taskFrom('')).toBeNull()
  })

  it('loads only our own scripts, inline nothing, and links only to published pages', () => {
    const published = new Set([
      '/',
      ...PAGES.map((p) => p.url),
      TOOLS_URL,
      ...TASKS.map(taskUrl),
      ...TASKS.map(taskAppUrl),
      ...TASKS.map(taskUrlEs),
    ])
    for (const { task, html } of tasks) {
      // Structured data (#182) is a data block, never run, so the CSP is fine with it.
      const scripts = (html.match(/<script\b[^>]*>/gi) ?? [])
        .filter((tag) => !tag.includes('type="application/ld+json"'))
        .map((tag) => /src="([^"]+)"/.exec(tag)?.[1])
      // The drop zone's script (#185), except where the button opens the scanner.
      expect(scripts, task.slug).toEqual([
        '/theme.js',
        '/analytics.js',
        '/peepless.js',
        ...(task.ready === 'scan' ? [] : ['/task-drop.js']),
      ])
      expect(html, task.slug).not.toMatch(/\son[a-z]+=|<style|\sstyle=/i)
      for (const [, href = ''] of html.matchAll(/href="([^"]+)"/g)) {
        if (/^(https?:|#)/.test(href) || href.startsWith('/assets/') || href === '/favicon.svg')
          continue
        const [path = '', id] = href.split('#')
        expect(published.has(path), `${task.slug} links to ${href}`).toBe(true)
        // A link to a heading lands on one (#199).
        if (id) {
          const target = rendered.find((r) => r.page.url === path)?.html
          expect(target, `${task.slug} links to ${href}`).toContain(`id="${id}"`)
        }
      }
    }
  })

  it('every guide page a task points to exists', () => {
    for (const task of TASKS) {
      expect(existsSync(join(docs, 'guide', `${task.guide.slug}.md`)), task.slug).toBe(true)
    }
  })

  it('are linked from the footer, and listed in the sitemap with every docs page', () => {
    const footer = FOOTER.flatMap((column) => column.links.map((link) => link.href))
    const map = sitemap()
    for (const task of TASKS) {
      expect(footer).toContain(taskUrl(task))
      expect(map).toContain(`<loc>https://collatedpdf.com/${task.slug}/</loc>`)
    }
    for (const page of PAGES) expect(map).toContain(`<loc>https://collatedpdf.com${page.url}</loc>`)
    expect(map).toContain('<loc>https://collatedpdf.com/</loc>')
    expect(readFileSync(join(docs, '..', 'public', 'robots.txt'), 'utf8')).toContain(
      'Sitemap: https://collatedpdf.com/sitemap.xml',
    )
  })
})

describe('llms.txt (#207)', () => {
  const text = llmsTxt()

  it('follows llmstxt.org: one h1, a summary quote, then h2 sections of links', () => {
    const lines = text.split('\n')
    expect(lines[0]).toBe('# Collated')
    expect(lines.filter((l) => l.startsWith('# '))).toHaveLength(1)
    expect(lines[2]).toMatch(/^> .+never uploaded\.$/i)
    for (const l of lines.filter((l) => l.startsWith('- ['))) {
      expect(l).toMatch(/^- \[[^\]]+\]\(https:\/\/collatedpdf\.com\/[^)]*\): \S/)
    }
  })

  it('lists every tool once, under its All tools group, and every published docs page', () => {
    for (const task of TASKS) {
      const entry = `- [${task.heading}](${ORIGIN}${taskUrl(task)}): ${task.summary}`
      expect(text.split(entry)).toHaveLength(2)
      const group = TOOL_GROUPS.find((g) => g.id === task.group)?.label ?? ''
      const section = text.split('\n## ').find((part) => part.startsWith(`${group}\n`))
      expect(section).toContain(entry)
    }
    for (const page of PAGES) expect(text).toContain(`](${ORIGIN}${page.url}): `)
  })

  it('says how files stay on the device and what is counted, with links to check', () => {
    expect(text).toContain(`${ORIGIN}${CHECK_URL}`)
    expect(text).toContain(`${ORIGIN}${PRIVACY_URL}#what-we-count-and-why`)
    expect(text).toContain(SOURCE_URL)
    expect(text).toMatch(/never files, their names/i)
  })
})

describe('Comparison page (#205)', () => {
  const spec = PAGES.find((p) => p.url === '/docs/compare/')
  if (!spec) throw new Error('no comparison page in PAGES')
  const { html } = renderPage(spec, '/assets/x.css')
  const body = html.slice(html.indexOf('<main'), html.indexOf('</main>'))

  it('is dated, and every link out goes to the service it describes or to Collated', () => {
    expect(body).toMatch(/Checked [A-Z][a-z]+ 20\d\d/)
    expect(html).not.toMatch(/name="description" content="Checked/)
    const out = [...body.matchAll(/href="(https:[^"]+)"/g)].map(
      ([, href = '']) => new URL(href).host,
    )
    expect(out.length).toBeGreaterThan(10)
    for (const host of out) {
      expect([
        'www.ilovepdf.com',
        'smallpdf.com',
        'tools.pdf24.org',
        'www.sejda.com',
        'github.com',
      ]).toContain(host)
    }
  })

  it('says what Collated does not do yet, and names the trademarks', () => {
    expect(body).toContain('id="what-collated-doesnt-do-yet"')
    expect(body).toMatch(/trademarks of their owners/)
  })

  it('is linked from the footer and the All tools page', () => {
    expect(FOOTER.flatMap((c) => c.links.map((l) => l.href))).toContain('/docs/compare/')
    expect(renderToolsPage('/assets/x.css').html).toContain(
      'href="/docs/compare/#what-collated-doesnt-do-yet"',
    )
  })
})

describe('All tools page (#203)', () => {
  const { html, url } = renderToolsPage('/assets/x.css')
  const body = html.slice(html.indexOf('<main'), html.indexOf('</main>'))

  it('lists every task page once, under its group, in TOOL_GROUPS order', () => {
    expect(url).toBe(TOOLS_URL)
    for (const task of TASKS) {
      expect(body.split(`href="${taskUrl(task)}"`).length - 1, task.slug).toBe(1)
    }
    const order = TOOL_GROUPS.map((g) => body.indexOf(`<h2 id="${g.id}"`))
    expect(order.every((at) => at > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    for (const task of TASKS) {
      const group = TOOL_GROUPS.findIndex((g) => g.id === task.group)
      const at = body.indexOf(`href="${taskUrl(task)}"`)
      expect(at > (order[group] ?? Infinity), task.slug).toBe(true)
      expect(at < (order[group + 1] ?? Infinity), task.slug).toBe(true)
    }
  })

  it('reads without JavaScript: the search starts hidden, and the page loads only its own script', () => {
    expect(body).toMatch(/<div data-tool-search hidden/)
    expect(body).toMatch(/<p data-tool-none hidden/)
    const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
    expect(scripts).toEqual(['/theme.js', '/analytics.js', '/peepless.js', '/tool-search.js'])
    expect(html).not.toMatch(/\son[a-z]+=|<style|\sstyle=/i)
  })

  it('is in the header, the footer and the sitemap, with Tools as the current page here', () => {
    expect(html).toMatch(/<a[^>]*href="\/tools\/"[^>]*aria-current="page"[^>]*>Tools<\/a>/)
    expect(FOOTER[0]?.links[0]).toEqual({ label: 'All tools', href: TOOLS_URL })
    expect(sitemap()).toContain(`<loc>${ORIGIN}${TOOLS_URL}</loc>`)
    for (const { html: page } of rendered) expect(page).toContain(`href="${TOOLS_URL}"`)
  })

  it('gives each tool a short summary of its own', () => {
    const summaries = TASKS.map((t) => t.summary)
    expect(new Set(summaries).size).toBe(TASKS.length)
    for (const s of summaries) {
      expect(s.length, s).toBeLessThanOrEqual(60)
      expect(s, s).toMatch(/\.$/)
    }
  })
})

describe('share previews (#181)', () => {
  /** A page's meta tags, by property or name. */
  const metaOf = (html: string) =>
    new Map(
      [...html.matchAll(/<meta\s+(?:property|name)="([^"]+)"\s+content="([^"]*)"\s*\/>/g)].map(
        ([, key = '', value = '']) => [key, value],
      ),
    )
  const pages = [
    ...PAGES.map((page) => ({ url: page.url, html: renderPage(page, '/assets/x.css').html })),
    ...TASKS.map((task) => ({
      url: taskUrl(task),
      html: renderTaskPage(task, '/assets/x.css').html,
    })),
    {
      url: '/',
      html: readFileSync(join(docs, '..', 'index.html'), 'utf8').replace(/\n\s+/g, ' '),
    },
  ]
  const image = join(docs, '..', 'public', 'og-image.png')

  it('every page has Open Graph and a large Twitter card, with its own title and URL', () => {
    for (const { url, html } of pages) {
      const meta = metaOf(html)
      const title = /<title>([^<]+)<\/title>/.exec(html)?.[1]
      expect(meta.get('og:url'), url).toBe(`${ORIGIN}${url}`)
      expect(meta.get('og:title'), url).toBe(title)
      expect(meta.get('twitter:title'), url).toBe(title)
      expect(meta.get('og:description'), url).toBe(meta.get('description'))
      expect(meta.get('twitter:card'), url).toBe('summary_large_image')
      expect(meta.get('og:image'), url).toBe(SHARE_IMAGE.url)
      expect(meta.get('twitter:image'), url).toBe(SHARE_IMAGE.url)
      expect(meta.get('og:image:alt'), url).toBe(SHARE_IMAGE.alt)
    }
  })

  it('the picture is ours, 1200×630, small, and served from collatedpdf.com', () => {
    const png = readFileSync(image)
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
      SHARE_IMAGE.width,
      SHARE_IMAGE.height,
    ])
    expect(png.length).toBeLessThan(300_000)
    expect(SHARE_IMAGE.url).toBe(`${ORIGIN}/og-image.png`)
  })
})

/** HTML text back to plain text, for the few entities docs-site.ts writes. */
const unescape = (html: string) =>
  html.replace(
    /&(amp|lt|gt|quot|#39);/g,
    (_, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name] ?? '',
  )

describe('heading ids (#199)', () => {
  it('slug headings as GitHub does, so in-page links land', () => {
    expect(headingId('What we count, and why')).toBe('what-we-count-and-why')
    expect(headingId('`Keep` work & more')).toBe('keep-work--more')
    expect(headingId('<script>x</script> PDF/A')).toBe('scriptxscript-pdfa')
    expect(headingId('The collated_work database')).toBe('the-collated_work-database')
    const privacy = rendered.find((r) => r.page.source === 'privacy.md')
    expect(privacy?.html).toContain('<h2 id="what-we-count-and-why">')
    // The privacy proof (#198) links here.
    expect(privacy?.html).toContain('<h2 id="what-the-hosting-sees">')
    expect(privacy?.html).toContain('href="#what-the-hosting-sees"')
  })

  it('every link to a heading, on the same page or another, has one to land on', () => {
    for (const { page, html } of rendered) {
      for (const [, path = '', id = ''] of html.matchAll(/href="([^"#]*)#([^"]+)"/g)) {
        if (/^https?:/.test(path)) continue
        const target = path === '' ? html : rendered.find((r) => r.page.url === path)?.html
        expect(target, `${page.source}: ${path}#${id}`).toContain(`id="${id}"`)
      }
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)
      expect(new Set(ids).size, page.source).toBe(ids.length)
    }
  })
})

describe('structured data (#182)', () => {
  const blocks = (html: string) =>
    [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
      ([, text = '']) => JSON.parse(text) as Record<string, unknown>,
    )

  it('each task page is a how-to with its steps, under the home page', () => {
    for (const task of TASKS) {
      const html = renderTaskPage(task, '/assets/x.css').html
      const [data, ...more] = blocks(html)
      expect(more).toEqual([])
      const [howTo, faq, crumbs] = (data?.['@graph'] ?? []) as Record<string, unknown>[]
      expect(howTo?.['@type']).toBe('HowTo')
      expect(howTo?.name).toBe(task.heading)
      expect(howTo?.url).toBe(`https://collatedpdf.com${taskUrl(task)}`)
      const steps = howTo?.step as { text: string; url: string }[]
      expect(steps.map((s) => s.text)).toEqual(task.steps)
      // Each step's link lands on its list item.
      for (const step of steps) expect(html).toContain(`id="${step.url.split('#')[1] ?? ''}"`)
      // The FAQ is exactly the questions the page shows, in order (#197).
      expect(faq?.['@type']).toBe('FAQPage')
      const asked = (faq?.mainEntity as { name: string; acceptedAnswer: { text: string } }[]).map(
        (q) => ({ question: q.name, answer: q.acceptedAnswer.text }),
      )
      expect(asked).toEqual(taskQuestions(task))
      const shown = [
        ...html.matchAll(
          /<details class="task-question"><summary>([^<]*)<\/summary><p>([^<]*)<\/p><\/details>/g,
        ),
      ].map(([, question = '', answer = '']) => ({ question, answer }))
      expect(
        shown.map((q) => ({ question: unescape(q.question), answer: unescape(q.answer) })),
      ).toEqual(asked)
      expect(crumbs?.['@type']).toBe('BreadcrumbList')
      // Data, not a review: nothing rated.
      expect(html).not.toMatch(/aggregateRating|"review"/)
    }
  })

  it('the home page is a free web application, described as its meta description says', () => {
    const index = readFileSync(join(docs, '..', 'index.html'), 'utf8')
    const tag = homeData(index)
    expect(tag.attrs.type).toBe('application/ld+json')
    const data = JSON.parse(tag.children) as Record<string, unknown>
    expect(data['@type']).toBe('WebApplication')
    expect(data.url).toBe('https://collatedpdf.com/')
    expect(data.offers).toMatchObject({ price: '0' })
    expect(index.replace(/\s+/g, ' ')).toContain(`content="${String(data.description)}"`)
    expect(data.featureList).toEqual(TASKS.map((t) => t.heading))
  })

  it('every task asks its own questions, and none twice (#197)', () => {
    for (const task of TASKS) {
      expect(task.questions.length, task.slug).toBeGreaterThanOrEqual(2)
      const all = taskQuestions(task).map((q) => q.question)
      expect(new Set(all).size, task.slug).toBe(all.length)
      expect(all.length, task.slug).toBeLessThanOrEqual(7)
    }
  })

  it('no text can close the block early', () => {
    const [first] = TASKS
    if (!first) throw new Error('no tasks')
    const task = { ...first, steps: ['</script><script>alert(1)</script>'] }
    const html = renderTaskPage(task, '/assets/x.css').html
    expect(html.match(/<\/script>/g)?.length).toBe((html.match(/<script\b/g) ?? []).length)
  })
})

describe('privacy proof (#198)', () => {
  it('every task page shows the same four facts as the home page, with ways to check them', () => {
    const index = readFileSync(join(docs, '..', 'index.html'), 'utf8')
    const strip = (html: string) =>
      /<dl aria-label="Privacy at a glance"[\s\S]*?<\/p>/.exec(html)?.[0] ?? null
    const home = strip(prerenderHome(index))
    expect(home).not.toBeNull()
    for (const { term } of PROOF) expect(home).toContain(`>${term}</dt>`)
    for (const { value } of PROOF) expect(home).toContain(`>${value}</dd>`)
    for (const task of TASKS) {
      const html = renderTaskPage(task, '/assets/x.css').html
      expect(strip(html), task.slug).toBe(home)
      expect(strip(html)).toContain(`href="${PRIVACY_URL}"`)
      expect(strip(html)).toContain(`href="${SOURCE_URL}"`)
      expect(strip(html)).toContain(`href="${CHECK_URL}"`)
      expect(strip(html)).toContain(`href="${PRIVACY_URL}#what-we-count-and-why"`)
    }
  })
})

describe('not-found page (#183)', () => {
  const html = renderNotFound('/assets/x.css')

  it('is kept out of search, not counted, and works at any depth', () => {
    expect(html).toContain('<meta name="robots" content="noindex" />')
    expect(html).not.toContain('peepless')
    expect(html).not.toContain('rel="canonical"')
    for (const [, url = ''] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      expect(url, url).toMatch(/^(\/|https:|#)/)
    }
  })

  it('has one h1, a way home and every task page', () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1)
    expect(html).toContain('>Open Collated</a>')
    for (const task of TASKS) expect(html).toContain(`href="${taskUrl(task)}"`)
  })
})

describe('site pages on phones (#184)', () => {
  const pages = [
    ...PAGES.map((page) => ({ name: page.source, html: renderPage(page, '/assets/x.css').html })),
    ...TASKS.map((task) => ({ name: task.slug, html: renderTaskPage(task, '/assets/x.css').html })),
  ]

  it('colour the browser bar as the header, light and dark, as the app does', () => {
    const index = readFileSync(join(docs, '..', 'index.html'), 'utf8')
    for (const { name, html } of [...pages, { name: 'index.html', html: index }]) {
      expect(html, name).toContain(
        `content="${THEME_COLOR.light}" media="(prefers-color-scheme: light)"`,
      )
      expect(html, name).toContain(
        `content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)"`,
      )
    }
    const css = readFileSync(join(docs, '..', 'src', 'index.css'), 'utf8')
    // The hex values are --c-ground's: check they're still the colours set there.
    expect(css).toContain('--c-ground: oklch(0.935 0.004 265);')
    expect(css).toContain('--c-ground: oklch(0.19 0.006 265);')
  })

  it('fold the docs contents above the page, and give every docs page a short description', () => {
    for (const { page, html } of PAGES.map((p) => ({ page: p, ...renderPage(p, '/x.css') }))) {
      expect(html, page.source).toContain('<details class="doc-menu mb-8 lg:hidden">')
      expect(html.match(/<nav aria-label="Docs"/g), page.source).toHaveLength(2)
      const description = /<meta name="description" content="([^"]+)"/.exec(html)?.[1] ?? ''
      const text = description
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
      expect(text.length, page.source).toBeLessThanOrEqual(160)
    }
  })

  it('clips descriptions at a sentence, or a word', () => {
    expect(clip('Short.')).toBe('Short.')
    const two = `${'a'.repeat(100)}. ${'b'.repeat(80)}.`
    expect(clip(two)).toBe(`${'a'.repeat(100)}.`)
    const long = `${'word '.repeat(50)}end.`
    const cut = clip(long)
    expect(cut.length).toBeLessThanOrEqual(160)
    expect(cut).toMatch(/word…$/)
  })
})

describe('Spanish pages (#215)', () => {
  const pages = spanishPages('/assets/x.css')
  const english = [
    ...rendered,
    ...TASKS.map((task) => renderTaskPage(task, '/assets/x.css')),
    renderToolsPage('/assets/x.css'),
  ]
  const published = new Set([
    '/',
    ...PAGES.map((p) => p.url),
    TOOLS_URL,
    ...TASKS.map(taskUrl),
    ...TASKS.map(taskAppUrl),
    ...pages.map((p) => p.url),
  ])

  it('are the home, the privacy notice and every task page, each in Spanish with one h1', () => {
    expect(pages.map((p) => p.url)).toEqual([ES_URL, ES_PRIVACY_URL, ...TASKS.map(taskUrlEs)])
    for (const { url, html } of pages) {
      expect(html, url).toContain('<html lang="es">')
      expect(html, url).toContain(`<link rel="canonical" href="${ORIGIN}${url}" />`)
      expect(html.match(/<h1[\s>]/g), url).toHaveLength(1)
      expect(html, url).toContain('Saltar al contenido')
      expect(html, url).not.toMatch(/\son[a-z]+=|<style|\sstyle=/i)
      const description = /<meta name="description" content="([^"]+)"/.exec(html)?.[1] ?? ''
      expect(description.length, url).toBeLessThanOrEqual(160)
    }
  })

  it('pair with their English twins both ways, English by default', () => {
    const twins: [string, string][] = [
      [PRIVACY_URL, ES_PRIVACY_URL],
      ...TASKS.map((task): [string, string] => [taskUrl(task), taskUrlEs(task)]),
    ]
    for (const [en, es] of twins) {
      const tags = [
        `<link rel="alternate" hreflang="en" href="${ORIGIN}${en}" />`,
        `<link rel="alternate" hreflang="es" href="${ORIGIN}${es}" />`,
        `<link rel="alternate" hreflang="x-default" href="${ORIGIN}${en}" />`,
      ]
      for (const html of [
        english.find((p) => p.url === en)?.html,
        pages.find((p) => p.url === es)?.html,
      ]) {
        for (const tag of tags) expect(html, `${en} / ${es}`).toContain(tag)
      }
    }
  })

  it('link only to published pages, and say when a page is only in English', () => {
    for (const { url, html } of pages) {
      for (const [tag = '', href = ''] of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)) {
        if (/^(https?:|#)/.test(href)) continue
        const [path = ''] = href.split('#')
        expect(published.has(path), `${url} links to ${href}`).toBe(true)
        // React writes the attribute hrefLang; HTML doesn't mind the case.
        expect(/hreflang="en"/i.test(tag), `${url}: ${tag}`).toBe(!path.startsWith(ES_URL))
      }
    }
  })

  it('every task page links its Spanish twin through the language switch, and back', () => {
    for (const task of TASKS) {
      const en = english.find((p) => p.url === taskUrl(task))?.html ?? ''
      const es = pages.find((p) => p.url === taskUrlEs(task))?.html ?? ''
      expect(en).toContain(`<a lang="es" hrefLang="es" href="${taskUrlEs(task)}"`)
      expect(es).toContain(`<a lang="en" hrefLang="en" href="${taskUrl(task)}"`)
      expect(es).toContain('<span lang="es" aria-current="true"')
    }
  })

  it('every link to a heading lands, and the Spanish proof links to its own notice', () => {
    for (const { url, html } of pages) {
      for (const [, path = '', id = ''] of html.matchAll(/href="([^"#]*)#([^"]+)"/g)) {
        if (/^https?:/.test(path)) continue
        const target =
          path === ''
            ? html
            : (pages.find((p) => p.url === path) ?? english.find((p) => p.url === path))?.html
        expect(target, `${url}: ${path}#${id}`).toContain(`id="${id}"`)
      }
    }
    const home = pages[0]?.html ?? ''
    expect(home).toContain(`href="${ES_PRIVACY_URL}#qué-contamos-y-por-qué"`)
    expect(home).toContain('id="tools"')
  })

  it('describe themselves from their text, and the notice loads no page views, as in English', () => {
    const notice = pages.find((p) => p.url === ES_PRIVACY_URL)?.html ?? ''
    expect(notice).toMatch(/<meta name="description" content="Collated es una herramienta/)
    expect(notice).not.toContain('analytics.js')
    expect(pages.find((p) => p.url === ES_URL)?.html).toContain('analytics.js')
  })

  it('are in the sitemap', () => {
    const map = sitemap()
    for (const { url } of pages) expect(map).toContain(`<loc>${ORIGIN}${url}</loc>`)
  })
})
