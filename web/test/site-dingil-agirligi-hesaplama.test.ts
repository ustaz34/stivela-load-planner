import { h } from 'preact'
import { renderToString } from 'preact-render-to-string'
import { describe, expect, it } from 'vitest'
import { lang } from '../src/i18n'
import type { AxleLoad, VehiclePlan } from '../src/model'
import { now } from '../src/site/calc/now'
import { address } from '../src/site/calc/open'
import { apart, base, evaluate, FIRST, FIRST_LOADS, freeFloor, lawful, read, VEHICLES, wayOf, type Answer, type Load, type Question } from '../src/site/pages/dingil-agirligi-hesaplama/axle'
import { Move } from '../src/site/pages/dingil-agirligi-hesaplama/island'
import { lines, onKingpin } from '../src/site/pages/dingil-agirligi-hesaplama/tell'
import { addressOf, sentIn } from '../src/site/calc/share'
import { sent } from '../src/site/pages/dingil-agirligi-hesaplama/open'
import axles, { axleRows, byHand, FINES, grossRows, next } from '../src/site/pages/dingil-agirligi-hesaplama/page'
import { OPEN, unpack } from '../src/io/link'
import { underLaw } from '../src/data/legal'
import { centre, followed, must, SPARE, zone, type Unit } from '../src/ui/balance/statics'
import { landed } from './site-kit'

const load = (weight: number, length: number, at: number, spread = false): Load => ({ weight, length, at, spread })
const up = (n: number) => Math.ceil(n - 1e-6)
const row = (a: ReturnType<typeof evaluate>, by: string) => a.rows.find(r => r.by === by)!

lang.value = 'tr'

describe('the balance of moments worked by hand on the page', () => {
  it('ends at the numbers of the calculator', async () => {
    const a = evaluate(await base(FIRST, now), FIRST_LOADS)
    expect(a.x).toBeCloseTo(byHand.x, 6)
    for (const [by, kg] of [['steer', byHand.steer], ['drive', byHand.drive], ['trailer', byHand.trailer]] as const) expect(row(a, by).load, by).toBeCloseTo(kg, 6)
    expect(up(row(a, 'drive').load)).toBe(13870)
    expect(row(a, 'gross').load).toBe(34649)
    // The tractor with what rests on it, 18 t, is what holds the load back the most.
    expect(row(a, 'tractor')).toMatchObject({ max: 18000 })
    expect(a.room!.from).toBeCloseTo(byHand.least, 0)
    expect(a.missed.filter(f => f.firm).map(f => f.by).sort()).toEqual(['drive', 'kingpin'])
  })
  it('comes out with the figures that are printed there', () => {
    const text = renderToString(h(axles.tr!.Body, { sheets: [] })).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
    const hand = text.slice(text.indexOf('Toplam yük: '), text.indexOf('Hesap makinesinin tablosu'))
    const sums = [...hand.matchAll(/([(\d][\d.,+−×÷() ]*[\d)]) = ([\d.,]+)/g)]
    expect(sums).toHaveLength(7)
    for (const [, sum, said] of sums) {
      const plain = (s: string) => s.replace(/\./g, '').replace(/,/g, '.').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/')
      const digits = said.split(',')[1]?.length ?? 0, value = new Function(`return ${plain(sum)}`)() as number
      expect(value.toFixed(digits), sum).toBe(Number(plain(said)).toFixed(digits))
    }
    expect(text).toContain('orada ön dingil 7.959, dorse dingilleri 12.822 kg görünür')
  })
  it('says the drive axle is heavier still after the first stop', async () => {
    const a = evaluate(await base(FIRST, now), FIRST_LOADS.slice(0, 1))
    const pin = (15000 * (9298 - 2000)) / (9298 - 1668)
    expect(row(a, 'drive').load).toBeCloseTo(3497 + pin * (1 - 770 / 3800), 6)
    expect(row(a, 'drive').load).toBeGreaterThan(14900)
    expect(row(a, 'gross').load).toBe(28649)
  })
})

