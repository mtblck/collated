import type { Compression } from '../core/compression'
import type { MarkupNote } from '../core/markupNotes'
import type { BuildInput } from '../core/pdf'
import type { PdfImageInfo } from '../core/pdfImages'
import type { SigningDetails, SigningId } from '../core/pdfSign'
import type { SplitPart } from '../core/splitBuild'

export interface ExportRequest {
  input: BuildInput
  /** Bytes per `Asset.bytesId`. Structured-cloned (copied), not transferred: the page keeps its own. */
  bytes: Record<string, Uint8Array>
  /**
   * Builds each part as its own PDF, with the same settings, and answers
   * with one ZIP of them. `input.pages` then holds every page used.
   */
  parts?: SplitPart[]
  /**
   * Signs each PDF built with this ID (#220), the last step, so a size limit
   * counts the signature. The key is a non-extractable CryptoKey, cloned
   * for the worker; it's never stored.
   */
  sign?: { id: SigningId; details: SigningDetails }
}

/**
 * Opens a password-protected PDF with its password and answers with a copy
 * that needs none (#114). The password lives only in this message.
 */
export interface UnlockRequest {
  unlock: { bytes: Uint8Array; password: string }
}

/** Lists the pictures each page of a PDF draws that the export could shrink (#115). */
export interface InspectRequest {
  inspect: { bytes: Uint8Array }
}

/** The newer version of a comparison with each change noted on it (#217). */
export interface MarkupRequest {
  markup: { bytes: Uint8Array; notes: MarkupNote[] }
}

export type ExportResponse =
  | { type: 'progress'; done: number; total: number; attempt: number }
  /** `file` is the PDF, or the ZIP when the request had parts; `compression` is the smallest step any part needed. */
  | { type: 'done'; file: Uint8Array; compression: Compression | null; fits: boolean }
  | { type: 'error'; message: string }
  /** These PDF pages could hide something: draw them and ask again. */
  | { type: 'draw'; assetIds: string[] }
  /** The unlocked copy, for an `UnlockRequest`. */
  | { type: 'unlocked'; file: Uint8Array }
  /** Per page, for an `InspectRequest`. */
  | { type: 'inspected'; pages: PdfImageInfo[][] }
  /** The marked-up copy, for a `MarkupRequest`. */
  | { type: 'marked'; file: Uint8Array }
