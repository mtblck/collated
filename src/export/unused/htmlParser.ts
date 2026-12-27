/**
 * Stands in for `node-html-better-parser` in the export worker: pdf-lib needs
 * it only to embed SVG and to read XFA templates, which Collated never asks
 * for (ADR 0062).
 */
export const parse = (): never => {
  throw new Error('SVG and XFA are not supported in this build.')
}
export const NodeType = { ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8 } as const
