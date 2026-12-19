export const SAMPLE_RATE = 48000

const SR = SAMPLE_RATE
const TAU = Math.PI * 2

const CHORDS = {
  Am: { root: 45, pad: [57, 60, 64, 67], arp: [69, 72, 76, 79] },
  F: { root: 41, pad: [53, 57, 60, 64], arp: [65, 69, 72, 76] },
  C: { root: 48, pad: [55, 60, 64, 67], arp: [67, 72, 76, 79] },
  G: { root: 43, pad: [55, 59, 62, 67], arp: [67, 71, 74, 79] },
}
const PROGRESSION = ['Am', 'F', 'C', 'G']
const FINAL = [48, 55, 60, 64, 67, 74]
const BELLS = [72, 79, 84, 88]
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 3]

const hz = (note) => 440 * 2 ** ((note - 69) / 12)

const random = (seed) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

class Filter {
  ic1 = 0
  ic2 = 0

  run(input, cutoff, q, mode = 'low') {
    const g = Math.tan((Math.PI * Math.min(cutoff, SR * 0.45)) / SR)
    const k = 1 / q
    const a1 = 1 / (1 + g * (g + k))
    const a2 = g * a1
    const a3 = g * a2
    const v3 = input - this.ic2
    const v1 = a1 * this.ic1 + a2 * v3
    const v2 = this.ic2 + a2 * this.ic1 + a3 * v3
    this.ic1 = 2 * v1 - this.ic1
    this.ic2 = 2 * v2 - this.ic2
    if (mode === 'band') return v1
    if (mode === 'high') return input - k * v1 - v2
    return v2
  }
}

const blep = (t, dt) => {
  if (t < dt) {
    const x = t / dt
    return x + x - x * x - 1
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt
    return x * x + x + x + 1
  }
  return 0
}

class Saw {
  constructor(phase) {
    this.phase = phase
  }

  next(frequency) {
    const dt = frequency / SR
    const value = 2 * this.phase - 1 - blep(this.phase, dt)
    this.phase += dt
    if (this.phase >= 1) this.phase -= 1
    return value
  }
}

class Comb {
  constructor(size) {
    this.buffer = new Float32Array(size)
    this.index = 0
    this.store = 0
  }

  run(input, feedback, damp) {
    const out = this.buffer[this.index]
    this.store = out * (1 - damp) + this.store * damp
    this.buffer[this.index] = input + this.store * feedback
    this.index = (this.index + 1) % this.buffer.length
    return out
  }
}

class Allpass {
  constructor(size) {
    this.buffer = new Float32Array(size)
    this.index = 0
  }

  run(input) {
    const stored = this.buffer[this.index]
    this.buffer[this.index] = input + stored * 0.5
    this.index = (this.index + 1) % this.buffer.length
    return stored - input
  }
}

const reverb = (send, spread) => {
  const scale = SR / 44100
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(
    (size) => new Comb(Math.round((size + spread) * scale)),
  )
  const allpasses = [556, 441, 341, 225].map(
    (size) => new Allpass(Math.round((size + spread) * scale)),
  )
  const out = new Float32Array(send.length)
  for (let i = 0; i < send.length; i++) {
    const input = send[i] * 0.015
    let sum = 0
    for (const comb of combs) sum += comb.run(input, 0.9, 0.25)
    for (const allpass of allpasses) sum = allpass.run(sum)
    out[i] = sum
  }
  return out
}

