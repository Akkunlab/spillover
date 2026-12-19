import { buildFieldMap, paintField } from '../../src/field'
import { sampleSize } from '../../src/frame'
import type { Rect } from '../../src/geometry'
import { DEFAULTS, PRESET_KEYS, PRESETS, type PresetKey, type Settings } from '../../src/settings'
import { mountSettings } from '../../src/ui/settings-ui'
import { renderScene, SCENE_H, SCENE_W, type Scene } from './scenes'

type Lang = 'en' | 'ja'
type Shot = 'hero' | 'layouts' | 'settings' | 'presets' | 'promo'
type Messages = Record<
  string,
  { message: string; placeholders?: Record<string, { content: string }> }
>

declare const MESSAGES: Record<Lang, Messages>

const COLUMNS = 256
const MAIN: Rect = { x: 0, y: 0, w: SCENE_W, h: SCENE_H }

const COPY: Record<Lang, Record<Exclude<Shot, 'promo'>, [string, string]>> = {
  en: {
    hero: [
      'Let your video spill onto every screen',
      'The colors at the edge of a fullscreen video flow onto the monitors around it.',
    ],
    layouts: [
      'Two, three or four monitors',
      'The monitors next to the video light up, and the light fades further out.',
    ],
    settings: [
      'Adjust it right over the video',
      'Open the settings from the player, even in fullscreen.',
    ],
    presets: ['Subtle, Recommended or Vivid', 'Pick a look in one click, or fine-tune it.'],
  },
  ja: {
    hero: [
      '動画の光が、となりのモニターへ',
      '全画面にした動画の縁の色が、まわりのモニターへ広がります。',
    ],
    layouts: [
      '2 枚でも、3 枚でも、4 枚でも',
      '動画のとなりのモニターが光り、遠くへいくほど静かに消えます。',
    ],
    settings: ['全画面のまま、動画の上で調整', 'プレーヤーのボタンから、その場で設定を開けます。'],
    presets: ['控えめ・おすすめ・鮮やか', 'ひと押しで選べて、細かい調整もできます。'],
  },
}

const LAYOUT_COPY: Record<Lang, [string, string][]> = {
  en: [
    ['2 monitors', 'The other one lights up'],
    ['3 monitors', 'Both sides light up'],
    ['4 monitors', 'The light carries on outward'],
  ],
  ja: [
    ['モニター 2 枚', 'もう 1 枚が光る'],
    ['モニター 3 枚', '両側が光る'],
    ['モニター 4 枚', '外側まで光が続く'],
  ],
}

const PRESET_MESSAGE: Record<PresetKey, string> = {
  subtle: 'presetSubtle',
  recommended: 'presetRecommended',
  vivid: 'presetVivid',
}

const query = new URLSearchParams(location.search)
const shot = (query.get('shot') ?? 'hero') as Shot
const lang: Lang = query.get('lang') === 'ja' ? 'ja' : 'en'
const scene = (query.get('scene') ?? 'dusk') as Scene

const message = (key: string, substitution?: string | string[]): string => {
  const entry = MESSAGES[lang][key]
  if (!entry) return ''
  let text = entry.message
  const subs = substitution === undefined ? [] : ([] as string[]).concat(substitution)
  for (const [name, placeholder] of Object.entries(entry.placeholders ?? {})) {
    const value = subs[Number(placeholder.content.slice(1)) - 1] ?? ''
    text = text.replace(new RegExp(`\\$${name}\\$`, 'gi'), value)
  }
  return text
}

const installChrome = (): void => {
  const store: Record<'sync' | 'local', Record<string, unknown>> = { sync: {}, local: {} }
  const area = (name: 'sync' | 'local') => ({
    get: async (key: string) => ({ [key]: store[name][key] }),
    set: async (items: Record<string, unknown>) => {
      Object.assign(store[name], items)
    },
  })
  const events = { addListener: () => {}, removeListener: () => {} }
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
      i18n: { getMessage: message, getUILanguage: () => lang },
      storage: { sync: area('sync'), local: area('local'), onChanged: events },
    },
  })
}

