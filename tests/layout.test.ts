import { describe, expect, it } from 'vitest'
import { type Display, displayFor, glowTargets, isWithinReach } from '../src/core/layout'

const screen = (id: string, x: number, y = 0, w = 1920, h = 1080): Display => ({
  id,
  bounds: { x, y, w, h },
})

const ids = (displays: Display[]): string[] => displays.map((d) => d.id).sort()

describe('displayFor', () => {
  const displays = [screen('left', -1920), screen('main', 0), screen('right', 1920)]

  it('picks the display that holds the window center', () => {
    expect(displayFor(displays, { x: 10, y: 10, w: 1900, h: 1060 })?.id).toBe('main')
    expect(displayFor(displays, { x: 1500, y: 0, w: 1000, h: 800 })?.id).toBe('right')
  })

  it('falls back to the nearest display when the center is off screen', () => {
    expect(displayFor(displays, { x: 3900, y: 0, w: 200, h: 200 })?.id).toBe('right')
  })
})

describe('glowTargets', () => {
  it('lights the only other monitor in a two-monitor setup', () => {
    const main = screen('main', 0)
    expect(ids(glowTargets([main, screen('side', 1920)], main, main.bounds, 2, []))).toEqual([
      'side',
    ])
  })

  it('lights both sides in a three-monitor row', () => {
    const main = screen('main', 0)
    const displays = [screen('left', -1920), main, screen('right', 1920)]
    expect(ids(glowTargets(displays, main, main.bounds, 2, []))).toEqual(['left', 'right'])
  })

  it('reaches the outer monitor of a four-monitor row only when the light travels far enough', () => {
    const main = screen('main', 0)
    const displays = [screen('outer', -3840), screen('left', -1920), main, screen('right', 1920)]
    expect(ids(glowTargets(displays, main, main.bounds, 2, []))).toEqual(['left', 'outer', 'right'])
    expect(ids(glowTargets(displays, main, main.bounds, 1, []))).toEqual(['left', 'right'])
  })

  it('handles monitors above and below', () => {
    const main = screen('main', 0)
    const displays = [main, screen('top', 0, -1080), screen('bottom', 240, 1080, 1440, 900)]
    expect(ids(glowTargets(displays, main, main.bounds, 1, []))).toEqual(['bottom', 'top'])
  })

  it('skips monitors the user turned off', () => {
    const main = screen('main', 0)
    const displays = [screen('left', -1920), main, screen('right', 1920)]
    expect(ids(glowTargets(displays, main, main.bounds, 2, ['left']))).toEqual(['right'])
  })

  it('never lights the monitor that shows the video', () => {
    const main = screen('main', 0)
    expect(glowTargets([main], main, main.bounds, 3, [])).toEqual([])
  })
})

describe('isWithinReach', () => {
  it('measures the gap between the monitor and the video', () => {
    const frame = { x: 0, y: 0, w: 1920, h: 1080 }
    expect(isWithinReach(screen('far', 3900), frame, 1)).toBe(false)
    expect(isWithinReach(screen('near', 1950), frame, 0.25)).toBe(true)
  })
})
