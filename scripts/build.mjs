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
    'src/background.ts',
    'src/glow.ts',
    'src/options.ts',
    ...(dev ? ['src/reload.ts'] : []),
  ],
  format: 'esm',
})
await build({ ...common, entryPoints: ['src/content.ts'], format: 'iife' })
cpSync('manifest.json', 'dist/manifest.json')
cpSync('_locales', 'dist/_locales', { recursive: true })
cpSync('icons', 'dist/icons', { recursive: true })
for (const page of ['glow.html', 'options.html', ...(dev ? ['reload.html'] : [])]) {
  cpSync(`src/${page}`, `dist/${page}`)
}
