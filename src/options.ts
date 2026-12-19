import { buildFieldMap, paintField } from './field'
import { type Display, displayFor, isWithinReach } from './layout'
import type { PanelMessage } from './messages'
import { sampleImage } from './sample'
import {
  DEFAULTS,
  FPS_CHOICES,
  loadDisabledDisplays,
  loadSettings,
  onSettingsChanged,
  PRESET_KEYS,
  PRESETS,
  type PresetKey,
  presetOf,
  RANGES,
  type RangeKey,
  type RangeSpec,
  SETTINGS_KEY,
  type Settings,
  saveDisabledDisplays,
} from './settings'

const SAVE_DELAY_MS = 200
const UNDO_TIMEOUT_MS = 10000
const SAMPLE_W = 64
const SAMPLE_H = 36
const MAP_GAP_PX = 3

const GROUPS: Record<string, RangeKey[]> = {
  shape: ['reach', 'fade', 'blur', 'edgeWidth'],
  color: ['brightness', 'saturation'],
  motion: ['smoothing'],
}

const PRESET_LABELS: Record<PresetKey, string> = {
  subtle: 'presetSubtle',
  recommended: 'presetRecommended',
  vivid: 'presetVivid',
}

type DisplayState = 'video' | 'lit' | 'off' | 'far'

const t = (key: string, substitution?: string): string =>
  chrome.i18n.getMessage(key, substitution) || key

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`#${id} is missing`)
  return element as T
}

const create = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children)
  return element
}

const formatValue = (spec: RangeSpec, value: number): string =>
  spec.unit === '×' ? t('valueTimes', value.toFixed(2)) : `${Math.round(value * 10) / 10}%`

const params = new URLSearchParams(location.search)
const sample = sampleImage(SAMPLE_W, SAMPLE_H)
const sampleCanvas = new OffscreenCanvas(SAMPLE_W, SAMPLE_H)
const sampleData = new ImageData(SAMPLE_W, SAMPLE_H)
sampleData.data.set(sample)
sampleCanvas.getContext('2d')?.putImageData(sampleData, 0, 0)

let settings: Settings = { ...DEFAULTS }
let disabled: string[] = []
let displays: Display[] = []
let main: Display | undefined
let saveTimer: ReturnType<typeof setTimeout> | undefined
let lastWritten = ''
let undoTimer: ReturnType<typeof setTimeout> | undefined
let beforeReset: Settings | null = null

const writeSettings = (): void => {
  lastWritten = JSON.stringify(settings)
  void chrome.storage.sync.set({ [SETTINGS_KEY]: settings })
}

const change = (patch: Partial<Settings>, immediate = false): void => {
  settings = { ...settings, ...patch }
  clearTimeout(saveTimer)
  if (immediate) writeSettings()
  else saveTimer = setTimeout(writeSettings, SAVE_DELAY_MS)
  hideUndo()
  refresh()
}

const stateOf = (display: Display): DisplayState => {
  if (display.id === main?.id) return 'video'
  if (disabled.includes(display.id)) return 'off'
  if (main && !isWithinReach(display, main.bounds, settings.reach)) return 'far'
  return 'lit'
}

const STATE_LABEL: Record<DisplayState, string> = {
  video: 'displayVideo',
  lit: 'displayLit',
  off: 'displayOff',
  far: 'displayFar',
}

const STATE_ACTION: Record<Exclude<DisplayState, 'video'>, string> = {
  lit: 'displayActionOff',
  off: 'displayActionOn',
  far: 'displayActionFar',
}

const paintGlow = (canvas: HTMLCanvasElement, display: Display, scale: number): void => {
  const ctx = canvas.getContext('2d')
  if (!ctx || !main) return
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const frame = main.bounds
  const blur = (settings.blur / 100) * frame.h * scale
  const margin = Math.ceil(blur * 3) + 1
  const cols = canvas.width + margin * 2
  const rows = canvas.height + margin * 2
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
  ctx.filter = `blur(${blur}px) brightness(${settings.brightness}%) saturate(${settings.saturation}%)`
  ctx.drawImage(field, -margin, -margin)
  ctx.filter = 'none'
}

const toggleDisplay = (id: string): void => {
  disabled = disabled.includes(id) ? disabled.filter((x) => x !== id) : [...disabled, id]
  void saveDisabledDisplays(disabled)
  refresh()
}

