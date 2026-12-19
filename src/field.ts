import { centerOf, type Point, type Rect } from './geometry'
import { reachInPixels } from './layout'

export interface FieldShape {
  reach: number
  edgeWidth: number
  fade: number
}

export interface FieldGrid {
  area: Rect
  cols: number
  rows: number
}

export interface FieldMap {
  cols: number
  rows: number
  srcW: number
  srcH: number
  index: Int32Array
  weight: Float32Array
}

export interface Sample {
  u: number
  v: number
  distance: number
}

export const fadeGain = (t: number, fade: number): number => {
  if (t >= 1) return 0
  const start = 1 - fade / 100
  if (t <= start) return 1
  const x = (t - start) / (1 - start)
  return 1 - x * x * (3 - 2 * x)
}

export const sampleAt = (p: Point, frame: Rect, edgePx: number): Sample => {
  const c = centerOf(frame)
  const distance = Math.hypot(
    Math.max(0, Math.abs(p.x - c.x) - frame.w / 2),
    Math.max(0, Math.abs(p.y - c.y) - frame.h / 2),
  )
  const grow = 2 * (distance + edgePx)
  return {
    u: (p.x - c.x) / (frame.w + grow) + 0.5,
    v: (p.y - c.y) / (frame.h + grow) + 0.5,
    distance,
  }
}

const clampIndex = (value: number, size: number): number => Math.min(size - 1, Math.max(0, value))

export const buildFieldMap = (
  grid: FieldGrid,
  frame: Rect,
  srcW: number,
  srcH: number,
  shape: FieldShape,
): FieldMap => {
  const { area, cols, rows } = grid
  const count = cols * rows
  const index = new Int32Array(count * 4)
  const weight = new Float32Array(count * 4)
  const edgePx = (shape.edgeWidth / 100) * frame.w
  const reachPx = reachInPixels(frame, shape.reach)
  for (let row = 0; row < rows; row++) {
    const y = area.y + ((row + 0.5) / rows) * area.h
    for (let col = 0; col < cols; col++) {
      const x = area.x + ((col + 0.5) / cols) * area.w
      const s = sampleAt({ x, y }, frame, edgePx)
      const gain = fadeGain(s.distance / reachPx, shape.fade)
      const sx = s.u * srcW - 0.5
      const sy = s.v * srcH - 0.5
      const x0 = clampIndex(Math.floor(sx), srcW)
      const y0 = clampIndex(Math.floor(sy), srcH)
      const x1 = clampIndex(x0 + 1, srcW)
      const y1 = clampIndex(y0 + 1, srcH)
      const fx = Math.min(1, Math.max(0, sx - x0))
      const fy = Math.min(1, Math.max(0, sy - y0))
      const i = (row * cols + col) * 4
      index[i] = y0 * srcW + x0
      index[i + 1] = y0 * srcW + x1
      index[i + 2] = y1 * srcW + x0
      index[i + 3] = y1 * srcW + x1
      weight[i] = (1 - fx) * (1 - fy) * gain
      weight[i + 1] = fx * (1 - fy) * gain
      weight[i + 2] = (1 - fx) * fy * gain
      weight[i + 3] = fx * fy * gain
    }
  }
  return { cols, rows, srcW, srcH, index, weight }
}

export const paintField = (map: FieldMap, src: Uint8ClampedArray, out: Uint8ClampedArray): void => {
  const count = map.cols * map.rows
  const { index, weight } = map
  for (let p = 0; p < count; p++) {
    const i = p * 4
    const a = (index[i] ?? 0) * 4
    const b = (index[i + 1] ?? 0) * 4
    const c = (index[i + 2] ?? 0) * 4
    const d = (index[i + 3] ?? 0) * 4
    const wa = weight[i] ?? 0
    const wb = weight[i + 1] ?? 0
    const wc = weight[i + 2] ?? 0
    const wd = weight[i + 3] ?? 0
    for (let ch = 0; ch < 3; ch++) {
      out[i + ch] =
        (src[a + ch] ?? 0) * wa +
        (src[b + ch] ?? 0) * wb +
        (src[c + ch] ?? 0) * wc +
        (src[d + ch] ?? 0) * wd
    }
    out[i + 3] = 255
  }
}