describe('the load on the king pin', () => {
  it('is said from the load and with the empty trailer, the second as the program counts it', async () => {
    const b = await base(FIRST, now), a = evaluate(b, FIRST_LOADS)
    // 21,000 kg with its centre 4,571 mm behind the front wall, between the pin at 1,668 and the group at 9,298 mm.
    expect(a.pin!.load).toBeCloseTo(byHand.pin, 6)
    expect(up(a.pin!.load)).toBe(13009)
    expect(a.pin!.empty).toBe(byHand.empty)
    expect(onKingpin(a, FIRST)).toBe('Yükten king pin’e 13.009 kg biner, boş dorseyle birlikte 14.789 kg.')
    const parcel = address(sent(FIRST, FIRST_LOADS)), { load: there, plan, legal } = unpack(parcel.slice(parcel.indexOf(OPEN) + OPEN.length))
    const { stats } = await now<VehiclePlan>('arrange', { ...there, fleet: there.fleet.map(f => ({ ...f, vehicle: underLaw(f.vehicle, legal) })) }, plan.vehicles[0])
    expect(up(stats.axles.find(x => x.group === 'kingpin')!.load)).toBe(14789)
    // The most the pin may take, both ways: the tractor's 18 t less its own weight.
    expect(byHand.most).toBe(9181)
    expect(stats.axles.find(x => x.group === 'kingpin')!.max).toBe(9181 + byHand.empty)
  })
  it('is not said for a truck without one', async () => {
    const setup = { vehicle: 'rigid-2ax-18t', own: {} }
    expect(onKingpin(evaluate(await base(setup, now), [load(1000, 1000, 0)]), setup)).toBeNull()
  })
})

describe('a result that is sent', () => {
  const HERE = 'https://ornek.test/dingil-agirligi-hesaplama/'
  const q: Question = { vehicle: 'rigid-2ax-18t', own: { tare: [5000, 4000] }, loads: [load(6000, 2000, 2000), load(100, 1000, 0, true)] }
  const hashOf = (q: unknown) => addressOf(q, HERE).slice(HERE.length)

  it('opens the same calculation from its link', () => {
    expect(sentIn(hashOf(q), read)).toEqual(q)
    const van: Question = { vehicle: 'van-sprinter-uzun-rwd', own: { van: [700, 3000, 1400, 1100, null, 2400, 3500] }, loads: [load(500, 1000, 0)] }
    expect(sentIn(hashOf(van), read)).toEqual(van)
    expect(sentIn(hashOf({ ...q, extra: 1, own: { ...q.own, other: 2 }, loads: [{ ...q.loads[0], html: '<b>' }] }), read)).toEqual({ ...q, loads: [q.loads[0]] })
  })
  it('refuses what no field would take', () => {
    const one = q.loads[0], wrong: unknown[] = [
      null, 5, [], {}, { ...q, vehicle: 'yok' }, { ...q, vehicle: '__proto__' }, { ...q, own: null }, { ...q, own: 5 },
      { ...q, own: { tare: [1, 2, 3] } }, { ...q, own: { tare: [5000, -1] } }, { ...q, own: { tare: [5000, 1e9] } }, { ...q, own: { van: [1, 2, 3, 4, 5, 6, 7] } },
      { vehicle: 'van-sprinter-uzun-rwd', own: { van: [1, 2] }, loads: [one] }, { vehicle: 'van-sprinter-uzun-rwd', own: { tare: [1, 2] }, loads: [one] },
      { ...q, loads: [] }, { ...q, loads: 'x' }, { ...q, loads: [null] }, { ...q, loads: Array(6).fill(one) }, { ...q, loads: Array(2000).fill(one) },
      ...[{ weight: 0 }, { weight: 60_001 }, { weight: '6000' }, { length: 0 }, { length: 1e9 }, { at: -1 }, { at: 1e9 }, { spread: 'evet' }].map(part => ({ ...q, loads: [{ ...one, ...part }] })),
    ]
    for (const bad of wrong) expect(sentIn(hashOf(bad), read), JSON.stringify(bad)?.slice(0, 80)).toBeNull()
  })
  it('says the vehicle, the loads, every axle with its limit and what is exceeded', async () => {
    const text = lines(FIRST, FIRST_LOADS, evaluate(await base(FIRST, now), FIRST_LOADS)).join('\n')
    for (const part of ['Tenteli TIR 13,6 m, yük 21.000 kg', '1. yük: 15.000 kg, boy 400 cm, ön duvardan 0 cm.', 'Ön dingil: 7.959 kg, sınır 8.000 kg.', 'Çeker dingil: 13.870 kg, sınır 11.500 kg.', 'boş dorseyle birlikte 14.789 kg', 'Aşılan sınırlar: Çeker dingil 2.370 kg fazla, Çekici toplamı 3.828 kg fazla.']) expect(text).toContain(part)
  })
})

