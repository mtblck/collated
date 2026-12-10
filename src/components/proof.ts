import type { Locale } from './i18n'

/**
 * The privacy proof (#198): four facts anyone can check, where people decide
 * whether to trust Collated with a file: on the home page and every task page
 * (docs-site.ts renders `ProofStrip` in Chrome.tsx). Each must stay true: no file is
 * uploaded (the CSP's connect-src is 'self', and the only requests the app
 * makes are its own program files and the counts docs/privacy.md lists), it
 * costs nothing and needs no account, and once the app has loaded its service
 * worker keeps it working offline. No "watermark" fact: the Watermark a PDF
 * page would read it as the tool not working.
 */
export const PROOF: readonly { term: string; value: string }[] = [
  { term: 'Files uploaded', value: '0 bytes' },
  { term: 'Cost', value: 'Free' },
  { term: 'Account', value: 'None' },
  { term: 'Offline', value: 'Once loaded' },
]

/** The same four facts, per language (#215): Spanish pages show their own. */
export const PROOF_TEXT: Record<Locale, readonly { term: string; value: string }[]> = {
  en: PROOF,
  es: [
    { term: 'Archivos subidos', value: '0 bytes' },
    { term: 'Precio', value: 'Gratis' },
    { term: 'Cuenta', value: 'Ninguna' },
    { term: 'Sin conexión', value: 'Una vez cargado' },
  ],
}
