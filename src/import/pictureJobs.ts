import type { Redaction } from '../core/model'
import { bestShift, changedAreas, overlay, type Grey, type Shift } from '../core/pictureDiff'
import type { PictureRequest, PictureResponse } from './pictureProtocol'

/**
 * Runs core/pictureDiff.ts in its own worker for one comparison (#217), so
 * the tab stays responsive. If the worker can't start (a tab opened before a
 * deploy asks for a file that's gone), the same work runs here instead.
 */
export const pictureJobs = () => {
  let worker: Worker | null = null
  try {
    worker = new Worker(new URL('./pictureDiff.worker.ts', import.meta.url), {
      type: 'module',
      name: 'collated-compare',
    })
  } catch {
    worker = null
  }
  const ask = (request: PictureRequest): Promise<PictureResponse> => {
    const w = worker
    if (!w) return Promise.resolve(here(request))
    return new Promise((resolve) => {
      w.onmessage = ({ data }: MessageEvent<PictureResponse>) => {
        resolve(data.type === 'error' ? here(request) : data)
      }
      w.onerror = (event) => {
        event.preventDefault()
        w.terminate()
        worker = null
        resolve(here(request))
      }
      // Copied, not moved: the fallback may still need them.
      w.postMessage(request)
    })
  }
  return {
    diff: async (
      a: Grey,
      b: Grey,
      reach: number,
    ): Promise<{ shift: Shift; areas: Redaction[] }> => {
      const answer = await ask({ type: 'diff', a, b, reach })
      if (answer.type !== 'diff') throw new Error('The pages couldn’t be compared.')
      return answer
    },
    overlay: async (a: Grey, b: Grey, shift: Shift) => {
      const answer = await ask({ type: 'overlay', a, b, shift })
      if (answer.type !== 'overlay') throw new Error('The pages couldn’t be laid over each other.')
      return answer.rgba
    },
    close: () => {
      worker?.terminate()
      worker = null
    },
  }
}

/** The same work, on this thread. */
const here = (request: PictureRequest): PictureResponse => {
  if (request.type === 'overlay')
    return { type: 'overlay', rgba: overlay(request.a, request.b, request.shift) }
  const shift = bestShift(request.a, request.b, request.reach)
  return { type: 'diff', shift, areas: changedAreas(request.a, request.b, shift) }
}