describe('a rigid truck', () => {
  it('shares the load between its axles by their distances', async () => {
    // Front axle 440 mm before the front wall, rear axle 5,410 mm behind it; empty 4,055 and 3,147 kg.
    const a = evaluate(await base({ vehicle: 'rigid-2ax-18t', own: {} }, now), [load(6000, 2000, 2000)])
    const rear = 3147 + (6000 * (3000 + 440)) / (5410 + 440)
    expect(row(a, 'rear').load).toBeCloseTo(rear, 6)
    expect(row(a, 'front').load).toBeCloseTo(4055 + 6000 - (rear - 3147), 6)
  })
  it('takes the empty weights typed in', async () => {
    const a = evaluate(await base({ vehicle: 'rigid-2ax-18t', own: { tare: [5000, 4000] } }, now), [load(1000, 1000, 0)])
    expect(row(a, 'gross')).toMatchObject({ load: 10000, max: 18000 })
    expect((await base({ vehicle: 'rigid-2ax-18t', own: { tare: [9000, 4000] } }, now)).unsound).toBe(true)
  })
})

describe('a van', () => {
  it('is checked for its payload only until its axles are typed in', async () => {
    const bare = evaluate(await base({ vehicle: 'van-sprinter-uzun-rwd', own: {} }, now), [load(2000, 2000, 0)])
    expect(bare.rows).toEqual([])
    expect(bare.missed[0]).toMatchObject({ by: 'payload', over: 2000 - 1062 })
    const full = evaluate(await base({ vehicle: 'van-sprinter-uzun-rwd', own: { van: [700, 3000, 1400, 1100, 1800, 2400, 3500] } }, now), [load(1000, 2000, 1000)])
    expect(row(full, 'rear').load).toBeCloseTo(1100 + (1000 * (2000 + 700)) / 3700, 6)
  })
})

describe('the sums of the page', () => {
  it('are those of the program for the same loads, in every vehicle', async () => {
    for (const vehicle of VEHICLES) {
      const b = await base({ vehicle, own: {} }, now), [L] = lawful(b.setup).inner
      const loads = [load(3000, 1000, 0), load(5000, 1500, L - 2000)]
      const a = evaluate(b, loads)
      const parcel = address(sent(b.setup, loads)), { load: there, plan, legal } = unpack(parcel.slice(parcel.indexOf(OPEN) + OPEN.length))
      const { stats } = await now<VehiclePlan>('arrange', { ...there, fleet: there.fleet.map(f => ({ ...f, vehicle: underLaw(f.vehicle, legal) })) }, plan.vehicles[0])
      expect(stats.weight, vehicle).toBe(8000)
      for (const r of a.rows) {
        const group = r.by === 'tractor' ? 'kingpin' : r.by, theirs = stats.axles.find((x: AxleLoad) => x.group === group)!
        const mine = r.by === 'tractor' ? r.load - (row(a, r.by).empty - theirs.empty) : r.load
        expect(mine, `${vehicle} ${r.by}`).toBeCloseTo(theirs.load, 3)
      }
    }
  })
  it('go to the program without a fault beyond the weights', async () => {
    const there = await landed(address(sent(FIRST, FIRST_LOADS)))
    expect(there.pieces).toBe(2)
    expect(there.errors.filter(c => !/axle|payload|gross|drive|steer|kingpin/i.test(c))).toEqual([])
    expect(there.goods.map(g => [g.size[0], g.weight])).toEqual([[4000, 15000], [4000, 6000]])
  })
  it('sends empty weights typed in along with the loads', async () => {
    const there = await landed(address(sent({ vehicle: 'semi-tente-136', own: { tare: [6000, 4000, 5000] } }, FIRST_LOADS)))
    expect(there.vehicle.axles).toMatchObject({ tareSteer: 6000, tareDrive: 4000, tareGroup: 5000 })
  })
})

