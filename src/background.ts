import { type Rect, toParam } from './geometry'
import { type Display, displayFor, glowTargets } from './layout'
import { isRuntimeMessage } from './messages'
import {
  DISABLED_DISPLAYS_KEY,
  loadDisabledDisplays,
  loadSettings,
  onSettingsChanged,
  type Settings,
  saveSettings,
} from './settings'

interface Session {
  tabId: number | null
  windowIds: number[]
}

const SESSION_KEY = 'session'
const YOUTUBE = 'https://www.youtube.com/*'
const RELAYOUT_DELAY_MS = 400

let queue: Promise<void> = Promise.resolve()
let relayoutTimer: ReturnType<typeof setTimeout> | undefined

const enqueue = (task: () => Promise<void>): void => {
  queue = queue.then(task).catch((err: unknown) => console.warn('[spillover]', err))
}

const loadSession = async (): Promise<Session> => {
  const stored = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] as Session | undefined
  return stored ?? { tabId: null, windowIds: [] }
}

const saveSession = (session: Session): Promise<void> =>
  chrome.storage.session.set({ [SESSION_KEY]: session })

const closeAll = async (): Promise<void> => {
  const { windowIds } = await loadSession()
  await saveSession({ tabId: null, windowIds: [] })
  await Promise.all(windowIds.map((id) => chrome.windows.remove(id).catch(() => {})))
}

const toRect = (b: { left: number; top: number; width: number; height: number }): Rect => ({
  x: b.left,
  y: b.top,
  w: b.width,
  h: b.height,
})

const currentDisplays = async (): Promise<Display[]> =>
  (await chrome.system.display.getInfo()).map((d) => ({ id: d.id, bounds: toRect(d.bounds) }))

const openFor = async (tab: chrome.tabs.Tab): Promise<void> => {
  await closeAll()
  const settings = await loadSettings()
  if (!settings.enabled || tab.id === undefined) return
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
  const session: Session = { tabId: tab.id, windowIds: [] }
  for (const target of targets) {
    const params = new URLSearchParams({
      tab: String(tab.id),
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
    if (created?.id === undefined) continue
    session.windowIds.push(created.id)
    await saveSession(session)
    await chrome.windows.update(created.id, { state: 'fullscreen' })
  }
  if (session.windowIds.length > 0) {
    await chrome.windows.update(tab.windowId, { focused: true })
  }
}

const closeFor = async (tabId: number | undefined): Promise<void> => {
  const { tabId: owner } = await loadSession()
  if (owner === tabId) await closeAll()
}

const resyncTabs = async (): Promise<void> => {
  const tabs = await chrome.tabs.query({ url: YOUTUBE })
  await Promise.all(
    tabs.map((tab) =>
      tab.id === undefined
        ? Promise.resolve()
        : chrome.tabs.sendMessage(tab.id, { type: 'resync' }).catch(() => {}),
    ),
  )
}

const relayout = (): void => {
  clearTimeout(relayoutTimer)
  relayoutTimer = setTimeout(() => {
    enqueue(async () => {
      const { tabId } = await loadSession()
      if (tabId === null) return
      await closeAll()
      await chrome.tabs.sendMessage(tabId, { type: 'resync' }).catch(() => {})
    })
  }, RELAYOUT_DELAY_MS)
}

const showState = (settings: Settings): void => {
  void chrome.action.setBadgeText({ text: settings.enabled ? '' : 'OFF' })
  void chrome.action.setBadgeBackgroundColor({ color: '#5f6368' })
}

chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  if (!isRuntimeMessage(message)) return
  const tab = sender.tab
  if (message.type === 'enter' && tab) enqueue(() => openFor(tab))
  if (message.type === 'exit' && tab) enqueue(() => closeFor(tab.id))
  if (message.type === 'stop') enqueue(closeAll)
})

onSettingsChanged((settings, previous) => {
  showState(settings)
  if (!settings.enabled) {
    enqueue(closeAll)
  } else if (previous && !previous.enabled) {
    enqueue(resyncTabs)
  } else if (previous?.reach !== settings.reach) {
    relayout()
  }
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[DISABLED_DISPLAYS_KEY]) relayout()
})

chrome.system.display.onDisplayChanged.addListener(relayout)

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
    if (!session.windowIds.includes(windowId)) return
    await saveSession({ ...session, windowIds: session.windowIds.filter((id) => id !== windowId) })
  })
})

chrome.runtime.onInstalled.addListener(() => {
  enqueue(async () => {
    const tabs = await chrome.tabs.query({ url: YOUTUBE })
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
