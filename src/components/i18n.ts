/**
 * Languages of the pages outside the workspace (#215, ADR 0048). English is
 * the default and lives at the root; Spanish pages live under `/es/`. The app
 * itself is still English: these words are for the header, the proof strip,
 * the footer and the static pages that docs-site.ts renders.
 */
export type Locale = 'en' | 'es'

export const LOCALES: readonly Locale[] = ['en', 'es']

/** Where a language's pages start: `/` for English, `/es/` for Spanish. */
export const LOCALE_BASE: Record<Locale, string> = { en: '/', es: '/es/' }

/** Each language named in itself, for the switch between them. */
export const LOCALE_NAME: Record<Locale, string> = { en: 'English', es: 'Español' }

/** The words the shared page parts use, per language. */
export const CHROME = {
  en: {
    home: 'Collated home',
    trust: 'Files stay on this device',
    nav: 'About Collated',
    tools: 'Tools',
    docs: 'Docs',
    source: 'Source',
    sourceNewTab: ' code (opens in a new tab)',
    theme: 'Switch between light and dark',
    proofLabel: 'Privacy at a glance',
    check: 'Check it yourself',
    privacy: 'Privacy notice',
    counted: 'What we count',
    sourceCode: 'Source code',
    newTab: ' (opens in a new tab)',
    language: 'Language',
  },
  es: {
    home: 'Inicio de Collated',
    trust: 'Tus archivos no salen de este dispositivo',
    nav: 'Sobre Collated',
    tools: 'Herramientas',
    docs: 'Guía',
    source: 'Código',
    sourceNewTab: ' fuente (se abre en una pestaña nueva)',
    theme: 'Cambiar entre modo claro y oscuro',
    proofLabel: 'Tu privacidad de un vistazo',
    check: 'Compruébalo por tu cuenta',
    privacy: 'Aviso de privacidad',
    counted: 'Qué contamos',
    sourceCode: 'Código fuente',
    newTab: ' (se abre en una pestaña nueva)',
    language: 'Idioma',
  },
} as const satisfies Record<Locale, unknown>

export type ChromeText = (typeof CHROME)[Locale]
