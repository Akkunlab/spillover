import { buildFieldMap, type FieldMap, paintField } from '../../src/core/field'
import type { Rect } from '../../src/core/geometry'
import {
  DEFAULTS,
  PRESET_KEYS,
  PRESETS,
  type PresetKey,
  type Settings,
} from '../../src/shared/settings'
import { type Lang, type Part, VIDEO_COPY, VIDEO_STEPS } from '../store-shots/copy'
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
const COLUMNS = 256
const MAIN: Rect = { x: 0, y: 0, w: SCENE_W, h: SCENE_H }
const OFFSETS = [-1, 1, 2]
const CUE_FADE = 0.12
const BPM = 120
const BEAT = 60 / BPM
const DROP = 3 * BEAT
const HOOK = DROP + 4 * BEAT
const FULLSCREEN: [number, number] = [0.45, 0.95]
const LIGHTS_ON: [number, number] = [DROP, DROP + 0.25]
const MONTAGE = 2 * BEAT
const STEPS = [2, 2, 4].map((beats) => beats * BEAT)
const END = 7 * BEAT
const DESK_Y = 798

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
  private primed = false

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
    ctx.globalAlpha = this.primed ? 1 - (smoothing / 100) ** (30 / fps) : 1
    ctx.filter = `blur(${this.blur}px) brightness(${brightness}%) saturate(${saturation}%)`
    ctx.drawImage(this.field, -this.margin, -this.margin)
    ctx.restore()
    this.primed = true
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

interface Blob {
  rgb: string
  ax: number
  ay: number
  fx: number
  fy: number
  px: number
  py: number
}

const COOL: Blob[] = [
  { rgb: '255,61,154', ax: 0.44, ay: 0.3, fx: 0.23, fy: 0.31, px: 0, py: 1.1 },
  { rgb: '46,214,255', ax: 0.46, ay: 0.26, fx: 0.19, fy: 0.27, px: 2.3, py: 0.2 },
  { rgb: '255,170,60', ax: 0.4, ay: 0.32, fx: 0.29, fy: 0.21, px: 4.1, py: 2.6 },
  { rgb: '130,90,255', ax: 0.42, ay: 0.28, fx: 0.17, fy: 0.35, px: 1.2, py: 4.4 },
]

const WARM: Blob[] = [
  { rgb: '255,90,40', ax: 0.44, ay: 0.3, fx: 0.23, fy: 0.31, px: 3.1, py: 1.1 },
  { rgb: '255,200,60', ax: 0.46, ay: 0.26, fx: 0.19, fy: 0.27, px: 0.4, py: 0.2 },
  { rgb: '255,50,110', ax: 0.4, ay: 0.32, fx: 0.29, fy: 0.21, px: 5.2, py: 2.6 },
  { rgb: '120,255,140', ax: 0.42, ay: 0.28, fx: 0.17, fy: 0.35, px: 2.2, py: 4.4 },
]

