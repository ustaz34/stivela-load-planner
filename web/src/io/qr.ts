// QR codes after ISO/IEC 18004: byte mode, versions 1 to 40. A plan travels to the phones
// on the dock in one of these.

export type Level = 'L' | 'M' | 'Q' | 'H'

export interface Qr {
  version: number
  level: Level
  mask: number
  /** Modules along one side, without the quiet zone. */
  size: number
  /** 1 for dark, row by row. */
  dark: Uint8Array
}

/** Light modules a reader needs around the code. */
export const QUIET = 4

// Error correction bytes in one block and number of blocks, versions 1 to 40.
const ECC: Record<Level, number[]> = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
}
const BLOCKS: Record<Level, number[]> = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
}
const FORMAT: Record<Level, number> = { L: 1, M: 0, Q: 3, H: 2 }

const sizeOf = (version: number) => version * 4 + 17

/** Centres of the alignment patterns along one side. */
function centres(version: number): number[] {
  if (version < 2) return []
  const n = Math.floor(version / 7) + 2
  const gap = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (n * 2 - 2)) * 2
  return [6, ...Array.from({ length: n - 1 }, (_, i) => sizeOf(version) - 7 - gap * (n - 2 - i))]
}

/** Bytes a version holds, error correction included. */
function room(version: number) {
  const n = centres(version).length
  return ((16 * version + 128) * version + 64 - (n ? (25 * n - 10) * n - 55 : 0) - (version > 6 ? 36 : 0)) >> 3
}

/** Bytes of content that fit. */
export const capacity = (version: number, level: Level) => room(version) - ECC[level][version - 1] * BLOCKS[level][version - 1] - (version < 10 ? 2 : 3)

/** The smallest code for `bytes`: correction M while that stays within `most` versions, L
 *  for more. Whatever room is left over goes into stronger correction. Version 23 is passed
 *  over: jsqr, which many scanners on web pages are built on, has a misprint in its table for
 *  it and cannot read it at the lowest correction. */
export function choose(bytes: number, most = 40): { version: number; level: Level } | null {
  for (const least of ['M', 'L'] as const)
    for (let version = 1; version <= most; version++)
      if (version !== 23 && capacity(version, least) >= bytes) return { version, level: (['H', 'Q', 'M', 'L'] as const).find(l => capacity(version, l) >= bytes)! }
  return null
}

// ------------------------------------------------------------------ bytes and correction

const EXP = new Uint8Array(510)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x
  LOG[x] = i
  x = (x << 1) ^ (x > 127 ? 0x11d : 0)
}
const times = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)

/** Reed-Solomon generator polynomial without its leading 1. */
function generator(n: number) {
  const g = new Uint8Array(n)
  g[n - 1] = 1
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g[j] = times(g[j], EXP[i]) ^ (g[j + 1] ?? 0)
  return g
}

function remainder(data: Uint8Array, g: Uint8Array) {
  const r = new Uint8Array(g.length)
  for (const b of data) {
    const k = b ^ r[0]
    r.copyWithin(0, 1)
    r[r.length - 1] = 0
    for (let i = 0; i < r.length; i++) r[i] ^= times(g[i], k)
  }
  return r
}

/** Everything that is written into the code, in the order of writing. */
function codewords(data: Uint8Array, version: number, level: Level) {
  const ecc = ECC[level][version - 1], blocks = BLOCKS[level][version - 1], all = room(version)
  const n = data.length
  // Four bits of mode shift the rest by half a byte; the last half byte ends the message.
  const held = new Uint8Array(all - ecc * blocks)
  let at = 0
  held[at++] = 0x40 | (n >> (version < 10 ? 4 : 12))
  if (version > 9) held[at++] = n >> 4
  held[at] = n << 4
  for (const b of data) { held[at++] |= b >> 4; held[at] = b << 4 }
  for (let pad = 0xec; ++at < held.length; pad ^= 0xfd) held[at] = pad

  // Blocks of nearly equal length are written side by side, so that a stain hurts each a little.
  const short = blocks - (all % blocks), len = Math.floor(all / blocks) - ecc
  const g = generator(ecc)
  const parts: Uint8Array[] = []
  for (let b = 0, from = 0; b < blocks; b++) parts.push(held.subarray(from, (from += len + (b < short ? 0 : 1))))
  const tails = parts.map(p => remainder(p, g))
  const out = new Uint8Array(all)
  let o = 0
  for (let i = 0; i <= len; i++) for (const p of parts) if (i < p.length) out[o++] = p[i]
  for (let i = 0; i < ecc; i++) for (const t of tails) out[o++] = t[i]
  return out
}