const context = (canvas: OffscreenCanvas | HTMLCanvasElement) => {
  const ctx = canvas.getContext('2d') as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null
  if (!ctx) throw new Error('2d context unavailable')
  return ctx
}

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

const place = (node: HTMLElement, style: Partial<CSSStyleDeclaration>): HTMLElement => {
  Object.assign(node.style, style)
  return node
}

interface Frame {
  pixels: Uint8ClampedArray
  w: number
  h: number
}

const sampleFrame = (video: OffscreenCanvas): Frame => {
  const { w, h } = sampleSize(SCENE_W / SCENE_H, 64)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = context(canvas)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(video, 0, 0, w, h)
  return { pixels: ctx.getImageData(0, 0, w, h).data, w, h }
}

const glow = (view: Rect, frame: Frame, settings: Settings): OffscreenCanvas => {
  const scale = COLUMNS / view.w
  const rows = Math.max(1, Math.round(view.h * scale))
  const blur = (settings.blur / 100) * MAIN.h * scale
  const margin = Math.ceil(blur * 3) + 2
  const cols = COLUMNS + margin * 2
  const fieldRows = rows + margin * 2
  const area = {
    x: view.x - margin / scale,
    y: view.y - margin / scale,
    w: cols / scale,
    h: fieldRows / scale,
  }
  const map = buildFieldMap({ area, cols, rows: fieldRows }, MAIN, frame.w, frame.h, settings)
  const image = new ImageData(cols, fieldRows)
  paintField(map, frame.pixels, image.data)
  const field = new OffscreenCanvas(cols, fieldRows)
  context(field).putImageData(image, 0, 0)
  const out = new OffscreenCanvas(COLUMNS, rows)
  const ctx = context(out)
  ctx.filter = `blur(${blur}px) brightness(${settings.brightness}%) saturate(${settings.saturation}%)`
  ctx.drawImage(field, -margin, -margin)
  return out
}

const averageColor = (canvas: OffscreenCanvas): [number, number, number] => {
  const { data } = context(canvas).getImageData(0, 0, canvas.width, canvas.height)
  const sum = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    sum[0] = (sum[0] ?? 0) + (data[i] ?? 0)
    sum[1] = (sum[1] ?? 0) + (data[i + 1] ?? 0)
    sum[2] = (sum[2] ?? 0) + (data[i + 2] ?? 0)
  }
  const n = data.length / 4
  return [
    Math.round((sum[0] ?? 0) / n),
    Math.round((sum[1] ?? 0) / n),
    Math.round((sum[2] ?? 0) / n),
  ]
}

const rgba = ([r, g, b]: [number, number, number], alpha: number): string =>
  `rgba(${r},${g},${b},${alpha})`

interface Screen {
  image: OffscreenCanvas
  color: [number, number, number]
}

const screensFor = (
  count: number,
  videoIndex: number,
  video: OffscreenCanvas,
  frame: Frame,
  settings: Settings,
): Screen[] =>
  Array.from({ length: count }, (_, i) => {
    const image =
      i === videoIndex
        ? video
        : glow({ x: (i - videoIndex) * SCENE_W, y: 0, w: SCENE_W, h: SCENE_H }, frame, settings)
    return { image, color: averageColor(i === videoIndex ? sampleCanvas(frame) : image) }
  })

const sampleCanvas = (frame: Frame): OffscreenCanvas => {
  const canvas = new OffscreenCanvas(frame.w, frame.h)
  const data = new ImageData(frame.w, frame.h)
  data.data.set(frame.pixels)
  context(canvas).putImageData(data, 0, 0)
  return canvas
}

