import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const SHOTS = [
  { name: '1-hero', shot: 'hero', scene: 'dusk' },
  { name: '2-layouts', shot: 'layouts', scene: 'dusk' },
  { name: '3-settings', shot: 'settings', scene: 'city' },
  { name: '4-presets', shot: 'presets', scene: 'city' },
]
const LANGS = ['en', 'ja']
const OUT = resolve('store/screenshots')

const findChrome = () => {
  if (process.env.CHROME) return process.env.CHROME
  const cache = join(homedir(), '.cache/ms-playwright')
  if (existsSync(cache)) {
    const dirs = readdirSync(cache)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort()
      .reverse()
    for (const dir of dirs) {
      const path = join(cache, dir, 'chrome-linux64/chrome')
      if (existsSync(path)) return path
    }
  }
  return 'google-chrome'
}

const work = mkdtempSync(join(tmpdir(), 'spillover-shots-'))
const messages = Object.fromEntries(
  LANGS.map((lang) => [lang, JSON.parse(readFileSync(`_locales/${lang}/messages.json`, 'utf8'))]),
)
await build({
  entryPoints: ['scripts/store-shots/shots.ts'],
  outfile: join(work, 'shots.js'),
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  loader: { '.css': 'text' },
  define: { MESSAGES: JSON.stringify(messages) },
  logLevel: 'warning',
})
copyFileSync('scripts/store-shots/index.html', join(work, 'index.html'))
copyFileSync('icons/icon-128.png', join(work, 'icon-128.png'))
copyFileSync('icons/icon-48.png', join(work, 'icon-48.png'))

const chrome = findChrome()
const shoot = (query, file, width, height) => {
  const url = `${pathToFileURL(join(work, 'index.html'))}?${new URLSearchParams(query)}`
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--user-data-dir=${join(work, 'profile')}`,
      `--window-size=${width},${height}`,
      '--virtual-time-budget=8000',
      `--screenshot=${file}`,
      url,
    ],
    { stdio: 'ignore' },
  )
  console.log(file)
}

for (const lang of LANGS) {
  mkdirSync(join(OUT, lang), { recursive: true })
  for (const { name, shot, scene } of SHOTS) {
    shoot({ shot, scene, lang }, join(OUT, lang, `${name}.png`), 1280, 800)
  }
}
shoot({ shot: 'promo', scene: 'dusk', lang: 'en' }, join(OUT, 'promo-440x280.png'), 440, 280)
rmSync(work, { recursive: true, force: true })
