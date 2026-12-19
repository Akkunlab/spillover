import { buildFieldMap, type FieldMap, paintField } from '../../src/core/field'
import type { Rect } from '../../src/core/geometry'
import { DEFAULTS, type Settings } from '../../src/shared/settings'
import { type Lang, VIDEO_COPY, type VideoLine } from '../store-shots/copy'
import {
  averageColor,
  type Context,
  context,
  element,
  type Frame,
  lightBackground,
  monitorShell,
  rgba,
  sampleFrame,
  wallLight,
} from '../store-shots/render'
import { renderScene, SCENE_H, SCENE_W } from '../store-shots/scenes'

const FPS = 30
const DURATION = 24
const COLUMNS = 256
const MAIN: Rect = { x: 0, y: 0, w: SCENE_W, h: SCENE_H }
const DUSK_END = 9
const CITY_END = 15.5
const FADE = 0.35
const CAPTIONS: [VideoLine, number, number][] = [
  ['intro', 0.3, 1.9],
  ['spill', 2.2, 8.6],
  ['follow', 9.4, 18.4],
]

const query = new URLSearchParams(location.search)
const lang: Lang = query.get('lang') === 'ja' ? 'ja' : 'en'

const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

const ramp = (t: number, from: number, to: number): number => ease((t - from) / (to - from))

class Glow {
  readonly layer: OffscreenCanvas
  private readonly layerCtx: Context
  private readonly field: OffscreenCanvas
  private readonly fieldCtx: Context
  private readonly image: ImageData
  private readonly map: FieldMap
  private readonly margin: number
  private readonly blur: number

  constructor(
    view: Rect,
    frame: Frame,
    private readonly settings: Settings,
  ) {
    const scale = COLUMNS / view.w
    const rows = Math.max(1, Math.round(view.h * scale))
    this.blur = (settings.blur / 100) * MAIN.h * scale
    this.margin = Math.ceil(this.blur * 3) + 2
    const cols = COLUMNS + this.margin * 2
    const fieldRows = rows + this.margin * 2
    const area = {
      x: view.x - this.margin / scale,
      y: view.y - this.margin / scale,
      w: cols / scale,
      h: fieldRows / scale,
    }
    this.map = buildFieldMap({ area, cols, rows: fieldRows }, MAIN, frame.w, frame.h, settings)
    this.field = new OffscreenCanvas(cols, fieldRows)
    this.fieldCtx = context(this.field)
    this.image = new ImageData(cols, fieldRows)
    this.layer = new OffscreenCanvas(COLUMNS, rows)
    this.layerCtx = context(this.layer)
  }

  update(frame: Frame): void {
    paintField(this.map, frame.pixels, this.image.data)
    this.fieldCtx.putImageData(this.image, 0, 0)
    const { smoothing, fps, brightness, saturation } = this.settings
    const ctx = this.layerCtx
    ctx.save()
    ctx.globalAlpha = 1 - (smoothing / 100) ** (30 / fps)
    ctx.filter = `blur(${this.blur}px) brightness(${brightness}%) saturate(${saturation}%)`
    ctx.drawImage(this.field, -this.margin, -this.margin)
    ctx.restore()
  }
}

const dusk = renderScene('dusk')
const city = renderScene('city')

const crop = (
  ctx: Context,
  base: OffscreenCanvas,
  zoom: number,
  px: number,
  py: number,
  filter = 'none',
): void => {
  const w = SCENE_W / zoom
  const h = SCENE_H / zoom
  ctx.save()
  ctx.filter = filter
  ctx.drawImage(base, (SCENE_W - w) * px, (SCENE_H - h) * py, w, h, 0, 0, SCENE_W, SCENE_H)
  ctx.restore()
}

