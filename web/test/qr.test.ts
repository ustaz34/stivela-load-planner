import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import { capacity, choose, outline, qr, QUIET, type Level, type Qr } from '../src/io/qr'

const LEVELS: Level[] = ['L', 'M', 'Q', 'H']

/** Repeatable bytes, so that a failure can be looked at again. */
function bytes(n: number, seed: number) {
  let s = seed >>> 0
  return Uint8Array.from({ length: n }, () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 24))
}

/** The code as a camera would hand it over: pixels with a light border. */
function photo(q: Qr, px = 3) {
  const w = (q.size + 2 * QUIET) * px
  const rgba = new Uint8ClampedArray(w * w * 4).fill(255)
  for (let y = 0; y < q.size * px; y++) for (let x = 0; x < q.size * px; x++) {
    if (!q.dark[Math.floor(y / px) * q.size + Math.floor(x / px)]) continue
    rgba.fill(0, ((y + QUIET * px) * w + x + QUIET * px) * 4, ((y + QUIET * px) * w + x + QUIET * px) * 4 + 3)
  }
  return jsQR(rgba, w, w, { inversionAttempts: 'dontInvert' })
}

describe('capacity', () => {
  // Published limits of the standard for byte mode.
  it.each<[number, Level, number]>([
    [1, 'L', 17], [1, 'H', 7], [5, 'Q', 60], [9, 'L', 230], [10, 'L', 271], [10, 'M', 213], [25, 'L', 1273], [25, 'M', 997], [40, 'L', 2953], [40, 'M', 2331], [40, 'Q', 1663], [40, 'H', 1273],
  ])('version %i %s holds %i bytes', (v, l, n) => {
    expect(capacity(v, l)).toBe(n)
    expect(qr(bytes(n, 1), { version: v, level: l })).not.toBeNull()
    expect(qr(bytes(n + 1, 1), { version: v, level: l })).toBeNull()
  })
  it('spends spare room on correction', () => {
    expect(choose(7)).toEqual({ version: 1, level: 'H' })
    expect(choose(14)).toEqual({ version: 1, level: 'M' })
    expect(choose(997, 25)).toEqual({ version: 25, level: 'M' })
    expect(choose(998, 25)).toEqual({ version: 22, level: 'L' })
    expect(choose(1084, 25)).toEqual({ version: 24, level: 'L' })
    expect(choose(1274, 25)).toBeNull()
    expect(qr('x'.repeat(2954))).toBeNull()
  })
})

describe('an independent reader', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('reads version %i filled to the brim', version => {
    // Every level up to the largest code the program draws, one for the rest.
    for (const level of version > 25 ? [LEVELS[version % 4]] : LEVELS) {
      // The reader has a misprint in its table for version 23 (alignment at 74 instead of 78),
      // which only the higher levels of correction make good.
      if (version === 23 && level === 'L') continue
      const data = bytes(capacity(version, level), version)
      const seen = photo(qr(data, { version, level })!)
      expect(seen?.version).toBe(version)
      expect(Uint8Array.from(seen!.binaryData)).toEqual(data)
    }
  })
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('reads mask %i', mask => {
    const q = qr('Yük planı: 54 koli, sol duvara dayalı', { mask })!
    expect(q.mask).toBe(mask)
    expect(photo(q)?.data).toBe('Yük planı: 54 koli, sol duvara dayalı')
  })
  it('reads texts of many lengths', () => {
    for (let n = 1; n < 1240; n += 31) {
      const text = 'https://ornek.example/loadplan/#y=' + 'aB3-_'.repeat(250).slice(0, n)
      expect(photo(qr(text, { most: 25 })!)?.data).toBe(text)
    }
  })
  it('reads a stained code', () => {
    const q = qr(bytes(300, 9), { version: 15, level: 'M' })!
    // A blot of nine by nine modules in the middle.
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) q.dark[(y + 40) * q.size + x + 44] = 1
    expect(Uint8Array.from(photo(q)!.binaryData)).toEqual(bytes(300, 9))
  })
})

it('draws every dark module once', () => {
  const q = qr('loadplan')!
  const seen = new Uint8Array(q.size * q.size)
  for (const [, x, y, w, back] of outline(q).matchAll(/M(\d+) (\d+)h(\d+)v1h(-\d+)z/g)) {
    expect(Number(back)).toBe(-Number(w))
    for (let i = 0; i < Number(w); i++) seen[Number(y) * q.size + Number(x) + i]++
  }
  expect(seen).toEqual(q.dark)
})
