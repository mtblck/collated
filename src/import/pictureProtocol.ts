import type { Redaction } from '../core/model'
import type { Grey, Shift } from '../core/pictureDiff'

/** Work for the picture-comparison worker (#217): line up and diff a pair, or lay one over the other. */
export type PictureRequest =
  | { type: 'diff'; a: Grey; b: Grey; reach: number }
  | { type: 'overlay'; a: Grey; b: Grey; shift: Shift }

export type PictureResponse =
  | { type: 'diff'; shift: Shift; areas: Redaction[] }
  | { type: 'overlay'; rgba: Uint8ClampedArray<ArrayBuffer> }
  | { type: 'error'; message: string }