const edgeGlow = (ctx: Context, x: number, rgb: string, alpha: number): void => {
  const y = SCENE_H * 0.45
  const g = ctx.createRadialGradient(x, y, 0, x, y, SCENE_H * 0.85)
  g.addColorStop(0, `rgba(${rgb},${alpha})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, SCENE_W, SCENE_H)
}

const paintDusk = (ctx: Context, t: number): void => {
  const p = ease(t / DUSK_END)
  crop(
    ctx,
    dusk,
    1.2,
    p,
    0.45,
    `brightness(${1 - 0.22 * p}) saturate(${1 + 0.2 * p}) hue-rotate(${-16 * p}deg)`,
  )
}

const paintCity = (ctx: Context, t: number): void => {
  crop(ctx, city, 1.22, 1 - ease(t / (CITY_END - DUSK_END)), 0.6)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  edgeGlow(ctx, 0, '255,60,180', 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2)))
  edgeGlow(ctx, SCENE_W, '40,220,255', 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2 + Math.PI)))
  ctx.restore()
}

const BLOBS = [
  { rgb: '255,61,154', ax: 0.44, ay: 0.3, fx: 0.23, fy: 0.31, px: 0, py: 1.1 },
  { rgb: '46,214,255', ax: 0.46, ay: 0.26, fx: 0.19, fy: 0.27, px: 2.3, py: 0.2 },
  { rgb: '255,170,60', ax: 0.4, ay: 0.32, fx: 0.29, fy: 0.21, px: 4.1, py: 2.6 },
  { rgb: '130,90,255', ax: 0.42, ay: 0.28, fx: 0.17, fy: 0.35, px: 1.2, py: 4.4 },
]

const paintLights = (ctx: Context, t: number): void => {
  ctx.fillStyle = '#07060c'
  ctx.fillRect(0, 0, SCENE_W, SCENE_H)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const b of BLOBS) {
    const x = SCENE_W * (0.5 + b.ax * Math.sin(t * b.fx * Math.PI * 2 + b.px))
    const y = SCENE_H * (0.5 + b.ay * Math.sin(t * b.fy * Math.PI * 2 + b.py))
    const g = ctx.createRadialGradient(x, y, 0, x, y, SCENE_H * 0.62)
    g.addColorStop(0, `rgba(${b.rgb},0.95)`)
    g.addColorStop(0.5, `rgba(${b.rgb},0.35)`)
    g.addColorStop(1, `rgba(${b.rgb},0)`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, SCENE_W, SCENE_H)
  }
  ctx.restore()
}

const paintVideo = (ctx: Context, t: number): void => {
  if (t < DUSK_END) paintDusk(ctx, t)
  else if (t < CITY_END) paintCity(ctx, t - DUSK_END)
  else paintLights(ctx, t - CITY_END)
}

const captionAt = (t: number): { text: string; opacity: number } | null => {
  for (const [line, from, to] of CAPTIONS) {
    if (t < from - FADE || t > to + FADE) continue
    return {
      text: VIDEO_COPY[lang][line],
      opacity: Math.min(ramp(t, from - FADE, from), 1 - ramp(t, to, to + FADE)),
    }
  }
  return null
}

interface Lights {
  back: HTMLElement
  desk: HTMLElement
}

const build = () => {
  const root = document.getElementById('root')
  if (!root) throw new Error('root missing')
  const left = monitorShell(500)
  const center = monitorShell(620)
  const right = monitorShell(500)
  left.wrap.classList.add('turn-left')
  right.wrap.classList.add('turn-right')
  const stage = element('div', 'stage', left.wrap, center.wrap, right.wrap)
  const caption = element('h1', 'caption')
  const logo = document.createElement('img')
  logo.src = 'icon-128.png'
  const end = element(
    'div',
    'end',
    element('div', 'end-title', logo, element('span', '', 'Spillover')),
    element('p', '', VIDEO_COPY[lang].tagline),
  )
  root.append(element('div', 'desk'), stage, caption, end)
  const lights = [left, center, right].map(({ canvas }): Lights => {
    const box = canvas.getBoundingClientRect()
    const x = box.left + box.width / 2
    const back = wallLight(
      x,
      box.top + box.height / 2,
      box.width * 2.1,
      box.height * 1.9,
      'transparent',
    )
    const desk = wallLight(x, 838, box.width * 1.7, 150, 'transparent')
    root.prepend(back, desk)
    return { back, desk }
  })
  return { left, center, right, caption, end, lights }
}

const main = async () => {
  await document.fonts.load('700 64px "Noto Sans CJK JP"')
  await document.fonts.ready
  document.documentElement.lang = lang
  const view = build()
  const video = new OffscreenCanvas(SCENE_W, SCENE_H)
  const videoCtx = context(video)
  const screens = [view.left.canvas, view.center.canvas, view.right.canvas].map(context)
  let glows: [Glow, Glow] | null = null

  const renderFrame = async (n: number): Promise<void> => {
    const t = n / FPS
    paintVideo(videoCtx, t)
    const frame = sampleFrame(video)
    glows ??= [
      new Glow({ x: -SCENE_W, y: 0, w: SCENE_W, h: SCENE_H }, frame, DEFAULTS),
      new Glow({ x: SCENE_W, y: 0, w: SCENE_W, h: SCENE_H }, frame, DEFAULTS),
    ]
    for (const glow of glows) glow.update(frame)
    const on = ramp(t, 1.9, 2.7)
    const [leftCtx, centerCtx, rightCtx] = screens
    if (!leftCtx || !centerCtx || !rightCtx) return
    centerCtx.drawImage(video, 0, 0, view.center.canvas.width, view.center.canvas.height)
    const sides: [Context, Glow][] = [
      [leftCtx, glows[0]],
      [rightCtx, glows[1]],
    ]
    for (const [ctx, glow] of sides) {
      ctx.globalAlpha = 1
      ctx.fillStyle = '#050507'
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
      ctx.globalAlpha = on
      ctx.drawImage(glow.layer, 0, 0, ctx.canvas.width, ctx.canvas.height)
      ctx.globalAlpha = 1
    }
    const colors = [
      { color: averageColor(glows[0].layer), back: 0.7 * on, desk: 0.4 * on },
      { color: averageColor(view.center.canvas), back: 0.35, desk: 0.28 },
      { color: averageColor(glows[1].layer), back: 0.7 * on, desk: 0.4 * on },
    ]
    colors.forEach(({ color, back, desk }, i) => {
      const light = view.lights[i]
      if (!light) return
      light.back.style.background = lightBackground(rgba(color, back))
      light.desk.style.background = lightBackground(rgba(color, desk))
    })
    const caption = captionAt(t)
    view.caption.textContent = caption?.text ?? ''
    view.caption.style.opacity = String(caption?.opacity ?? 0)
    view.end.style.opacity = String(ramp(t, 19, 19.9))
    await new Promise(requestAnimationFrame)
  }

  return { renderFrame, frames: FPS * DURATION, fps: FPS }
}

Object.assign(globalThis, { spillover: main() })
