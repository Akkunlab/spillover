import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountPlayerUi } from '../../src/content/player-ui'
import { DEFAULTS } from '../../src/shared/settings'
import { youtube } from '../../src/sites/youtube'
import { type FakeChrome, installChrome } from '../support/chrome'

const PLAYER = `
<div id="movie_player">
  <div class="ytp-chrome-bottom">
    <div class="ytp-chrome-controls">
      <div class="ytp-right-controls">
        <div class="ytp-right-controls-left">
          <button class="ytp-subtitles-button"></button>
          <button class="ytp-settings-button"></button>
        </div>
      </div>
    </div>
  </div>
</div>`

const LAYOUT = {
  displays: [
    { id: 'A', bounds: { x: -1920, y: 0, w: 1920, h: 1080 } },
    { id: 'B', bounds: { x: 0, y: 0, w: 1920, h: 1080 } },
  ],
  window: { x: 0, y: 0, w: 1920, h: 1080 },
}

const respond = (message: unknown): unknown => {
  const type = (message as { type?: string }).type
  if (type === 'layout') return LAYOUT
  if (type === 'shortcut') return { shortcut: 'Alt+L' }
  return undefined
}

const attachShadow = Element.prototype.attachShadow
let fake: FakeChrome

beforeAll(() => {
  Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) {
    return attachShadow.call(this, { ...init, mode: 'open' })
  }
})

afterAll(() => {
  Element.prototype.attachShadow = attachShadow
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  document.body.innerHTML = PLAYER
  fake = installChrome({ lang: 'ja', respond })
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  document.body.replaceChildren()
})

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(200)
}

const button = (): HTMLButtonElement | null =>
  document.querySelector<HTMLButtonElement>('#spillover-button')

const panel = (): HTMLElement | null => document.querySelector<HTMLElement>('#spillover-panel')

const start = async (): Promise<HTMLButtonElement> => {
  mountPlayerUi(youtube)
  await settle()
  const found = button()
  if (!found) throw new Error('no button')
  return found
}

describe('button', () => {
  it('sits right before the player settings button and is named for screen readers', async () => {
    const found = await start()
    expect(found.previousElementSibling?.className).toBe('ytp-subtitles-button')
    expect(found.nextElementSibling?.className).toBe('ytp-settings-button')
    expect(found.classList.contains('ytp-button')).toBe(true)
    expect(found.getAttribute('aria-label')).toBe(fake.api.i18n.getMessage('playerButton'))
  })

  it('shows rays only while the light is on', async () => {
    const found = await start()
    expect(found.querySelectorAll('line')).toHaveLength(7)
    await fake.api.storage.sync.set({ settings: { ...DEFAULTS, enabled: false } })
    await settle()
    expect(found.querySelectorAll('line')).toHaveLength(1)
  })

  it('comes back when the player rebuilds its controls', async () => {
    const found = await start()
    found.remove()
    await vi.advanceTimersByTimeAsync(1500)
    expect(button()?.nextElementSibling?.className).toBe('ytp-settings-button')
  })

  it('stays single when the page script runs again', async () => {
    await start()
    await start()
    expect(document.querySelectorAll('#spillover-button')).toHaveLength(1)
  })

  it('removes itself after the extension is reloaded', async () => {
    await start()
    fake.api.runtime.id = undefined
    await vi.advanceTimersByTimeAsync(1500)
    expect(button()).toBeNull()
  })
})

describe('panel', () => {
  it('opens over the video and closes from the same button', async () => {
    const found = await start()
    found.click()
    await settle()
    const opened = panel()
    expect(opened?.parentElement?.id).toBe('movie_player')
    expect(opened?.getAttribute('role')).toBe('dialog')
    expect(opened?.style.opacity).toBe('1')
    expect(found.getAttribute('aria-expanded')).toBe('true')
    found.click()
    expect(found.getAttribute('aria-expanded')).toBe('false')
    await settle()
    expect(panel()).toBeNull()
  })

  it('closes when the page is clicked elsewhere, but not when the panel is used', async () => {
    const found = await start()
    found.click()
    await settle()
    panel()?.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    expect(found.getAttribute('aria-expanded')).toBe('true')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    expect(found.getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps key presses inside the panel away from the player', async () => {
    const found = await start()
    found.click()
    await settle()
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    panel()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    document.removeEventListener('keydown', heard)
    expect(heard).not.toHaveBeenCalled()
  })

  it('closes with Escape and gives the focus back to the button', async () => {
    const found = await start()
    found.click()
    await settle()
    const inside = panel()?.shadowRoot?.querySelector('#enabled')
    inside?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }),
    )
    expect(found.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(found)
  })
})
