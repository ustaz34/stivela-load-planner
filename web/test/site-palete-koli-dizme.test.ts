import { describe, expect, it, vi } from 'vitest'
import { RULES } from '../src/data/rules'
import { count, type Vec3 } from '../src/model'
import { now } from '../src/site/calc/now'
import { addressOf as linkOf, sentIn } from '../src/site/calc/share'
import { fits, FIRST as BOX } from '../src/site/pages/koli-konteyner/count'
import { answer, cartonItem, drawn, layers, ownPallet, read, stacked, uneven, type Question } from '../src/site/pages/palete-koli-dizme/count'
import { addressOf } from '../src/site/pages/palete-koli-dizme/open'
import type { PalletType } from '../src/state/pallets'
import { buildPallets } from '../src/state/pallets'
import { landed } from './site-kit'

// The program asks the engine through a worker; here the same call goes straight to it.
vi.mock('../src/engine/tools', async () => {
  const { now } = await import('../src/site/calc/now')
  return { tool: async (name: string, ...args: unknown[]) => now(name, ...args), laneTool: async (_: string, name: string, ...args: unknown[]) => now(name, ...args) }
})

const types = now<PalletType[]>('palletTypes') as PalletType[]
const type = (name: string) => types.find(t => t.name === name)!
const FIRST: Question = { size: [400, 300, 250], weight: 8, turn: 'upright', pallet: type('EPAL 1'), height: 1800, most: 1500, overhang: 0 }

/** Cartons on the fullest pallet the program's dialog builds from a list of them. */
async function program(q: Question) {
  const load = { name: '', items: [{ ...cartonItem(q, 2000), color: 0 }], stops: [], fleet: [], rules: RULES }
  const out = await buildPallets(load, [0], { pallet: { ...q.pallet, rated: Math.min(q.pallet.rated, q.most) }, height: q.height, overhang: q.overhang, stack: false })
  return Math.max(...out.builds.map(b => b.groups.reduce((n, g) => n + count(g), 0)))
}

describe('cartons on a pallet', () => {
  it('are those counted by hand', async () => {
    // 4 × 2 on 120 × 80, and (180 − 14,4) / 25 = 6 layers.
    const s = await stacked(now, FIRST)
    expect(s.per).toBe(48)
    expect(layers(s.build!).map(l => l.pieces.length)).toEqual([8, 8, 8, 8, 8, 8])
    expect(drawn(s.build!)).toMatchObject([{ from: 1, to: 6 }])
    expect(s.build!.size).toEqual([1200, 800, 1644])
    expect(s.build!.gross).toBe(48 * 8 + 25)
  })
  it('are as many as the program puts there for the same question', async () => {
    const asks: Partial<Question>[] = [{}, { size: [600, 400, 400] }, { size: [385, 285, 210], overhang: 20 }, { size: [500, 350, 300], turn: 'any' },
      { weight: 20, most: 500 }, { pallet: type('EPAL 2'), height: 1200 }, { pallet: type('CHEP 800x600'), size: [300, 200, 150], weight: 6 },
      { pallet: { name: 'Özel palet', size: [1140, 1140, 150], weight: 30, rated: 5000 }, most: 900 }]
    for (const part of asks) {
      const q = { ...FIRST, ...part }
      expect((await stacked(now, q)).per, JSON.stringify(part)).toBe(await program(q))
    }
  })
  it('stop at the weight that was asked for', async () => {
    const { per } = await stacked(now, { ...FIRST, weight: 20, most: 500 })
    expect(per * 20).toBeLessThanOrEqual(500)
    expect((per + 1) * 20).toBeGreaterThan(500)
  })
  it('say why none goes on it', async () => {
    expect(await stacked(now, { ...FIRST, size: [1300, 900, 300] })).toMatchObject({ per: 0, reason: 'tooBig' })
    expect(await stacked(now, { ...FIRST, weight: 1600 })).toMatchObject({ per: 0, reason: 'tooHeavy' })
  })
})

describe('the vehicle and the nearby sizes', () => {
  it('compare pallets with the same cartons loaded one by one', async () => {
    const a = await answer(FIRST, now)
    for (const w of a.ways) expect(w.loose).toBe((await fits(now, w.id, { ...BOX, size: FIRST.size, weight: 8 })).count)
    // 2 × 1200 mm across 2480 mm and 17 × 800 mm along 13 610 mm.
    expect(a.ways[0]).toMatchObject({ id: 'semi-tente-136', pallets: 34 })
    for (const w of a.ways) expect(w.pallets * a.per).toBeLessThan(w.loose)
  })
  it('only offer sizes of which the program puts that many on the pallet', async () => {
    let seen = 0
    for (const size of [[390, 290, 250], [410, 310, 260], [610, 410, 300]] as Vec3[]) {
      const q = { ...FIRST, size }, a = await answer(q, now)
      for (const b of a.better) {
        seen++
        expect(b.count).toBeGreaterThan(a.per)
        expect(await program({ ...q, size: b.size })).toBe(b.count)
        expect(Math.max(...b.size.map((s, k) => Math.abs(s - size[k])))).toBeLessThanOrEqual(30)
      }
    }
    expect(seen).toBeGreaterThan(0)
  })
})

