import { buildFieldMap, paintField } from './field'
import type { Rect } from './geometry'
import { type Display, displayFor, isWithinReach } from './layout'
import { sampleImage } from './sample'
import {
  FPS_CHOICES,
  loadDisabledDisplays,
  loadSettings,
  RANGES,
  type RangeKey,
  type RangeSpec,
  resetSettings,
  type Settings,
  saveDisabledDisplays,
  saveSettings,
} from './settings'

const SAVE_DELAY_MS = 250
const SAMPLE_W = 64
const SAMPLE_H = 36
const PREVIEW_PADDING = 6
const DISPLAY_GAP = 3

const GROUPS: Record<string, RangeKey[]> = {
  light: ['reach', 'fade', 'blur', 'edgeWidth'],
  color: ['brightness', 'saturation'],
  motion: ['smoothing'],
}

const t = (key: string, substitution?: string): string =>
  chrome.i18n.getMessage(key, substitution) || key

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`#${id} is missing`)
  return element as T
}

const formatValue = (spec: RangeSpec, value: number): string =>
  spec.unit === '×' ? `${value.toFixed(2)}×` : `${Math.round(value * 10) / 10}%`

const sample = sampleImage(SAMPLE_W, SAMPLE_H)
const sampleCanvas = new OffscreenCanvas(SAMPLE_W, SAMPLE_H)
const sampleImageData = new ImageData(SAMPLE_W, SAMPLE_H)
sampleImageData.data.set(sample)
sampleCanvas.getContext('2d')?.putImageData(sampleImageData, 0, 0)

let settings: Settings
let disabled: string[] = []
let displays: Display[] = []
let main: Display | undefined
let hitAreas: { id: string; rect: Rect }[] = []
let saveTimer: ReturnType<typeof setTimeout> | undefined

const scheduleSave = (patch: Partial<Settings>): void => {
  Object.assign(settings, patch)
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    void saveSettings(settings)
  }, SAVE_DELAY_MS)
}

const drawGlow = (ctx: CanvasRenderingContext2D, display: Display, box: Rect, scale: number) => {
  if (!main) return
  const frame = main.bounds
  const blur = (settings.blur / 100) * frame.h * scale
  const margin = Math.ceil(blur * 3) + 1
  const cols = Math.max(1, Math.round(box.w)) + margin * 2
  const rows = Math.max(1, Math.round(box.h)) + margin * 2
  const area = {
    x: display.bounds.x - margin / scale,
    y: display.bounds.y - margin / scale,
    w: cols / scale,
    h: rows / scale,
  }
  const map = buildFieldMap({ area, cols, rows }, frame, SAMPLE_W, SAMPLE_H, settings)
  const image = new ImageData(cols, rows)
  paintField(map, sample, image.data)
  const field = new OffscreenCanvas(cols, rows)
  field.getContext('2d')?.putImageData(image, 0, 0)
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  ctx.filter = `blur(${blur}px) brightness(${settings.brightness}%) saturate(${settings.saturation}%)`
  ctx.drawImage(field, box.x - margin, box.y - margin)
  ctx.restore()
}

