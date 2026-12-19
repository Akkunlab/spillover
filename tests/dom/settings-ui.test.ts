import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Display } from '../../src/core/layout'
import { DEFAULTS, PRESETS, type Settings } from '../../src/shared/settings'
import { mountSettings, type SettingsEnv } from '../../src/ui/settings-ui'
import { type FakeChrome, installChrome, type Lang } from '../support/chrome'

const screen = (id: string, x: number): Display => ({ id, bounds: { x, y: 0, w: 1920, h: 1080 } })
const THREE = [screen('A', -1920), screen('B', 0), screen('C', 1920)]
const ON_B = { x: 0, y: 0, w: 1920, h: 1080 }

interface Mount {
  lang?: Lang
  displays?: Display[]
  settings?: Partial<Settings>
  disabled?: string[]
  shortcut?: string
  close?: () => void
}

const attachShadow = Element.prototype.attachShadow
const mounted: { destroy: () => void }[] = []

beforeAll(() => {
  Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) {
    return attachShadow.call(this, { ...init, mode: 'open' })
  }
})

afterAll(() => {
  Element.prototype.attachShadow = attachShadow
})

afterEach(() => {
  for (const view of mounted.splice(0)) view.destroy()
  document.body.replaceChildren()
  vi.useRealTimers()
})

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

const mount = async (options: Mount = {}) => {
  const fake: FakeChrome = installChrome({ lang: options.lang ?? 'en' })
  if (options.settings) fake.stores.sync.settings = { ...DEFAULTS, ...options.settings }
  if (options.disabled) fake.stores.local.disabledDisplays = options.disabled
  const host = document.createElement('div')
  document.body.append(host)
  const env: SettingsEnv = {
    layout: async () => ({ displays: options.displays ?? THREE, window: ON_B }),
    shortcut: async () => options.shortcut,
    openShortcuts: vi.fn(),
    iconUrl: 'icon.png',
    ...(options.close ? { close: options.close } : {}),
  }
  const view = mountSettings(host, env, 'popup')
  mounted.push(view)
  await view.ready
  await flush()
  const root = host.shadowRoot as ShadowRoot
  const one = <T extends Element>(selector: string): T => {
    const found = root.querySelector<T>(selector)
    if (!found) throw new Error(`missing ${selector}`)
    return found
  }
  const button = (text: string): HTMLButtonElement => {
    const found = [...root.querySelectorAll('button')].find((b) => b.textContent === text)
    if (!found) throw new Error(`missing button ${text}`)
    return found
  }
  const message = (key: string, sub?: string): string => fake.api.i18n.getMessage(key, sub)
  const saved = (): Settings => fake.stores.sync.settings as Settings
  return { fake, host, view, env, root, one, button, message, saved }
}

describe('text', () => {
  it.each(['en', 'ja'] as const)('shows every text from the %s messages', async (lang) => {
    const ui = await mount({ lang })
    expect(ui.root.textContent).toContain(ui.message('enabled'))
    expect(ui.root.textContent).toContain(ui.message('statusOn'))
    expect([...ui.fake.missing].filter((key) => !key.endsWith('Hint'))).toEqual([])
  })

  it('shows the shortcut and opens the shortcut settings', async () => {
    const ui = await mount({ shortcut: 'Alt+L' })
    expect(ui.root.textContent).toContain(ui.message('shortcut', 'Alt+L'))
    ui.button(ui.message('shortcutChange')).click()
    expect(ui.env.openShortcuts).toHaveBeenCalledOnce()
  })

  it('says when no shortcut is set', async () => {
    const ui = await mount()
    expect(ui.root.textContent).toContain(ui.message('shortcutNone'))
  })
})

describe('strength', () => {
  it('marks the saved preset', async () => {
    const ui = await mount({ settings: PRESETS.vivid })
    expect(ui.one<HTMLInputElement>('input[value="vivid"]').checked).toBe(true)
    expect(ui.one<HTMLInputElement>('input[value="recommended"]').checked).toBe(false)
  })

  it('marks no preset and says so after fine-tuning', async () => {
    const ui = await mount({ settings: { reach: 1.3 } })
    for (const input of ui.root.querySelectorAll<HTMLInputElement>('input[name="preset"]')) {
      expect(input.checked).toBe(false)
    }
    const note = [...ui.root.querySelectorAll('p')].find(
      (p) => p.textContent === ui.message('presetCustom'),
    )
    expect(note?.hidden).toBe(false)
  })

  it('saves a preset as soon as it is picked', async () => {
    const ui = await mount()
    ui.one<HTMLInputElement>('input[value="subtle"]').click()
    expect(ui.saved()).toEqual({ ...DEFAULTS, ...PRESETS.subtle })
  })

  it('saves a slider a moment after it stops moving', async () => {
    const ui = await mount()
    vi.useFakeTimers()
    const reach = ui.one<HTMLInputElement>('#range-reach')
    reach.value = '2.5'
    reach.dispatchEvent(new Event('input', { bubbles: true }))
    expect(ui.one('output[for="range-reach"]').textContent).toBe(ui.message('valueTimes', '2.50'))
    vi.advanceTimersByTime(150)
    expect(ui.fake.stores.sync.settings).toBeUndefined()
    vi.advanceTimersByTime(100)
    expect(ui.saved().reach).toBe(2.5)
  })

  it('saves the frame rate and the black bar option', async () => {
    const ui = await mount()
    ui.one<HTMLInputElement>('input[name="fps"][value="60"]').click()
    ui.one<HTMLInputElement>('#trimBars').click()
    expect(ui.saved()).toMatchObject({ fps: 60, trimBars: true })
  })
})

