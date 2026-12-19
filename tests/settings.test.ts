import { describe, expect, it } from 'vitest'
import { DEFAULTS, normalize, PRESET_KEYS, PRESETS, presetOf, RANGES } from '../src/shared/settings'

describe('normalize', () => {
  it('returns the defaults for missing or broken input', () => {
    expect(normalize(undefined)).toEqual(DEFAULTS)
    expect(normalize('nope')).toEqual(DEFAULTS)
    expect(normalize({ reach: 'far', fps: Number.NaN })).toEqual(DEFAULTS)
  })

  it('clamps numbers into their range', () => {
    const settings = normalize({ reach: 99, blur: -5 })
    expect(settings.reach).toBe(3)
    expect(settings.blur).toBe(0)
  })

  it('accepts only the offered frame rates', () => {
    expect(normalize({ fps: 60 }).fps).toBe(60)
    expect(normalize({ fps: 165 }).fps).toBe(DEFAULTS.fps)
  })

  it('keeps every default inside its own range', () => {
    for (const spec of RANGES) {
      expect(DEFAULTS[spec.key]).toBeGreaterThanOrEqual(spec.min)
      expect(DEFAULTS[spec.key]).toBeLessThanOrEqual(spec.max)
    }
  })
})

describe('presets', () => {
  it('treats the defaults as the recommended preset', () => {
    expect(presetOf(DEFAULTS)).toBe('recommended')
  })

  it('recognises each preset and nothing in between', () => {
    for (const key of PRESET_KEYS) {
      expect(presetOf({ ...DEFAULTS, ...PRESETS[key] })).toBe(key)
    }
    expect(presetOf({ ...DEFAULTS, reach: 1.55 })).toBeNull()
  })

  it('keeps every preset inside the slider ranges', () => {
    for (const key of PRESET_KEYS) {
      expect(normalize({ ...DEFAULTS, ...PRESETS[key] })).toEqual({ ...DEFAULTS, ...PRESETS[key] })
    }
  })
})
