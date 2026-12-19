import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { build } from 'esbuild'

const dev = process.env.DEV === '1'
const common = {
  outdir: 'dist',
  bundle: true,
  target: 'chrome120',
  logLevel: 'info',
  loader: { '.css': 'text' },
}

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
await build({
  ...common,
  entryPoints: [
    { in: 'src/background/background.ts', out: 'background' },
    { in: 'src/glow/glow.ts', out: 'glow' },
    { in: 'src/options/options.ts', out: 'options' },
    ...(dev ? [{ in: 'src/dev/reload.ts', out: 'reload' }] : []),
  ],
  format: 'esm',
})
await build({
  ...common,
  entryPoints: [{ in: 'src/content/content.ts', out: 'content' }],
  format: 'iife',
})
cpSync('manifest.json', 'dist/manifest.json')
cpSync('_locales', 'dist/_locales', { recursive: true })
cpSync('icons', 'dist/icons', { recursive: true })
const pages = ['glow/glow.html', 'options/options.html', ...(dev ? ['dev/reload.html'] : [])]
for (const page of pages) {
  cpSync(`src/${page}`, `dist/${page.split('/').pop()}`)
}
