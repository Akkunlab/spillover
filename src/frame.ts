import type { Rect } from './geometry'

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

const BAR_LUMA = 24
const PEAK_DECAY = 0.995
const MIN_CONTENT = 0.25

export const encodeBase64 = (bytes: Uint8ClampedArray): string => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

export const decodeBase64 = (text: string): Uint8ClampedArray => {
  const binary = atob(text)
  const bytes = new Uint8ClampedArray(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export const sampleSize = (aspect: number, longSide: number): { w: number; h: number } =>
  aspect >= 1
    ? { w: longSide, h: Math.max(2, Math.round(longSide / aspect)) }
    : { w: Math.max(2, Math.round(longSide * aspect)), h: longSide }

export const fittedRect = (box: Rect, aspect: number, fit: string): Rect => {
  if (fit === 'fill' || !(aspect > 0)) return box
  const byWidth = box.w / aspect
  const h = fit === 'cover' ? Math.max(box.h, byWidth) : Math.min(box.h, byWidth)
  const w = h * aspect
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}

export const subRect = (frame: Rect, box: Box, w: number, h: number): Rect => ({
  x: frame.x + (box.x0 / w) * frame.w,
  y: frame.y + (box.y0 / h) * frame.h,
  w: ((box.x1 - box.x0) / w) * frame.w,
  h: ((box.y1 - box.y0) / h) * frame.h,
})

export const crop = (data: Uint8ClampedArray, w: number, box: Box): Uint8ClampedArray => {
  const cw = box.x1 - box.x0
  const out = new Uint8ClampedArray(cw * (box.y1 - box.y0) * 4)
  for (let y = box.y0; y < box.y1; y++) {
    const start = (y * w + box.x0) * 4
    out.set(data.subarray(start, start + cw * 4), (y - box.y0) * cw * 4)
  }
  return out
}

const contentRange = (peaks: Float32Array): [number, number] => {
  let start = 0
  while (start < peaks.length && (peaks[start] ?? 0) < BAR_LUMA) start++
  let end = peaks.length
  while (end > start && (peaks[end - 1] ?? 0) < BAR_LUMA) end--
  return end - start < peaks.length * MIN_CONTENT ? [0, peaks.length] : [start, end]
}

export class BarDetector {
  private rows = new Float32Array(0)
  private cols = new Float32Array(0)
  private source = ''

  update(data: Uint8ClampedArray, w: number, h: number, source: string): Box {
    if (source !== this.source || this.rows.length !== h || this.cols.length !== w) {
      this.source = source
      this.rows = new Float32Array(h)
      this.cols = new Float32Array(w)
    }
    for (let y = 0; y < h; y++) this.rows[y] = (this.rows[y] ?? 0) * PEAK_DECAY
    for (let x = 0; x < w; x++) this.cols[x] = (this.cols[x] ?? 0) * PEAK_DECAY
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        const luma = ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0)) / 3
        if (luma > (this.rows[y] ?? 0)) this.rows[y] = luma
        if (luma > (this.cols[x] ?? 0)) this.cols[x] = luma
      }
    }
    const [y0, y1] = contentRange(this.rows)
    const [x0, x1] = contentRange(this.cols)
    return { x0, y0, x1, y1 }
  }
}
