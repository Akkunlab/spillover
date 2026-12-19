export interface Settings {
  enabled: boolean
  reach: number
  edgeWidth: number
  blur: number
  fade: number
  brightness: number
  saturation: number
  smoothing: number
  fps: number
  trimBars: boolean
}

export type RangeKey =
  'reach' | 'edgeWidth' | 'blur' | 'fade' | 'brightness' | 'saturation' | 'smoothing'

export interface RangeSpec {
  key: RangeKey
  min: number
  max: number
  step: number
  unit: '%' | '×'
}

export const RANGES: readonly RangeSpec[] = [
  { key: 'reach', min: 0.25, max: 3, step: 0.05, unit: '×' },
  { key: 'fade', min: 0, max: 100, step: 1, unit: '%' },
  { key: 'blur', min: 0, max: 15, step: 0.5, unit: '%' },
  { key: 'edgeWidth', min: 1, max: 20, step: 0.5, unit: '%' },
  { key: 'brightness', min: 30, max: 150, step: 1, unit: '%' },
  { key: 'saturation', min: 0, max: 200, step: 1, unit: '%' },
  { key: 'smoothing', min: 0, max: 90, step: 1, unit: '%' },
]

export const FPS_CHOICES = [15, 30, 60] as const

export const DEFAULTS: Readonly<Settings> = {
  enabled: true,
  reach: 2,
  edgeWidth: 5,
  blur: 6,
  fade: 30,
  brightness: 100,
  saturation: 100,
  smoothing: 50,
  fps: 30,
  trimBars: false,
}

export type PresetKey = 'subtle' | 'recommended' | 'vivid'

export const PRESETS: Readonly<Record<PresetKey, Readonly<Pick<Settings, RangeKey>>>> = {
  subtle: {
    reach: 1,
    fade: 60,
    blur: 8,
    edgeWidth: 5,
    brightness: 70,
    saturation: 90,
    smoothing: 60,
  },
  recommended: {
    reach: DEFAULTS.reach,
    fade: DEFAULTS.fade,
    blur: DEFAULTS.blur,
    edgeWidth: DEFAULTS.edgeWidth,
    brightness: DEFAULTS.brightness,
    saturation: DEFAULTS.saturation,
    smoothing: DEFAULTS.smoothing,
  },
  vivid: {
    reach: 3,
    fade: 20,
    blur: 5,
    edgeWidth: 5,
    brightness: 115,
    saturation: 135,
    smoothing: 40,
  },
}

export const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[]

export const presetOf = (settings: Settings): PresetKey | null =>
  PRESET_KEYS.find((key) =>
    RANGES.every((spec) => Math.abs(PRESETS[key][spec.key] - settings[spec.key]) < 1e-6),
  ) ?? null

export const SETTINGS_KEY = 'settings'
export const DISABLED_DISPLAYS_KEY = 'disabledDisplays'

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const numberOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export const normalize = (raw: unknown): Settings => {
  const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const settings: Settings = { ...DEFAULTS }
  for (const spec of RANGES) {
    settings[spec.key] = clamp(numberOr(input[spec.key], DEFAULTS[spec.key]), spec.min, spec.max)
  }
  const fps = numberOr(input.fps, DEFAULTS.fps)
  settings.fps = FPS_CHOICES.includes(fps as (typeof FPS_CHOICES)[number]) ? fps : DEFAULTS.fps
  settings.enabled = typeof input.enabled === 'boolean' ? input.enabled : DEFAULTS.enabled
  settings.trimBars = typeof input.trimBars === 'boolean' ? input.trimBars : DEFAULTS.trimBars
  return settings
}

export const loadSettings = async (): Promise<Settings> =>
  normalize((await chrome.storage.sync.get(SETTINGS_KEY))[SETTINGS_KEY])

export const saveSettings = async (patch: Partial<Settings>): Promise<Settings> => {
  const next = normalize({ ...(await loadSettings()), ...patch })
  await chrome.storage.sync.set({ [SETTINGS_KEY]: next })
  return next
}

export const resetSettings = async (): Promise<Settings> => {
  const next = { ...DEFAULTS, enabled: (await loadSettings()).enabled }
  await chrome.storage.sync.set({ [SETTINGS_KEY]: next })
  return next
}

export const loadDisabledDisplays = async (): Promise<string[]> => {
  const value = (await chrome.storage.local.get(DISABLED_DISPLAYS_KEY))[DISABLED_DISPLAYS_KEY]
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
}

export const saveDisabledDisplays = (ids: string[]): Promise<void> =>
  chrome.storage.local.set({ [DISABLED_DISPLAYS_KEY]: ids })

type StorageListener = Parameters<typeof chrome.storage.onChanged.addListener>[0]

const subscribe = (handler: StorageListener): (() => void) => {
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}

export const onSettingsChanged = (
  listener: (settings: Settings, previous: Settings | undefined) => void,
): (() => void) =>
  subscribe((changes, area) => {
    const change = area === 'sync' ? changes[SETTINGS_KEY] : undefined
    if (!change) return
    listener(
      normalize(change.newValue),
      change.oldValue === undefined ? undefined : normalize(change.oldValue),
    )
  })

export const onDisabledDisplaysChanged = (listener: (ids: string[]) => void): (() => void) =>
  subscribe((changes, area) => {
    if (area === 'local' && changes[DISABLED_DISPLAYS_KEY]) {
      void loadDisabledDisplays().then(listener)
    }
  })