const monitor = (width: number, screen: Screen, stand = true): HTMLElement => {
  const bezel = Math.max(3, Math.round(width / 60))
  const inner = width - bezel * 2
  const height = Math.round((inner * 9) / 16)
  const canvas = document.createElement('canvas')
  canvas.width = inner
  canvas.height = height
  const ctx = context(canvas)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(screen.image, 0, 0, inner, height)
  const body = place(element('div', 'monitor', canvas), {
    padding: `${bezel}px`,
    borderRadius: `${Math.max(3, bezel)}px`,
  })
  const wrap = element('div', 'monitor-wrap', body)
  wrap.style.width = `${width}px`
  if (stand) {
    wrap.append(
      place(element('div', 'neck'), {
        width: `${Math.round(width * 0.08)}px`,
        height: `${Math.round(width * 0.14)}px`,
      }),
      place(element('div', 'foot'), {
        width: `${Math.round(width * 0.36)}px`,
        height: `${Math.max(4, Math.round(width * 0.025))}px`,
      }),
    )
  }
  return wrap
}

const caption = ([title, sub]: [string, string], align: 'center' | 'left'): HTMLElement =>
  element('div', `caption ${align}`, element('h1', '', title), element('p', '', sub))

const wallLight = (x: number, y: number, w: number, h: number, color: string): HTMLElement =>
  place(element('div', 'wall-light'), {
    left: `${x - w / 2}px`,
    top: `${y - h / 2}px`,
    width: `${w}px`,
    height: `${h}px`,
    background: `radial-gradient(closest-side, ${color}, transparent)`,
  })

const hero = (root: HTMLElement, video: OffscreenCanvas, frame: Frame): void => {
  const screens = screensFor(3, 1, video, frame, DEFAULTS)
  const [left, center, right] = screens
  if (!left || !center || !right) return
  const stage = element('div', 'stage')
  const sides = [
    { screen: left, className: 'turn-left' },
    { screen: center, className: '' },
    { screen: right, className: 'turn-right' },
  ]
  for (const { screen, className } of sides) {
    const node = monitor(screen === center ? 420 : 360, screen)
    if (className) node.classList.add(className)
    stage.append(node)
  }
  root.append(
    wallLight(260, 414, 820, 600, rgba(left.color, 0.7)),
    wallLight(640, 404, 760, 480, rgba(center.color, 0.35)),
    wallLight(1020, 414, 820, 600, rgba(right.color, 0.7)),
    element('div', 'desk'),
    wallLight(270, 636, 620, 130, rgba(left.color, 0.4)),
    wallLight(640, 636, 520, 110, rgba(center.color, 0.28)),
    wallLight(1010, 636, 620, 130, rgba(right.color, 0.4)),
    stage,
    caption(COPY[lang].hero, 'center'),
  )
}

const flatRow = (
  screens: Screen[],
  width: number,
  gap: number,
  left: number,
  top: number,
): HTMLElement => {
  const row = place(element('div', 'flat-row'), {
    left: `${left}px`,
    top: `${top}px`,
    gap: `${gap}px`,
  })
  row.append(...screens.map((screen) => monitor(width, screen)))
  return row
}

const label = ([title, note]: [string, string], left: number, top: number): HTMLElement =>
  place(element('div', 'row-label', element('strong', '', title), element('span', '', note)), {
    left: `${left}px`,
    top: `${top}px`,
  })

const layouts = (root: HTMLElement, video: OffscreenCanvas, frame: Frame): void => {
  const width = 200
  const gap = 12
  const columns = 352
  const rows: [number, number][] = [
    [2, 0],
    [3, 1],
    [4, 1],
  ]
  root.append(element('div', 'desk low'), caption(COPY[lang].layouts, 'center'))
  rows.forEach(([count, videoIndex], i) => {
    const top = 228 + i * 176
    const screens = screensFor(count, videoIndex, video, frame, DEFAULTS)
    const start = columns + (1 - videoIndex) * (width + gap)
    screens.forEach((screen, j) => {
      root.append(
        wallLight(
          start + j * (width + gap) + width / 2,
          top + 56,
          300,
          200,
          rgba(screen.color, 0.3),
        ),
      )
    })
    const copy = LAYOUT_COPY[lang][i]
    if (copy) root.append(label(copy, 72, top + 26))
    root.append(flatRow(screens, width, gap, start, top))
  })
}

