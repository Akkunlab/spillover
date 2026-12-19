import type { Site } from './site'

export const youtube: Site = {
  matches: (url) => url.hostname === 'www.youtube.com',
  findVideo: (root) =>
    root.querySelector<HTMLVideoElement>('video.html5-main-video') ??
    root.querySelector<HTMLVideoElement>('video'),
  controlSlot: () => {
    const player = document.querySelector('#movie_player')
    const settings = player?.querySelector('.ytp-right-controls .ytp-settings-button')
    if (settings?.parentElement) {
      return { parent: settings.parentElement, before: settings, buttonClass: 'ytp-button' }
    }
    const right = player?.querySelector('.ytp-right-controls')
    return right
      ? { parent: right, before: right.firstElementChild, buttonClass: 'ytp-button' }
      : null
  },
  panelHost: () => document.querySelector<HTMLElement>('#movie_player'),
  panelBottom: (host) => {
    const bar = host.querySelector<HTMLElement>('.ytp-chrome-bottom')
    return bar ? host.getBoundingClientRect().bottom - bar.getBoundingClientRect().top : 64
  },
}
