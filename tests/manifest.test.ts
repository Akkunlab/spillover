import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SITE_PATTERNS } from '../src/sites'
import { ROOT } from './support/chrome'

const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const manifest = JSON.parse(read('manifest.json'))
const pkg = JSON.parse(read('package.json'))
const build = read('scripts/build.mjs')

describe('manifest', () => {
  it('carries the package version', () => {
    expect(manifest.version).toBe(pkg.version)
  })

  it('asks for no more permissions than the light needs', () => {
    expect([...manifest.permissions].sort()).toEqual(['scripting', 'storage', 'system.display'])
    expect(manifest.host_permissions).toEqual(SITE_PATTERNS)
    expect(manifest.optional_permissions).toBeUndefined()
  })

  it('runs the page script on every supported site and nowhere else', () => {
    expect(manifest.content_scripts).toEqual([
      { matches: SITE_PATTERNS, js: ['content.js'], run_at: 'document_idle' },
    ])
  })

  it('lets pages load only the icon the player button panel shows', () => {
    expect(manifest.web_accessible_resources).toEqual([
      { resources: ['icons/icon-48.png'], matches: SITE_PATTERNS },
    ])
  })

  it('points only at files the build makes', () => {
    const outputs = [...build.matchAll(/out: '([a-z]+)'/g)].map((m) => `${m[1]}.js`)
    const pages = [...build.matchAll(/'([a-z]+\/([a-z]+\.html))'/g)].map((m) => m[2])
    expect(outputs).toEqual(
      expect.arrayContaining(['background.js', 'content.js', 'glow.js', 'options.js']),
    )
    expect(outputs).toContain(manifest.background.service_worker)
    for (const js of manifest.content_scripts[0].js) expect(outputs).toContain(js)
    expect(pages).toContain(manifest.action.default_popup)
    expect(pages).toContain(manifest.options_page)
    expect(pages).toContain('glow.html')
  })

  it('ships every icon it names', () => {
    const icons = [
      ...Object.values(manifest.icons),
      ...Object.values(manifest.action.default_icon),
      ...manifest.web_accessible_resources.flatMap((r: { resources: string[] }) => r.resources),
    ] as string[]
    for (const icon of icons) expect(existsSync(join(ROOT, icon)), icon).toBe(true)
  })

  it('offers Alt+L to switch the light', () => {
    expect(manifest.commands.toggle.suggested_key.default).toBe('Alt+L')
    expect(existsSync(join(ROOT, '_locales', manifest.default_locale, 'messages.json'))).toBe(true)
  })
})
