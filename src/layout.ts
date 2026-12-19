import { centerOf, contains, distanceOutside, gapBetween, type Rect } from './geometry'

export interface Display {
  id: string
  bounds: Rect
}

export const reachInPixels = (frame: Rect, reach: number): number =>
  reach * Math.max(frame.w, frame.h)

export const displayFor = (displays: readonly Display[], area: Rect): Display | undefined => {
  const center = centerOf(area)
  return (
    displays.find((d) => contains(d.bounds, center)) ??
    [...displays].sort(
      (a, b) => distanceOutside(a.bounds, center) - distanceOutside(b.bounds, center),
    )[0]
  )
}

export const isWithinReach = (display: Display, frame: Rect, reach: number): boolean =>
  gapBetween(display.bounds, frame) < reachInPixels(frame, reach)

export const glowTargets = (
  displays: readonly Display[],
  main: Display,
  frame: Rect,
  reach: number,
  disabled: readonly string[],
): Display[] =>
  displays.filter(
    (d) => d.id !== main.id && !disabled.includes(d.id) && isWithinReach(d, frame, reach),
  )