// ------------------------------------------------------------------ drawing

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** Appends the check bits of a BCH code. */
function checked(value: number, bits: number, poly: number) {
  let r = value << bits
  for (let i = 31; i >= bits; i--) if ((r >>> i) & 1) r ^= poly << (i - bits)
  return (value << bits) | r
}

export function qr(content: string | Uint8Array, o: { most?: number; version?: number; level?: Level; mask?: number } = {}): Qr | null {
  const data = typeof content === 'string' ? new TextEncoder().encode(content) : content
  const fit = o.version ? { version: o.version, level: o.level ?? 'M' } : choose(data.length, o.most)
  if (!fit || capacity(fit.version, fit.level) < data.length) return null
  const { version, level } = fit
  const size = sizeOf(version)
  const dark = new Uint8Array(size * size)
  const fixed = new Uint8Array(size * size)
  const set = (x: number, y: number, on: boolean | number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    dark[y * size + x] = on ? 1 : 0
    fixed[y * size + x] = 1
  }
  /** Concentric squares around a centre; `light` lists the rings left blank. */
  const target = (cx: number, cy: number, reach: number, light: number[]) => {
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) set(cx + x, cy + y, !light.includes(Math.max(Math.abs(x), Math.abs(y))))
  }
  const format = (mask: number) => {
    const f = checked((FORMAT[level] << 3) | mask, 10, 0x537) ^ 0x5412
    for (let i = 0; i < 15; i++) {
      const on = (f >> i) & 1
      if (i < 8) { set(8, i < 6 ? i : i + 1, on); set(size - 1 - i, 8, on) }
      else { set(i < 9 ? 7 : 14 - i, 8, on); set(8, size - 15 + i, on) }
    }
    set(8, size - 8, 1)
  }

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) target(x, y, 4, [2, 4])
  const c = centres(version), last = size - 7
  for (const x of c) for (const y of c) if (!((x === 6 && (y === 6 || y === last)) || (x === last && y === 6))) target(x, y, 2, [1])
  format(0)
  if (version > 6) {
    const v = checked(version, 12, 0x1f25)
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3), b = Math.floor(i / 3), on = (v >> i) & 1
      set(a, b, on)
      set(b, a, on)
    }
  }

  // Two columns at a time from the right edge, up and down in turn, around the timing line.
  const words = codewords(data, version, level)
  let bit = 0
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5
    const up = ((right + 1) & 2) === 0
    for (let k = 0; k < size; k++) for (const x of [right, right - 1]) {
      const at = (up ? size - 1 - k : k) * size + x
      if (fixed[at]) continue
      if (bit < words.length * 8) dark[at] = (words[bit >> 3] >> (7 - (bit & 7))) & 1
      bit++
    }
  }

  const flip = (mask: number) => {
    const m = MASKS[mask]
    for (let y = 0, at = 0; y < size; y++) for (let x = 0; x < size; x++, at++) if (!fixed[at] && m(x, y)) dark[at] ^= 1
  }
  let best = o.mask ?? 0
  if (o.mask === undefined) {
    let least = Infinity
    for (let m = 0; m < 8; m++) {
      flip(m)
      format(m)
      const p = penalty(dark, size)
      if (p < least) { least = p; best = m }
      flip(m)
    }
  }
  flip(best)
  format(best)
  return { version, level, mask: best, size, dark }
}

/** How hard a code is to read: long runs, blocks, shapes like a finder, uneven darkness. */
export function penalty(dark: Uint8Array, size: number) {
  let p = 0, sum = 0
  for (const [along, across] of [[1, size], [size, 1]]) {
    for (let line = 0; line < size; line++) {
      let run = 0, before = -1, seen = 0
      for (let i = 0, at = line * across; i < size; i++, at += along) {
        const v = dark[at]
        if (v === before) { run++; if (run === 5) p += 3; else if (run > 5) p++ } else { before = v; run = 1 }
        seen = ((seen << 1) | v) & 0x7ff
        // 1:1:3:1:1 with four light modules on one side.
        if (i > 9 && (seen === 0b10111010000 || seen === 0b00001011101)) p += 40
      }
    }
  }
  for (let y = 0, at = 0; y < size; y++) for (let x = 0; x < size; x++, at++) {
    const v = dark[at]
    sum += v
    if (x && y && v === dark[at - 1] && v === dark[at - size] && v === dark[at - size - 1]) p += 3
  }
  return p + Math.floor(Math.abs((sum * 100) / (size * size) - 50) / 5) * 10
}

/** The dark modules as one SVG path; the code starts at 0 0 and one module is one unit. */
export function outline(q: Qr) {
  let d = ''
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) {
    if (!q.dark[y * q.size + x]) continue
    const from = x
    while (x + 1 < q.size && q.dark[y * q.size + x + 1]) x++
    d += `M${from} ${y}h${x + 1 - from}v1h${from - x - 1}z`
  }
  return d
}
