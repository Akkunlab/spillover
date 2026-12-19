export interface ControlSlot {
  parent: Element
  before: Element | null
  buttonClass: string
}

export interface Site {
  matches: (url: URL) => boolean
  findVideo: (root: Element) => HTMLVideoElement | null
  controlSlot: () => ControlSlot | null
  panelHost: () => HTMLElement | null
  panelBottom: (host: HTMLElement) => number
}
