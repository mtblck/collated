/**
 * Stands in for `culori` in the export worker: pdf-lib needs it only to read
 * colour strings for SVG drawing, which Collated never asks for (ADR 0062).
 */
export const converter = () => (): never => {
  throw new Error('Colour strings are not supported in this build.')
}
