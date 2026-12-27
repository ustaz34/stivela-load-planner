import { describe, expect, it } from 'vitest'
import { lang } from '../src/i18n'
import { type Group } from '../src/model'
import { vehicle } from '../src/site/calc/fleet'
import { now } from '../src/site/calc/now'
import { address } from '../src/site/calc/open'
import { answer, fits, palletOf, planOf, refusal, sizeOf, type PalletKind, type Question } from '../src/site/calc/pallet-count'
import { blockAt, goodStarts, HEAVY } from '../src/site/pages/tira-kac-palet-sigar/count'
import sheets from '../src/site/pages/tira-kac-palet-sigar/page'
import { landed } from './site-kit'

const IDS = ['semi-tente-136', 'semi-mega-136', 'semi-frigo-1331', 'semi-kutu-1362', 'rigid-2ax-18t', 'van-transit-jumbo-yt-rwd']
const BOXES = ['cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'cnt-45hc', 'cnt-45hcpw', 'cnt-20rf', 'cnt-40hcrf']
const KINDS: PalletKind[] = ['euro', 'sanayi', 'kare']
const Q: Question = { pallet: 'euro', own: [1200, 800], height: 1500, weight: 100, stack: false, gap: 10, vehicle: IDS[0], ids: IDS }
const get = (id: string, part: Partial<Question> = {}) => fits(now, id, { ...Q, ...part })

/** Every pallet by itself, without the room kept beside it. */
const boxes = (layout: Group[], gap: number) => layout.flatMap(g => {
  const out: { at: number[]; size: number[] }[] = []
  for (let x = 0; x < g.n[0]; x++) for (let y = 0; y < g.n[1]; y++) for (let z = 0; z < g.n[2]; z++)
    out.push({ at: [g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2] + z * g.unit[2]], size: [g.unit[0] - gap, g.unit[1] - gap, g.unit[2]] })
  return out
})
/** Rows of pallets all facing one way, counted by hand. */
const straight = (id: string, q: Question) => {
  const [L, W] = vehicle(id).inner, [a, b] = planOf(q)
  const of = (l: number, w: number) => Math.floor((L + q.gap) / (l + q.gap)) * Math.floor((W + q.gap) / (w + q.gap))
  return Math.max(of(a, b), of(b, a))
}

describe('pallets on the floor', () => {
  it('lie inside, apart by the room asked for, and are never fewer than in straight rows', async () => {
    for (const id of [...IDS, ...BOXES]) for (const pallet of KINDS) for (const gap of [0, 10, 50, 100]) {
      const q = { ...Q, pallet, gap }, load = await get(id, q), all = boxes(load.layout, gap), inner = vehicle(id).inner
      const name = `${id} ${pallet} ${gap}`
      expect(all.length, name).toBe(load.count)
      // Wheel arches of a van take room.
      if (!vehicle(id).blocked.length) expect(load.count, name).toBeGreaterThanOrEqual(straight(id, q))
      for (const [i, a] of all.entries()) {
        for (let k = 0; k < 3; k++) expect(a.at[k] + a.size[k], name).toBeLessThanOrEqual(inner[k])
        for (const b of all.slice(i + 1)) {
          const apart = [0, 1].some(k => a.at[k] + a.size[k] + gap <= b.at[k] || b.at[k] + b.size[k] + gap <= a.at[k]) || a.at[2] !== b.at[2]
          expect(apart, name).toBe(true)
        }
      }
    }
  })

  it('are 34 euro pallets in 13.6 m without room and 33 with a centimetre', async () => {
    // 17 rows of two across: 17 × 800 = 13,600 of 13,610.
    expect(await get('semi-tente-136', { gap: 0 })).toMatchObject({ count: 34, length: 13600 })
    // Eleven rows of three along: 11 × 1,200 and ten gaps.
    expect(await get('semi-tente-136', { gap: 10 })).toMatchObject({ count: 33, length: 13300, perLayer: 33, layers: 1 })
  })
  it('are 25 or 24 euro pallets and 22 or 21 industrial ones in 40 feet', async () => {
    expect(await get('cnt-40dc', { gap: 0 })).toMatchObject({ count: 25, length: 12000 })
    expect((await get('cnt-40dc')).count).toBe(24)
    // Two rows of 6 × 1.00 m and 5 × 1.20 m.
    expect(await get('cnt-40dc', { pallet: 'sanayi', gap: 0 })).toMatchObject({ count: 22, length: 6 * 1000 + 5 * 1200 })
    expect((await get('cnt-40dc', { pallet: 'sanayi' })).count).toBe(21)
    expect((await get('cnt-20dc')).count).toBe(11)
  })
  it('stack as far as the height goes, and only when allowed', async () => {
    expect(await get('semi-tente-136', { stack: true, height: 1200 })).toMatchObject({ count: 66, perLayer: 33, layers: 2 })
    expect((await get('semi-tente-136', { height: 1200 })).count).toBe(33)
  })
  it('stop at the weight the vehicle carries', async () => {
    const load = await get('semi-tente-136', { weight: 1000 })
    expect(load).toMatchObject({ heavy: true, count: Math.floor(vehicle('semi-tente-136').payload / 1000) })
  })
  it('that cannot be loaded are told why', () => {
    expect(refusal({ ...Q, height: 2300 }, vehicle('cnt-40dc'))).toEqual({ why: 'height', limit: 2275 })
    expect(refusal({ ...Q, weight: 2000 }, vehicle('van-transit-jumbo-yt-rwd'))).toEqual({ why: 'weight', limit: 1021 })
    expect(palletOf({ ...Q, stack: true }).floorOnly).toBe(false)
  })
  it('are shown without room beside the answer only where the count differs', async () => {
    const a = await answer(Q, now)
    expect([a.here.count, a.bare?.count]).toEqual([33, 34])
    expect((await answer({ ...Q, pallet: 'sanayi' }, now)).bare).toBeUndefined()
    expect(a.all.map(r => r.id)).toEqual(IDS)
  })
})

