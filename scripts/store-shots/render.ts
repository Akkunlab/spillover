import { sampleSize } from '../../src/core/frame'
import { SCENE_H, SCENE_W } from './scenes'

export interface Frame {
  pixels: Uint8ClampedArray
  w: number
  h: number
}

export type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

export const context = (canvas: OffscreenCanvas | HTMLCanvasElement): Context => {
  const ctx = canvas.getContext('2d') as Context | null
  if (!ctx) throw new Error('2d context unavailable')
  return ctx
}

export const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

export const place = (node: HTMLElement, style: Partial<CSSStyleDeclaration>): HTMLElement => {
  Object.assign(node.style, style)
  return node
}

export const sampleFrame = (video: OffscreenCanvas | HTMLCanvasElement): Frame => {
  const { w, h } = sampleSize(SCENE_W / SCENE_H, 64)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = context(canvas)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(video, 0, 0, w, h)
  return { pixels: ctx.getImageData(0, 0, w, h).data, w, h }
}

export const averageColor = (
  canvas: OffscreenCanvas | HTMLCanvasElement,
): [number, number, number] => {
  const { data } = context(canvas).getImageData(0, 0, canvas.width, canvas.height)
  const sum = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    sum[0] = (sum[0] ?? 0) + (data[i] ?? 0)
    sum[1] = (sum[1] ?? 0) + (data[i + 1] ?? 0)
    sum[2] = (sum[2] ?? 0) + (data[i + 2] ?? 0)
  }
  const n = data.length / 4
  return [
    Math.round((sum[0] ?? 0) / n),
    Math.round((sum[1] ?? 0) / n),
    Math.round((sum[2] ?? 0) / n),
  ]
}

export const rgba = ([r, g, b]: [number, number, number], alpha: number): string =>
  `rgba(${r},${g},${b},${alpha})`

export const lightBackground = (color: string): string =>
  `radial-gradient(closest-side, ${color}, transparent)`

export const wallLight = (x: number, y: number, w: number, h: number, color: string): HTMLElement =>
  place(element('div', 'wall-light'), {
    left: `${x - w / 2}px`,
    top: `${y - h / 2}px`,
    width: `${w}px`,
    height: `${h}px`,
    background: lightBackground(color),
  })

export interface MonitorShell {
  wrap: HTMLElement
  canvas: HTMLCanvasElement
}

export const monitorShell = (width: number, stand = true): MonitorShell => {
  const bezel = Math.max(3, Math.round(width / 60))
  const canvas = document.createElement('canvas')
  canvas.width = width - bezel * 2
  canvas.height = Math.round((canvas.width * 9) / 16)
  const body = place(element('div', 'monitor', canvas), {
    padding: `${bezel}px`,
    borderRadius: `${Math.max(3, bezel)}px`,
  })
  const wrap = element('div', 'monitor-wrap', body)
  wrap.style.width = `${width}px`
  if (stand) {
    wrap.append(
      place(element('div', 'neck'), {
        width: `${Math.round(width * 0.08)}px`,
        height: `${Math.round(width * 0.14)}px`,
      }),
      place(element('div', 'foot'), {
        width: `${Math.round(width * 0.36)}px`,
        height: `${Math.max(4, Math.round(width * 0.025))}px`,
      }),
    )
  }
  return { wrap, canvas }
}
