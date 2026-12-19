const mix = (a: number, b: number, t: number): number => a + (b - a) * t

const blend = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

const SKY_TOP = [28, 30, 92] as const
const SKY_HORIZON = [250, 140, 70] as const
const SEA = [16, 40, 84] as const
const SUN = [255, 236, 180] as const
const LEFT_TINT = [190, 40, 150] as const
const RIGHT_TINT = [20, 170, 170] as const

export const sampleImage = (w: number, h: number): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(w * h * 4)
  const horizon = 0.6
  for (let y = 0; y < h; y++) {
    const ny = (y + 0.5) / h
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5) / w
      let color =
        ny < horizon
          ? blend(SKY_TOP, SKY_HORIZON, (ny / horizon) ** 1.6)
          : blend(SEA, SKY_HORIZON, Math.max(0, 0.35 - Math.abs(nx - 0.5)) * (1 - ny))
      const sun = Math.hypot((nx - 0.5) * (w / h), ny - 0.5)
      if (sun < 0.12) color = blend(color, SUN, 1 - (sun / 0.12) ** 4)
      if (nx < 0.25) color = blend(color, LEFT_TINT, ((0.25 - nx) / 0.25) * 0.7)
      if (nx > 0.75) color = blend(color, RIGHT_TINT, ((nx - 0.75) / 0.25) * 0.7)
      const i = (y * w + x) * 4
      data[i] = color[0]
      data[i + 1] = color[1]
      data[i + 2] = color[2]
      data[i + 3] = 255
    }
  }
  return data
}