const renderMap = (): void => {
  const map = byId('map')
  const note = byId('displaysNote')
  map.classList.toggle('is-off', !settings.enabled)
  if (displays.length === 0 || !main) {
    map.replaceChildren()
    return
  }
  const left = Math.min(...displays.map((d) => d.bounds.x))
  const top = Math.min(...displays.map((d) => d.bounds.y))
  const width = Math.max(...displays.map((d) => d.bounds.x + d.bounds.w)) - left
  const height = Math.max(...displays.map((d) => d.bounds.y + d.bounds.h)) - top
  map.style.aspectRatio = `${width} / ${height}`
  const mapWidth = map.clientWidth || 400
  const scale = (mapWidth / width) * devicePixelRatio
  const ordered = [...displays].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
  map.replaceChildren(
    ...ordered.map((display, index) => {
      const state = stateOf(display)
      const number = String(index + 1)
      const box = (value: number, total: number) => `${(value / total) * 100}%`
      const element =
        state === 'video'
          ? create('div', { className: 'monitor video', role: 'img' })
          : create('button', { className: 'monitor', type: 'button' })
      element.style.left = `calc(${box(display.bounds.x - left, width)} + ${MAP_GAP_PX / 2}px)`
      element.style.top = `calc(${box(display.bounds.y - top, height)} + ${MAP_GAP_PX / 2}px)`
      element.style.width = `calc(${box(display.bounds.w, width)} - ${MAP_GAP_PX}px)`
      element.style.height = `calc(${box(display.bounds.h, height)} - ${MAP_GAP_PX}px)`
      const name = state === 'video' ? t('displayVideoName', number) : t('displayName', number)
      const label =
        state === 'video' ? name : `${name}: ${t(STATE_LABEL[state])}. ${t(STATE_ACTION[state])}`
      element.setAttribute('aria-label', label)
      element.title = label
      const canvas = create('canvas', {
        className: 'monitor-canvas',
        width: Math.max(1, Math.round(display.bounds.w * scale)),
        height: Math.max(1, Math.round(display.bounds.h * scale)),
      })
      canvas.setAttribute('aria-hidden', 'true')
      if (state === 'video') {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(sampleCanvas, 0, 0, canvas.width, canvas.height)
        }
      } else if (state === 'lit') {
        paintGlow(canvas, display, scale)
      }
      if (element instanceof HTMLButtonElement) {
        element.setAttribute('aria-pressed', String(state !== 'off'))
        element.addEventListener('click', () => toggleDisplay(display.id))
      }
      element.append(canvas, create('span', { className: 'tag' }, t(STATE_LABEL[state])))
      return element
    }),
  )
  const others = displays.filter((d) => d.id !== main?.id)
  const message =
    others.length === 0
      ? t('noOtherDisplays')
      : others.every((d) => stateOf(d) !== 'lit')
        ? t('noLitDisplays')
        : ''
  note.textContent = message
  note.hidden = message === ''
  byId('displaysHint').hidden = others.length === 0
}

const sliders = new Map<RangeKey, { input: HTMLInputElement; output: HTMLOutputElement }>()

const renderSlider = (spec: RangeSpec): HTMLElement => {
  const id = `range-${spec.key}`
  const output = create('output')
  output.setAttribute('for', id)
  const input = create('input', {
    type: 'range',
    id,
    min: String(spec.min),
    max: String(spec.max),
    step: String(spec.step),
  })
  input.addEventListener('input', () => change({ [spec.key]: Number(input.value) }))
  sliders.set(spec.key, { input, output })
  const row = create(
    'div',
    { className: 'slider' },
    create(
      'div',
      { className: 'slider-head' },
      create('label', { htmlFor: id }, t(spec.key)),
      output,
    ),
    input,
    create(
      'div',
      { className: 'ends muted' },
      create('span', {}, t(`${spec.key}Low`)),
      create('span', {}, t(`${spec.key}High`)),
    ),
  )
  const hint = chrome.i18n.getMessage(`${spec.key}Hint`)
  if (hint) row.append(create('span', { className: 'muted' }, hint))
  return row
}

const presetInputs = new Map<PresetKey, HTMLInputElement>()
const fpsInputs = new Map<number, HTMLInputElement>()

