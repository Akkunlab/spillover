import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

type Listener = (...args: never[]) => unknown

export class FakeEvent<L extends Listener> {
  readonly listeners = new Set<L>()
  addListener = (listener: L): void => {
    this.listeners.add(listener)
  }
  removeListener = (listener: L): void => {
    this.listeners.delete(listener)
  }
  emit = (...args: Parameters<L>): unknown[] =>
    [...this.listeners].map((listener) => listener(...args))
}

export type Lang = 'en' | 'ja'
type Area = 'sync' | 'local' | 'session'
type Messages = Record<
  string,
  { message: string; placeholders?: Record<string, { content: string }> }
>

export interface FakeDisplay {
  id: string
  bounds: { left: number; top: number; width: number; height: number }
}

export interface FakeWindow {
  id: number
  left: number
  top: number
  width: number
  height: number
  type?: string
  url?: string
  state?: string
  focused?: boolean
}

export interface FakeTab {
  id: number
  windowId: number
  url: string
}

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

export const messages = (lang: Lang): Messages =>
  JSON.parse(readFileSync(join(ROOT, '_locales', lang, 'messages.json'), 'utf8')) as Messages

export const display = (
  id: string,
  left: number,
  top = 0,
  width = 1920,
  height = 1080,
): FakeDisplay => ({
  id,
  bounds: { left, top, width, height },
})

export interface Options {
  lang?: Lang
  displays?: FakeDisplay[]
  windows?: FakeWindow[]
  tabs?: FakeTab[]
  respond?: (message: unknown) => unknown
}

export const createChrome = (options: Options = {}) => {
  const lang = options.lang ?? 'en'
  const strings = messages(lang)
  const missing = new Set<string>()
  const stores: Record<Area, Record<string, unknown>> = { sync: {}, local: {}, session: {} }
  const displays = [...(options.displays ?? [])]
  const windows = new Map((options.windows ?? []).map((w) => [w.id, { ...w }]))
  const tabs = new Map((options.tabs ?? []).map((t) => [t.id, { ...t }]))
  const tabMessages: { tabId: number; message: unknown }[] = []
  const openedTabs: string[] = []
  const injected: { tabId: number; files: string[] }[] = []
  const focused: number[] = []
  const badge = { text: '' }
  let nextWindowId = 100

  const onStorageChanged = new FakeEvent<
    (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
  >()
  const onRuntimeMessage = new FakeEvent<
    (
      message: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (r: unknown) => void,
    ) => unknown
  >()
  const onWindowRemoved = new FakeEvent<(id: number) => void>()

  const area = (name: Area) => ({
    get: async (key?: string | string[] | null) => {
      const keys = key == null ? Object.keys(stores[name]) : ([] as string[]).concat(key)
      return Object.fromEntries(
        keys.filter((k) => k in stores[name]).map((k) => [k, structuredClone(stores[name][k])]),
      )
    },
    set: async (items: Record<string, unknown>) => {
      const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {}
      for (const [k, value] of Object.entries(items)) {
        changes[k] = { oldValue: stores[name][k], newValue: structuredClone(value) }
        stores[name][k] = structuredClone(value)
      }
      queueMicrotask(() => onStorageChanged.emit(changes, name))
    },
  })

  const getMessage = (key: string, substitution?: string | string[]): string => {
    const entry = strings[key]
    if (!entry) {
      missing.add(key)
      return ''
    }
    const subs = substitution === undefined ? [] : ([] as string[]).concat(substitution)
    let text = entry.message
    for (const [name, placeholder] of Object.entries(entry.placeholders ?? {})) {
      text = text.replace(
        new RegExp(`\\$${name}\\$`, 'gi'),
        subs[Number(placeholder.content.slice(1)) - 1] ?? '',
      )
    }
    return text
  }

  const removeWindow = async (id: number): Promise<void> => {
    if (!windows.delete(id)) throw new Error(`No window with id: ${id}`)
    queueMicrotask(() => onWindowRemoved.emit(id))
  }

  const runtime = {
    id: 'test-extension' as string | undefined,
    getURL: (path: string) => `chrome-extension://test-extension/${path}`,
    onMessage: onRuntimeMessage,
    onInstalled: new FakeEvent<() => void>(),
    sendMessage: async (message: unknown) => options.respond?.(message),
  }

  const api = {
    i18n: { getMessage, getUILanguage: () => lang },
    storage: {
      sync: area('sync'),
      local: area('local'),
      session: area('session'),
      onChanged: onStorageChanged,
    },
    runtime,
    system: {
      display: {
        getInfo: async () => structuredClone(displays),
        onDisplayChanged: new FakeEvent<() => void>(),
      },
    },
    windows: {
      create: async (info: Omit<FakeWindow, 'id'>) => {
        const id = nextWindowId++
        windows.set(id, { ...info, id, state: 'normal' })
        return { id }
      },
      update: async (id: number, info: Partial<FakeWindow>) => {
        const win = windows.get(id)
        if (!win) throw new Error(`No window with id: ${id}`)
        Object.assign(win, info)
        if (info.focused) focused.push(id)
        return { ...win }
      },
      get: async (id: number) => {
        const win = windows.get(id)
        if (!win) throw new Error(`No window with id: ${id}`)
        return { ...win }
      },
      remove: removeWindow,
      onRemoved: onWindowRemoved,
    },
    tabs: {
      get: async (id: number) => {
        const tab = tabs.get(id)
        if (!tab) throw new Error(`No tab with id: ${id}`)
        return { ...tab }
      },
      query: async ({ url }: { url: string[] }) =>
        [...tabs.values()].filter((tab) =>
          url.some((pattern) => tab.url.startsWith(pattern.replace(/\*$/, ''))),
        ),
      sendMessage: async (tabId: number, message: unknown) => {
        tabMessages.push({ tabId, message })
      },
      create: async ({ url }: { url: string }) => {
        openedTabs.push(url)
        return { id: 999 }
      },
    },
    commands: {
      getAll: async () => [{ name: 'toggle', shortcut: 'Alt+L' }],
      onCommand: new FakeEvent<(command: string) => void>(),
    },
    action: {
      setBadgeText: async ({ text }: { text: string }) => {
        badge.text = text
      },
      setBadgeBackgroundColor: async () => {},
    },
    scripting: {
      executeScript: async ({ target, files }: { target: { tabId: number }; files: string[] }) => {
        injected.push({ tabId: target.tabId, files })
        return []
      },
    },
  }

  const send = (message: unknown, sender: chrome.runtime.MessageSender = {}): Promise<unknown> =>
    new Promise((resolve) => {
      let answered = false
      const results = onRuntimeMessage.emit(message, sender, (response) => {
        answered = true
        resolve(response)
      })
      if (!results.includes(true) && !answered) resolve(undefined)
    })

  return {
    api,
    lang,
    missing,
    stores,
    displays,
    windows,
    tabs,
    tabMessages,
    openedTabs,
    injected,
    focused,
    badge,
    send,
    removeWindow,
  }
}

export type FakeChrome = ReturnType<typeof createChrome>

export const installChrome = (options: Options = {}): FakeChrome => {
  const fake = createChrome(options)
  Object.defineProperty(globalThis, 'chrome', {
    value: fake.api,
    configurable: true,
    writable: true,
  })
  return fake
}