describe('the plan handed to the program', () => {
  it('is the one on the page, without a fault', async () => {
    for (const id of [...IDS, ...BOXES]) for (const [weight, gap, stack] of [[100, 0, false], [500, 10, false], [1500, 30, false], [200, 10, true]] as const) {
      const q = { ...Q, weight, gap, stack, height: stack ? 1000 : 1500 }, load = await get(id, q)
      if (!load.count) continue
      const there = await landed(address({
        name: 'x', vehicle: id, groups: load.layout, rules: { gap },
        goods: [{ name: 'Palet', size: sizeOf(q), weight, turn: 'upright', floorOnly: !stack, kind: 'pallet' }],
      }))
      expect(there, `${id} ${weight} ${gap}`).toMatchObject({ pieces: load.count, errors: [] })
    }
  })
})

describe('few heavy pallets', () => {
  it('load the axles as the lever says, pushed to the front', async () => {
    const stats = await blockAt(now, 0), v = vehicle(HEAVY.id), a = v.axles as Extract<typeof v.axles, { type: 'semi' }>
    const cargo = HEAVY.pallets * HEAVY.weight, middle = (HEAVY.pallets / 2) * 400
    const kingpin = (cargo * (a.group - middle)) / (a.group - a.kingpin)
    const of = (name: string) => stats.axles.find(x => x.group === name)!.load
    expect(of('kingpin')).toBeCloseTo(kingpin + a.tareKingpin!, -1)
    expect(of('drive')).toBeCloseTo(a.tareDrive + kingpin * (1 - a.fifth / a.wheelbase), -1)
    expect(of('drive')).toBeGreaterThan(a.maxDrive)
  })
  it('are inside every limit from about 3.2 m to 3.7 m behind the front wall', async () => {
    const good = await goodStarts(now)
    expect([good[0], good.at(-1)]).toEqual([3200, 3700])
    expect(good).toHaveLength(6)
  })
})

describe('the page', () => {
  it('answers with the counts of the engine', () => {
    lang.value = 'tr'
    const asked = Object.fromEntries(sheets.tr.asked!)
    expect(asked['TIR kaç euro palet alır?']).toContain('boşlukla 33, hiç boşluk bırakmadan 34 euro')
    expect(asked['13,60 TIR kaç 100 × 120 palet alır?']).toContain('26 adet')
  })
})
