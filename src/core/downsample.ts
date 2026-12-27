/**
 * Raw grey or RGB pixels averaged down to `width` × `height` (a box filter:
 * every source pixel counts once), as RGBA. Done in plain arrays rather than
 * on a canvas because the source can be far past the canvas limit.
 */
export const boxDownsample = (
  data: Uint8Array,
  channels: 1 | 3,
  from: { width: number; height: number },
  width: number,
  height: number,
) => {
  const out = new Uint8ClampedArray(width * height * 4)
  const column = new Int32Array(from.width)
  for (let x = 0; x < from.width; x++)
    column[x] = Math.min(width - 1, Math.floor((x * width) / from.width))
  const sums = new Float64Array(width * 3)
  const counts = new Float64Array(width)
  const flush = (row: number) => {
    for (let x = 0; x < width; x++) {
      const n = Math.max(1, counts[x] ?? 0)
      const o = (row * width + x) * 4
      out[o] = (sums[x * 3] ?? 0) / n
      out[o + 1] = (sums[x * 3 + 1] ?? 0) / n
      out[o + 2] = (sums[x * 3 + 2] ?? 0) / n
      out[o + 3] = 255
    }
    sums.fill(0)
    counts.fill(0)
  }
  let current = 0
  for (let y = 0; y < from.height; y++) {
    const row = Math.min(height - 1, Math.floor((y * height) / from.height))
    if (row !== current) {
      flush(current)
      current = row
    }
    const start = y * from.width * channels
    for (let x = 0; x < from.width; x++) {
      const c = column[x] ?? 0
      const i = start + x * channels
      const r = data[i] ?? 0
      sums[c * 3] = (sums[c * 3] ?? 0) + r
      sums[c * 3 + 1] = (sums[c * 3 + 1] ?? 0) + (channels === 3 ? (data[i + 1] ?? 0) : r)
      sums[c * 3 + 2] = (sums[c * 3 + 2] ?? 0) + (channels === 3 ? (data[i + 2] ?? 0) : r)
      counts[c] = (counts[c] ?? 0) + 1
    }
  }
  flush(current)
  return out
}
