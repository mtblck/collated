/**
 * The header row and wordmark every page shares: the landing view and the
 * workspace (Chrome.tsx), the docs and the task pages (docs-site.ts). One
 * place, so moving between them never shifts the name or the bar's height.
 * The workspace may be wider; the row's height and the name stay the same.
 */

/** The name, set in the UI's own face: semibold, tight, lower case. */
export const WORDMARK = 'text-xl leading-none font-semibold tracking-[-0.03em] text-ink lowercase'

/**
 * 64 px tall, the name centred in it. The phone workspace pins its header
 * by its top padding plus a 44 px name row (Chrome.tsx, -3.375rem): keep
 * that in step if the padding changes. Contents up to 44 px (a touch-size
 * control) fit without growing it; the rule under the docs header is a
 * shadow, so it doesn't add a pixel either.
 */
export const HEADER_ROW =
  'min-h-16 items-center gap-x-4 gap-y-2 max-[359px]:gap-x-2 px-4 py-2.5 sm:px-6'

/** The hairline under a header, drawn outside its box (see HEADER_ROW). */
export const HEADER_RULE = 'shadow-[0_1px_0_var(--c-rule)]'

/**
 * Pinned to the top of the window while the page scrolls under it (the
 * landing view and workspace below lg, the docs and task pages), opaque
 * over the content; add the rule under it (HEADER_RULE) where content
 * passes under. In the wide-screen app the window doesn't scroll, so
 * nothing passes under. Focusing a control in it never scrolls the page:
 * they're always in view, but the page's scroll-padding-top (index.css)
 * covers them. On a short window (a phone on its side, 400% zoom) it scrolls
 * away with the page, which needs every pixel (index.css drops the padding).
 */
export const HEADER_STICKY =
  'sticky top-0 z-20 bg-ground pt-[env(safe-area-inset-top)] [&_*]:scroll-mt-[-100dvh] [@media(max-height:30rem)]:static [@media(max-height:30rem)]:[&_*]:scroll-mt-0'

/**
 * The browser's bar colour (`theme-color`, the manifest's too): the header's
 * --c-ground (index.css) in hex, light and dark, so the bar and the header
 * meet without a seam (#184). Keep in step with index.css.
 */
export const THEME_COLOR = { light: '#e8e9ec', dark: '#121417' } as const

/** The wordmark as a link home on the docs and task pages: a 44 px tap target (#184). */
export const WORDMARK_LINK = `${WORDMARK} inline-flex min-h-11 items-center`