describe('the plan handed to the program', () => {
  it('is a trailer of built pallets, without a fault', async () => {
    for (const q of [FIRST, { ...FIRST, size: [385, 285, 210] as Vec3, overhang: 20 }, { ...FIRST, pallet: type('EPAL 2'), size: [600, 400, 400] as Vec3 }]) {
      const a = await answer(q, now), way = a.ways[0]
      const there = await landed(addressOf(q, a, way))
      expect(there).toMatchObject({ pieces: way.pallets, errors: [] })
      expect(there.goods[0]).toMatchObject({ kind: 'pallet', size: a.build!.size, weight: a.build!.gross, qty: way.pallets })
      expect(there.goods[0].built!.goods[0]).toMatchObject({ size: q.size, weight: q.weight, qty: a.per })
    }
  })
})

describe('cartons lying on their side', () => {
  it('have no common layers, and every one is still counted once', async () => {
    const s = await stacked(now, { ...FIRST, size: [250, 200, 210], turn: 'any' })
    expect(uneven(s.build!)).toBe(true)
    expect(layers(s.build!).reduce((n, l) => n + l.pieces.length, 0)).toBe(s.per)
    expect(uneven((await stacked(now, FIRST)).build!)).toBe(false)
  })
})

describe('a result that was sent', () => {
  const HERE = 'https://ornek.test/palete-koli-dizme/'
  const hashOf = (q: unknown) => linkOf(q, HERE).slice(HERE.length)
  const back = (q: unknown) => sentIn(hashOf(q), raw => read(raw, types))

  it('opens as the same calculation, with a known pallet and with one’s own', () => {
    for (const q of [FIRST, { ...FIRST, size: [385, 285, 210] as Vec3, weight: 7.5, turn: 'any' as const, pallet: type('EPAL 2'), height: 1450, most: 600, overhang: 25 },
      { ...FIRST, pallet: ownPallet([1140, 1140, 145], 18) }]) expect(back(q)).toEqual(q)
  })
  it('rounds to the whole millimetres the engine takes', async () => {
    const q = back({ ...FIRST, size: [400.4, 299.6, 250], height: 1800.2, overhang: 0.4, pallet: ownPallet([800.5, 600, 150], 20) })!
    expect([q.size, q.height, q.overhang, q.pallet.size]).toEqual([[400, 300, 250], 1800, 0, [801, 600, 150]])
    expect((await stacked(now, q)).per).toBeGreaterThan(0)
  })
  it('takes a pallet of a known kind from the engine, not from the address', () => {
    expect(back({ ...FIRST, pallet: { name: 'EPAL 1', size: [9000, 9000, 1], weight: 0, rated: 1e9 } })!.pallet).toEqual(type('EPAL 1'))
    expect(back({ ...FIRST, pallet: { ...ownPallet([1000, 1000, 150], 20), rated: 1e9, html: '<b>' } })!.pallet).toEqual(ownPallet([1000, 1000, 150], 20))
  })
  it('takes nothing that the fields would not', () => {
    const own = ownPallet([1000, 1000, 150], 20)
    const wrong: unknown[] = [
      null, 5, {}, [], { ...FIRST, size: [400, 300] }, { ...FIRST, size: [400, 300, 1e9] }, { ...FIRST, size: [99, 300, 250] }, { ...FIRST, weight: 2001 },
      { ...FIRST, turn: 'yan' }, { ...FIRST, height: 299 }, { ...FIRST, most: 0 }, { ...FIRST, overhang: 31 }, { ...FIRST, pallet: null },
      { ...FIRST, pallet: { name: 'yok' } }, { ...FIRST, pallet: { ...own, size: [199, 1000, 150] } }, { ...FIRST, pallet: { ...own, size: [1000, 1000, 501] } },
      { ...FIRST, pallet: { ...own, weight: -1 } }, { ...FIRST, pallet: { ...own, size: null } },
    ]
    for (const q of wrong) expect(back(q), JSON.stringify(q)).toBeNull()
  })
})

describe('a pallet higher than the vehicles take', () => {
  it('goes into none, while the cartons alone do', async () => {
    const a = await answer({ ...FIRST, size: [600, 400, 400], height: 3000 }, now)
    // Seven layers of 40 cm on 14,4 cm of pallet: higher than the trailer and the door.
    expect(a.build!.size[2]).toBe(2944)
    for (const w of a.ways) {
      expect(w.pallets, w.id).toBe(0)
      expect(w.loose, w.id).toBeGreaterThan(0)
    }
  })
})
