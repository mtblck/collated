/** Where Collated points, inside and outside itself. One place, so the app,
 * the docs pages (docs-site.ts) and verify all agree. */
import { TASKS, taskUrl } from './tasks'

const BASE = '/'

export const SOURCE_URL = 'https://github.com/mtblck/collated'
export const ISSUES_URL = 'https://github.com/mtblck/collated/issues'
/** Ko-fi page for donations (#36). */
export const SUPPORT_URL = 'https://ko-fi.com/mtblck'
/** GitHub Sponsors, for monthly support; also in .github/FUNDING.yml. */
export const SPONSORS_URL = 'https://github.com/sponsors/mtblck'

export const APP_URL = BASE
/** collatedpdf.com: canonical URLs, the sitemap and share previews need it whole. */
export const ORIGIN = 'https://collatedpdf.com'
/** The share-preview picture (#181), from the brand kit's social/og-image.png (brand/, ADR 0033). */
export const SHARE_IMAGE = {
  url: `${ORIGIN}${BASE}og-image.png`,
  width: 1200,
  height: 630,
  alt: 'The Collated logo, two stacked pages, over the words “Photos and scans into one PDF, on your device.”',
} as const
/** Every task page, grouped by job, with a search (#203). */
export const TOOLS_URL = `${BASE}tools/`
export const DOCS_URL = `${BASE}docs/`
export const PRIVACY_URL = `${BASE}privacy/`
/** How to check that files never leave the device (#200). */
export const CHECK_URL = `${DOCS_URL}check-it-yourself/`
export const TERMS_URL = `${BASE}terms/`
/** How Collated compares with the upload-based PDF sites (#205). */
export const COMPARE_URL = `${DOCS_URL}compare/`
/** The privacy notice's section on counting (#199). */
export const COUNTED_URL = `${PRIVACY_URL}#what-we-count-and-why`
/** The accessibility statement and who makes Collated (#206). */
export const ACCESSIBILITY_URL = `${DOCS_URL}accessibility/`
export const ABOUT_URL = `${DOCS_URL}about/`

/** The Spanish pages (#215): their home, and the privacy notice in Spanish. */
export const ES_URL = `${BASE}es/`
export const ES_PRIVACY_URL = `${ES_URL}privacy/`
/** The Spanish notice's section on counting; its id is the heading's, as `headingId` makes it. */
export const ES_COUNTED_URL = `${ES_PRIVACY_URL}#qué-contamos-y-por-qué`

export interface FooterLink {
  label: string
  href: string
  /** Leaves the site: opens in a new tab, without a referrer. */
  external?: boolean
  /** On a Spanish page, a page that is only in English (#215). */
  hrefLang?: 'en'
}

/** The footer's columns, on the landing view, every docs page and every task page. */
export const FOOTER: readonly { title: string; links: readonly FooterLink[] }[] = [
  {
    // The task pages (#120): how search finds what Collated does.
    title: 'Tools',
    links: [
      { label: 'All tools', href: TOOLS_URL },
      ...TASKS.map((task) => ({ label: task.heading, href: taskUrl(task) })),
    ],
  },
  {
    title: 'Collated',
    links: [
      { label: 'Open Collated', href: APP_URL },
      { label: 'Docs', href: DOCS_URL },
      { label: 'Who makes Collated', href: ABOUT_URL },
      { label: 'Support Collated', href: SUPPORT_URL, external: true },
    ],
  },
  {
    title: 'Open source',
    links: [
      { label: 'Source code', href: SOURCE_URL, external: true },
      { label: 'Check it yourself', href: CHECK_URL },
      { label: 'Compared with upload sites', href: COMPARE_URL },
      { label: 'Report a problem', href: ISSUES_URL, external: true },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy', href: PRIVACY_URL },
      { label: 'Terms', href: TERMS_URL },
      { label: 'Accessibility', href: ACCESSIBILITY_URL },
    ],
  },
]