export const renderMusic = ({ bpm, drop, sections, end, length }) => {
  const beat = 60 / bpm
  const bar = beat * 4
  const n = Math.ceil(length * SR)
  const noise = random(42)
  const pumped = { l: new Float32Array(n), r: new Float32Array(n) }
  const plain = { l: new Float32Array(n), r: new Float32Array(n) }
  const verbSend = new Float32Array(n)
  const echoSend = new Float32Array(n)
  const sample = (t) => Math.max(0, Math.min(n, Math.round(t * SR)))

  const put = (bus, i, value, pan = 0, verb = 0, echo = 0) => {
    const angle = ((pan + 1) * Math.PI) / 4
    bus.l[i] += value * Math.cos(angle)
    bus.r[i] += value * Math.sin(angle)
    verbSend[i] += value * verb
    echoSend[i] += value * echo
  }

  const pad = (notes, from, to, gain, cutoff, attack = 0.12, release = 0.45) => {
    for (const note of notes) {
      const voices = [-7, 0, 7].map((cents, v) => ({
        frequency: hz(note) * 2 ** (cents / 1200),
        saw: new Saw(noise()),
        filter: new Filter(),
        pan: (v - 1) * 0.6,
      }))
      for (let i = sample(from); i < sample(to + release); i++) {
        const t = i / SR
        const env =
          Math.min(1, (t - from) / attack) * (t > to ? Math.max(0, 1 - (t - to) / release) : 1)
        for (const voice of voices) {
          const value = voice.filter.run(voice.saw.next(voice.frequency), cutoff(t), 0.7)
          put(pumped, i, value * env * gain, voice.pan, 0.35)
        }
      }
    }
  }

  const bass = (note, from, duration, gain) => {
    const saw = new Saw(0)
    const filter = new Filter()
    const frequency = hz(note)
    for (let i = sample(from); i < sample(from + duration + 0.03); i++) {
      const t = i / SR - from
      const attack = Math.min(1, t / 0.004)
      const release = t > duration ? Math.max(0, 1 - (t - duration) / 0.03) : 1
      const amp = attack * release * (0.65 + 0.35 * Math.exp(-t / 0.08))
      const tone = filter.run(saw.next(frequency), 280 + 2000 * Math.exp(-t / 0.09), 1.1)
      const sub = Math.sin(TAU * (frequency / 2) * t)
      put(pumped, i, (tone + sub * 0.3) * amp * gain)
    }
  }

  const kick = (at, gain) => {
    let phase = 0
    for (let i = sample(at); i < sample(at + 0.45); i++) {
      const t = i / SR - at
      phase += (TAU * (56 + 140 * Math.exp(-t / 0.03))) / SR
      const amp = Math.exp(-t / 0.2) * Math.min(1, t / 0.002)
      const click = (noise() * 2 - 1) * Math.exp(-t / 0.004) * 0.5
      put(plain, i, (Math.sin(phase) * amp + click) * gain)
    }
  }

  const clap = (at, gain) => {
    const filter = new Filter()
    for (let i = sample(at); i < sample(at + 0.35); i++) {
      const t = i / SR - at
      const bursts = [0, 0.011, 0.022].reduce(
        (sum, start) => sum + (t >= start ? Math.exp(-(t - start) / 0.006) : 0),
        0,
      )
      const env = Math.min(1, bursts) * 0.6 + Math.exp(-t / 0.12) * 0.5
      put(plain, i, filter.run(noise() * 2 - 1, 1400, 1, 'band') * env * gain, 0, 0.5)
    }
  }

  const hat = (at, gain, pan) => {
    const filter = new Filter()
    for (let i = sample(at); i < sample(at + 0.12); i++) {
      const t = i / SR - at
      put(
        plain,
        i,
        filter.run(noise() * 2 - 1, 7500, 0.7, 'high') * Math.exp(-t / 0.03) * gain,
        pan,
      )
    }
  }

  const riser = (from, to, gain, low, high) => {
    const filter = new Filter()
    for (let i = sample(from); i < sample(to); i++) {
      const p = (i / SR - from) / (to - from)
      const value = filter.run(noise() * 2 - 1, low * (high / low) ** p, 2, 'band')
      put(plain, i, value * p * p * gain, Math.sin(p * 9) * 0.4, 0.6)
    }
  }

  const impact = (at, gain) => {
    const filter = new Filter()
    let phase = 0
    for (let i = sample(at); i < sample(at + 1.6); i++) {
      const t = i / SR - at
      phase += (TAU * (40 + 30 * Math.exp(-t / 0.12))) / SR
      const boom = Math.sin(phase) * Math.exp(-t / 0.5)
      const air = filter.run(noise() * 2 - 1, 3000, 0.7, 'high') * Math.exp(-t / 0.45) * 0.35
      put(plain, i, (boom + air) * gain, 0, 0.5)
    }
  }

  const pluck = (note, at, gain, pan) => {
    const saw = new Saw(0)
    const filter = new Filter()
    const frequency = hz(note)
    for (let i = sample(at); i < sample(at + 0.3); i++) {
      const t = i / SR - at
      const amp = Math.min(1, t / 0.002) * Math.exp(-t / 0.09)
      const value = filter.run(saw.next(frequency), 900 + 4000 * Math.exp(-t / 0.05), 0.9)
      put(pumped, i, value * amp * gain, pan, 0.2, 0.4)
    }
  }

  const bell = (note, at, gain) => {
    const frequency = hz(note)
    const partials = [
      [1, 1, 1.6],
      [2, 0.45, 0.9],
      [3.01, 0.22, 0.5],
      [4.2, 0.1, 0.3],
    ]
    for (let i = sample(at); i < sample(at + 3); i++) {
      const t = i / SR - at
      let value = 0
      for (const [ratio, amp, decay] of partials) {
        value += Math.sin(TAU * frequency * ratio * t) * amp * Math.exp(-t / decay)
      }
      put(plain, i, value * Math.min(1, t / 0.003) * gain, (note - 80) / 20, 0.6, 0.3)
    }
  }

  const bars = Math.round((end - drop) / bar)
  const chordAt = (index) => CHORDS[index === bars - 1 ? 'G' : PROGRESSION[index % 4]]
  const arpFrom = sections[1] ?? end

  pad(CHORDS.Am.pad, 0, drop, 0.045, (t) => 300 * (2200 / 300) ** (t / drop), 1.2, 0.3)
  riser(0, drop, 0.35, 300, 6000)
  impact(drop, 0.55)
  for (let b = 0; b < bars; b++) {
    const start = drop + b * bar
    const chord = chordAt(b)
    pad(chord.pad, start, start + bar, 0.05, (t) => 2200 + 600 * Math.sin(t * 1.3))
    for (let e = 0; e < 8; e++) {
      const note = chord.root + (e % 2 ? 12 : 0)
      bass(note, start + (e * beat) / 2, beat / 2 - 0.03, 0.22)
    }
    for (let k = 0; k < 4; k++) {
      const at = start + k * beat
      kick(at, 0.5)
      if (at < (sections[0] ?? end)) continue
      if (k % 2) clap(at, 0.4)
      hat(at + beat / 2, 0.12, 0.25)
      hat(at + beat / 4, 0.045, -0.25)
      hat(at + (beat * 3) / 4, 0.045, -0.25)
    }
    if (start >= arpFrom) {
      for (let s = 0; s < 16; s++) {
        const note = chord.arp[ARP_PATTERN[s % 8]]
        pluck(note, start + (s * beat) / 4, 0.11, s % 2 ? 0.35 : -0.35)
      }
    }
  }
  for (const section of sections.slice(1)) riser(section - beat, section, 0.18, 600, 5000)
  riser(end - bar / 2, end, 0.3, 400, 7000)
  impact(end, 0.4)
  pad(FINAL, end, length - 0.6, 0.045, (t) => 2600 - 1400 * Math.min(1, (t - end) / 3), 0.02, 0.6)
  bass(36, end, length - end - 0.8, 0.16)
  BELLS.forEach((note, i) => {
    bell(note, end + (i * beat) / 2, 0.12)
  })

  const duck = (t) => {
    if (t < drop || t >= end) return 1
    const since = (t - drop) % beat
    return 1 - 0.5 * Math.exp(-since / 0.1)
  }

  const delay = Math.round(beat * 0.75 * SR)
  const echo = { l: new Float32Array(n), r: new Float32Array(n) }
  const tone = [new Filter(), new Filter()]
  for (let i = 0; i < n; i++) {
    const outL = i >= delay ? echo.l[i - delay] : 0
    const outR = i >= delay ? echo.r[i - delay] : 0
    echo.l[i] = echoSend[i] + tone[0].run(outR, 3500, 0.7) * 0.38
    echo.r[i] = tone[1].run(outL, 3500, 0.7) * 0.38
    plain.l[i] += outL * 0.6
    plain.r[i] += outR * 0.6
  }

  const wetL = reverb(verbSend, 0)
  const wetR = reverb(verbSend, 23)
  const left = new Float32Array(n)
  const right = new Float32Array(n)
  let peak = 0
  for (let i = 0; i < n; i++) {
    const g = duck(i / SR)
    left[i] = plain.l[i] + pumped.l[i] * g + wetL[i] * 0.9
    right[i] = plain.r[i] + pumped.r[i] * g + wetR[i] * 0.9
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  }
  const fadeOut = 1.2
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const fade = Math.min(1, t / 0.01, (length - t) / fadeOut)
    left[i] = (Math.tanh((left[i] / peak) * 1.3) / Math.tanh(1.3)) * 0.9 * fade
    right[i] = (Math.tanh((right[i] / peak) * 1.3) / Math.tanh(1.3)) * 0.9 * fade
  }
  return { left, right }
}

export const toWav = ({ left, right }) => {
  const frames = left.length
  const buffer = Buffer.alloc(44 + frames * 4)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + frames * 4, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(2, 22)
  buffer.writeUInt32LE(SR, 24)
  buffer.writeUInt32LE(SR * 4, 28)
  buffer.writeUInt16LE(4, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(frames * 4, 40)
  for (let i = 0; i < frames; i++) {
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), 44 + i * 4)
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), 46 + i * 4)
  }
  return buffer
}