const buildControls = (): void => {
  byId('presets').replaceChildren(
    ...PRESET_KEYS.map((key) => {
      const input = create('input', {
        type: 'radio',
        name: 'preset',
        value: key,
        className: 'preset-input',
      })
      input.addEventListener('change', () => change({ ...PRESETS[key] }, true))
      presetInputs.set(key, input)
      const name = PRESET_LABELS[key]
      return create(
        'label',
        { className: 'preset' },
        input,
        create('strong', {}, t(name)),
        create('span', { className: 'muted' }, t(`${name}Hint`)),
      )
    }),
  )
  for (const [group, keys] of Object.entries(GROUPS)) {
    byId(group).replaceChildren(
      ...RANGES.filter((spec) => keys.includes(spec.key)).map(renderSlider),
    )
  }
  byId('fps').replaceChildren(
    ...FPS_CHOICES.map((fps) => {
      const input = create('input', {
        type: 'radio',
        name: 'fps',
        value: String(fps),
        className: 'segment-input',
      })
      input.addEventListener('change', () => change({ fps }, true))
      fpsInputs.set(fps, input)
      return create('label', {}, input, String(fps))
    }),
  )
}

const refresh = (): void => {
  const power = byId<HTMLInputElement>('enabled')
  power.checked = settings.enabled
  power.setAttribute('aria-checked', String(settings.enabled))
  byId('status').textContent = t(settings.enabled ? 'statusOn' : 'statusOff')
  const preset = presetOf(settings)
  for (const [key, input] of presetInputs) input.checked = key === preset
  byId('custom').hidden = preset !== null
  for (const spec of RANGES) {
    const slider = sliders.get(spec.key)
    if (!slider) continue
    if (document.activeElement !== slider.input) slider.input.value = String(settings[spec.key])
    slider.output.textContent = formatValue(spec, settings[spec.key])
  }
  for (const [fps, input] of fpsInputs) input.checked = settings.fps === fps
  byId<HTMLInputElement>('trimBars').checked = settings.trimBars
  renderMap()
  postHeight()
}

const hideUndo = (): void => {
  clearTimeout(undoTimer)
  beforeReset = null
  byId('resetDone').hidden = true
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
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n-label]')) {
    element.setAttribute('aria-label', t(element.dataset.i18nLabel ?? ''))
  }
  document.documentElement.lang = chrome.i18n.getUILanguage()
}

const postToHost = (message: PanelMessage): void => {
  if (params.get('view') === 'panel') parent.postMessage(message, '*')
}

const postHeight = (): void => {
  postToHost({ type: 'spillover:height', height: document.documentElement.scrollHeight })
}

const loadDisplays = async (): Promise<void> => {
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
}

const detectView = async (): Promise<string> => {
  const view = params.get('view')
  if (view === 'panel') return view
  return (await chrome.tabs.getCurrent()) ? 'page' : 'popup'
}

const init = async (): Promise<void> => {
  document.documentElement.dataset.view = await detectView()
  translate()
  buildControls()
  settings = await loadSettings()
  disabled = await loadDisabledDisplays()
  await loadDisplays()
  refresh()
  void renderShortcut()

  byId<HTMLInputElement>('enabled').addEventListener('change', (event) => {
    change({ enabled: (event.target as HTMLInputElement).checked }, true)
  })
  byId<HTMLInputElement>('trimBars').addEventListener('change', (event) => {
    change({ trimBars: (event.target as HTMLInputElement).checked }, true)
  })
  byId('reset').addEventListener('click', () => {
    const previous = settings
    change({ ...DEFAULTS, enabled: settings.enabled }, true)
    beforeReset = previous
    byId('resetDone').hidden = false
    undoTimer = setTimeout(hideUndo, UNDO_TIMEOUT_MS)
  })
  byId('undo').addEventListener('click', () => {
    if (beforeReset) change(beforeReset, true)
    byId('reset').focus()
  })
  byId('shortcutChange').addEventListener('click', () => {
    void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
  })
  byId('close').addEventListener('click', () => postToHost({ type: 'spillover:close' }))
  byId('fine').addEventListener('toggle', postHeight)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') postToHost({ type: 'spillover:close' })
  })
  onSettingsChanged((next) => {
    if (JSON.stringify(next) === lastWritten) return
    settings = next
    refresh()
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.disabledDisplays) return
    void loadDisabledDisplays().then((ids) => {
      disabled = ids
      renderMap()
    })
  })
  chrome.system.display.onDisplayChanged.addListener(() => {
    void loadDisplays().then(renderMap)
  })
  new ResizeObserver(() => {
    renderMap()
    postHeight()
  }).observe(byId('map'))
}

void init()
