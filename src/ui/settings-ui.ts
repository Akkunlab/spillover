import { buildFieldMap, paintField } from '../core/field'
import type { Rect } from '../core/geometry'
import { type Display, displayFor, isWithinReach } from '../core/layout'
import { sampleImage } from '../core/sample'
import {
  DEFAULTS,
  FPS_CHOICES,
  loadDisabledDisplays,
  loadSettings,
  onDisabledDisplaysChanged,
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
} from '../shared/settings'
import css from './settings.css'

export type View = 'panel' | 'popup' | 'page'

export interface Layout {
  displays: Display[]
  window: Rect
}

export interface SettingsEnv {
  layout: () => Promise<Layout>
  shortcut: () => Promise<string | undefined>
  openShortcuts: () => void
  iconUrl: string
  close?: () => void
}

export interface SettingsView {
  ready: Promise<void>
  focus: () => void
  destroy: () => void
}

const SAVE_DELAY_MS = 200
const UNDO_TIMEOUT_MS = 10000
const SAMPLE_W = 64
const SAMPLE_H = 36
const MAP_GAP_PX = 3

const GROUPS: [string, RangeKey[]][] = [
  ['groupShape', ['reach', 'fade', 'blur', 'edgeWidth']],
  ['groupColor', ['brightness', 'saturation']],
  ['groupMotion', ['smoothing']],
]

const PRESET_LABELS: Record<PresetKey, string> = {
  subtle: 'presetSubtle',
  recommended: 'presetRecommended',
  vivid: 'presetVivid',
}

type DisplayState = 'video' | 'lit' | 'off' | 'far'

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

const t = (key: string, substitution?: string): string =>
  chrome.i18n.getMessage(key, substitution) || key

const create = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children)
  return element
}

const muted = (text: string): HTMLSpanElement => create('span', { className: 'muted' }, text)

const formatValue = (spec: RangeSpec, value: number): string =>
  spec.unit === '×' ? t('valueTimes', value.toFixed(2)) : `${Math.round(value * 10) / 10}%`

let sample: Uint8ClampedArray | null = null
let sampleCanvas: OffscreenCanvas | null = null

const sampleSource = (): { pixels: Uint8ClampedArray; canvas: OffscreenCanvas } => {
  if (!sample || !sampleCanvas) {
    sample = sampleImage(SAMPLE_W, SAMPLE_H)
    sampleCanvas = new OffscreenCanvas(SAMPLE_W, SAMPLE_H)
    const data = new ImageData(SAMPLE_W, SAMPLE_H)
    data.data.set(sample)
    sampleCanvas.getContext('2d')?.putImageData(data, 0, 0)
  }
  return { pixels: sample, canvas: sampleCanvas }
}