describe('moving the load as far as the page says', () => {
  const told = async (vehicle: string, ...loads: Load[]) => {
    const b = await base({ vehicle, own: {} }, now), a = evaluate(b, loads)
    return { a, b, text: renderToString(h(Move, { a, loads, L: lawful(b.setup).inner[0] })).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ') }
  }
  it('says one distance for the centre and for a load that slides as a whole', async () => {
    const { text } = await told('semi-tente-136', load(6714, 2110, 8400))
    expect(text).toContain('Merkezi en az 243 cm ön duvara doğru kaydırmak gerekiyor. Bütün yükü 243 cm ön duvara doğru kaydırmak yeter.')
  })
  it('names the middle of a container, and how far it is to there', async () => {
    // The axles leave the front half free, but the CTU Code wants the centre within a twentieth of the middle.
    const far = await told('cnt-20dc', load(6390, 4000, 50))
    expect(far.a.missed.map(f => [f.by, f.firm])).toEqual([['forward', true]])
    expect(far.a.room!.from).toBeCloseTo(lawful(far.b.setup).inner[0] * 0.45, 0)
    expect(far.text).toMatch(/Merkezi en az 61 cm kapıya doğru kaydırmak gerekiyor\. Bütün yükü 61 cm kapıya doğru kaydırmak yeter\.$/)
    // Between a twentieth and a tenth it is advice, not a limit.
    const near = await told('cnt-20dc', load(4290, 5170, 0))
    expect(near.a.missed.map(f => [f.by, f.firm])).toEqual([['forward', false]])
    expect(near.text).toMatch(/kapıya doğru kaydırmak iyi olur\. Bütün yükü \d+ cm kapıya doğru kaydırmak yeter\.$/)
  })
  it('slides the load to the limits of the road where good practice asks for more room than there is', async () => {
    // 19 cm put the rear axles right; the share on the steering axle would take more than the 150 cm in front.
    const { a, b, text } = await told('rigid-4ax-32t-daf', load(2000, 3000, 1500), load(12000, 2400, 6000))
    expect(a.missed.map(f => [f.by, f.firm])).toEqual([['rear', true], ['leastSteer', false]])
    expect(a.advice).toEqual({ do: 'slide', by: -380 })
    expect(text).toMatch(/Merkezi en az 19 cm ön duvara doğru kaydırmak gerekiyor\. Bütün yükü 38 cm ön duvara doğru kaydırmak yeter; sınırlara %2 pay da kalır\.$/)
    expect(evaluate(b, [load(2000, 3000, 1120), load(12000, 2400, 5620)]).missed.filter(f => f.firm)).toEqual([])
  })
  it('keeps the zone the right way round near full payload, where it holds no whole centimetre', async () => {
    const { b, text } = await told('rigid-3ax-26t', load(15930, 7300, 0, true))
    expect(text).toContain('merkez 372,2 ile 372,7 cm arasında olmalı')
    expect(text).toContain('Ön duvarda 14,4 cm boşluk')
    expect(evaluate(b, [load(15930, 7156, 144)]).missed.filter(f => f.firm)).toEqual([])
  })
  it('says where a longer way than the least one puts the front axle right as well', async () => {
    let seed = 9, longer = 0
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (from: number, to: number) => Math.round(from + rnd() * (to - from))
    for (const vehicle of VEHICLES) {
      const b = await base({ vehicle, own: {} }, now), [L] = lawful(b.setup).inner
      for (let i = 0; i < 200; i++) {
        const one = int(5, 40) * 100, two = int(5, 40) * 100
        if (one + two > L) continue
        const first = int(0, (L - one - two) / 10) * 10, loads = [load(int(50, 1500) * 10, one, first), load(int(50, 1500) * 10, two, int((first + one) / 10, (L - two) / 10) * 10)]
        const light = (by: number) => evaluate(b, loads.map(l => ({ ...l, at: l.at + by }))).missed.some(f => f.by === 'leastSteer'), a = evaluate(b, loads)
        if (a.advice?.do !== 'slide' || !light(0)) continue
        const both = renderToString(h(Move, { a, loads, L })).includes('ön dingile düşen pay da böyle beşte bire çıkar')
        expect(both, JSON.stringify([vehicle, loads])).toBe(!light(a.advice.by))
        if (both) longer++
      }
    }
    expect(longer).toBeGreaterThan(20)
  })
  /** Up to five loads one behind the other with gaps between them, now and then one spread over the floor. */
  const scattered = (L: number, int: (from: number, to: number) => number): Load[] => {
    const n = int(1, 5), wide = Array.from({ length: n }, () => int(3, 40) * 100)
    let left = L - wide.reduce((a, b) => a + b, 0), at = 0
    if (left < 0) return []
    const loads = wide.map(length => { const gap = int(0, Math.floor(left / 10)) * 10 * int(0, 1); left -= gap; at += gap; const l = load(int(20, 1500) * 10, length, at); at += length; return l })
    return int(0, 9) ? loads : loads.map((l, i) => (i ? l : { ...l, spread: true }))
  }
  const plain = (a: Answer, loads: Load[], L: number) => renderToString(h(Move, { a, loads, L })).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
  const placed = (loads: Load[], L: number, W: number): Unit[] => loads.map(l => ({ x: l.spread ? 0 : l.at, y: 0, dx: l.spread ? L : l.length, dy: W, kg: l.weight, loose: l.spread }))
  it('is enough when followed, and calls nothing impossible that can be done', async () => {
    let seed = 21
    const seen: Record<string, number> = {}, count = (k: string) => { seen[k] = (seen[k] ?? 0) + 1 }
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (from: number, to: number) => Math.round(from + rnd() * (to - from))
    const orders = (all: number[]): number[][] => (all.length < 2 ? [all] : all.flatMap(i => orders(all.filter(k => k !== i)).map(r => [i, ...r])))
    for (const vehicle of VEHICLES) {
      const own = vehicle.startsWith('van') ? { van: [700, 3000, 1350, 900, 1800, 2500, 3500] } : {}
      const b = await base({ vehicle, own }, now), [L, W] = lawful(b.setup).inner
      for (let i = 0; i < 700; i++) {
        const loads = scattered(L, int)
        if (!loads.length) continue
        const a = evaluate(b, loads), to = a.advice, say = JSON.stringify([vehicle, loads, to]), before = placed(loads, L, W), firm = a.missed.some(f => f.firm)
        if (!to || !firm) continue
        count(to.do + ('sure' in to && to.sure ? '!' : ''))
        const after = followed(before, to), z = zone(must(a.limits), a.weight, L)
        if (after) {
          // Inside the vehicle, nothing in the place of something else, and every limit of the road kept.
          const solid = after.filter(p => !p.loose).sort((p, q) => p.x - q.x)
          for (const [k, p] of solid.entries()) { expect(p.x, say).toBeGreaterThanOrEqual(-0.5); expect(p.x + p.dx, say).toBeLessThanOrEqual(L + 0.5); if (k) expect(solid[k - 1].x + solid[k - 1].dx, say).toBeLessThanOrEqual(p.x + 0.5) }
          const left = evaluate(b, loads.map((l, k) => ({ ...l, at: l.spread ? 0 : Math.max(0, after[k].x) }))).missed.filter(f => f.firm && f.over > 3)
          expect(left, say).toEqual([])
          const text = plain(a, loads, L)
          if (text.includes('pay da kalır')) { count('pay'); const x = evaluate(b, loads.map((l, k) => ({ ...l, at: after[k].x }))); for (const r of x.rows) expect(1 - r.load / r.max, `${say} ${r.by}`).toBeGreaterThan(SPARE - 1e-4) }
          if (text.includes('ortasına ise')) count('orta')
        } else if (to.do === 'stuck' && loads.length > 1 && z) {
          // No order of the loads brings their centre into the zone, wherever the row begins.
          expect(to.sure || loads.some(l => l.spread), say).toBe(true)
          if (loads.some(l => l.spread)) continue
          const free = L - loads.reduce((n, l) => n + l.length, 0)
          for (const order of orders(loads.map((_, k) => k))) {
            let x = 0
            const cog = centre(order.map(k => { const p = { ...before[k], x }; x += p.dx; return p }))
            expect(cog + free < z.from + 0.5 || cog > z.to - 0.5, `${say} ${order}`).toBe(true)
          }
        } else if (to.do === 'move') expect(loads.some(l => l.spread), say).toBe(true)
      }
    }
    expect(Object.keys(seen)).toEqual(expect.arrayContaining(['less', 'orta', 'order', 'pay', 'piece', 'slide', 'stuck!', 'swap']))
  }, 60000)
  it.each<[string, Question['own'], [number, number, number, boolean?][], RegExp]>([
    ['semi-tente-136', {}, [[3220, 4060, 1400], [13970, 5700, 7610]], /1\. yük \(3\.220 kg\) ile 2\. yükün \(13\.970 kg\) yerini değiştirin\./],
    ['rigid-3ax-26t', {}, [[1680, 1390, 3420], [10330, 2150, 210], [1750, 1360, 5630]], /1\. yük \(1\.680 kg\) ile 2\. yükün|2\. yük \(10\.330 kg\) ile/],
    ['semi-mega-136', {}, [[2820, 2640, 3550], [1520, 3400, 7370], [2500, 2520, 370], [14000, 1120, 11130]], /Yalnız 4\. yükü \(14\.000 kg\) .* ön duvara doğru almak yeter/],
    // Goods over the whole floor and a machine among them.
    ['rigid-4ax-32t-daf', {}, [[3990, 3390, 3440, true], [9870, 1260, 6830]], /Yalnız 2\. yükü \(9\.870 kg\) .* ön duvara doğru almak yeter/],
    // Every limit of the road is kept that way, the middle of the container is not reached.
    ['cnt-40hc', {}, [[11240, 3710, 0], [1510, 5470, 3710]], /Bütün yükü 24\d(?:,\d)? cm kapıya doğru kaydırmak yeter\. Dingil sınırları böyle tutar; ağırlık merkezi konteynerin ortasına ise yeterince yaklaşmaz\./],
    ['rigid-2ax-12t', {}, [[6750, 1060, 1030]], /Bütün yükü [\d,]+ cm kapıya doğru kaydırmak yeter\.$/],
  ])('names the way where there is one: %s', async (vehicle, own, of, said) => {
    const b = await base({ vehicle, own }, now), [L] = lawful(b.setup).inner, loads = of.map(([kg, length, at, spread]) => load(kg, length, at, spread)), a = evaluate(b, loads)
    expect(plain(a, loads, L)).toMatch(said)
  })
  it('never calls the whole load a part of itself, or sends it out of the doors', async () => {
    const b = await base({ vehicle: 'rigid-4ax-32t-daf', own: { tare: [5666, 6977] } }, now), loads = [load(12690, 2230, 0), load(2430, 4120, 2230)]
    expect(evaluate(b, loads).advice!.do).not.toBe('move')
  })
  it('takes what the papers of a van leave for the load', async () => {
    const b = await base({ vehicle: 'van-transit-jumbo-yt-rwd', own: { van: [700, 3000, 1350, 900, 1800, 2500, 3500] } }, now)
    expect(lawful(b.setup).payload).toBe(1250)
    expect(evaluate(b, [load(1200, 1600, 1500)]).missed.filter(f => f.firm)).toEqual([])
    expect(evaluate(b, [load(1300, 1600, 1500)]).missed.filter(f => f.firm).map(f => f.by)).toEqual(['gross'])
  })
  it('says that there is no room to slide only where there is none', async () => {
    let seed = 5, none = 0
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (from: number, to: number) => Math.round(from + rnd() * (to - from))
    for (const vehicle of VEHICLES) {
      const b = await base({ vehicle, own: {} }, now), [L] = lawful(b.setup).inner
      for (let i = 0; i < 200; i++) {
        const one = int(3, 50) * 100, two = int(3, 50) * 100
        if (one + two > L) continue
        const first = int(0, (L - one - two) / 10) * 10, loads = [load(int(50, 1500) * 10, one, first), load(int(50, 1500) * 10, two, int((first + one) / 10, (L - two) / 10) * 10)]
        const a = evaluate(b, loads)
        // A named piece that has to move puts everything right at once, good practice as well.
        if (!a.room || a.advice?.do !== 'order' && a.advice?.do !== 'stuck' || !a.missed.some(f => f.firm)) continue
        none++
        const { from, to } = wayOf({ x: a.x, room: a.room }), by = a.x < from ? from - a.x : to - a.x, end = Math.max(...loads.map(l => l.at + l.length))
        expect(by > 0 ? L - end : loads[0].at, JSON.stringify([vehicle, loads, a.advice])).toBeLessThan(Math.abs(by))
      }
    }
    expect(none).toBeGreaterThan(40)
  })
  it.each<[string, Question['own'], [number, number, number][], number, RegExp]>([
    // The last centimetre in a container, whose length is no whole number of them.
    ['cnt-20dc', { tare: [5045, 2989, 4645] }, [[7970, 600, 0], [7770, 1000, 600], [2320, 600, 2640], [4580, 1000, 3240], [1270, 700, 4240]], 958, /en az 95,8 cm kapıya .*yükü 95,8 cm kapıya .*yeter\.$/],
    // The wheel arches of a van: the page does not ask how broad a load is. Of what the papers leave, 1,000 kg, a
    // hundredth is free, wherever the load stands.
    ['van-transit-jumbo-yt-rwd', { van: [700, 3000, 1400, 1100, 1800, 2400, 3500] }, [[990, 1600, 0]], 840, /en az 71 cm kapıya .*yükü 84 cm kapıya .*yeter\.$/],
    // Within a centimetre of the limit on either side, and with nothing to spare at all.
    ['semi-frigo-1331', { tare: [6841, 5459, 5731] }, [[14150, 1300, 7780], [7810, 3500, 9200]], -2205, /merkez tam 712 cm’de olmalı\. Merkezi en az 220,5 cm ön duvara .*yükü 220,5 cm ön duvara .*yeter\.$/],
    ['rigid-4ax-32t-daf', { tare: [6012, 7018] }, [[6520, 400, 510], [1610, 2100, 910], [5420, 1300, 4010], [5420, 300, 5310]], 1142, /merkez tam 444,4 cm’de olmalı; hiç pay kalmadığı için biraz yük indirmek iyi olur\. .*yükü 114,2 cm kapıya .*yeter\.$/],
  ])('slides the load to the millimetre where that is what it takes: %s', async (vehicle, own, of, by, said) => {
    const b = await base({ vehicle, own }, now), [L] = lawful(b.setup).inner, loads = of.map(([kg, length, at]) => load(kg, length, at)), a = evaluate(b, loads)
    expect(a.advice).toEqual({ do: 'slide', by })
    const after = evaluate(b, loads.map(l => ({ ...l, at: l.at + by })))
    expect(after.refuse).toBe('')
    // A millimetre of the way is worth a kilogram or two on an axle.
    expect(after.missed.filter(f => f.firm && f.over > 3)).toEqual([])
    expect(renderToString(h(Move, { a, loads, L })).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')).toMatch(said)
  })
  it('names a way for every limit that is missed, and none past a limit', async () => {
    let seed = 11
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (a: number, b: number) => Math.round(a + rnd() * (b - a))
    for (const vehicle of VEHICLES) {
      const b = await base({ vehicle, own: {} }, now), [L] = lawful(b.setup).inner
      for (let i = 0; i < 300; i++) {
        const loads = Array.from({ length: int(1, 3) }, () => { const length = Math.min(L, int(3, 60) * 100); return load(int(20, 1500) * 10, length, int(0, (L - length) / 10) * 10) })
        const a = evaluate(b, loads), firm = a.missed.some(f => f.firm)
        if (!a.room || !firm) continue
        const { by } = wayOf({ x: a.x, room: a.room }), to = a.advice, say = JSON.stringify([vehicle, loads, to])
        expect(by, say).toBeGreaterThan(0)
        const moved = to?.do === 'slide' ? loads.map(l => ({ ...l, at: l.at + to.by })) : to?.do === 'piece' ? loads.map((l, k) => (k === to.piece ? { ...l, at: l.at + to.by } : l)) : null
        if (moved) expect(evaluate(b, moved).missed.filter(f => f.firm), say).toEqual([])
      }
    }
  })
  it('brings every axle inside its limit, a centimetre less does not', async () => {
    const b = await base(FIRST, now), at = (x: number) => evaluate(b, [load(21000, 2000, x - 1000)]).missed.filter(f => f.firm)
    const room = evaluate(b, [load(21000, 2000, 3000)]).room!
    expect(at(Math.ceil(room.from / 10) * 10)).toEqual([])
    expect(at(Math.floor(room.to / 10) * 10)).toEqual([])
    expect(at(Math.ceil(room.from / 10) * 10 - 10)).not.toEqual([])
  })
  it('leaves the same weight to spare on every axle as the program does', async () => {
    const b = await base(FIRST, now), a = evaluate(b, FIRST_LOADS)
    // The one load that has to move, and how far: the program names it the same (e2e).
    expect(a.advice).toEqual({ do: 'piece', piece: 0, by: 2130 })
    const free = (loads: Load[]) => Math.min(...evaluate(b, loads).rows.filter(r => r.by !== 'gross').map(r => 1 - r.load / r.max))
    // Half a millimetre of the centre of gravity is let pass, as in the program.
    const after = (by: number) => FIRST_LOADS.map((l, i) => (i ? l : { ...l, at: l.at + by })), enough = SPARE - 1e-4
    expect(free(after(2130))).toBeGreaterThan(enough)
    expect(free(after(2120))).toBeLessThan(enough)
    // A load that has room goes as a whole, as far as that takes.
    const whole = evaluate(b, [load(21000, 2000, 3000)]).advice
    expect(whole).toMatchObject({ do: 'slide' })
    expect(free([load(21000, 2000, 3000 + (whole as { by: number }).by)])).toBeGreaterThan(enough)
  })
  it('knows that a load over the whole floor cannot be slid, though another place would keep the limits', async () => {
    const b = await base({ vehicle: 'rigid-3ax-26t', own: {} }, now), [L] = lawful(b.setup).inner
    const spread = evaluate(b, [load(15000, L, 0, true)])
    expect(spread.missed.filter(f => f.firm).map(f => f.by)).toEqual(['front'])
    expect(spread.advice).toEqual({ do: 'stuck' })
    expect(wayOf({ x: spread.x, room: spread.room! })).toMatchObject({ back: true, by: 20 })
  })
  it('is kept by leaving twice the way free at one end of the floor', async () => {
    let tried = 0
    for (const vehicle of VEHICLES) {
      const b = await base({ vehicle, own: {} }, now), [L] = lawful(b.setup).inner
      if (!b.axles.length) continue
      for (let kg = 1000; kg <= 30_000; kg += 100) {
        const a = evaluate(b, [load(kg, L, 0, true)])
        if (!a.advice || !a.room) continue
        const { from, to, back, by } = wayOf({ x: a.x, room: a.room }), free = 2 * by
        // In a room narrower than a centimetre no whole centimetre can be named.
        if (from > to) continue
        const again = evaluate(b, [load(kg, L - free, back ? free : 0)])
        expect(again.missed.filter(f => f.firm).map(f => f.by), `${vehicle} ${kg} kg, ${free} mm`).toEqual([])
        tried++
      }
    }
    expect(tried).toBeGreaterThan(5)
  })
  it('refuses a load that sticks out, and knows which loads lie over each other', async () => {
    const b = await base(FIRST, now)
    expect(evaluate(b, [load(1000, 2000, 12000)]).refuse).toContain('1. yük')
    expect(apart([load(1, 4000, 0), load(1, 1000, 4000)], 13610)).toBe(true)
    expect(apart([load(1, 4000, 0), load(1, 1000, 3000)], 13610)).toBe(false)
    expect(apart([load(1, 1000, 0, true), load(1, 1000, 3000)], 13610)).toBe(false)
  })
  it('puts one more load on free floor, never on another', () => {
    // The first stretch that takes 1,2 m; behind the second load there are only 61 cm.
    expect(freeFloor([load(1, 4000, 0), load(1, 4000, 9000)], 13610)).toEqual({ at: 4000, length: 1200 })
    // None takes it: the longest one, as long as it is, in whole centimetres.
    expect(freeFloor([load(1, 8000, 0), load(1, 4400, 9000)], 13610)).toEqual({ at: 8000, length: 1000 })
    expect(freeFloor([load(1, 13600, 0)], 13610)).toBeNull()
    // A spread load lies under all the others.
    expect(freeFloor([load(1, 1000, 0, true)], 13610)).toEqual({ at: 0, length: 1200 })
  })
})

describe('the figures from the law', () => {
  it('are those of the Turkish road traffic regulation, article 128, as read', () => {
    expect(axleRows.map(r => r.kg)).toEqual([10000, 11500, 11500, 16000, 18000, 11000, 16000, 18000, 20000, 21000, 24000])
    expect(grossRows.map(r => r.kg)).toEqual([18000, 25000, 32000, 28000, 36000, 38000, 40000, 44000])
  })
  it('raise the fines of 2026 by 27,83 per cent and drop the kuruş', () => {
    expect(FINES.map(f => next(f[1]))).toEqual([12783, 25566, 38349, 51132, 76698])
    expect(next(3000)).toBe(3834)
    expect(next(20000)).toBe(25566)
  })
})
