/// <reference lib="webworker" />
/*
 * Compares two pages as pictures (#217) off the main thread, so a long scan
 * doesn't freeze the tab; the work is the pure core/pictureDiff.ts. Loaded
 * the first time pages are compared as pictures.
 */
import { bestShift, changedAreas, overlay } from '../core/pictureDiff'
import type { PictureRequest, PictureResponse } from './pictureProtocol'

declare const self: DedicatedWorkerGlobalScope

const post = (message: PictureResponse, transfer: Transferable[] = []) => {
  self.postMessage(message, transfer)
}

self.onmessage = ({ data }: MessageEvent<PictureRequest>) => {
  try {
    if (data.type === 'diff') {
      const shift = bestShift(data.a, data.b, data.reach)
      post({ type: 'diff', shift, areas: changedAreas(data.a, data.b, shift) })
    } else {
      const rgba = overlay(data.a, data.b, data.shift)
      post({ type: 'overlay', rgba }, [rgba.buffer])
    }
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
