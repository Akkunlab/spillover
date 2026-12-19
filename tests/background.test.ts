import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULTS, type Settings } from '../src/shared/settings'
import {
  display,
  type FakeChrome,
  type FakeDisplay,
  type FakeTab,
  type FakeWindow,
  installChrome,
} from './support/chrome'

const A = display('A', -1920)
const B = display('B', 0)
const C = display('C', 1920)
const D = display('D', 3840)
const BROWSER: FakeWindow = { id: 1, left: 0, top: 0, width: 1920, height: 1080 }
const VIDEO_TAB: FakeTab = { id: 7, windowId: 1, url: 'https://www.youtube.com/watch?v=a' }

interface Setup {
  displays?: FakeDisplay[]
  windows?: FakeWindow[]
  tabs?: FakeTab[]
  settings?: Partial<Settings>
  disabled?: string[]
}

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(1000)
}

const start = async (setup: Setup = {}): Promise<FakeChrome> => {
  vi.resetModules()
  const fake = installChrome({
    displays: setup.displays ?? [A, B, C],
    windows: setup.windows ?? [BROWSER],
    tabs: setup.tabs ?? [VIDEO_TAB],
  })
  if (setup.settings) fake.stores.sync.settings = { ...DEFAULTS, ...setup.settings }
  if (setup.disabled) fake.stores.local.disabledDisplays = setup.disabled
  await import('../src/background/background')
  await settle()
  return fake
}

const from = (tab: FakeTab): chrome.runtime.MessageSender => ({
  tab: { id: tab.id, windowId: tab.windowId } as chrome.tabs.Tab,
})

const enter = async (fake: FakeChrome, tab: FakeTab = VIDEO_TAB): Promise<void> => {
  await fake.send({ type: 'enter' }, from(tab))
  await settle()
}

const glowWindows = (fake: FakeChrome): FakeWindow[] =>
  [...fake.windows.values()].filter((w) => w.url?.includes('glow.html'))

const lit = (fake: FakeChrome): string[] =>
  glowWindows(fake)
    .map((w) => fake.displays.find((d) => d.bounds.left === w.left)?.id ?? '?')
    .sort()

const windowOn = (fake: FakeChrome, id: string): FakeWindow | undefined => {
  const target = fake.displays.find((d) => d.id === id)
  return glowWindows(fake).find((w) => w.left === target?.bounds.left)
}

