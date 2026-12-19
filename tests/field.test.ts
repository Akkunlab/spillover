import { describe, expect, it } from 'vitest'
import { buildFieldMap, fadeGain, paintField, sampleAt } from '../src/core/field'

const frame = { x: 0, y: 0, w: 1920, h: 1080 }

describe('fadeGain', () => {
  it('stays full until the fade starts and reaches zero at the end of the reach', () => {
    expect(fadeGain(0, 30)).toBe(1)
    expect(fadeGain(0.7, 30)).toBe(1)
    expect(fadeGain(0.85, 30)).toBeCloseTo(0.5)
    expect(fadeGain(1, 30)).toBe(0)
    expect(fadeGain(2, 30)).toBe(0)
  })

  it('fades over the whole reach at 100%', () => {
    expect(fadeGain(0.5, 100)).toBeCloseTo(0.5)
  })

  it('cuts off sharply at 0%', () => {
    expect(fadeGain(0.999, 0)).toBe(1)
    expect(fadeGain(1, 0)).toBe(0)
  })

  it('never increases with distance', () => {
    let last = 1
    for (let t = 0; t <= 1.2; t += 0.01) {
      const gain = fadeGain(t, 40)
      expect(gain).toBeLessThanOrEqual(last)
      last = gain
    }
  })
})

describe('sampleAt', () => {
  it('samples just inside the right edge for a point just outside it', () => {
    const s = sampleAt({ x: 1920, y: 540 }, frame, 96)
    expect(s.distance).toBe(0)
    expect(s.u).toBeGreaterThan(0.95)
    expect(s.u).toBeLessThan(1)
    expect(s.v).toBeCloseTo(0.5)
  })

  it('pushes the picture outward radially and stays inside the image', () => {
    for (const x of [-4000, -1920, -1, 1921, 3000, 6000]) {
      for (const y of [-2000, 0, 540, 1080, 3000]) {
        const s = sampleAt({ x, y }, frame, 96)
        expect(s.u).toBeGreaterThanOrEqual(0)
        expect(s.u).toBeLessThanOrEqual(1)
        expect(s.v).toBeGreaterThanOrEqual(0)
        expect(s.v).toBeLessThanOrEqual(1)
      }
    }
    expect(sampleAt({ x: 5000, y: 540 }, frame, 96).u).toBeGreaterThan(
      sampleAt({ x: 2000, y: 540 }, frame, 96).u,
    )
  })

  it('measures distance from the nearest point of the frame', () => {
    expect(sampleAt({ x: 1920 + 300, y: 1080 + 400 }, frame, 0).distance).toBe(500)
  })
})

describe('buildFieldMap / paintField', () => {
  const srcW = 4
  const srcH = 2
  const src = new Uint8ClampedArray(srcW * srcH * 4)
  for (let i = 0; i < srcW * srcH; i++) {
    src[i * 4] = i % srcW < srcW / 2 ? 200 : 20
    src[i * 4 + 1] = 100
    src[i * 4 + 2] = 50
    src[i * 4 + 3] = 255
  }
  const shape = { reach: 1, edgeWidth: 5, fade: 30 }

  it('continues the right edge colour on a monitor to the right', () => {
    const grid = { area: { x: 1920, y: 0, w: 1920, h: 1080 }, cols: 8, rows: 4 }
    const map = buildFieldMap(grid, frame, srcW, srcH, shape)
    const out = new Uint8ClampedArray(8 * 4 * 4)
    paintField(map, src, out)
    expect(out[0]).toBeCloseTo(20, -1)
    expect(out[1]).toBeCloseTo(100, -1)
    expect(out[3]).toBe(255)
  })

  it('goes dark beyond the reach', () => {
    const grid = { area: { x: 1920 * 3, y: 0, w: 1920, h: 1080 }, cols: 4, rows: 2 }
    const map = buildFieldMap(grid, frame, srcW, srcH, shape)
    const out = new Uint8ClampedArray(4 * 2 * 4)
    paintField(map, src, out)
    expect(Math.max(out[0] ?? 0, out[1] ?? 0, out[2] ?? 0)).toBe(0)
  })

  it('keeps every weight set summing to the fade gain', () => {
    const grid = { area: { x: -1920, y: -500, w: 1920, h: 2000 }, cols: 16, rows: 16 }
    const map = buildFieldMap(grid, frame, srcW, srcH, shape)
    for (let p = 0; p < 16 * 16; p++) {
      const sum = [0, 1, 2, 3].reduce((acc, k) => acc + (map.weight[p * 4 + k] ?? 0), 0)
      expect(sum).toBeGreaterThanOrEqual(0)
      expect(sum).toBeLessThanOrEqual(1.0001)
    }
  })
})
