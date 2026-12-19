import {
  BarDetector,
  type Box,
  crop,
  encodeBase64,
  fittedRect,
  sampleSize,
  subRect,
} from '../core/frame'
import {
  type ConfigMessage,
  type FrameMessage,
  GLOW_PORT,
  isRuntimeMessage,
} from '../shared/messages'
import { siteFor } from '../sites'
import { mountPlayerUi } from './player-ui'

const SAMPLE_LONG_SIDE = 64

const site = siteFor(new URL(location.href))

const canvas = new OffscreenCanvas(1, 1)
const ctx = canvas.getContext('2d', { willReadFrequently: false })
const bars = new BarDetector()
const ports = new Map<chrome.runtime.Port, ConfigMessage>()
let video: HTMLVideoElement | null = null
let watching = false
let sentAt = 0

const notify = (type: 'enter' | 'exit'): void => {
  try {
    chrome.runtime.sendMessage({ type }).catch(() => {})
  } catch {}
}

const fullscreenVideo = (): HTMLVideoElement | null => {
  const root = document.fullscreenElement
  if (!root) return null
  return root instanceof HTMLVideoElement ? root : site.findVideo(root)
}

const wanted = (): { fps: number; trimBars: boolean } => {
  let fps = 0
  let trimBars = false
  for (const config of ports.values()) {
    fps = Math.max(fps, config.fps)
    trimBars ||= config.trimBars
  }
  return { fps: fps || 30, trimBars }
}

const viewportFrame = (target: HTMLVideoElement, aspect: number) => {
  const r = target.getBoundingClientRect()
  return fittedRect(
    {
      x: r.left / innerWidth,
      y: r.top / innerHeight,
      w: r.width / innerWidth,
      h: r.height / innerHeight,
    },
    aspect * (innerHeight / innerWidth),
    getComputedStyle(target).objectFit,
  )
}

const sample = (): void => {
  if (!ctx || !video || video.readyState < 2 || ports.size === 0) return
  const aspect = video.videoWidth / video.videoHeight || 16 / 9
  const { w, h } = sampleSize(aspect, SAMPLE_LONG_SIDE)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(video, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)
  const box: Box = wanted().trimBars
    ? bars.update(data, w, h, video.currentSrc)
    : { x0: 0, y0: 0, x1: w, y1: h }
  const message: FrameMessage = {
    type: 'frame',
    w: box.x1 - box.x0,
    h: box.y1 - box.y0,
    px: encodeBase64(crop(data, w, box)),
    frame: subRect(viewportFrame(video, aspect), box, w, h),
  }
  for (const port of ports.keys()) port.postMessage(message)
}

const onFrame = (now: number): void => {
  if (!video || ports.size === 0) {
    watching = false
    return
  }
  if (now - sentAt >= 1000 / wanted().fps - 2) {
    sentAt = now
    sample()
  }
  video.requestVideoFrameCallback(onFrame)
}

const watch = (): void => {
  sample()
  if (watching || !video) return
  watching = true
  video.requestVideoFrameCallback(onFrame)
}

const stop = (): void => {
  for (const port of ports.keys()) port.disconnect()
  ports.clear()
  video = null
  watching = false
}

const sync = (): void => {
  const next = fullscreenVideo()
  if (next && !video) {
    video = next
    notify('enter')
  } else if (!next && video) {
    stop()
    notify('exit')
  }
}

document.addEventListener('fullscreenchange', sync)

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (isRuntimeMessage(message) && message.type === 'resync' && video) notify('enter')
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== GLOW_PORT) return
  if (!video) {
    port.disconnect()
    return
  }
  ports.set(port, { type: 'config', fps: 30, trimBars: false })
  port.onMessage.addListener((message: ConfigMessage) => {
    if (message?.type !== 'config') return
    ports.set(port, message)
    watch()
  })
  port.onDisconnect.addListener(() => ports.delete(port))
})

sync()
mountPlayerUi(site)
