import { loadSettings, onSettingsChanged } from '../shared/settings'
import type { Site } from '../sites/site'
import { type Layout, mountSettings, type SettingsEnv, type SettingsView } from '../ui/settings-ui'

const BUTTON_ID = 'spillover-button'
const PANEL_ID = 'spillover-panel'
const CHECK_INTERVAL_MS = 1500
const PANEL_WIDTH = 440
const PANEL_GAP = 12
const PANEL_MIN_HEIGHT = 200
const PANEL_SHIFT = 8
const PANEL_MOTION_MS = 150
const SVG_NS = 'http://www.w3.org/2000/svg'
const SWALLOWED = [
  'click',
  'dblclick',
  'mousedown',
  'mouseup',
  'pointerdown',
  'pointerup',
  'wheel',
  'keydown',
  'keyup',
  'keypress',
  'contextmenu',
] as const

const RAYS = [
  [6, 8.6, 3, 7],
  [5.6, 11, 2.4, 11],
  [6, 13.4, 3, 15],
  [18, 8.6, 21, 7],
  [18.4, 11, 21.6, 11],
  [18, 13.4, 21, 15],
] as const

const svgElement = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] => {
  const element = document.createElementNS(SVG_NS, tag)
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value))
  return element
}

const glyph = (lit: boolean): SVGSVGElement => {
  const svg = svgElement('svg', { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none' })
  svg.setAttribute('aria-hidden', 'true')
  const stroke = { stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round' }
  svg.append(
    svgElement('rect', {
      x: lit ? 8 : 8.8,
      y: lit ? 7.5 : 8.3,
      width: lit ? 8 : 6.4,
      height: lit ? 7 : 5.4,
      rx: 1.4,
      ...(lit ? { fill: 'currentColor' } : stroke),
    }),
    svgElement('line', { x1: 9.6, y1: 17.6, x2: 14.4, y2: 17.6, ...stroke }),
  )
  if (lit) {
    for (const [x1, y1, x2, y2] of RAYS)
      svg.append(svgElement('line', { x1, y1, x2, y2, ...stroke }))
  }
  return svg
}

const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

export const mountPlayerUi = (site: Site): void => {
  const label = chrome.i18n.getMessage('playerButton')
  let lit = true
  let panel: HTMLDivElement | null = null
  let view: SettingsView | null = null

  for (const id of [BUTTON_ID, PANEL_ID]) document.getElementById(id)?.remove()

  const button = document.createElement('button')
  button.id = BUTTON_ID
  button.type = 'button'
  button.setAttribute('aria-label', label)
  button.setAttribute('aria-haspopup', 'dialog')
  button.setAttribute('aria-expanded', 'false')
  button.dataset.tooltipTitle = label
  button.title = label
  button.style.cssText = 'display:inline-flex;align-items:center;justify-content:center'

  const paint = (): void => {
    button.replaceChildren(glyph(lit))
  }

  const close = (restoreFocus: boolean): void => {
    if (!panel) return
    const closing = panel
    view?.destroy()
    panel = null
    view = null
    button.setAttribute('aria-expanded', 'false')
    if (restoreFocus) button.focus()
    if (reducedMotion()) {
      closing.remove()
      return
    }
    closing.style.opacity = '0'
    closing.style.transform = `translateY(${PANEL_SHIFT}px)`
    setTimeout(() => closing.remove(), PANEL_MOTION_MS)
  }

  const env: SettingsEnv = {
    layout: () => chrome.runtime.sendMessage<{ type: 'layout' }, Layout>({ type: 'layout' }),
    shortcut: async () =>
      (
        await chrome.runtime.sendMessage<{ type: 'shortcut' }, { shortcut?: string }>({
          type: 'shortcut',
        })
      )?.shortcut,
    openShortcuts: () => {
      void chrome.runtime.sendMessage({ type: 'openShortcuts' })
    },
    iconUrl: chrome.runtime.getURL('icons/icon-48.png'),
    close: () => close(true),
  }

  const open = (): void => {
    const host = site.panelHost()
    if (!host) return
    const bottom = site.panelBottom(host) + PANEL_GAP
    const container = document.createElement('div')
    container.id = PANEL_ID
    container.setAttribute('role', 'dialog')
    container.setAttribute('aria-label', label)
    container.style.cssText = [
      'all:initial',
      'display:block',
      'position:absolute',
      `right:${PANEL_GAP}px`,
      `bottom:${bottom}px`,
      `width:${PANEL_WIDTH}px`,
      `max-width:calc(100% - ${PANEL_GAP * 2}px)`,
      `max-height:${Math.max(PANEL_MIN_HEIGHT, host.clientHeight - bottom - PANEL_GAP)}px`,
      'overflow:auto',
      'overscroll-behavior:contain',
      'z-index:80',
      'border-radius:12px',
      'background:rgba(20,20,24,.8)',
      'backdrop-filter:blur(24px) saturate(1.4)',
      'border:1px solid rgba(255,255,255,.1)',
      'box-shadow:0 12px 40px rgba(0,0,0,.45)',
      'color-scheme:dark',
      'opacity:0',
      `transform:translateY(${PANEL_SHIFT}px)`,
      `transition:opacity ${PANEL_MOTION_MS}ms ease-out,transform ${PANEL_MOTION_MS}ms ease-out`,
    ].join(';')
    for (const type of SWALLOWED) container.addEventListener(type, (e) => e.stopPropagation())
    const settings = mountSettings(container, env, 'panel')
    host.append(container)
    panel = container
    view = settings
    button.setAttribute('aria-expanded', 'true')
    void settings.ready.then(() => {
      if (panel !== container) return
      container.style.opacity = '1'
      container.style.transform = 'none'
      settings.focus()
    })
  }

  button.addEventListener('click', (event) => {
    event.stopPropagation()
    if (panel) close(true)
    else open()
  })

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!panel) return
      const path = event.composedPath()
      if (!path.includes(panel) && !path.includes(button)) close(false)
    },
    true,
  )

  const place = (): void => {
    if (!chrome.runtime?.id) {
      clearInterval(timer)
      button.remove()
      panel?.remove()
      return
    }
    const slot = site.controlSlot()
    if (!slot || (button.parentElement === slot.parent && button.isConnected)) return
    button.className = `${slot.buttonClass} spillover-button`
    slot.parent.insertBefore(button, slot.before)
  }

  const timer = setInterval(place, CHECK_INTERVAL_MS)
  place()
  paint()
  void loadSettings().then((settings) => {
    lit = settings.enabled
    paint()
  })
  onSettingsChanged((settings) => {
    lit = settings.enabled
    paint()
  })
}
