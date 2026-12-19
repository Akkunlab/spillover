import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PRESET_KEYS, RANGES } from '../src/shared/settings'
import { messages, ROOT } from './support/chrome'

const en = messages('en')
const ja = messages('ja')
const LOCALES = { en, ja }
const STORE_ONLY = ['name', 'description']
const PRESET_LABELS = PRESET_KEYS.map((key) => `preset${key[0]?.toUpperCase()}${key.slice(1)}`)
const LABELS = [
  'shortName',
  'commandToggle',
  'playerButton',
  'close',
  'enabled',
  'sectionDisplays',
  'displayVideo',
  'displayLit',
  'displayOff',
  'displayFar',
  'sectionStrength',
  ...PRESET_LABELS,
  'fineTune',
  'groupShape',
  'groupColor',
  'groupMotion',
  ...RANGES.flatMap(({ key }) => [key, `${key}Low`, `${key}High`]),
  'fps',
  'trimBars',
  'shortcutChange',
  'reset',
  'undo',
]

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(ts|html)$/.test(name) ? [readFileSync(path, 'utf8')] : []
  })

const code = sources(join(ROOT, 'src')).join('\n')
const manifest = readFileSync(join(ROOT, 'manifest.json'), 'utf8')
const placeholders = (entry: { placeholders?: Record<string, unknown> } | undefined): string[] =>
  Object.keys(entry?.placeholders ?? {}).sort()

describe('messages', () => {
  it('has the same keys in English and Japanese', () => {
    expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort())
  })

  it('uses the same placeholders in every language', () => {
    for (const key of Object.keys(en))
      expect(placeholders(ja[key]), key).toEqual(placeholders(en[key]))
  })

  it('defines every message the code and the manifest ask for', () => {
    const asked = [
      ...code.matchAll(/(?:\bt|getMessage)\(\s*'([A-Za-z]+)'/g),
      ...manifest.matchAll(/__MSG_([A-Za-z]+)__/g),
    ].map((match) => match[1] ?? '')
    for (const key of asked) expect(en, key).toHaveProperty(key)
  })

  it('has no message that nothing uses', () => {
    const derived = new Set([
      ...RANGES.flatMap(({ key }) => [key, `${key}Low`, `${key}High`, `${key}Hint`]),
      ...PRESET_LABELS.map((label) => `${label}Hint`),
    ])
    const unused = Object.keys(en).filter(
      (key) =>
        !derived.has(key) && !code.includes(`'${key}'`) && !manifest.includes(`__MSG_${key}__`),
    )
    expect(unused).toEqual([])
  })
})

describe('wording', () => {
  it('keeps the store name and summary within the Chrome Web Store limits', () => {
    for (const [lang, strings] of Object.entries(LOCALES)) {
      expect(strings.name?.message.length, lang).toBeLessThanOrEqual(75)
      expect(strings.description?.message.length, lang).toBeLessThanOrEqual(132)
    }
  })

  it('does not name a site on the settings screen', () => {
    for (const strings of Object.values(LOCALES)) {
      for (const [key, { message }] of Object.entries(strings)) {
        if (!STORE_ONLY.includes(key)) expect(message, key).not.toMatch(/youtube/i)
      }
    }
  })

  it('fits every setting text on one line of the panel', () => {
    for (const [key, { message }] of Object.entries(ja)) {
      if (!STORE_ONLY.includes(key)) expect(message.length, key).toBeLessThanOrEqual(24)
    }
    for (const [key, { message }] of Object.entries(en)) {
      if (!STORE_ONLY.includes(key)) expect(message.length, key).toBeLessThanOrEqual(50)
    }
  })

  it('keeps punctuation out of labels', () => {
    for (const key of LABELS) {
      expect(ja[key]?.message, key).toMatch(/^[^、。]+$/)
      expect(en[key]?.message, key).not.toMatch(/[.,]$/)
    }
  })
})
