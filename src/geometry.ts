export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

export const centerOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

export const contains = (r: Rect, p: Point): boolean =>
  p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h

export const distanceOutside = (r: Rect, p: Point): number =>
  Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)))

export const gapBetween = (a: Rect, b: Rect): number =>
  Math.hypot(
    Math.max(a.x - (b.x + b.w), 0, b.x - (a.x + a.w)),
    Math.max(a.y - (b.y + b.h), 0, b.y - (a.y + a.h)),
  )

export const sameRect = (a: Rect | null, b: Rect | null): boolean =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)

export const toParam = (r: Rect): string => [r.x, r.y, r.w, r.h].join(',')

export const fromParam = (value: string | null): Rect | null => {
  const parts = (value ?? '').split(',').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null
  const [x = 0, y = 0, w = 0, h = 0] = parts
  return w > 0 && h > 0 ? { x, y, w, h } : null
}
