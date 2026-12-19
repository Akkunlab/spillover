export type Scene = 'dusk' | 'city'

export const SCENE_W = 1920
export const SCENE_H = 1080

type Ctx = OffscreenCanvasRenderingContext2D

const random = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

const profile = (rand: () => number, size: number, roughness: number): number[] => {
  const h = new Array<number>(size + 1).fill(0)
  h[0] = rand()
  h[size] = rand()
  let step = size
  let scale = 1
  while (step > 1) {
    const half = step / 2
    for (let i = half; i < size; i += step) {
      h[i] = ((h[i - half] ?? 0) + (h[i + half] ?? 0)) / 2 + (rand() - 0.5) * scale
    }
    step = half
    scale *= roughness
  }
  const min = Math.min(...h)
  const max = Math.max(...h)
  return h.map((v) => (v - min) / (max - min || 1))
}

interface Ridge {
  base: number
  amp: number
  color: string
  roughness: number
  envelope: (x: number) => number
}

const ridge = (ctx: Ctx, rand: () => number, r: Ridge): void => {
  const steps = 256
  const h = profile(rand, steps, r.roughness)
  ctx.beginPath()
  ctx.moveTo(0, SCENE_H)
  for (let i = 0; i <= steps; i++) {
    const x = i / steps
    ctx.lineTo(x * SCENE_W, r.base - (0.3 + (h[i] ?? 0) * 0.7) * r.amp * r.envelope(x))
  }
  ctx.lineTo(SCENE_W, SCENE_H)
  ctx.closePath()
  ctx.fillStyle = r.color
  ctx.fill()
}

const radial = (
  ctx: Ctx,
  x: number,
  y: number,
  radius: number,
  stops: [number, string][],
): void => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
  for (const [at, color] of stops) g.addColorStop(at, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, SCENE_W, SCENE_H)
}

const linear = (ctx: Ctx, y0: number, y1: number, stops: [number, string][]): void => {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  for (const [at, color] of stops) g.addColorStop(at, color)
  ctx.fillStyle = g
  ctx.fillRect(0, y0, SCENE_W, y1 - y0)
}

const mirror = (ctx: Ctx, line: number, depth: number, alpha: number, blur: number): void => {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.filter = `blur(${blur}px)`
  ctx.translate(0, line * 2)
  ctx.scale(1, -1)
  ctx.drawImage(ctx.canvas, 0, line - depth, SCENE_W, depth, 0, line - depth, SCENE_W, depth)
  ctx.restore()
}

