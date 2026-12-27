/**
 * Builds the PDF (in the export worker only: pdf-lib stays out of the page).
 * The steps live in core/build/: the shared context, what must be drawn and
 * what kept (plan), embedding, each page, and the finish.
 */
import { imposePdf } from './imposePdf'
import { buildContext } from './build/context'
import { finishDocument, startDocument } from './build/document'
import { makeEmbedder } from './build/embed'
import { writeOutline } from './build/outline'
import { drawPage } from './build/page'
import { checkDrawn, drawnPages, keptAnnotations } from './build/plan'
import type { BuildInput, BuildOptions } from './build/types'

export type { BuildInput, BuildOptions, FlattenJob, ImageJob } from './build/types'
export { FLATTEN_MIN_SCALE } from './build/types'
export { embedGreyPng, imageJob } from './build/images'
export { pageTurns, placement, visibleBox } from './build/placement'
export { PRODUCER, pdfPassword } from './build/document'

export const buildPdf = async (input: BuildInput, options: BuildOptions): Promise<Uint8Array> => {
  const now = options.now ?? new Date()
  const { doc, info } = await startDocument(input.settings, now)
  const ctx = buildContext(input, options, doc, now)

  const drawings = await drawnPages(ctx)
  await checkDrawn(ctx, drawings)
  const keeps = await keptAnnotations(ctx, drawings)
  const tools = {
    embed: makeEmbedder(ctx, keeps),
    drawings,
    keeps,
    drawnFields: new Map<string, number>(),
  }

  let wordsWritten = 0
  for (const [index, page] of input.pages.entries()) {
    wordsWritten += await drawPage(ctx, tools, page, index)
    options.onProgress?.(index + 1, input.pages.length)
  }

  if (input.print) {
    await imposePdf(doc, input.print, ctx.standardFont)
  } else if (input.outline?.length) {
    const refs = new Map(input.pages.map((page, i) => [page.id, doc.getPage(i).ref]))
    writeOutline(doc, input.outline, refs)
  }
  return finishDocument(ctx, info, wordsWritten)
}
