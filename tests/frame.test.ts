import { describe, expect, it } from 'vitest'
import {
  BarDetector,
  crop,
  decodeBase64,
  encodeBase64,
  fittedRect,
  sampleSize,
  subRect,
} from '../src/core/frame'
import { fromParam, toParam } from '../src/core/geometry'

const image = (w: number, h: number, lit: (x: number, y: number) => boolean) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const v = lit(x, y) ? 180 : 4
      data[i] = v
      data[i + 1] = v
      data[i + 2] = v
      data[i + 3] = 255
    }
  }
  return data
}

describe('base64', () => {
  it('round-trips pixel bytes', () => {
    const bytes = new Uint8ClampedArray(70000).map((_, i) => i % 256)
    expect(decodeBase64(encodeBase64(bytes))).toEqual(bytes)
  })
})

describe('sampleSize', () => {
  it('keeps the long side and the aspect ratio', () => {
    expect(sampleSize(16 / 9, 64)).toEqual({ w: 64, h: 36 })
    expect(sampleSize(9 / 16, 64)).toEqual({ w: 36, h: 64 })
  })
})

describe('fittedRect', () => {
  const box = { x: 0, y: 0, w: 1, h: 1 }

  it('letterboxes a wide video with contain', () => {
    const r = fittedRect(box, 2, 'contain')
    expect(r.w).toBeCloseTo(1)
    expect(r.h).toBeCloseTo(0.5)
    expect(r.y).toBeCloseTo(0.25)
  })

  it('overflows with cover', () => {
    const r = fittedRect(box, 2, 'cover')
    expect(r.h).toBeCloseTo(1)
    expect(r.w).toBeCloseTo(2)
    expect(r.x).toBeCloseTo(-0.5)
  })

  it('stretches with fill', () => {
    expect(fittedRect(box, 2, 'fill')).toEqual(box)
  })
})

describe('BarDetector', () => {
  it('finds a picture between black bars', () => {
    const detector = new BarDetector()
    const data = image(64, 36, (_, y) => y >= 5 && y < 31)
    expect(detector.update(data, 64, 36, 'a')).toEqual({ x0: 0, y0: 5, x1: 64, y1: 31 })
  })

  it('keeps the whole frame for a dark scene', () => {
    const detector = new BarDetector()
    const data = image(64, 36, () => false)
    expect(detector.update(data, 64, 36, 'a')).toEqual({ x0: 0, y0: 0, x1: 64, y1: 36 })
  })

  it('remembers bright rows through a dark moment of the same video', () => {
    const detector = new BarDetector()
    detector.update(
      image(64, 36, () => true),
      64,
      36,
      'a',
    )
    const box = detector.update(
      image(64, 36, (_, y) => y >= 10 && y < 26),
      64,
      36,
      'a',
    )
    expect(box).toEqual({ x0: 0, y0: 0, x1: 64, y1: 36 })
  })

  it('forgets when the video changes', () => {
    const detector = new BarDetector()
    detector.update(
      image(64, 36, () => true),
      64,
      36,
      'a',
    )
    const box = detector.update(
      image(64, 36, (_, y) => y >= 10 && y < 26),
      64,
      36,
      'b',
    )
    expect(box).toEqual({ x0: 0, y0: 10, x1: 64, y1: 26 })
  })
})

describe('crop / subRect', () => {
  it('cuts rows and columns and maps the box back to the screen', () => {
    const data = new Uint8ClampedArray(4 * 3 * 4).map((_, i) => Math.floor(i / 4))
    const out = crop(data, 4, { x0: 1, y0: 1, x1: 3, y1: 3 })
    expect(Array.from(out.filter((_, i) => i % 4 === 0))).toEqual([5, 6, 9, 10])
    expect(subRect({ x: 0, y: 0, w: 400, h: 300 }, { x0: 1, y0: 1, x1: 3, y1: 3 }, 4, 3)).toEqual({
      x: 100,
      y: 100,
      w: 200,
      h: 200,
    })
  })
})

describe('rect params', () => {
  it('round-trips and rejects junk', () => {
    const r = { x: -1920, y: 0, w: 1920, h: 1080 }
    expect(fromParam(toParam(r))).toEqual(r)
    expect(fromParam('1,2,3')).toBeNull()
    expect(fromParam('0,0,0,10')).toBeNull()
    expect(fromParam(null)).toBeNull()
  })
})
