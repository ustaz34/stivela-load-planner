// Music and noises of the film, worked out sample by sample: nothing is borrowed, so nobody
// else has a right in it. 120 beats a minute, D major. The blocks land on the beat because
// page/story.ts has them come in time; the stop has no music, only what is heard.
const RATE = 48000, BEAT = 0.5, TAU = Math.PI * 2
const note = n => 440 * 2 ** ((n - 69) / 12)

/** Always the same noise. */
function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1 } }

class Bus {
  constructor(seconds) { this.n = Math.ceil(seconds * RATE); this.l = new Float32Array(this.n); this.r = new Float32Array(this.n) }
  /** Adds `sound(u, k)`, u seconds after `t`, for `long` seconds; `pan` from -1 to 1. */
  add(t, long, gain, pan, sound) {
    const from = Math.round(t * RATE), a = gain * Math.cos(((pan + 1) * Math.PI) / 4), b = gain * Math.sin(((pan + 1) * Math.PI) / 4)
    for (let k = 0, m = Math.round(long * RATE); k < m; k++) {
      const i = from + k
      if (i < 0 || i >= this.n) continue
      const v = sound(k / RATE, k)
      this.l[i] += v * a; this.r[i] += v * b
    }
  }
}

/** Second-order filter; `type` low, high or band. */
function filter(type, hz, q = 0.7) {
  const w = (TAU * hz) / RATE, s = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + s
  const [b0, b1, b2] = type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [s, 0, -s]
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return x => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - s) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y }
}

/** A room: eight echoes that feed each other. */
function room(from, to, wet, decay) {
  const times = [1423, 1657, 1931, 2203, 2539, 2879, 3271, 3697], lines = times.map(n => new Float32Array(n)), low = new Float32Array(8), at = new Int32Array(8), out = new Float64Array(8)
  const gain = times.map(n => 10 ** ((-3 * n) / RATE / decay))
  for (let i = 0; i < from.n; i++) {
    let sum = 0
    for (let j = 0; j < 8; j++) { out[j] = lines[j][at[j]]; low[j] += 0.42 * (out[j] - low[j]); sum += low[j] }
    for (let j = 0; j < 8; j++) { lines[j][at[j]] = (low[j] - sum / 4) * gain[j] + (j % 2 ? from.r[i] : from.l[i]) * 0.35; at[j] = (at[j] + 1) % times[j] }
    to.l[i] += wet * (out[0] - out[2] + out[4] - out[6]); to.r[i] += wet * (out[1] - out[3] + out[5] - out[7])
  }
}

