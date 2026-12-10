import type { Asset } from '../core/model'
import { assetStore } from '../import/assetStore'

/**
 * PDF pages that hide something (a layer that's off by default) are
 * exported as the preview draws them, not as vectors: pulling hidden content
 * out of a page's drawing instructions without changing what's shown has too
 * many edge cases to trust with private content. Drawn once per page and
 * kept until Start over.
 */
const cache = new Map<string, Promise<Uint8Array | null>>()

/**
 * The page drawn, if it hides anything (by the preview's own reckoning), or
 * always with `force` (the export's check said it could).
 */
export const layeredImage = (asset: Pick<Asset, 'bytesId' | 'pdfPage'>, force = false) => {
  const key = `${asset.bytesId}:${String(asset.pdfPage ?? 0)}${force ? ':force' : ''}`
  let drawn = cache.get(key)
  if (!drawn) {
    drawn = import('../import/importPdf').then(({ layeredPage }) =>
      layeredPage(assetStore.get(asset.bytesId), asset.pdfPage ?? 0, { force }).then((r) => r.jpeg),
    )
    // A failure shouldn't stick: the next export tries again.
    drawn.catch(() => cache.delete(key))
    cache.set(key, drawn)
  }
  return drawn
}

/** Which pages of each PDF have text of their own, by `bytesId`. */
const hasText = new Map<string, Promise<boolean[]>>()

/**
 * For OCR (#194): a PDF page with no text of its own, such as a scanner's
 * page with no text layer, as a function that draws it to be read (upright
 * and uncropped, as `layeredImage` draws); null if it has text. The page
 * still goes into the file as it is: only its words come from the drawing,
 * which isn't kept (pageWords keeps the words).
 */
export const pictureOnlyPage = async (
  asset: Pick<Asset, 'bytesId' | 'pdfPage'>,
  maxEdge: number,
): Promise<(() => Promise<Uint8Array>) | null> => {
  const key = asset.bytesId
  let known = hasText.get(key)
  if (!known) {
    known = import('../import/importPdf').then(({ pagesWithText }) =>
      pagesWithText(assetStore.get(asset.bytesId)),
    )
    known.catch(() => hasText.delete(key))
    hasText.set(key, known)
  }
  // A page that can't be checked keeps what it has, as before.
  const found = await known.catch(() => null)
  if (found?.[asset.pdfPage ?? 0] !== false) return null
  return () =>
    import('../import/importPdf')
      .then(({ layeredPage }) =>
        layeredPage(assetStore.get(asset.bytesId), asset.pdfPage ?? 0, {
          force: true,
          maxEdge,
          annotations: false,
        }),
      )
      .then(({ jpeg }) => {
        if (!jpeg) throw new Error('A PDF page couldn’t be drawn to read its text.')
        return jpeg
      })
}

/** Forgets every drawn page (Start over). */
export const forgetLayered = () => {
  cache.clear()
  hasText.clear()
}

/**
 * Forgets the pages drawn because they had to be (`force`), which PDF/A
 * (#116) does to every PDF page: kept, they'd hold about 1 MB each for the
 * rest of the visit. Pages drawn for hiding a layer stay.
 */
export const forgetForced = () => {
  for (const key of cache.keys()) if (key.endsWith(':force')) cache.delete(key)
}