const drawLabel = (ctx: CanvasRenderingContext2D, box: Rect, text: string): void => {
  ctx.fillStyle = '#9aa0a6'
  ctx.font = `${Math.round(13 * devicePixelRatio)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, box.x + box.w / 2, box.y + box.h / 2)
}

const drawPreview = (): void => {
  const canvas = byId<HTMLCanvasElement>('preview')
  const ctx = canvas.getContext('2d')
  if (!ctx || displays.length === 0 || !main) return
  const left = Math.min(...displays.map((d) => d.bounds.x))
  const top = Math.min(...displays.map((d) => d.bounds.y))
  const right = Math.max(...displays.map((d) => d.bounds.x + d.bounds.w))
  const bottom = Math.max(...displays.map((d) => d.bounds.y + d.bounds.h))
  const pad = PREVIEW_PADDING * devicePixelRatio
  canvas.width = Math.round(canvas.clientWidth * devicePixelRatio)
  const scale = (canvas.width - pad * 2) / (right - left)
  canvas.height = Math.round((bottom - top) * scale + pad * 2)
  ctx.fillStyle = '#0d0e10'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const gap = DISPLAY_GAP * devicePixelRatio
  hitAreas = displays.map((display) => {
    const rect = {
      x: pad + (display.bounds.x - left) * scale + gap / 2,
      y: pad + (display.bounds.y - top) * scale + gap / 2,
      w: display.bounds.w * scale - gap,
      h: display.bounds.h * scale - gap,
    }
    ctx.fillStyle = '#000'
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    if (display.id === main?.id) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(sampleCanvas, rect.x, rect.y, rect.w, rect.h)
    } else if (disabled.includes(display.id)) {
      drawLabel(ctx, rect, t('displayOff'))
    } else if (main && !isWithinReach(display, main.bounds, settings.reach)) {
      drawLabel(ctx, rect, t('displayFar'))
    } else if (settings.enabled) {
      drawGlow(ctx, display, rect, scale)
    }
    ctx.strokeStyle = display.id === main?.id ? '#f4a259' : '#3a3d42'
    ctx.lineWidth = devicePixelRatio
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
    return { id: display.id, rect }
  })
}

const renderRange = (spec: RangeSpec): HTMLElement => {
  const row = document.createElement('div')
  row.className = 'row'
  const label = document.createElement('label')
  label.textContent = t(spec.key)
  label.htmlFor = spec.key
  const output = document.createElement('output')
  output.textContent = formatValue(spec, settings[spec.key])
  const input = document.createElement('input')
  Object.assign(input, {
    type: 'range',
    id: spec.key,
    min: String(spec.min),
    max: String(spec.max),
    step: String(spec.step),
    value: String(settings[spec.key]),
  })
  input.addEventListener('input', () => {
    const value = Number(input.value)
    output.textContent = formatValue(spec, value)
    scheduleSave({ [spec.key]: value })
    drawPreview()
  })
  row.append(label, output, input)
  const hint = chrome.i18n.getMessage(`${spec.key}Hint`)
  if (hint) {
    const note = document.createElement('span')
    note.className = 'hint muted'
    note.textContent = hint
    row.append(note)
  }
  return row
}

const renderFps = (): void => {
  const container = byId('fps')
  container.replaceChildren(
    ...FPS_CHOICES.map((fps) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = String(fps)
      button.setAttribute('aria-pressed', String(settings.fps === fps))
      button.addEventListener('click', () => {
        scheduleSave({ fps })
        renderFps()
      })
      return button
    }),
  )
}

const renderControls = (): void => {
  for (const [group, keys] of Object.entries(GROUPS)) {
    byId(group).replaceChildren(
      ...RANGES.filter((spec) => keys.includes(spec.key)).map(renderRange),
    )
  }
  renderFps()
  byId<HTMLInputElement>('enabled').checked = settings.enabled
  byId<HTMLInputElement>('trimBars').checked = settings.trimBars
}

const renderShortcut = async (): Promise<void> => {
  const commands = await chrome.commands.getAll()
  const key = commands.find((command) => command.name === 'toggle')?.shortcut
  byId('shortcut').textContent = key ? t('shortcut', key) : t('shortcutNone')
}

const translate = (): void => {
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n ?? '')
  }
  document.documentElement.lang = chrome.i18n.getUILanguage()
}

const init = async (): Promise<void> => {
  translate()
  settings = await loadSettings()
  disabled = await loadDisabledDisplays()
  displays = (await chrome.system.display.getInfo()).map((d) => ({
    id: d.id,
    bounds: { x: d.bounds.left, y: d.bounds.top, w: d.bounds.width, h: d.bounds.height },
  }))
  const win = await chrome.windows.getCurrent()
  main = displayFor(displays, {
    x: win.left ?? 0,
    y: win.top ?? 0,
    w: win.width ?? 1,
    h: win.height ?? 1,
  })
  renderControls()
  drawPreview()
  void renderShortcut()

  byId<HTMLInputElement>('enabled').addEventListener('change', (event) => {
    scheduleSave({ enabled: (event.target as HTMLInputElement).checked })
    drawPreview()
  })
  byId<HTMLInputElement>('trimBars').addEventListener('change', (event) => {
    scheduleSave({ trimBars: (event.target as HTMLInputElement).checked })
  })
  byId('reset').addEventListener('click', async () => {
    clearTimeout(saveTimer)
    settings = await resetSettings()
    renderControls()
    drawPreview()
  })
  byId<HTMLCanvasElement>('preview').addEventListener('click', (event) => {
    const canvas = event.currentTarget as HTMLCanvasElement
    const bounds = canvas.getBoundingClientRect()
    const x = (event.clientX - bounds.left) * (canvas.width / bounds.width)
    const y = (event.clientY - bounds.top) * (canvas.height / bounds.height)
    const hit = hitAreas.find(
      ({ rect }) => x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h,
    )
    if (!hit || hit.id === main?.id) return
    disabled = disabled.includes(hit.id)
      ? disabled.filter((id) => id !== hit.id)
      : [...disabled, hit.id]
    void saveDisabledDisplays(disabled)
    drawPreview()
  })
  addEventListener('resize', drawPreview)
}

void init()
