import { execFileSync, spawn } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { renderMusic, SAMPLE_RATE, toWav } from './store-video/music.mjs'

const OUT = resolve('release/video')
const POSTER_AT = 2.3
const args = process.argv.slice(2)
const option = (name) => {
  const i = args.indexOf(`--${name}`)
  return i < 0 ? undefined : args[i + 1]
}
const LANGS = option('lang')?.split(',') ?? ['en', 'ja']
const preview = option('preview')?.split(',').map(Number)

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

const work = mkdtempSync(join(tmpdir(), 'spillover-video-'))
await build({
  entryPoints: ['scripts/store-video/video.ts'],
  outfile: join(work, 'video.js'),
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  loader: { '.css': 'text' },
  logLevel: 'warning',
})
copyFileSync('scripts/store-video/video.html', join(work, 'video.html'))
copyFileSync('icons/icon-128.png', join(work, 'icon-128.png'))

const profile = join(work, 'profile')
const chrome = spawn(
  findChrome(),
  [
    '--headless=new',
    '--no-sandbox',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--window-size=1920,1080',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const portFile = join(profile, 'DevToolsActivePort')
while (!existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n')) await sleep(100)
const port = readFileSync(portFile, 'utf8').split('\n')[0]
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const page = targets.find((target) => target.type === 'page')
const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((ready) => socket.addEventListener('open', ready, { once: true }))

let nextId = 0
const pending = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  const done = pending.get(message.id)
  if (!done) return
  pending.delete(message.id)
  done(message)
})
const send = (method, params = {}) =>
  new Promise((ok, fail) => {
    const id = ++nextId
    pending.set(id, (message) =>
      message.error ? fail(new Error(`${method}: ${message.error.message}`)) : ok(message.result),
    )
    socket.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression)
  return result.value
}

await send('Emulation.setDeviceMetricsOverride', {
  width: 1920,
  height: 1080,
  deviceScaleFactor: 1,
  mobile: false,
})

mkdirSync(OUT, { recursive: true })
for (const lang of LANGS) {
  const frames = join(work, `frames-${lang}`)
  mkdirSync(frames)
  await send('Page.navigate', {
    url: `${pathToFileURL(join(work, 'video.html'))}?${new URLSearchParams({ lang })}`,
  })
  while (!(await evaluate("typeof spillover !== 'undefined'"))) await sleep(100)
  const { count, fps, music } = await evaluate(
    'spillover.then((s) => ({ count: s.frames, fps: s.fps, music: s.music }))',
  )
  if (preview) {
    const wanted = new Set(preview.map((t) => Math.round(t * fps)))
    for (let n = 0; n <= Math.max(...wanted); n++) {
      await evaluate(`spillover.then((s) => s.renderFrame(${n}))`)
      if (!wanted.has(n)) continue
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      const file = join(OUT, `preview-${lang}-${(n / fps).toFixed(2)}.png`)
      writeFileSync(file, Buffer.from(data, 'base64'))
      console.log(file)
    }
    continue
  }
  for (let n = 0; n < count; n++) {
    await evaluate(`spillover.then((s) => s.renderFrame(${n}))`)
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(frames, `${String(n).padStart(5, '0')}.png`), Buffer.from(data, 'base64'))
    if (n % fps === 0) process.stdout.write(`\r${lang} ${n / fps}s`)
  }
  process.stdout.write('\n')
  const file = join(OUT, `spillover-${lang}.mp4`)
  const audio = join(work, `music-${lang}.wav`)
  writeFileSync(audio, toWav(renderMusic(music)))
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-framerate',
      String(fps),
      '-i',
      join(frames, '%05d.png'),
      '-i',
      audio,
      '-filter:a',
      'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      String(SAMPLE_RATE),
      '-shortest',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '16',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      file,
    ],
    { stdio: 'inherit' },
  )
  copyFileSync(
    join(frames, `${String(Math.round(POSTER_AT * fps)).padStart(5, '0')}.png`),
    join(OUT, `poster-${lang}.png`),
  )
  console.log(file)
}

socket.close()
chrome.kill()
rmSync(work, { recursive: true, force: true })