const updateSettings = async (fake: FakeChrome, patch: Partial<Settings>): Promise<void> => {
  const current = (fake.stores.sync.settings as Settings | undefined) ?? DEFAULTS
  await fake.api.storage.sync.set({ settings: { ...current, ...patch } })
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('entering fullscreen', () => {
  it('opens a fullscreen light window on every other monitor in reach', async () => {
    const fake = await start()
    await enter(fake)
    expect(lit(fake)).toEqual(['A', 'C'])
    for (const win of glowWindows(fake)) {
      expect(win).toMatchObject({ type: 'popup', focused: false, state: 'fullscreen', width: 1920 })
      expect(win.url).toContain('tab=7')
    }
    expect(fake.focused.at(-1)).toBe(BROWSER.id)
  })

  it('leaves out monitors the user turned off', async () => {
    const fake = await start({ disabled: ['A'] })
    await enter(fake)
    expect(lit(fake)).toEqual(['C'])
  })

  it('opens nothing while the light is switched off', async () => {
    const fake = await start({ settings: { enabled: false } })
    await enter(fake)
    expect(glowWindows(fake)).toEqual([])
  })

  it('hands the light over when another tab goes fullscreen', async () => {
    const second: FakeWindow = { id: 2, left: 1920, top: 0, width: 1920, height: 1080 }
    const tab: FakeTab = { id: 8, windowId: 2, url: 'https://www.youtube.com/watch?v=b' }
    const fake = await start({ windows: [BROWSER, second], tabs: [VIDEO_TAB, tab] })
    await enter(fake)
    const before = glowWindows(fake).map((w) => w.id)
    await enter(fake, tab)
    expect(lit(fake)).toEqual(['A', 'B'])
    for (const id of before) expect(fake.windows.has(id)).toBe(false)
    expect(fake.stores.session.session).toMatchObject({ tabId: 8 })
  })
})

describe('leaving fullscreen', () => {
  it('closes every light window', async () => {
    const fake = await start()
    await enter(fake)
    await fake.send({ type: 'exit' }, from(VIDEO_TAB))
    await settle()
    expect(glowWindows(fake)).toEqual([])
    expect(fake.stores.session.session).toEqual({ tabId: null, windows: {} })
  })

  it('ignores another tab leaving fullscreen', async () => {
    const fake = await start()
    await enter(fake)
    await fake.send({ type: 'exit' }, from({ id: 99, windowId: 1, url: '' }))
    await settle()
    expect(lit(fake)).toEqual(['A', 'C'])
  })

  it('closes everything when a light window asks to stop', async () => {
    const fake = await start()
    await enter(fake)
    await fake.send({ type: 'stop' })
    await settle()
    expect(glowWindows(fake)).toEqual([])
  })

  it('forgets a light window the user closed by hand', async () => {
    const fake = await start()
    await enter(fake)
    const left = windowOn(fake, 'A')
    if (!left) throw new Error('no window on A')
    await fake.removeWindow(left.id)
    await settle()
    const session = fake.stores.session.session as { windows: Record<string, number> }
    expect(Object.keys(session.windows)).toEqual(['C'])
  })
})

describe('changing settings while watching', () => {
  it('closes only the window that went out of reach and keeps the others', async () => {
    const fake = await start({ displays: [A, B, C, D] })
    await enter(fake)
    expect(lit(fake)).toEqual(['A', 'C', 'D'])
    const kept = [windowOn(fake, 'A')?.id, windowOn(fake, 'C')?.id]
    await updateSettings(fake, { reach: 0.5 })
    expect(lit(fake)).toEqual(['A', 'C'])
    expect([windowOn(fake, 'A')?.id, windowOn(fake, 'C')?.id]).toEqual(kept)
  })

  it('opens a window when a monitor comes into reach', async () => {
    const fake = await start({ displays: [A, B, C, D], settings: { reach: 0.5 } })
    await enter(fake)
    expect(lit(fake)).toEqual(['A', 'C'])
    await updateSettings(fake, { reach: 2 })
    expect(lit(fake)).toEqual(['A', 'C', 'D'])
  })

  it('turns one monitor off and back on', async () => {
    const fake = await start()
    await enter(fake)
    const kept = windowOn(fake, 'A')?.id
    await fake.api.storage.local.set({ disabledDisplays: ['C'] })
    await settle()
    expect(lit(fake)).toEqual(['A'])
    expect(windowOn(fake, 'A')?.id).toBe(kept)
    await fake.api.storage.local.set({ disabledDisplays: [] })
    await settle()
    expect(lit(fake)).toEqual(['A', 'C'])
  })

  it('closes everything when switched off and asks the tabs to start again when switched on', async () => {
    const fake = await start()
    await enter(fake)
    await updateSettings(fake, { enabled: false })
    expect(glowWindows(fake)).toEqual([])
    expect(fake.badge.text).toBe('OFF')
    await updateSettings(fake, { enabled: true })
    expect(fake.badge.text).toBe('')
    expect(fake.tabMessages).toContainEqual({ tabId: 7, message: { type: 'resync' } })
  })

  it('rebuilds the windows when the monitor layout changes', async () => {
    const fake = await start()
    await enter(fake)
    const before = glowWindows(fake).map((w) => w.id)
    fake.displays.splice(fake.displays.indexOf(C), 1)
    fake.api.system.display.onDisplayChanged.emit()
    await settle()
    expect(lit(fake)).toEqual(['A'])
    for (const id of before) expect(fake.windows.has(id)).toBe(false)
  })
})

describe('shortcuts and setup', () => {
  it('flips the light with the keyboard shortcut', async () => {
    const fake = await start()
    fake.api.commands.onCommand.emit('toggle')
    await settle()
    expect(fake.stores.sync.settings).toMatchObject({ enabled: false })
    fake.api.commands.onCommand.emit('toggle')
    await settle()
    expect(fake.stores.sync.settings).toMatchObject({ enabled: true })
  })

  it('adds the page script to video tabs that were already open', async () => {
    const other: FakeTab = { id: 9, windowId: 1, url: 'https://example.com/' }
    const fake = await start({ tabs: [VIDEO_TAB, other] })
    fake.api.runtime.onInstalled.emit()
    await settle()
    expect(fake.injected).toEqual([{ tabId: 7, files: ['content.js'] }])
  })

  it('ignores messages it does not know', async () => {
    const fake = await start()
    expect(await fake.send({ type: 'unknown' }, from(VIDEO_TAB))).toBeUndefined()
    await settle()
    expect(glowWindows(fake)).toEqual([])
  })
})

describe('answering the settings panel', () => {
  it('tells the panel where the monitors and the browser window are', async () => {
    const fake = await start()
    const layout = await fake.send({ type: 'layout' }, from(VIDEO_TAB))
    expect(layout).toEqual({
      displays: [A, B, C].map((d) => ({
        id: d.id,
        bounds: { x: d.bounds.left, y: d.bounds.top, w: d.bounds.width, h: d.bounds.height },
      })),
      window: { x: 0, y: 0, w: 1920, h: 1080 },
    })
  })

  it('tells the panel the on / off shortcut and opens the shortcut settings', async () => {
    const fake = await start()
    expect(await fake.send({ type: 'shortcut' })).toEqual({ shortcut: 'Alt+L' })
    await fake.send({ type: 'openShortcuts' })
    expect(fake.openedTabs).toEqual(['chrome://extensions/shortcuts'])
  })
})