export const mountSettings = (host: HTMLElement, env: SettingsEnv, view: View): SettingsView => {
  const root = host.attachShadow({ mode: 'closed' })
  host.dataset.view = view
  host.lang = chrome.i18n.getUILanguage()

  let settings: Settings = { ...DEFAULTS }
  let disabled: string[] = []
  let displays: Display[] = []
  let main: Display | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let undoTimer: ReturnType<typeof setTimeout> | undefined
  let lastWritten = ''
  let beforeReset: Settings | null = null

  const power = create('input', {
    id: 'enabled',
    type: 'checkbox',
    className: 'switch-input',
  })
  power.setAttribute('role', 'switch')
  const status = create('p', { className: 'muted' })
  status.setAttribute('aria-live', 'polite')
  const map = create('div', { className: 'map' })
  const mapHint = muted(t('displaysHint'))
  const mapNote = create('p', { className: 'muted', hidden: true })
  mapNote.setAttribute('role', 'status')
  const custom = create('p', { className: 'muted', hidden: true }, t('presetCustom'))
  const trimBars = create('input', { id: 'trimBars', type: 'checkbox', className: 'check-input' })
  const shortcut = muted('')
  const undoNote = create('span', { className: 'footer-group muted', hidden: true })
  const reset = create('button', { type: 'button' }, t('reset'))
  const undo = create('button', { type: 'button', className: 'link' }, t('undo'))
  undoNote.append(t('resetDone'), undo)

  const presetInputs = new Map<PresetKey, HTMLInputElement>()
  const fpsInputs = new Map<number, HTMLInputElement>()
  const sliders = new Map<RangeKey, { input: HTMLInputElement; output: HTMLOutputElement }>()

  const writeSettings = (): void => {
    lastWritten = JSON.stringify(settings)
    void chrome.storage.sync.set({ [SETTINGS_KEY]: settings })
  }

  const hideUndo = (): void => {
    clearTimeout(undoTimer)
    beforeReset = null
    undoNote.hidden = true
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

  const paintGlow = (canvas: HTMLCanvasElement, display: Display, scale: number): void => {
    const ctx = canvas.getContext('2d')
    if (!ctx || !main) return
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
    const fieldMap = buildFieldMap({ area, cols, rows }, frame, SAMPLE_W, SAMPLE_H, settings)
    const image = new ImageData(cols, rows)
    paintField(fieldMap, sampleSource().pixels, image.data)
    const field = new OffscreenCanvas(cols, rows)
    field.getContext('2d')?.putImageData(image, 0, 0)
    ctx.filter = `blur(${blur}px) brightness(${settings.brightness}%) saturate(${settings.saturation}%)`
    ctx.drawImage(field, -margin, -margin)
  }

  const toggleDisplay = (id: string): void => {
    disabled = disabled.includes(id) ? disabled.filter((x) => x !== id) : [...disabled, id]
    void saveDisabledDisplays(disabled)
    renderMap()
  }

  const renderMap = (): void => {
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
    const scale = ((map.clientWidth || 380) / width) * devicePixelRatio
    const percent = (value: number, total: number): string => `${(value / total) * 100}%`
    const ordered = [...displays].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
    map.replaceChildren(
      ...ordered.map((display, index) => {
        const state = stateOf(display)
        const number = String(index + 1)
        const element =
          state === 'video'
            ? create('div', { className: 'monitor video' })
            : create('button', { className: 'monitor', type: 'button' })
        Object.assign(element.style, {
          left: `calc(${percent(display.bounds.x - left, width)} + ${MAP_GAP_PX / 2}px)`,
          top: `calc(${percent(display.bounds.y - top, height)} + ${MAP_GAP_PX / 2}px)`,
          width: `calc(${percent(display.bounds.w, width)} - ${MAP_GAP_PX}px)`,
          height: `calc(${percent(display.bounds.h, height)} - ${MAP_GAP_PX}px)`,
        })
        const name = t(state === 'video' ? 'displayVideoName' : 'displayName', number)
        const label =
          state === 'video' ? name : `${name}: ${t(STATE_LABEL[state])}. ${t(STATE_ACTION[state])}`
        if (state === 'video') element.setAttribute('role', 'img')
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
            ctx.drawImage(sampleSource().canvas, 0, 0, canvas.width, canvas.height)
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
    mapNote.textContent = message
    mapNote.hidden = message === ''
    mapHint.hidden = others.length === 0
  }

  const slider = (spec: RangeSpec): HTMLElement => {
    const id = `range-${spec.key}`
    const output = create('output')
    output.setAttribute('for', id)
    const input = create('input', {
      type: 'range',
      id,
      className: 'range',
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
    if (hint) row.append(muted(hint))
    return row
  }

  const presets = create('fieldset', { className: 'presets' })
  presets.setAttribute('aria-labelledby', 'strengthTitle')
  presets.append(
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
        muted(t(`${name}Hint`)),
      )
    }),
  )

  const fps = create('fieldset', { className: 'segments' })
  fps.setAttribute('aria-labelledby', 'fpsLabel')
  fps.append(
    ...FPS_CHOICES.map((value) => {
      const input = create('input', {
        type: 'radio',
        name: 'fps',
        value: String(value),
        className: 'segment-input',
      })
      input.addEventListener('change', () => change({ fps: value }, true))
      fpsInputs.set(value, input)
      return create('label', { className: 'segment' }, input, String(value))
    }),
  )

  const groups = GROUPS.map(([title, keys]) =>
    create(
      'div',
      { className: 'group' },
      create('h3', {}, t(title)),
      create(
        'div',
        { className: 'rows' },
        ...RANGES.filter((s) => keys.includes(s.key)).map(slider),
      ),
    ),
  )
  groups[groups.length - 1]?.append(
    create(
      'div',
      { className: 'slider' },
      create('span', { id: 'fpsLabel', className: 'slider-head' }, t('fps')),
      fps,
      muted(t('fpsHint')),
    ),
    create(
      'label',
      { className: 'check', htmlFor: 'trimBars' },
      trimBars,
      create('strong', {}, t('trimBars')),
      muted(t('trimBarsHint')),
    ),
  )

  const close = create('button', { type: 'button', className: 'close' }, '×')
  close.setAttribute('aria-label', t('close'))
  close.hidden = !env.close
  const changeShortcut = create(
    'button',
    { type: 'button', className: 'link' },
    t('shortcutChange'),
  )

  const content = create(
    'main',
    { className: 'root' },
    create(
      'header',
      {},
      create('img', { className: 'logo', src: env.iconUrl, alt: '' }),
      create('h1', {}, t('shortName')),
      close,
    ),
    create(
      'section',
      {},
      create(
        'label',
        { className: 'switch', htmlFor: 'enabled' },
        create('span', {}, t('enabled')),
        power,
      ),
      status,
    ),
    create('section', {}, create('h2', {}, t('sectionDisplays')), mapHint, map, mapNote),
    create(
      'section',
      {},
      create('h2', { id: 'strengthTitle' }, t('sectionStrength')),
      presets,
      custom,
    ),
    create('details', {}, create('summary', {}, t('fineTune')), ...groups),
    create(
      'footer',
      {},
      create('span', { className: 'footer-group' }, shortcut, changeShortcut),
      undoNote,
      reset,
    ),
  )
  root.append(create('style', {}, css), content)

  const refresh = (): void => {
    power.checked = settings.enabled
    power.setAttribute('aria-checked', String(settings.enabled))
    status.textContent = t(settings.enabled ? 'statusOn' : 'statusOff')
    const preset = presetOf(settings)
    for (const [key, input] of presetInputs) input.checked = key === preset
    custom.hidden = preset !== null
    for (const spec of RANGES) {
      const entry = sliders.get(spec.key)
      if (!entry) continue
      if (root.activeElement !== entry.input) entry.input.value = String(settings[spec.key])
      entry.output.textContent = formatValue(spec, settings[spec.key])
    }
    for (const [value, input] of fpsInputs) input.checked = settings.fps === value
    trimBars.checked = settings.trimBars
    renderMap()
  }

  power.addEventListener('change', () => change({ enabled: power.checked }, true))
  trimBars.addEventListener('change', () => change({ trimBars: trimBars.checked }, true))
  reset.addEventListener('click', () => {
    const previous = settings
    change({ ...DEFAULTS, enabled: settings.enabled }, true)
    beforeReset = previous
    undoNote.hidden = false
    undoTimer = setTimeout(hideUndo, UNDO_TIMEOUT_MS)
  })
  undo.addEventListener('click', () => {
    if (beforeReset) change(beforeReset, true)
    reset.focus()
  })
  changeShortcut.addEventListener('click', env.openShortcuts)
  close.addEventListener('click', () => env.close?.())
  root.addEventListener('keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Escape') env.close?.()
  })

  const stopSettings = onSettingsChanged((next) => {
    if (JSON.stringify(next) === lastWritten) return
    settings = next
    refresh()
  })
  const stopDisplays = onDisabledDisplaysChanged((ids) => {
    disabled = ids
    renderMap()
  })
  const resize = new ResizeObserver(renderMap)
  resize.observe(map)

  const ready = Promise.all([loadSettings(), loadDisabledDisplays(), env.layout()]).then(
    ([loaded, ids, layout]) => {
      settings = loaded
      disabled = ids
      displays = layout.displays
      main = displayFor(displays, layout.window)
      refresh()
      content.classList.add('ready')
    },
  )
  void env.shortcut().then((key) => {
    shortcut.textContent = key ? t('shortcut', key) : t('shortcutNone')
  })

  return {
    ready,
    focus: () => {
      void ready.then(() => power.focus())
    },
    destroy: () => {
      if (saveTimer !== undefined && JSON.stringify(settings) !== lastWritten) writeSettings()
      clearTimeout(saveTimer)
      clearTimeout(undoTimer)
      stopSettings()
      stopDisplays()
      resize.disconnect()
    },
  }
}