const vignette = (ctx: Ctx, strength: number): void => {
  const g = ctx.createRadialGradient(
    SCENE_W / 2,
    SCENE_H / 2,
    SCENE_H * 0.45,
    SCENE_W / 2,
    SCENE_H / 2,
    SCENE_W * 0.62,
  )
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, `rgba(0,0,0,${strength})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, SCENE_W, SCENE_H)
}

const dusk = (ctx: Ctx): void => {
  const rand = random(7)
  const horizon = SCENE_H * 0.6
  const sunX = SCENE_W * 0.63
  linear(ctx, 0, horizon + 2, [
    [0, '#131a48'],
    [0.3, '#3a2a74'],
    [0.55, '#8f3b80'],
    [0.76, '#e2617a'],
    [0.9, '#f89c5c'],
    [1, '#ffd08a'],
  ])
  radial(ctx, sunX, horizon - 40, SCENE_H * 0.62, [
    [0, 'rgba(255,228,172,0.95)'],
    [0.14, 'rgba(255,172,112,0.55)'],
    [0.45, 'rgba(240,100,120,0.16)'],
    [1, 'rgba(240,100,120,0)'],
  ])
  ctx.save()
  ctx.filter = 'blur(10px)'
  for (let i = 0; i < 26; i++) {
    const y = SCENE_H * (0.06 + rand() * 0.42)
    const lit = y / horizon > 0.42
    const w = 200 + rand() * 640
    const h = 10 + rand() * 30
    ctx.fillStyle = lit
      ? `rgba(255,${130 + Math.round(rand() * 60)},${120 + Math.round(rand() * 40)},${0.3 + rand() * 0.3})`
      : `rgba(${70 + Math.round(rand() * 40)},${36 + Math.round(rand() * 20)},${110 + Math.round(rand() * 30)},0.55)`
    ctx.beginPath()
    ctx.ellipse(rand() * SCENE_W, y, w / 2, h / 2, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  ctx.save()
  ctx.shadowColor = 'rgba(255,214,150,1)'
  ctx.shadowBlur = 90
  ctx.fillStyle = '#fff4d8'
  ctx.beginPath()
  ctx.arc(sunX, horizon - 48, 54, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ridge(ctx, rand, {
    base: horizon + 2,
    amp: 180,
    color: '#94507f',
    roughness: 0.55,
    envelope: (x) => 1 - smooth(0.3, 0.5, x) + smooth(0.8, 0.96, x) * 0.75,
  })
  ridge(ctx, rand, {
    base: horizon + 4,
    amp: 270,
    color: '#4c2458',
    roughness: 0.5,
    envelope: (x) => 1 - smooth(0.16, 0.36, x) + smooth(0.9, 1, x) * 0.55,
  })
  linear(ctx, horizon, SCENE_H, [
    [0, '#f2a66c'],
    [0.06, '#d9767a'],
    [0.32, '#7a3a6c'],
    [1, '#150b24'],
  ])
  mirror(ctx, horizon, 280, 0.32, 6)
  for (let i = 0; i < 110; i++) {
    const t = i / 110
    const y = horizon + 4 + t * (SCENE_H - horizon) * 0.92
    const half = (36 + t * 250) * (0.35 + rand() * 0.8)
    const x = sunX + (rand() - 0.5) * t * 140
    ctx.fillStyle = `rgba(255,${205 + Math.round(rand() * 40)},${150 + Math.round(rand() * 50)},${(1 - t) * 0.7})`
    ctx.fillRect(x - half, y, half * 2, 2 + t * 3)
  }
  ctx.lineWidth = 2
  for (let i = 0; i < 360; i++) {
    const y = horizon + 6 + rand() ** 1.6 * (SCENE_H - horizon)
    const x = rand() * SCENE_W
    const len = 30 + rand() * 150
    const near = (y - horizon) / (SCENE_H - horizon)
    ctx.strokeStyle = near < 0.3 ? 'rgba(255,190,160,0.12)' : 'rgba(176,112,200,0.1)'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + len, y)
    ctx.stroke()
  }
  ridge(ctx, rand, {
    base: SCENE_H + 10,
    amp: 300,
    color: '#12081c',
    roughness: 0.6,
    envelope: (x) => 1 - smooth(0.04, 0.24, x) + smooth(0.88, 1, x) * 0.5,
  })
  vignette(ctx, 0.35)
}

const city = (ctx: Ctx): void => {
  const rand = random(11)
  const ground = SCENE_H * 0.76
  linear(ctx, 0, ground + 2, [
    [0, '#120c3a'],
    [0.35, '#3a1a78'],
    [0.62, '#a02a8c'],
    [0.82, '#ff5f86'],
    [1, '#ffb070'],
  ])
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  const side = ctx.createLinearGradient(0, 0, SCENE_W, 0)
  side.addColorStop(0, 'rgba(255,50,170,0.55)')
  side.addColorStop(0.45, 'rgba(255,50,170,0)')
  side.addColorStop(0.55, 'rgba(20,200,255,0)')
  side.addColorStop(1, 'rgba(20,200,255,0.6)')
  ctx.fillStyle = side
  ctx.fillRect(0, 0, SCENE_W, ground)
  ctx.restore()
  const layers = [
    {
      color: '#4a2470',
      min: 0.12,
      max: 0.3,
      wMin: 50,
      wMax: 130,
      lit: 0.1,
      fog: 'rgba(150,50,130,0.22)',
    },
    {
      color: '#22123f',
      min: 0.16,
      max: 0.4,
      wMin: 70,
      wMax: 170,
      lit: 0.16,
      fog: 'rgba(90,30,110,0.18)',
    },
    { color: '#0b0717', min: 0.2, max: 0.5, wMin: 90, wMax: 230, lit: 0.22, fog: '' },
  ]
  for (const layer of layers) {
    let x = -20
    while (x < SCENE_W) {
      const w = layer.wMin + rand() * (layer.wMax - layer.wMin)
      const top = ground - (layer.min + rand() * (layer.max - layer.min)) * SCENE_H
      ctx.fillStyle = layer.color
      ctx.fillRect(x, top, w, ground - top)
      for (let wy = top + 14; wy < ground - 12; wy += 18) {
        for (let wx = x + 8; wx < x + w - 10; wx += 14) {
          if (rand() > layer.lit) continue
          const side = wx / SCENE_W
          const r = rand()
          ctx.fillStyle =
            r < 0.3
              ? 'rgba(255,214,160,0.85)'
              : r < 1 - side * 0.7
                ? 'rgba(255,110,200,0.85)'
                : 'rgba(110,228,255,0.85)'
          ctx.fillRect(wx, wy, 6, 9)
        }
      }
      x += w + rand() * 6
    }
    if (layer.fog) {
      ctx.fillStyle = layer.fog
      ctx.fillRect(0, 0, SCENE_W, ground)
    }
  }
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const neon = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.shadowColor = color
    ctx.shadowBlur = 40
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  for (let i = 0; i < 6; i++) {
    neon(
      SCENE_W * (0.02 + rand() * 0.28),
      ground - 120 - rand() * 220,
      10,
      60 + rand() * 110,
      '#ff3cb4',
    )
    neon(
      SCENE_W * (0.7 + rand() * 0.28),
      ground - 120 - rand() * 220,
      10,
      60 + rand() * 110,
      '#33e6ff',
    )
  }
  neon(SCENE_W * 0.06, ground - 250, 180, 12, '#ff3cb4')
  neon(SCENE_W * 0.8, ground - 210, 200, 12, '#33e6ff')
  ctx.restore()
  ctx.fillStyle = '#06050b'
  ctx.fillRect(0, ground, SCENE_W, SCENE_H - ground)
  mirror(ctx, ground, SCENE_H - ground, 0.5, 5)
  linear(ctx, ground, SCENE_H, [
    [0, 'rgba(6,5,11,0.1)'],
    [1, 'rgba(6,5,11,0.8)'],
  ])
  ctx.strokeStyle = 'rgba(220,230,255,0.08)'
  ctx.lineWidth = 1
  for (let i = 0; i < 360; i++) {
    const x = rand() * SCENE_W
    const y = rand() * SCENE_H
    const len = 18 + rand() * 26
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - len * 0.15, y + len)
    ctx.stroke()
  }
  vignette(ctx, 0.3)
}

export const renderScene = (scene: Scene): OffscreenCanvas => {
  const canvas = new OffscreenCanvas(SCENE_W, SCENE_H)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2d context unavailable')
  if (scene === 'dusk') dusk(ctx)
  else city(ctx)
  return canvas
}
