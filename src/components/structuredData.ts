/**
 * Structured data (#182): JSON-LD that tells search engines what Collated is
 * (a free web app) and what each task page is (a how-to, under the home
 * page). Written into the pages at build time by docs-site.ts as
 * `application/ld+json` blocks, which are data: the browser never runs them,
 * so the CSP's `script-src 'self'` is untouched. Every claim stays true to the
 * app; no ratings or reviews are made up.
 */
import { APP_URL, ORIGIN, SHARE_IMAGE, SOURCE_URL } from './links'
import { TASKS, taskQuestions, taskUrl, type Question, type Task } from './tasks'

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

const APP_ID = `${ORIGIN}${APP_URL}#app`

/** The home page: Collated as a free web application. */
export const appData = (description: string): Json => ({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  '@id': APP_ID,
  name: 'Collated',
  url: `${ORIGIN}${APP_URL}`,
  description,
  applicationCategory: 'UtilitiesApplication',
  operatingSystem: 'Any',
  browserRequirements: 'Requires JavaScript and a current web browser.',
  inLanguage: 'en-GB',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' },
  license: 'https://opensource.org/license/mit',
  codeRepository: SOURCE_URL,
  featureList: TASKS.map((task) => task.heading),
  image: SHARE_IMAGE.url,
})

/**
 * A task page: its how-to, its questions (#197, the same ones the page shows)
 * and where it sits under the home page.
 */
export const taskData = (
  task: Task,
  /** A translation (#215): its address, language, questions and home page. */
  {
    path = taskUrl(task),
    lang = 'en-GB',
    tool = 'Collated, in a web browser',
    questions = taskQuestions(task),
    home = APP_URL,
  }: {
    path?: string
    lang?: string
    tool?: string
    questions?: readonly Question[]
    home?: string
  } = {},
): Json => {
  const url = `${ORIGIN}${path}`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'HowTo',
        '@id': `${url}#how`,
        name: task.heading,
        description: task.description,
        url,
        inLanguage: lang,
        tool: { '@type': 'HowToTool', name: tool },
        estimatedCost: { '@type': 'MonetaryAmount', currency: 'GBP', value: '0' },
        step: task.steps.map((text, i) => ({
          '@type': 'HowToStep',
          position: i + 1,
          text,
          url: `${url}#step-${String(i + 1)}`,
        })),
      },
      {
        '@type': 'FAQPage',
        '@id': `${url}#questions`,
        url,
        inLanguage: lang,
        mainEntity: questions.map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Collated', item: `${ORIGIN}${home}` },
          { '@type': 'ListItem', position: 2, name: task.heading, item: url },
        ],
      },
    ],
  }
}

/** The data as a script element's text: `<` escaped, so nothing in it can close the element early. */
export const jsonText = (data: Json) => JSON.stringify(data).replace(/</g, '\\u003c')

/** A `<script type="application/ld+json">` block. */
export const jsonLd = (data: Json) =>
  `<script type="application/ld+json">${jsonText(data)}</script>`