/** The film's sound as a WAV file. `cues` come from the page that draws it. */
export function score(cues, seconds) {
  const { at } = cues, dry = new Bus(seconds), wetBus = new Bus(seconds), low = new Bus(seconds), tune = new Bus(seconds)
  const both = (t, long, gain, pan, sound, send = 0.5) => {
    // Noise has a memory: work it out once, use it twice.
    const kept = new Float32Array(Math.round(long * RATE)); for (let k = 0; k < kept.length; k++) kept[k] = sound(k / RATE, k)
    dry.add(t, long, gain, pan, (_, k) => kept[k]); if (send) wetBus.add(t, long, gain * send, pan * 0.5, (_, k) => kept[k])
  }

  // ---------------------------------------------------------------- instruments
  const pluck = (t, n, v = 1, pan = 0) => {
    const f = note(n), long = 1.5, tone = u => { const e = Math.min(1, u / 0.004) * Math.exp(-u * 3.6); return e * (Math.sin(TAU * f * u + 1.5 * Math.exp(-u * 9) * Math.sin(TAU * 2 * f * u)) + 0.28 * Math.sin(TAU * f * 1.003 * 2 * u) * Math.exp(-u * 5)) }
    tune.add(t, long, 0.115 * v, pan, tone); wetBus.add(t, long, 0.09 * v, -pan, tone)
  }
  const bell = (t, n, v = 1, pan = 0) => {
    const f = note(n), tone = u => Math.min(1, u / 0.003) * (Math.sin(TAU * f * u) * Math.exp(-u * 2.2) + 0.35 * Math.sin(TAU * f * 2.756 * u) * Math.exp(-u * 6) + 0.12 * Math.sin(TAU * f * 5.4 * u) * Math.exp(-u * 12))
    dry.add(t, 2.4, 0.075 * v, pan, tone); wetBus.add(t, 2.4, 0.09 * v, -pan, tone)
  }
  const pad = (t, long, notes, v = 1, bright = 5) => {
    notes.forEach((n, i) => {
      for (const [cents, pan] of [[-6, -0.7], [5, 0.7]]) {
        const f = note(n) * 2 ** (cents / 1200), p = i * 1.7 + pan
        tune.add(t, long + 1.2, 0.017 * v, pan, u => {
          const e = Math.min(1, u / 0.7) * Math.min(1, Math.max(0, (long + 1.2 - u) / 1.2))
          let s = 0
          for (let h = 1; h <= bright; h++) s += Math.sin(TAU * f * h * u + p * h) / h ** 1.45
          return e * s * (1 + 0.12 * Math.sin(TAU * 0.31 * u + p))
        })
      }
    })
    notes.forEach(n => wetBus.add(t, long + 1.2, 0.012 * v, 0, u => Math.min(1, u / 0.9) * Math.min(1, Math.max(0, (long + 1.2 - u) / 1.2)) * Math.sin(TAU * note(n) * u)))
  }
  const bass = (t, n, long = 0.42, v = 1) => { const f = note(n); low.add(t, long + 0.08, 0.17 * v, 0, u => Math.min(1, u / 0.012) * Math.min(1, Math.max(0, (long + 0.08 - u) / 0.08)) * Math.exp(-u * 1.4) * (Math.sin(TAU * f * u) + 0.5 * Math.sin(TAU * 2 * f * u) + 0.22 * Math.sin(TAU * 3 * f * u))) }
  const kicks = []
  const kick = (t, v = 1) => { kicks.push(t); dry.add(t, 0.34, 0.33 * v, 0, u => Math.exp(-u * 13) * Math.sin(TAU * (47 * u + (72 / 34) * (1 - Math.exp(-34 * u))))) }
  const shake = (t, v = 1, pan = 0.25) => { const r = dice(Math.round(t * 1000)), f = filter('high', 6800); dry.add(t, 0.09, 0.1 * v, pan, u => f(r()) * Math.min(1, u / 0.012) * Math.exp(-u * 48)) }
  const snap = (t, v = 1) => { const r = dice(Math.round(t * 977)), f = filter('band', 1700, 1.1); both(t, 0.22, 0.26 * v, -0.1, u => f(r()) * Math.min(1, u / 0.002) * Math.exp(-u * 26), 0.6) }
  /** A pencil on paper, a finger on glass. */
  const tick = (t, v = 1, hz = 2100, pan = 0) => { const r = dice(Math.round(t * 733)), f = filter('band', hz, 2.2); both(t, 0.07, 0.24 * v, pan, u => (f(r()) * 0.9 + 0.16 * Math.sin(TAU * hz * 0.62 * u)) * Math.exp(-u * 85), 0.4) }
  /** Cartons set down: a dull blow and the rustle of the board. */
  const carton = (t, v = 1, pan = 0) => {
    const r = dice(Math.round(t * 5003)), body = filter('low', 420, 0.9), board = filter('band', 1250, 0.8)
    both(t, 0.3, 0.42 * v, pan, u => { const x = r(); return 1.7 * body(x) * Math.exp(-u * 34) + 0.42 * board(x) * Math.exp(-u * 58) + 0.55 * Math.sin(TAU * (62 * u + 1.1 * (1 - Math.exp(-30 * u)))) * Math.exp(-u * 20) }, 0.32)
  }
  const sweep = (t, long, v, up) => { const r = dice(Math.round(t * 41)), a = filter('band', 700, 0.7), b = filter('band', 2600, 0.8); both(t, long, 0.1 * v, 0, u => { const k = u / long, x = r(), e = up ? k ** 2.4 : (1 - k) ** 1.6; return e * (a(x) * (1 - k * 0.6) + b(x) * (up ? k : 1 - k)) }, 0.5) }

  // ---------------------------------------------------------------- the piece
  // Two bars each: D, B minor, G, A.
  const D = [50, 57, 62, 66, 69], Bm = [47, 54, 62, 66, 69], G = [43, 55, 59, 62, 69], A = [45, 52, 61, 64, 69], ROUND = [D, Bm, G, A], BAR = 4 * BEAT
  const chord = t => ROUND[Math.floor(t / BAR) % 4]
  const RUN = [0, 2, 4, 3, 1, 3, 4, 2]
  /** Eighths over the chord, an octave up; `v` how loud. */
  const run = (from, to, v, every = 1) => { for (let i = 0, t = from; t < to - 0.01; i++, t = from + (i * BEAT) / 2) if (i % every === 0) { const c = chord(t); pluck(t, c[RUN[i % 8]] + 12, v * (i % 4 ? 0.72 : 1), Math.sin(i * 1.9) * 0.55) } }
  const beat = (from, to, v = 1, back = true) => { for (let t = from, i = 0; t < to - 0.01; t += BEAT, i++) { kick(t, v); shake(t + BEAT / 2, v); shake(t + BEAT * 0.75, v * 0.45, -0.3); if (back && i % 2) snap(t, 0.5 * v) } }
  const ground = (from, to, v = 1) => { for (let t = from; t < to - 0.01; t += BAR) { const n = chord(t)[0] - 12 + (chord(t)[0] < 45 ? 12 : 0); bass(t, n, 0.7, v); bass(t + BEAT * 1.5, n, 0.2, v * 0.75); bass(t + BEAT * 2, n, 0.45, v * 0.9); bass(t + BEAT * 3.5, n + 7, 0.2, v * 0.6) } }
  const pads = (from, to, v = 1, bright = 5) => { for (let t = from; t < to - 0.01; t += BAR) pad(t, BAR, chord(t).slice(1), v, bright) }

  // The list, then the empty trailer.
  pads(0, at.load, 1, 4); run(0.5, at.truck, 0.62, 2); run(at.truck, at.load, 0.85)
  for (let i = 0; i < 6; i++) tick(0.95 + i * (BEAT / 2), 0.55, 2300 - i * 60, 0.35)
  ground(at.truck, at.load, 0.7); for (let t = at.truck; t < at.load; t += BEAT) shake(t + BEAT / 2, 0.8)
  sweep(at.truck - 0.7, 0.9, 0.5, true); sweep(at.load - 1.5, 1.5, 0.9, true)
  // Loading: the beat carries, every block lands on it.
  pads(at.load, at.axle, 1.05, 6); run(at.load, at.axle, 1); ground(at.load, at.axle, 1); beat(at.load, at.axle)
  for (const { t, n } of cues.blocks) {
    const big = Math.min(1, 0.45 + n / 300), pan = 0.25
    for (let k = 0, m = Math.min(5, 1 + Math.round(n / 30)); k < m; k++) carton(t - 0.09 * (m - k), 0.26 + 0.08 * k, pan)
    carton(t, big, pan)
  }
  bell(at.axle - 1.5, 86, 0.7); bell(at.axle - 1.25, 90, 0.7, 0.3); sweep(at.axle - 0.1, 1.1, 0.5, false)
  // The axles: half the movement, one bell for each.
  pads(at.axle, at.wait, 1, 4); run(at.axle, at.wait, 0.7, 2); ground(at.axle, at.wait, 0.8); for (let t = at.axle; t < at.wait - 0.01; t += BAR) { kick(t, 0.7); snap(t + BEAT * 2, 0.35) }
  for (let i = 0; i < cues.axles; i++) { bell(at.axle + 1.15 + i * BEAT, [78, 81, 86][i], 0.95, (i - 1) * 0.5); for (let k = 0; k < 9; k++) tick(at.axle + 1.3 + i * BEAT + (k * k * 0.9) / 90, 0.12, 2900, (i - 1) * 0.5) }
  // Before the stop only the road is heard, and a low note.
  { const r = dice(9), f = filter('low', 150, 0.8), g = filter('band', 420, 0.6), end = at.brake + 2.6
    both(at.wait - 0.2, end - at.wait + 0.2, 0.5, 0, u => { const t = at.wait - 0.2 + u, e = Math.min(1, u / 0.9) * (t < at.brake ? 1 : Math.max(0, 1 - (t - at.brake) / 2.6)), x = r(); return e * (1.5 * f(x) + 0.1 * g(x)) * (1 + 0.18 * Math.sin(TAU * 7.3 * u)) }, 0.2) }
  low.add(at.wait, at.brake - at.wait + 0.1, 0.12, 0, u => Math.min(1, u / 1.2) * Math.min(1, Math.max(0, (at.brake - at.wait + 0.1 - u) / 0.1)) * (Math.sin(TAU * note(35) * u) + 0.4 * Math.sin(TAU * note(47) * u)))
  for (let k = 0; k < 6; k++) tick(at.wait + k * BEAT, 0.3 + k * 0.06, 1500)
  sweep(at.brake - 1.1, 1.1, 0.9, true)
  // Brakes: tyres and air. Then the blow, and the goods that come after it.
  { const r = dice(31), a = filter('band', 980, 5), b = filter('band', 3400, 0.9), long = cues.brake * 0.62
    both(at.brake, long, 0.24, -0.1, u => { const e = Math.min(1, u / 0.05) * Math.max(0, 1 - u / long) ** 1.3, x = r(); return e * (1.2 * a(x) + 0.35 * b(x)) }, 0.5) }
  { const t = cues.hit, r = dice(77), f = filter('low', 260, 0.8), c = filter('band', 900, 0.7), d = filter('band', 2300, 0.8)
    both(t, 2.2, 0.5, -0.25, u => { const x = r(); return 0.85 * Math.exp(-u * 2.6) * Math.sin(TAU * (34 * u + 1.5 * (1 - Math.exp(-18 * u)))) + 1.6 * f(x) * Math.exp(-u * 9) + 0.7 * c(x) * Math.exp(-u * 15) + 0.3 * d(x) * Math.exp(-u * 24) }, 0.6)
    for (const [k, v] of [[0.11, 0.7], [0.19, 0.5], [0.33, 0.55], [0.47, 0.35], [0.7, 0.25], [1.02, 0.18]]) carton(t + k, v, -0.35) }
  // It held: the music finds its way back.
  { const t = at.brake + cues.brake - 0.3; bell(t, 74, 0.8, 0.4); bell(t + 0.25, 78, 0.8, 0.4); bell(t + 0.5, 81, 0.9, 0.4); pad(t - 0.4, at.out - t + 0.4, [55, 59, 62, 69], 1.1, 4); for (let i = 0, u = Math.ceil(t / BEAT) * BEAT + BEAT; u < at.out - 0.01; u += BEAT, i++) pluck(u, [67, 71, 74, 78][i % 4] + 7, 0.6, i % 2 ? 0.4 : -0.4) }
  sweep(at.out - 1.2, 1.2, 0.8, true)
  // Phone and paper.
  pads(at.out, at.end, 1.05, 6); run(at.out, at.end, 1); ground(at.out, at.end, 1); beat(at.out, at.end, 0.95)
  for (const t of [at.out + 0.5, at.out + 1]) sweep(t, 0.4, 0.5, false)
  for (const t of cues.taps) { tick(t - 0.04, 0.9, 1300, -0.1); bell(t + 0.05, 81, 0.35, -0.1) }
  sweep(at.end - 1, 1, 0.8, true)
  // Two cartons go home into the letter, and the last chord stands.
  pad(at.end, 2, D.slice(1), 1.1, 6); pad(at.end + 2, 2, G.slice(1), 1.05, 5); pad(at.end + 4, 2.2, D, 1.1, 5)
  kick(at.end, 0.9); bass(at.end, 38, 1.5, 0.9); bass(at.end + 2, 43, 1.5, 0.8); bass(at.end + 4, 38, 2.4, 0.9)
  for (const [i, t] of [at.end + 1.05, at.end + 1.55].entries()) { carton(t, 0.7, i ? -0.2 : 0.2); bell(t, i ? 86 : 81, 0.8, i ? -0.2 : 0.2) }
  ;[62, 66, 69, 74, 78, 81, 86].forEach((n, i) => pluck(at.end + 4 + i * 0.125, n, 0.9 - i * 0.06, (i % 2 ? 1 : -1) * 0.4))

  // ---------------------------------------------------------------- the mix
  // Music makes room for the drum.
  const duck = new Float32Array(dry.n).fill(1)
  for (const t of kicks) { const i0 = Math.round(t * RATE); for (let k = 0; k < RATE * 0.26; k++) if (i0 + k < dry.n) duck[i0 + k] = Math.min(duck[i0 + k], 0.62 + 0.38 * Math.min(1, k / (RATE * 0.24)) ** 1.4) }
  const out = new Bus(seconds)
  room(wetBus, out, 0.62, 2.1)
  let peak = 0
  const cutL = filter('high', 28), cutR = filter('high', 28)
  for (let i = 0; i < out.n; i++) {
    const t = i / RATE, fade = Math.min(1, t / 0.05) * Math.min(1, (seconds - t) / 1.2)
    out.l[i] = Math.tanh(1.7 * cutL(dry.l[i] + low.l[i] * duck[i] + tune.l[i] * duck[i] + out.l[i])) * fade
    out.r[i] = Math.tanh(1.7 * cutR(dry.r[i] + low.r[i] * duck[i] + tune.r[i] * duck[i] + out.r[i])) * fade
    peak = Math.max(peak, Math.abs(out.l[i]), Math.abs(out.r[i]))
  }
  const gain = 0.84 / peak, file = Buffer.alloc(44 + out.n * 4)
  file.write('RIFF', 0); file.writeUInt32LE(36 + out.n * 4, 4); file.write('WAVEfmt ', 8); file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(2, 22)
  file.writeUInt32LE(RATE, 24); file.writeUInt32LE(RATE * 4, 28); file.writeUInt16LE(4, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(out.n * 4, 40)
  for (let i = 0; i < out.n; i++) { file.writeInt16LE(Math.round(out.l[i] * gain * 32767), 44 + i * 4); file.writeInt16LE(Math.round(out.r[i] * gain * 32767), 46 + i * 4) }
  return file
}
