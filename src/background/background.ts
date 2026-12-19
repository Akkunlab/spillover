import { type Rect, toParam } from '../core/geometry'
import { type Display, displayFor, glowTargets } from '../core/layout'
import { isRequestMessage, isRuntimeMessage, type RequestMessage } from '../shared/messages'
import {
  DISABLED_DISPLAYS_KEY,
  loadDisabledDisplays,
  loadSettings,
  onSettingsChanged,
  type Settings,
  saveSettings,
} from '../shared/settings'
import { SITE_PATTERNS } from '../sites'

interface Session {
  tabId: number | null
  windows: Record<string, number>
}

const SESSION_KEY = 'session'
const SYNC_DELAY_MS = 300
const EMPTY: Session = { tabId: null, windows: {} }

let queue: Promise<void> = Promise.resolve()
let syncTimer: ReturnType<typeof setTimeout> | undefined

const enqueue = (task: () => Promise<void>): void => {
  queue = queue.then(task).catch((err: unknown) => console.warn('[spillover]', err))
}

const loadSession = async (): Promise<Session> => {
  const stored = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] as
    | Partial<Session>
    | undefined
  return { tabId: stored?.tabId ?? null, windows: stored?.windows ?? {} }
}

const saveSession = (session: Session): Promise<void> =>
  chrome.storage.session.set({ [SESSION_KEY]: session })

const closeWindows = (ids: number[]): Promise<unknown> =>
  Promise.all(ids.map((id) => chrome.windows.remove(id).catch(() => {})))

const closeAll = async (): Promise<void> => {
  const { windows } = await loadSession()
  await saveSession(EMPTY)
  await closeWindows(Object.values(windows))
}

const toRect = (b: { left: number; top: number; width: number; height: number }): Rect => ({
  x: b.left,
  y: b.top,
  w: b.width,
  h: b.height,
})

const currentDisplays = async (): Promise<Display[]> =>
  (await chrome.system.display.getInfo()).map((d) => ({ id: d.id, bounds: toRect(d.bounds) }))

const openGlow = async (tabId: number, target: Display, main: Display): Promise<number | null> => {
  const params = new URLSearchParams({
    tab: String(tabId),
    view: toParam(target.bounds),
    main: toParam(main.bounds),
  })
  const created = await chrome.windows.create({
    url: chrome.runtime.getURL(`glow.html?${params}`),
    type: 'popup',
    focused: false,
    left: target.bounds.x,
    top: target.bounds.y,
    width: target.bounds.w,
    height: target.bounds.h,
  })
  if (created?.id === undefined) return null
  await chrome.windows.update(created.id, { state: 'fullscreen' })
  return created.id
}

const syncWindows = async (tabId: number): Promise<void> => {
  const settings = await loadSettings()
  const session = await loadSession()
  const owned = session.tabId === tabId ? session.windows : {}
  if (session.tabId !== tabId) await closeWindows(Object.values(session.windows))
  if (!settings.enabled) {
    await closeWindows(Object.values(owned))
    await saveSession(EMPTY)
    return
  }
  const tab = await chrome.tabs.get(tabId)
  const win = await chrome.windows.get(tab.windowId)
  const displays = await currentDisplays()
  const main = displayFor(displays, {
    x: win.left ?? 0,
    y: win.top ?? 0,
    w: win.width ?? 1,
    h: win.height ?? 1,
  })
  if (!main) return
  const targets = glowTargets(
    displays,
    main,
    main.bounds,
    settings.reach,
    await loadDisabledDisplays(),
  )
  const wanted = new Set(targets.map((d) => d.id))
  const windows: Record<string, number> = {}
  const stale: number[] = []
  for (const [displayId, windowId] of Object.entries(owned)) {
    if (wanted.has(displayId)) windows[displayId] = windowId
    else stale.push(windowId)
  }
  await saveSession({ tabId, windows })
  await closeWindows(stale)
  let opened = false
  for (const target of targets) {
    if (windows[target.id] !== undefined) continue
    const id = await openGlow(tabId, target, main)
    if (id === null) continue
    windows[target.id] = id
    opened = true
    await saveSession({ tabId, windows })
  }
  if (opened) await chrome.windows.update(tab.windowId, { focused: true })
}

const closeFor = async (tabId: number | undefined): Promise<void> => {
  const { tabId: owner } = await loadSession()
  if (owner === tabId) await closeAll()
}

const resyncTabs = async (): Promise<void> => {
  const tabs = await chrome.tabs.query({ url: SITE_PATTERNS })
  await Promise.all(
    tabs.map((tab) =>
      tab.id === undefined
        ? Promise.resolve()
        : chrome.tabs.sendMessage(tab.id, { type: 'resync' }).catch(() => {}),
    ),
  )
}

const scheduleSync = (rebuild: boolean): void => {
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    enqueue(async () => {
      const { tabId } = await loadSession()
      if (tabId === null) return
      if (rebuild) await closeAll()
      await syncWindows(tabId)
    })
  }, SYNC_DELAY_MS)
}

const showState = (settings: Settings): void => {
  void chrome.action.setBadgeText({ text: settings.enabled ? '' : 'OFF' })
  void chrome.action.setBadgeBackgroundColor({ color: '#5f6368' })
}

const answer = async (
  message: RequestMessage,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> => {
  if (message.type === 'layout') {
    const windowId = sender.tab?.windowId
    const win = windowId === undefined ? undefined : await chrome.windows.get(windowId)
    return {
      displays: await currentDisplays(),
      window: { x: win?.left ?? 0, y: win?.top ?? 0, w: win?.width ?? 1, h: win?.height ?? 1 },
    }
  }
  if (message.type === 'shortcut') {
    const commands = await chrome.commands.getAll()
    return { shortcut: commands.find((command) => command.name === 'toggle')?.shortcut }
  }
  await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
  return {}
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (isRequestMessage(message)) {
    void answer(message, sender).then(sendResponse, () => sendResponse(undefined))
    return true
  }
  if (!isRuntimeMessage(message)) return
  const tabId = sender.tab?.id
  if (message.type === 'enter' && tabId !== undefined) enqueue(() => syncWindows(tabId))
  if (message.type === 'exit') enqueue(() => closeFor(tabId))
  if (message.type === 'stop') enqueue(closeAll)
})

onSettingsChanged((settings, previous) => {
  showState(settings)
  if (!settings.enabled) {
    enqueue(closeAll)
  } else if (previous && !previous.enabled) {
    enqueue(resyncTabs)
  } else if (previous?.reach !== settings.reach) {
    scheduleSync(false)
  }
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[DISABLED_DISPLAYS_KEY]) scheduleSync(false)
})

chrome.system.display.onDisplayChanged.addListener(() => scheduleSync(true))

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'toggle') return
  enqueue(async () => {
    const settings = await loadSettings()
    await saveSettings({ enabled: !settings.enabled })
  })
})

chrome.windows.onRemoved.addListener((windowId) => {
  enqueue(async () => {
    const session = await loadSession()
    const entry = Object.entries(session.windows).find(([, id]) => id === windowId)
    if (!entry) return
    const windows = { ...session.windows }
    delete windows[entry[0]]
    await saveSession({ ...session, windows })
  })
})

chrome.runtime.onInstalled.addListener(() => {
  enqueue(async () => {
    const tabs = await chrome.tabs.query({ url: SITE_PATTERNS })
    await Promise.all(
      tabs.map((tab) =>
        tab.id === undefined
          ? Promise.resolve()
          : chrome.scripting
              .executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
              .then(() => {})
              .catch(() => {}),
      ),
    )
  })
})

void loadSettings().then(showState)
