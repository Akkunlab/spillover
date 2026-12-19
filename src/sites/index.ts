import type { Site } from './site'
import { youtube } from './youtube'

export const SITES: readonly Site[] = [youtube]

export const SITE_PATTERNS = ['https://www.youtube.com/*']

const generic: Site = {
  matches: () => true,
  findVideo: (root) => (root instanceof HTMLVideoElement ? root : root.querySelector('video')),
  controlSlot: () => null,
  panelHost: () => null,
  panelBottom: () => 0,
}

export const siteFor = (url: URL): Site => SITES.find((site) => site.matches(url)) ?? generic