const paintBlobs = (ctx: Context, t: number, blobs: Blob[]): void => {
  ctx.fillStyle = '#07060c'
  ctx.fillRect(0, 0, SCENE_W, SCENE_H)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const b of blobs) {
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

const windowed = (ctx: Context, t: number, paint: (ctx: Context) => void): void => {
  const grow = ramp(t, ...FULLSCREEN)
  if (grow >= 1) {
    paint(ctx)
    return
  }
  const w = SCENE_W * (0.64 + 0.36 * grow)
  const h = SCENE_H * (0.64 + 0.36 * grow)
  const x = (SCENE_W - w) / 2
  const y = (SCENE_H - h) * 0.32
  ctx.fillStyle = '#121216'
  ctx.fillRect(0, 0, SCENE_W, SCENE_H)
  const full = new OffscreenCanvas(SCENE_W, SCENE_H)
  paint(context(full))
  ctx.drawImage(full, x, y, w, h)
  const bar = y + h + 22
  ctx.globalAlpha = 1 - grow
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(x, bar, w, 8)
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillRect(x, bar, w * 0.34, 8)
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  ctx.fillRect(x, bar + 40, w * 0.46, 26)
  ctx.fillRect(x, bar + 80, w * 0.28, 20)
  ctx.globalAlpha = 1
}

type Layout = 'hero' | 'two' | 'three' | 'four'
type Paint = (ctx: Context, t: number) => void

interface Camera {
  scale: number
  x: number
}

interface Cut {
  from: number
  to: number
  step: number
  layout: Layout
  preset: PresetKey
  paint: Paint
  camera: (t: number, length: number) => Camera
  lights: (t: number) => number
}

interface Cue {
  from: number
  to: number
  parts: Part[]
}

const always = (): number => 1

const push =
  (dir: number) =>
  (t: number, length: number): Camera => ({
    scale: 1 + (0.04 * t) / length,
    x: (dir * 14 * t) / length,
  })

const MONTAGE_PAINTS: Paint[] = [
  (ctx, t) => crop(ctx, city, 1.3, 0.12 + (0.32 * t) / MONTAGE, 0.6),
  (ctx, t) => paintBlobs(ctx, 6 + t * 1.8, COOL),
  (ctx, t) =>
    crop(ctx, dusk, 1.3, 0.72 - (0.3 * t) / MONTAGE, 0.42, 'hue-rotate(150deg) saturate(1.15)'),
  (ctx, t) => paintBlobs(ctx, 2 + t * 1.8, WARM),
]

const LAYOUT_ORDER: Layout[] = ['two', 'three', 'four']

interface Timeline {
  cuts: Cut[]
  cues: Cue[]
  sections: number[]
  end: number
  length: number
}

const timeline = (): Timeline => {
  const cuts: Cut[] = []
  const cues: Cue[] = []
  const sections: number[] = []
  let at = 0
  const add = (length: number, cut: Omit<Cut, 'from' | 'to' | 'step'>, step = -1): void => {
    cuts.push({ ...cut, from: at, to: at + length, step })
    at += length
  }
  const stepped = (
    parts: Part[],
    cut: (i: number, from: number) => Omit<Cut, 'from' | 'to' | 'step'>,
  ) => {
    sections.push(at)
    const total = STEPS.reduce((sum, length) => sum + length, 0)
    cues.push({ from: at, to: at + total, parts })
    let offset = 0
    STEPS.forEach((length, i) => {
      add(length, cut(i, offset), i)
      offset += length
    })
  }
  const copy = VIDEO_COPY[lang]
  cues.push(
    { from: 0, to: DROP, parts: [copy.intro] },
    { from: DROP, to: HOOK, parts: [copy.spill] },
  )
  add(HOOK, {
    layout: 'hero',
    preset: 'recommended',
    paint: (ctx, t) =>
      windowed(ctx, t, (target) => crop(target, dusk, 1.2, 0.25 + 0.25 * ease(t / HOOK), 0.45)),
    camera: (t) => ({ scale: 1.24 - 0.24 * ramp(t, DROP, DROP + 1.6), x: 0 }),
    lights: (t) => ramp(t, ...LIGHTS_ON),
  })
  sections.push(at)
  cues.push({ from: at, to: at + MONTAGE * MONTAGE_PAINTS.length, parts: [copy.follow] })
  MONTAGE_PAINTS.forEach((paint, i) => {
    add(MONTAGE, {
      layout: 'hero',
      preset: 'recommended',
      paint,
      camera: push(i % 2 ? -1 : 1),
      lights: always,
    })
  })
  const span = STEPS.reduce((sum, length) => sum + length, 0)
  stepped(VIDEO_STEPS[lang].layouts, (i, offset) => ({
    layout: LAYOUT_ORDER[i] ?? 'three',
    preset: 'recommended',
    paint: (ctx, t) => crop(ctx, city, 1.25, 0.1 + (0.5 * (offset + t)) / span, 0.6),
    camera: push(i % 2 ? 1 : -1),
    lights: always,
  }))
  stepped(VIDEO_STEPS[lang].presets, (i, offset) => ({
    layout: 'hero',
    preset: PRESET_KEYS[i] ?? 'recommended',
    paint: (ctx, t) => crop(ctx, dusk, 1.2, 0.2 + (0.4 * (offset + t)) / span, 0.45),
    camera: push(i % 2 ? -1 : 1),
    lights: always,
  }))
  return { cuts, cues, sections, end: at, length: at + END }
}

interface Screen {
  ctx: Context
  offset: number
  back: HTMLElement
  desk: HTMLElement
}

interface Rig {
  group: HTMLElement
  screens: Screen[]
}

const RIGS: Record<Layout, { offsets: number[]; widths: number[]; angled: boolean }> = {
  hero: { offsets: [-1, 0, 1], widths: [500, 620, 500], angled: true },
  two: { offsets: [0, 1], widths: [660, 660], angled: false },
  three: { offsets: [-1, 0, 1], widths: [580, 580, 580], angled: false },
  four: { offsets: [-1, 0, 1, 2], widths: [420, 420, 420, 420], angled: false },
}

const buildRig = (camera: HTMLElement, layout: Layout): Rig => {
  const spec = RIGS[layout]
  const shells = spec.offsets.map((offset, i) => {
    const shell = monitorShell(spec.widths[i] ?? 500)
    if (spec.angled && offset < 0) shell.wrap.classList.add('turn-left')
    if (spec.angled && offset > 0) shell.wrap.classList.add('turn-right')
    return { offset, ...shell }
  })
  const stage = element('div', spec.angled ? 'stage' : 'flat', ...shells.map((s) => s.wrap))
  const group = element('div', 'rig', stage)
  camera.append(group)
  const screens = shells.map(({ offset, canvas }): Screen => {
    const box = canvas.getBoundingClientRect()
    const x = box.left + box.width / 2
    const back = wallLight(
      x,
      box.top + box.height / 2,
      box.width * 2.1,
      box.height * 1.9,
      'transparent',
    )
    const desk = wallLight(x, DESK_Y + 40, box.width * 1.7, 150, 'transparent')
    group.prepend(back, desk)
    return { ctx: context(canvas), offset, back, desk }
  })
  group.style.display = 'none'
  return { group, screens }
}

const frameColor = ({ pixels }: Frame): [number, number, number] => {
  const sum = [0, 0, 0]
  for (let i = 0; i < pixels.length; i += 4) {
    sum[0] = (sum[0] ?? 0) + (pixels[i] ?? 0)
    sum[1] = (sum[1] ?? 0) + (pixels[i + 1] ?? 0)
    sum[2] = (sum[2] ?? 0) + (pixels[i + 2] ?? 0)
  }
  const n = pixels.length / 4
  return [
    Math.round((sum[0] ?? 0) / n),
    Math.round((sum[1] ?? 0) / n),
    Math.round((sum[2] ?? 0) / n),
  ]
}

const build = () => {
  const root = document.getElementById('root')
  if (!root) throw new Error('root missing')
  const camera = element('div', 'camera', element('div', 'desk'))
  const caption = element('h1', 'caption')
  const logo = document.createElement('img')
  logo.src = 'icon-128.png'
  const endTitle = element('div', 'end-title', logo, element('span', '', 'Spillover'))
  const end = element('div', 'end', endTitle, element('p', '', VIDEO_COPY[lang].tagline))
  root.append(camera, caption, end)
  const rigs = Object.fromEntries(
    (Object.keys(RIGS) as Layout[]).map((layout) => [layout, buildRig(camera, layout)]),
  ) as Record<Layout, Rig>
  return { camera, caption, end, endTitle, rigs }
}

const main = async () => {
  await document.fonts.load('700 64px "Noto Sans CJK JP"')
  await document.fonts.ready
  document.documentElement.lang = lang
  const view = build()
  const { cuts, cues, sections, end: endAt, length } = timeline()
  const video = new OffscreenCanvas(SCENE_W, SCENE_H)
  const videoCtx = context(video)
  let glows: Map<string, Glow> | null = null
  let shown: Rig | null = null
  let shownCue: Cue | null = null
  let spans: [HTMLElement, number][] = []

  const renderFrame = async (n: number): Promise<void> => {
    const t = n / FPS
    const cut = cuts.find((c) => t < c.to) ?? cuts.at(-1)
    if (!cut) return
    const local = t - cut.from
    cut.paint(videoCtx, local)
    const frame = sampleFrame(video)
    glows ??= new Map(
      PRESET_KEYS.flatMap((preset) =>
        OFFSETS.map((offset): [string, Glow] => [
          `${preset}:${offset}`,
          new Glow({ x: offset * SCENE_W, y: 0, w: SCENE_W, h: SCENE_H }, frame, {
            ...DEFAULTS,
            ...PRESETS[preset],
          }),
        ]),
      ),
    )
    for (const glow of glows.values()) glow.update(frame)

    const rig = view.rigs[cut.layout]
    if (shown !== rig) {
      if (shown) shown.group.style.display = 'none'
      rig.group.style.display = ''
      shown = rig
    }
    const on = cut.lights(t)
    const center = frameColor(frame)
    for (const screen of rig.screens) {
      const { ctx, offset } = screen
      const { width, height } = ctx.canvas
      let color = center
      let strength = 0.5
      if (offset === 0) {
        ctx.drawImage(video, 0, 0, width, height)
      } else {
        const glow = glows.get(`${cut.preset}:${offset}`)
        ctx.globalAlpha = 1
        ctx.fillStyle = '#050507'
        ctx.fillRect(0, 0, width, height)
        if (glow) {
          ctx.globalAlpha = on
          ctx.drawImage(glow.layer, 0, 0, width, height)
          ctx.globalAlpha = 1
          color = averageColor(glow.layer)
        }
        strength = on
      }
      screen.back.style.background = lightBackground(rgba(color, 0.7 * strength))
      screen.desk.style.background = lightBackground(rgba(color, 0.4 * strength))
    }

    const { scale, x } = cut.camera(local, cut.to - cut.from)
    view.camera.style.transform = `translateX(${x}px) scale(${scale})`

    const cue = t < endAt ? cues.find((c) => t >= c.from && t < c.to) : undefined
    if (cue && cue !== shownCue) {
      spans = cue.parts.map((part) =>
        typeof part === 'string'
          ? [element('span', '', part), -1]
          : [element('span', '', part[0]), part[1]],
      )
      view.caption.replaceChildren(...spans.map(([span]) => span))
      shownCue = cue
    }
    if (cue) {
      const fadeIn = cue.from === 0 ? 1 : ramp(t, cue.from, cue.from + CUE_FADE)
      const fadeOut = 1 - ramp(t, cue.to - CUE_FADE, cue.to)
      view.caption.style.opacity = String(Math.min(fadeIn, fadeOut))
      view.caption.style.transform = `translateY(${(1 - fadeIn) * 14}px)`
      const lit = ramp(local, 0, CUE_FADE)
      for (const [span, step] of spans) {
        const level = step < 0 ? 1 : step === cut.step ? lit : step === cut.step - 1 ? 1 - lit : 0
        span.style.opacity = String(0.32 + 0.68 * level)
      }
    } else {
      view.caption.style.opacity = '0'
    }

    view.end.style.opacity = String(ramp(t, endAt, endAt + 0.3))
    view.endTitle.style.transform = `scale(${0.94 + 0.06 * ramp(t, endAt, endAt + 0.7)})`
    await new Promise(requestAnimationFrame)
  }

  return {
    renderFrame,
    frames: Math.round(FPS * length),
    fps: FPS,
    music: { bpm: BPM, drop: DROP, sections, end: endAt, length },
  }
}

Object.assign(globalThis, { spillover: main() })
