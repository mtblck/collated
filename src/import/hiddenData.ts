import {
  earlierVersions,
  extraItems,
  hasJavaScriptAction,
  infoItems,
  type HiddenItem,
} from '../core/hiddenData'
import { findSignatures } from '../core/pdfSignatures'
import { loadPdfJs } from './importPdf'

/** How many entries pdf.js's answer has: a Map in its types, a plain object at times. */
const entries = (found: unknown) =>
  found instanceof Map
    ? found.size
    : found && typeof found === 'object'
      ? Object.keys(found).length
      : 0

/** Annotations that are a page's own machinery, not someone's comment. */
const NOT_COMMENTS = new Set(['Link', 'Widget', 'Popup'])

/**
 * What a PDF carries besides what its pages show (#210, ADR 0043), read with
 * pdf.js on the device: its document information, XMP, comments, form
 * fields, attachments, scripts, signatures and earlier versions. Nothing is sent.
 */
export const inspectPdf = async (bytes: Uint8Array): Promise<HiddenItem[]> => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  try {
    const pdf = await task.promise
    const { info, metadata } = await pdf.getMetadata()
    let comments = 0
    let formFields = 0
    let pageScripts = false
    const attached: string[] = []
    for (let index = 0; index < pdf.numPages; index++) {
      const page = await pdf.getPage(index + 1)
      // 'any': hidden comments and fields too, which the display list leaves out.
      const annotations = (await page.getAnnotations({ intent: 'any' })) as {
        subtype?: string
        actions?: unknown
        file?: { filename?: string }
      }[]
      for (const a of annotations) {
        if (a.subtype === 'Widget') formFields += 1
        else if (a.subtype && !NOT_COMMENTS.has(a.subtype)) comments += 1
        if (a.subtype === 'FileAttachment' && a.file?.filename) attached.push(a.file.filename)
        if (entries(a.actions) > 0) pageScripts = true
      }
      if (entries(await page.getJSActions()) > 0) pageScripts = true
      page.cleanup()
    }
    const attachments: unknown = await pdf.getAttachments()
    const listed =
      attachments instanceof Map
        ? [...attachments.values()]
        : attachments && typeof attachments === 'object'
          ? Object.values(attachments)
          : []
    for (const a of listed as { filename?: unknown }[]) {
      if (typeof a.filename === 'string') attached.push(a.filename)
    }
    // Document scripts, the one run on opening included. pdf.js doesn't
    // report a link's script, so any `/S /JavaScript` action outside a
    // compressed object stream counts too.
    const documentScripts = entries(await pdf.getJSActions()) > 0 || hasJavaScriptAction(bytes)
    return [
      ...infoItems(info as Record<string, unknown>),
      ...extraItems({
        xmp: (metadata as unknown) !== null,
        comments,
        formFields,
        attachments: attached,
        scripts: pageScripts || documentScripts,
        earlierVersions: earlierVersions(bytes),
        signatures: findSignatures(bytes).length,
      }),
    ]
  } finally {
    void task.destroy()
  }
}
