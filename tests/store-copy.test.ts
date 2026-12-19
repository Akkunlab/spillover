import { describe, expect, it } from 'vitest'
import { COPY, LAYOUT_COPY, VIDEO_COPY, VIDEO_STEPS } from '../scripts/store-shots/copy'

describe('store screenshot copy', () => {
  it('keeps punctuation out of Japanese headlines and labels', () => {
    for (const [title, subtitle] of Object.values(COPY.ja)) {
      expect(title).toMatch(/^[^、。]+$/)
      expect(subtitle).not.toMatch(/。/)
    }
    for (const row of LAYOUT_COPY.ja) for (const text of row) expect(text).toMatch(/^[^、。]+$/)
    for (const text of Object.values(VIDEO_COPY.ja)) expect(text).toMatch(/^[^、。]+$/)
  })

  it('ends no English headline with a period', () => {
    for (const [title] of Object.values(COPY.en)) expect(title).not.toMatch(/[.,]$/)
    for (const text of Object.values(VIDEO_COPY.en)) expect(text).not.toMatch(/[.,]$/)
  })

  it('has the same screenshots and rows in both languages', () => {
    expect(Object.keys(COPY.ja)).toEqual(Object.keys(COPY.en))
    expect(LAYOUT_COPY.ja).toHaveLength(LAYOUT_COPY.en.length)
    expect(Object.keys(VIDEO_COPY.ja)).toEqual(Object.keys(VIDEO_COPY.en))
  })

  it('reads the stepped video captions exactly as the checked screenshot titles', () => {
    const join = (parts: (string | [string, number])[]) =>
      parts.map((part) => (typeof part === 'string' ? part : part[0])).join('')
    for (const lang of ['en', 'ja'] as const) {
      expect(join(VIDEO_STEPS[lang].layouts)).toBe(COPY[lang].layouts[0])
      expect(join(VIDEO_STEPS[lang].presets)).toBe(COPY[lang].presets[0])
    }
  })
})