describe('switch', () => {
  it('turns the light off and says what that means', async () => {
    const ui = await mount()
    const power = ui.one<HTMLInputElement>('#enabled')
    power.click()
    expect(ui.saved().enabled).toBe(false)
    expect(power.getAttribute('aria-checked')).toBe('false')
    expect(ui.root.textContent).toContain(ui.message('statusOff'))
  })

  it('follows a change made in another window', async () => {
    const ui = await mount()
    await ui.fake.api.storage.sync.set({ settings: { ...DEFAULTS, enabled: false } })
    await flush()
    expect(ui.one<HTMLInputElement>('#enabled').checked).toBe(false)
  })
})

describe('reset', () => {
  it('goes back to the defaults but keeps the switch, and can be undone', async () => {
    const vivid = { ...DEFAULTS, ...PRESETS.vivid, enabled: false }
    const ui = await mount({ settings: vivid })
    ui.button(ui.message('reset')).click()
    expect(ui.saved()).toEqual({ ...DEFAULTS, enabled: false })
    const undo = ui.button(ui.message('undo'))
    expect(undo.parentElement?.hidden).toBe(false)
    undo.click()
    expect(ui.saved()).toEqual(vivid)
    expect(undo.parentElement?.hidden).toBe(true)
  })

  it('stops offering undo after a while', async () => {
    const ui = await mount({ settings: PRESETS.vivid })
    vi.useFakeTimers()
    ui.button(ui.message('reset')).click()
    const undo = ui.button(ui.message('undo'))
    vi.advanceTimersByTime(10_000)
    expect(undo.parentElement?.hidden).toBe(true)
  })
})

describe('monitor map', () => {
  it('draws every monitor and marks the one with the video', async () => {
    const ui = await mount()
    expect(ui.root.querySelectorAll('.map .monitor')).toHaveLength(3)
    expect(ui.one('.monitor.video').getAttribute('aria-label')).toBe(
      ui.message('displayVideoName', '2'),
    )
    const buttons = ui.root.querySelectorAll<HTMLButtonElement>('.map button')
    expect([...buttons].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true'])
  })

  it('turns a monitor off when it is pressed', async () => {
    const ui = await mount()
    ui.one<HTMLButtonElement>('.map button').click()
    expect(ui.fake.stores.local.disabledDisplays).toEqual(['A'])
    const first = ui.one<HTMLButtonElement>('.map button')
    expect(first.getAttribute('aria-pressed')).toBe('false')
    expect(first.textContent).toBe(ui.message('displayOff'))
  })

  it('explains a single monitor', async () => {
    const ui = await mount({ displays: [screen('B', 0)] })
    const note = ui.one<HTMLElement>('[role="status"]')
    expect(note.hidden).toBe(false)
    expect(note.textContent).toBe(ui.message('noOtherDisplays'))
  })

  it('explains a monitor too far away to light', async () => {
    const ui = await mount({ displays: [screen('B', 0), screen('Z', 9000)] })
    expect(ui.one('[role="status"]').textContent).toBe(ui.message('noLitDisplays'))
    expect(ui.one('.map button').textContent).toBe(ui.message('displayFar'))
  })
})

describe('closing', () => {
  it('closes with Escape and with the close button', async () => {
    const close = vi.fn()
    const ui = await mount({ close })
    ui.one('#enabled').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }),
    )
    ui.one<HTMLButtonElement>('.close').click()
    expect(close).toHaveBeenCalledTimes(2)
  })

  it('hides the close button where there is nothing to close', async () => {
    const ui = await mount()
    expect(ui.one<HTMLButtonElement>('.close').hidden).toBe(true)
  })

  it('saves a pending slider move and stops listening when closed', async () => {
    const ui = await mount()
    vi.useFakeTimers()
    const reach = ui.one<HTMLInputElement>('#range-reach')
    reach.value = '1.5'
    reach.dispatchEvent(new Event('input', { bubbles: true }))
    ui.view.destroy()
    expect(ui.saved().reach).toBe(1.5)
    expect(ui.fake.api.storage.onChanged.listeners.size).toBe(0)
  })
})
