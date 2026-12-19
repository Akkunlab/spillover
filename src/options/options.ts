import { mountSettings, type View } from '../ui/settings-ui'

const detectView = async (): Promise<View> =>
  new URLSearchParams(location.search).get('view') === 'page' || (await chrome.tabs.getCurrent())
    ? 'page'
    : 'popup'

const start = async (): Promise<void> => {
  const app = document.getElementById('app')
  if (!app) return
  const view = await detectView()
  document.documentElement.dataset.view = view
  document.documentElement.lang = chrome.i18n.getUILanguage()
  const settings = mountSettings(
    app,
    {
      layout: async () => {
        const win = await chrome.windows.getCurrent()
        const displays = await chrome.system.display.getInfo()
        return {
          displays: displays.map((d) => ({
            id: d.id,
            bounds: { x: d.bounds.left, y: d.bounds.top, w: d.bounds.width, h: d.bounds.height },
          })),
          window: { x: win.left ?? 0, y: win.top ?? 0, w: win.width ?? 1, h: win.height ?? 1 },
        }
      },
      shortcut: async () =>
        (await chrome.commands.getAll()).find((command) => command.name === 'toggle')?.shortcut,
      openShortcuts: () => {
        void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
      },
      iconUrl: 'icons/icon-48.png',
    },
    view,
  )
  await settings.ready
  app.classList.add('shown')
}

void start()
