import { buildFieldMap, type FieldMap, paintField } from '../core/field'
import { decodeBase64 } from '../core/frame'
import { fromParam, type Rect } from '../core/geometry'
import { type ConfigMessage, type FrameMessage, GLOW_PORT } from '../shared/messages'
import { DEFAULTS, loadSettings, onSettingsChanged, type Settings } from '../shared/settings'

const COLUMNS = 256
const IDLE_RENDERS = 30

interface Source {
  pixels: Uint8ClampedArray
  w: number
  h: number
  frame: Rect
}

interface Field {
  key: string
  margin: number
  map: FieldMap
  canvas: OffscreenCanvas
  ctx: OffscreenCanvasRenderingContext2D
  image: ImageData
}

const params = new URLSearchParams(location.search)
const tabId = Number(params.get('tab'))
const view = fromParam(params.get('view'))
const main = fromParam(params.get('main'))

const closeSelf = async (): Promise<void> => {
  const current = await chrome.windows.getCurrent()
  if (current.id !== undefined) await chrome.windows.remove(current.id)
}

const start = (view: Rect, main: Rect): void => {
  const scale = COLUMNS / view.w
  const rows = Math.max(1, Math.round(view.h * scale))
  const canvas = document.getElementById('glow') as HTMLCanvasElement
  canvas.width = COLUMNS
  canvas.height = rows
  const viewCtx = canvas.getContext('2d')
  const layer = new OffscreenCanvas(COLUMNS, rows)
  const layerCtx = layer.getContext('2d')
  if (!viewCtx || !layerCtx) return

  let settings: Settings = { ...DEFAULTS }
  let source: Source | null = null
  let field: Field | null = null
  let fresh = false
  let idle = 0
  let renderedAt = 0

  const blurPx = (frame: Rect): number => (settings.blur / 100) * frame.h * scale

  const fieldFor = (src: Source): Field | null => {
    const margin = Math.ceil(blurPx(src.frame) * 3) + 2
    const key = JSON.stringify([
      src.frame,
      src.w,
      src.h,
      settings.reach,
      settings.edgeWidth,
      settings.fade,
      margin,
    ])
    if (field?.key === key) return field
    const cols = COLUMNS + margin * 2
    const fieldRows = rows + margin * 2
    const fieldCanvas = new OffscreenCanvas(cols, fieldRows)
    const ctx = fieldCanvas.getContext('2d')
    if (!ctx) return null
    const area = {
      x: view.x - margin / scale,
      y: view.y - margin / scale,
      w: cols / scale,
      h: fieldRows / scale,
    }
    field = {
      key,
      margin,
      map: buildFieldMap({ area, cols, rows: fieldRows }, src.frame, src.w, src.h, settings),
      canvas: fieldCanvas,
      ctx,
      image: new ImageData(cols, fieldRows),
    }
    return field
  }

  const render = (now: number): void => {
    requestAnimationFrame(render)
    if (now - renderedAt < 1000 / settings.fps - 2 || (!fresh && idle >= IDLE_RENDERS)) return
    renderedAt = now
    const current = source ? fieldFor(source) : null
    if (!source || !current) return
    if (fresh) {
      paintField(current.map, source.pixels, current.image.data)
      current.ctx.putImageData(current.image, 0, 0)
      fresh = false
      idle = 0
    } else {
      idle++
    }
    layerCtx.save()
    layerCtx.globalAlpha = 1 - (settings.smoothing / 100) ** (30 / settings.fps)
    layerCtx.filter = `blur(${blurPx(source.frame)}px) brightness(${settings.brightness}%) saturate(${settings.saturation}%)`
    layerCtx.drawImage(current.canvas, -current.margin, -current.margin)
    layerCtx.restore()
    viewCtx.globalCompositeOperation = 'copy'
    viewCtx.drawImage(layer, 0, 0)
  }

  const port = chrome.tabs.connect(tabId, { name: GLOW_PORT, frameId: 0 })
  const sendConfig = (): void => {
    const config: ConfigMessage = { type: 'config', fps: settings.fps, trimBars: settings.trimBars }
    port.postMessage(config)
  }

  port.onMessage.addListener((message: FrameMessage) => {
    if (message?.type !== 'frame') return
    source = {
      pixels: decodeBase64(message.px),
      w: message.w,
      h: message.h,
      frame: {
        x: main.x + message.frame.x * main.w,
        y: main.y + message.frame.y * main.h,
        w: message.frame.w * main.w,
        h: message.frame.h * main.h,
      },
    }
    fresh = true
  })
  port.onDisconnect.addListener(() => {
    void closeSelf()
  })

  void loadSettings().then((loaded) => {
    settings = loaded
    sendConfig()
  })
  onSettingsChanged((next) => {
    settings = next
    fresh = source !== null
    sendConfig()
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') void chrome.runtime.sendMessage({ type: 'stop' })
  })

  requestAnimationFrame(render)
}

if (view && main && Number.isInteger(tabId)) {
  start(view, main)
} else {
  void closeSelf()
}