const presets = (root: HTMLElement, video: OffscreenCanvas, frame: Frame): void => {
  const width = 250
  const gap = 10
  root.append(element('div', 'desk low'), caption(COPY[lang].presets, 'center'))
  PRESET_KEYS.forEach((key, i) => {
    const top = 214 + i * 190
    const settings = { ...DEFAULTS, ...PRESETS[key] }
    const screens = screensFor(3, 1, video, frame, settings)
    const start = 410
    screens.forEach((screen, j) => {
      root.append(
        wallLight(
          start + j * (width + gap) + width / 2,
          top + 70,
          360,
          230,
          rgba(screen.color, 0.28),
        ),
      )
    })
    const name = PRESET_MESSAGE[key]
    const node = label([message(name), message(`${name}Hint`)], 80, top + 40)
    if (key === 'recommended') node.classList.add('marked')
    root.append(node, flatRow(screens, width, gap, start, top))
  })
}

const settingsShot = async (root: HTMLElement, video: OffscreenCanvas): Promise<void> => {
  const background = document.createElement('canvas')
  background.width = 1280
  background.height = 800
  context(background).drawImage(video, 640, 280, 1280, 800, 0, 0, 1280, 800)
  const host = document.createElement('div')
  host.style.cssText = [
    'all:initial',
    'display:block',
    'position:absolute',
    'right:12px',
    'bottom:64px',
    'width:440px',
    'z-index:2',
    'border-radius:12px',
    'background:rgba(20,20,24,.8)',
    'backdrop-filter:blur(24px) saturate(1.4)',
    'border:1px solid rgba(255,255,255,.1)',
    'box-shadow:0 12px 40px rgba(0,0,0,.45)',
    'color-scheme:dark',
  ].join(';')
  root.append(
    place(background, { position: 'absolute', inset: '0' }),
    element('div', 'shade'),
    caption(COPY[lang].settings, 'left'),
    host,
  )
  const view = mountSettings(
    host,
    {
      layout: async () => ({
        displays: [-1, 0, 1].map((i) => ({
          id: String(i + 2),
          bounds: { x: i * SCENE_W, y: 0, w: SCENE_W, h: SCENE_H },
        })),
        window: MAIN,
      }),
      shortcut: async () => 'Alt+L',
      openShortcuts: () => {},
      iconUrl: 'icon-48.png',
      close: () => {},
    },
    'panel',
  )
  await view.ready
}

const promo = (root: HTMLElement, video: OffscreenCanvas, frame: Frame): void => {
  const width = 132
  const gap = 6
  const screens = screensFor(3, 1, video, frame, DEFAULTS)
  const start = (440 - (width * 3 + gap * 2)) / 2
  screens.forEach((screen, j) => {
    root.append(
      wallLight(start + j * (width + gap) + width / 2, 176, 240, 170, rgba(screen.color, 0.5)),
    )
  })
  const logo = document.createElement('img')
  logo.src = 'icon-128.png'
  root.append(
    element('div', 'promo-title', logo, element('span', '', 'Spillover')),
    flatRow(screens, width, gap, start, 124),
  )
}

const main = async (): Promise<void> => {
  installChrome()
  document.documentElement.lang = lang
  const root = document.getElementById('shot')
  if (!root) return
  root.className = `shot ${shot}`
  const video = renderScene(scene)
  const frame = sampleFrame(video)
  if (shot === 'hero') hero(root, video, frame)
  else if (shot === 'layouts') layouts(root, video, frame)
  else if (shot === 'presets') presets(root, video, frame)
  else if (shot === 'settings') await settingsShot(root, video)
  else promo(root, video, frame)
  await document.fonts.ready
  document.body.dataset.ready = 'true'
}

void main()
