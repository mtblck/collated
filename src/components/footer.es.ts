/** The Spanish pages' footer (#215), apart from links.ts so the app never carries the Spanish words. */
import {
  ABOUT_URL,
  ACCESSIBILITY_URL,
  APP_URL,
  CHECK_URL,
  COMPARE_URL,
  DOCS_URL,
  ES_PRIVACY_URL,
  ES_URL,
  ISSUES_URL,
  SOURCE_URL,
  SUPPORT_URL,
  TERMS_URL,
  type FooterLink,
} from './links'
import { TASKS } from './tasks'
import { TASKS_ES } from './tasks.es'
/** Says a link on a Spanish page leads to a page in English. */
const EN = ' (en inglés)'

/**
 * The footer on the Spanish pages (#215): the same columns, with the Spanish
 * task pages and notice, and every page that is only in English said so.
 */
export const FOOTER_ES: readonly { title: string; links: readonly FooterLink[] }[] = [
  {
    title: 'Herramientas',
    links: [
      { label: 'Todas las herramientas', href: `${ES_URL}#tools` },
      ...TASKS.map((task) => ({
        label: TASKS_ES[task.slug]?.heading ?? task.heading,
        href: `${ES_URL}${task.slug}/`,
      })),
    ],
  },
  {
    title: 'Collated',
    links: [
      { label: `Abrir Collated${EN}`, href: APP_URL, hrefLang: 'en' },
      { label: `Guía${EN}`, href: DOCS_URL, hrefLang: 'en' },
      { label: `Quién hace Collated${EN}`, href: ABOUT_URL, hrefLang: 'en' },
      { label: 'Apoya Collated', href: SUPPORT_URL, external: true },
    ],
  },
  {
    title: 'Código abierto',
    links: [
      { label: 'Código fuente', href: SOURCE_URL, external: true },
      { label: `Compruébalo por tu cuenta${EN}`, href: CHECK_URL, hrefLang: 'en' },
      { label: `Comparado con otros sitios${EN}`, href: COMPARE_URL, hrefLang: 'en' },
      { label: 'Informar de un problema', href: ISSUES_URL, external: true },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacidad', href: ES_PRIVACY_URL },
      { label: `Términos${EN}`, href: TERMS_URL, hrefLang: 'en' },
      { label: `Accesibilidad${EN}`, href: ACCESSIBILITY_URL, hrefLang: 'en' },
    ],
  },
]
