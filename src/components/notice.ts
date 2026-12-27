export interface Notice {
  id: number
  text: string
  /**
   * A short word on something just done (a page removed, a file saved), for
   * people who don't hear the status line: it goes by itself after a while,
   * though not while the pointer or focus is on it, and isn't an alert, as
   * the status line has said it. The next brief one replaces it.
   */
  brief?: boolean
  /** One button beside the words, such as Undo. Using it dismisses the notice. */
  action?: { label: string; run: () => void }
}

/** How long a brief notice stays up when nothing is on it (WCAG 2.2.1: long enough to reach). */
export const BRIEF_MS = 10_000
