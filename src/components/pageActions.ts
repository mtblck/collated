import type { Asset, Mark } from '../core/model'

/**
 * What every inspector for one page can do to it, whatever kind of page it
 * is (a picture, a combined page or a blank one): the inspectors' own action
 * types add what only their kind has. App builds these once (its `pageActions` memo).
 */
export interface PageActions {
  /** Moves it one place earlier or later. */
  onMove: (by: -1 | 1) => void
  onDuplicate: () => void
  onRemove: () => void
  /** Names the section that starts at this page; blank removes it. */
  onSection: (title: string) => void
  /** Puts these signatures on the page (#111), with any pictures new to the document. */
  onMarks: (marks: Mark[], added: Asset[]) => void
  onGestureEnd: () => void
}
