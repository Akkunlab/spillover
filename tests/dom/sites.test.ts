import { afterEach, describe, expect, it } from 'vitest'
import { SITE_PATTERNS, siteFor } from '../../src/sites'
import { youtube } from '../../src/sites/youtube'

afterEach(() => {
  document.body.replaceChildren()
})

describe('siteFor', () => {
  it('uses the YouTube rules on YouTube', () => {
    expect(siteFor(new URL('https://www.youtube.com/watch?v=a'))).toBe(youtube)
  })

  it('falls back to rules that only find the video elsewhere', () => {
    const site = siteFor(new URL('https://example.com/'))
    expect(site).not.toBe(youtube)
    expect(site.controlSlot()).toBeNull()
    const video = document.createElement('video')
    document.body.append(video)
    expect(site.findVideo(document.body)).toBe(video)
    expect(site.findVideo(video)).toBe(video)
  })

  it('matches every site pattern with a set of rules', () => {
    for (const pattern of SITE_PATTERNS) {
      expect(siteFor(new URL(pattern.replace('*', '')))).not.toBe(
        siteFor(new URL('https://example.com/')),
      )
    }
  })
})

describe('youtube', () => {
  it('prefers the main player video over other videos', () => {
    document.body.innerHTML =
      '<div id="movie_player"><video class="preview"></video><video class="html5-main-video"></video></div>'
    expect(youtube.findVideo(document.body)?.className).toBe('html5-main-video')
  })

  it('falls back to the start of the right controls without a settings button', () => {
    document.body.innerHTML =
      '<div id="movie_player"><div class="ytp-right-controls"><button class="first"></button></div></div>'
    const slot = youtube.controlSlot()
    expect(slot?.parent.className).toBe('ytp-right-controls')
    expect((slot?.before as HTMLElement | null)?.className).toBe('first')
  })

  it('finds no place for the button outside a player', () => {
    expect(youtube.controlSlot()).toBeNull()
    expect(youtube.panelHost()).toBeNull()
  })

  it('keeps the panel above a default control bar height when the bar is missing', () => {
    document.body.innerHTML = '<div id="movie_player"></div>'
    const host = youtube.panelHost()
    if (!host) throw new Error('no host')
    expect(youtube.panelBottom(host)).toBe(64)
  })
})
