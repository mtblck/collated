import {
  PDFImage,
  PngEmbedder,
  type PDFContext,
  type PDFDocument,
  type PDFRef,
} from '@cantoo/pdf-lib'
import type { Part } from '../geometry'
import { targetPixels, type Compression } from '../compression'
import { contentSize, type Asset, type Page } from '../model'
import { FULL_IMAGE, apply, homography } from '../perspective'
import { readGreyPng } from '../png'
import type { ImageJob } from './types'

/**
 * Embeds an opaque greyscale PNG (a 1-bit fax page, #113) as it is: its
 * compressed data becomes the image stream, read with the same PNG
 * predictors, so it stays 1-bit and keeps its size. pdf-lib's embedPng would
 * expand it to 8-bit RGB first. Null for any other PNG.
 *
 * pdf-lib only accepts its own embedders, so this one is a PngEmbedder in
 * type with its own `embedIntoContext`; embedded at once, it never reaches
 * pdf-lib's PNG decoder.
 */
export const embedGreyPng = async (doc: PDFDocument, bytes: Uint8Array) => {
  const png = readGreyPng(bytes)
  if (!png) return null
  const embedder = Object.assign(Object.create(PngEmbedder.prototype) as PngEmbedder, {
    width: png.width,
    height: png.height,
    embedIntoContext: (context: PDFContext, ref?: PDFRef) => {
      const stream = context.stream(png.data, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: png.width,
        Height: png.height,
        BitsPerComponent: png.bitDepth,
        ColorSpace: 'DeviceGray',
        Filter: 'FlateDecode',
        DecodeParms: {
          Predictor: 15,
          Colors: 1,
          BitsPerComponent: png.bitDepth,
          Columns: png.width,
        },
      })
      if (!ref) return Promise.resolve(context.register(stream))
      context.assign(ref, stream)
      return Promise.resolve(ref)
    },
  })
  const image = PDFImage.of(doc.context.nextRef(), doc, embedder)
  await image.embed()
  return image
}

/**
 * How an image page is stored. Untouched unless it has a filter or the export
 * compresses: B&W stays lossless PNG (text edges), everything else becomes
 * JPEG at the compression's quality (0.9 when only a filter applies).
 */
export const imageJob = (
  asset: Pick<Asset, 'width' | 'height' | 'format'>,
  page: Pick<Page, 'filter'> & Partial<Pick<Page, 'corners' | 'redactions'>>,
  drawnWidthPt: number,
  compression: Compression | null,
  part: Part | null = null,
): ImageJob | null => {
  const { filter } = page
  let corners = page.corners ?? null
  const redactions = page.redactions ?? []
  if (
    asset.format === 'pdf' ||
    (filter === 'original' && !compression && !corners && !part && !redactions.length)
  ) {
    return null
  }
  const full = targetPixels(contentSize(asset, page), drawnWidthPt, compression)
  const share = part ? { x: part.x1 - part.x0, y: part.y1 - part.y0 } : { x: 1, y: 1 }
  if (part && corners) {
    // A rectangle of the flattened page is a quadrilateral of the photo.
    const h = homography(FULL_IMAGE, corners)
    const at = (x: number, y: number) => apply(h, { x, y })
    corners = [
      at(part.x0, part.y0),
      at(part.x1, part.y0),
      at(part.x1, part.y1),
      at(part.x0, part.y1),
    ]
  }
  return {
    filter,
    corners,
    part: corners ? null : part,
    redactions,
    width: Math.max(1, Math.round(full.width * share.x)),
    height: Math.max(1, Math.round(full.height * share.y)),
    // B&W stays lossless; so does a PNG that is only cropped or blacked out.
    format:
      filter === 'bw' || (filter === 'original' && !compression && asset.format === 'png')
        ? 'png'
        : 'jpeg',
    // A crop alone re-encodes at the same quality as other unavoidable re-encodes.
    quality: compression?.quality ?? (filter === 'original' ? 0.92 : 0.9),
  }
}
