import type { Rect } from './geometry'

export const GLOW_PORT = 'spillover-glow'

export interface FrameMessage {
  type: 'frame'
  w: number
  h: number
  px: string
  frame: Rect
}

export interface ConfigMessage {
  type: 'config'
  fps: number
  trimBars: boolean
}

export type RuntimeMessage =
  { type: 'enter' } | { type: 'exit' } | { type: 'stop' } | { type: 'resync' }

export const isRuntimeMessage = (value: unknown): value is RuntimeMessage =>
  typeof value === 'object' &&
  value !== null &&
  ['enter', 'exit', 'stop', 'resync'].includes((value as { type?: unknown }).type as string)

export type PanelMessage =
  { type: 'spillover:close' } | { type: 'spillover:height'; height: number }

export const isPanelMessage = (value: unknown): value is PanelMessage => {
  if (typeof value !== 'object' || value === null) return false
  const { type, height } = value as { type?: unknown; height?: unknown }
  return type === 'spillover:close' || (type === 'spillover:height' && typeof height === 'number')
}
