import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Skew } from '../core/deskew'
import {
  isVector,
  picturesOf,
  type Asset,
  type Page,
  type QuarterTurns,
  type Slot,
} from '../core/model'
import { describeAutoRotate, uprightTurns, type Osd } from '../core/orientation'
import type { Quad } from '../core/perspective'
import type { Action } from '../core/reducer'
import { STALE_BUILD_MESSAGE, isStaleBuild } from '../lib/staleBuild'

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`

/**
 * Straighten, Crop to paper and Auto-rotate for many pages at once (#70):
 * each reads the pages in the background, then changes them as one undo
 * step, says what it did in the status line, and changes nothing if the
 * document started over meanwhile (`generation` moved).
 */
export const useAutoTools = ({
  pages,
  assets,
  estimateSkew,
  findPaper,
  detectOrientation,
  act,
  notify,
  setStatus,
  generation,
}: {
  pages: readonly Page[]
  assets: Readonly<Record<string, Asset>>
  estimateSkew: (asset: Asset) => Promise<Skew | null>
  findPaper: (asset: Asset) => Promise<Quad | null>
  detectOrientation: (asset: Asset, picture: Slot) => Promise<Osd | null>
  act: (action: Action) => void
  notify: (text: string) => void
  setStatus: (text: string) => void
  generation: RefObject<number>
}) => {
  const [straightening, setStraightening] = useState(false)
  /**
   * Estimates each page's skew from its thumbnail and sets Straighten to
   * level it, as one undo step. Pages with no clear lines are left alone and
   * counted in the status.
   */
  const autoStraighten = useCallback(
    async (ids: string[]) => {
      setStraightening(true)
      setStatus('Looking for lines…')
      const started = generation.current
      try {
        const patches: { id: string; patch: { angle: number } }[] = []
        let unclear = 0
        for (const id of ids) {
          const page = pages.find((p) => p.id === id)
          // A combined page's pictures are straightened before combining.
          const asset = page && !page.sheet ? assets[page.assetId] : undefined
          if (!asset) continue
          const skew = await estimateSkew(asset)
          if (skew) patches.push({ id, patch: { angle: skew.angle } })
          else unclear += 1
          // Let the page paint between pages of a long document.
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
        if (generation.current !== started) return
        act({ type: 'transformPages', patches })
        const one = ids.length === 1
        // One page with no lines gets a visible notice, which is announced
        // itself; the status is cleared so it isn't said twice.
        setStatus(
          one
            ? patches[0]
              ? `Straightened by ${patches[0].patch.angle > 0 ? '+' : ''}${patches[0].patch.angle.toFixed(1)}°.`
              : ''
            : `Straightened ${patches.length} of ${ids.length} pages.${
                unclear === 1
                  ? ' 1 page had no clear lines and was left as it is.'
                  : unclear > 1
                    ? ` ${unclear} pages had no clear lines and were left as they are.`
                    : ''
              }`,
        )
        if (one && !patches[0])
          notify('No clear lines found on this page, so it was left as it is.')
      } finally {
        setStraightening(false)
      }
    },
    [act, assets, estimateSkew, generation, notify, pages, setStatus],
  )

  const [autoCropping, setAutoCropping] = useState(false)
  /**
   * Finds the paper in every photo not yet cropped and crops to it, as one
   * undo step. Pages already cropped keep their corners; pages with no clear
   * sheet are left alone and counted in the status. PDF pages can't be
   * cropped and aren't counted.
   */
  const autoCropAll = useCallback(async () => {
    setAutoCropping(true)
    setStatus('Looking for the paper…')
    const started = generation.current
    try {
      // Combined pages are skipped: their pictures are cropped before combining.
      const photos = pages.filter((p) => {
        const asset = p.sheet ? undefined : assets[p.assetId]
        return asset && !isVector(asset)
      })
      const todo = photos.filter((p) => p.corners === null)
      if (todo.length === 0) {
        setStatus('Every page is already cropped.')
        return
      }
      const patches: { id: string; patch: { corners: Quad } }[] = []
      for (const page of todo) {
        const asset = assets[page.assetId]
        if (!asset) continue
        const corners = await findPaper(asset)
        if (corners) patches.push({ id: page.id, patch: { corners } })
      }
      if (generation.current !== started) return
      act({ type: 'transformPages', patches })
      const unclear = todo.length - patches.length
      const kept = photos.length - todo.length
      setStatus(
        [
          `Cropped ${patches.length} of ${plural(todo.length, 'page')} to the paper.`,
          unclear === 1
            ? '1 page had no clear edges and was left as it is.'
            : unclear > 1
              ? `${unclear} pages had no clear edges and were left as they are.`
              : '',
          kept === 1
            ? '1 page you had already cropped was kept.'
            : kept > 1
              ? `${kept} pages you had already cropped were kept.`
              : '',
        ]
          .filter(Boolean)
          .join(' '),
      )
    } finally {
      setAutoCropping(false)
    }
  }, [act, assets, findPaper, generation, pages, setStatus])

  const [rotating, setRotating] = useState(false)
  /** The pages as they are now, for work that outlasts a render (auto-rotate). */
  const pagesRef = useRef(pages)
  useLayoutEffect(() => {
    pagesRef.current = pages
  }, [pages])
  /**
   * Reads which way up each page's text is and adds the quarter turns that
   * bring it upright, as one undo step. Pages with too little text are left
   * alone; the status names the pages it turned. Opt-in: the first run
   * downloads the orientation engine.
   */
  const autoRotate = useCallback(
    async (ids: string[]) => {
      setRotating(true)
      setStatus('Finding which way up each page is…')
      const started = generation.current
      try {
        // A combined page's pictures are read one by one: an ID card's back
        // can be upside down when its front isn't.
        const found: { id: string; from: readonly QuarterTurns[]; by: (QuarterTurns | null)[] }[] =
          []
        let upright = 0
        let unclear = 0
        for (const id of ids) {
          const page = pages.find((p) => p.id === id)
          if (!page) continue
          const pictures = picturesOf(page)
          const by: (QuarterTurns | null)[] = []
          for (const picture of pictures) {
            const asset = assets[picture.assetId]
            by.push(asset ? uprightTurns(await detectOrientation(asset, picture)) : null)
            if (generation.current !== started) return
          }
          if (by.some((t) => t !== null && t !== 0))
            found.push({ id, from: pictures.map((p) => p.turns), by })
          else if (by.every((t) => t === null)) unclear += 1
          else upright += 1
        }
        // Reading takes seconds a page: a page turned, moved or removed by
        // hand meanwhile keeps what was done to it.
        const now = pagesRef.current
        const patches: { id: string; slot?: number; patch: { turns: QuarterTurns } }[] = []
        const turned: number[] = []
        let kept = 0
        for (const { id, from, by } of found) {
          const index = now.findIndex((p) => p.id === id)
          const page = now[index]
          if (!page) continue
          const pictures = picturesOf(page)
          if (pictures.length !== from.length || pictures.some((p, i) => p.turns !== from[i])) {
            kept += 1
            continue
          }
          from.forEach((turns, slot) => {
            const add = by[slot]
            if (!add) return
            const patch = { turns: ((turns + add) % 4) as QuarterTurns }
            patches.push(page.sheet ? { id, slot, patch } : { id, patch })
          })
          turned.push(index + 1)
        }
        turned.sort((a, b) => a - b)
        act({ type: 'transformPages', patches })
        setStatus(describeAutoRotate({ turned, upright, unclear, kept }))
      } catch (error) {
        if (generation.current !== started) return
        notify(
          isStaleBuild(error)
            ? STALE_BUILD_MESSAGE
            : error instanceof Error
              ? error.message
              : String(error),
        )
        setStatus('')
      } finally {
        setRotating(false)
      }
    },
    [act, assets, detectOrientation, generation, notify, pages, setStatus],
  )

  return { straightening, autoStraighten, autoCropping, autoCropAll, rotating, autoRotate }
}
