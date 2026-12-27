import { describe, expect, it } from 'vitest'
import { lang } from '../src/i18n'
import { now } from '../src/site/calc/now'
import { answer, fits, read, twoHigh, twoHighRule, type Question } from '../src/site/calc/pallet-count'
import { addressOf, sentIn } from '../src/site/calc/share'
import { vehicle } from '../src/site/calc/fleet'
import sheets from '../src/site/pages/konteynere-kac-palet-sigar/page'

const Q: Question = { pallet: 'euro', own: [1200, 800], height: 1500, weight: 100, stack: false, gap: 10, vehicle: 'cnt-40dc', ids: ['cnt-40dc'] }
const count = async (id: string, part: Partial<Question> = {}) => (await fits(now, id, { ...Q, ...part })).count

describe('pallets in containers', () => {
  it('lose one by one as the room between them grows', async () => {
    expect(await Promise.all([0, 10, 50, 100].map(gap => count('cnt-40dc', { gap })))).toEqual([25, 24, 23, 22])
  })
  it('stand three abreast in a pallet wide 45 feet only with up to a centimetre between them', async () => {
    // 3 × 80 cm and two gaps in 242 cm.
    expect(vehicle('cnt-45hcpw').inner[1]).toBe(2420)
    expect(await count('cnt-45hcpw', { gap: 10 })).toBe(33)
    expect(await count('cnt-45hcpw', { gap: 30 })).toBeLessThan(30)
  })
  it('go two high only where both pass the door together', async () => {
    // Doors of 2,275 and 2,578 m: half of each, in whole centimetres, is 113 and 128.
    expect([twoHigh(vehicle('cnt-20dc')), twoHigh(vehicle('cnt-40dc')), twoHigh(vehicle('cnt-40hc'))]).toEqual([1130, 1130, 1280])
    expect(await count('cnt-40dc', { stack: true, height: 1130 })).toBe(48)
    // 2 × 114 cm would still stand under the roof of 238,5 cm, but not pass the door of 227,5.
    expect(await count('cnt-40dc', { stack: true, height: 1140 })).toBe(24)
    expect(await count('cnt-40dc', { stack: true, height: 1190 })).toBe(24)
    expect(await count('cnt-40hc', { stack: true, height: 1280 })).toBe(48)
    expect(await count('cnt-40hc', { stack: true, height: 1290 })).toBe(24)
    // Three low ones as well go no higher than the door: 3 × 75 = 225 cm, 3 × 76 = 228.
    expect(await count('cnt-40dc', { stack: true, height: 750 })).toBe(72)
    expect(await count('cnt-40dc', { stack: true, height: 760 })).toBe(48)
  })
  it('never stand one on another above the door, whatever the vehicle and the pallet', async () => {
    for (const id of ['cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'cnt-45hc', 'cnt-20rf', 'cnt-40hcrf', 'semi-kutu-1362', 'rigid-2ax-18t', 'van-transit-jumbo-yt-rwd']) {
      const door = vehicle(id).door![1]
      for (const height of [400, 800, 1100, 1250, 1300]) {
        const { layout } = await fits(now, id, { ...Q, stack: true, height })
        for (const g of layout) expect(g.pos[2] + g.n[2] * g.unit[2], `${id} ${height}`).toBeLessThanOrEqual(door)
      }
    }
  })
  it('stand in the questions of the page', () => {
    lang.value = 'tr'
    const asked = Object.fromEntries(sheets.tr.asked!)
    expect(asked['40’lık konteynere kaç euro palet sığar?']).toContain('1 cm boşlukla 24, boşluk bırakmadan 25')
    expect(asked['40’lık konteynere kaç 100 × 120 palet sığar?']).toContain('boyda yalnız 2,5 cm')
    expect(asked['20’lik konteynere kaç euro palet sığar?']).toContain('11 euro palet ya da 10 adet')
  })
  it('state the rule for two high with the same numbers as the calculator', () => {
    lang.value = 'tr'
    expect(twoHighRule()).toContain('20’ ve 40’ konteynerde en çok 113 cm, 40’ HC’de 128 cm')
    const asked = Object.fromEntries(sheets.tr.asked!)
    const high = asked['40’ HC konteynere paletler üst üste konursa kaç adet sığar?']
    expect(high).toContain(twoHighRule())
    expect(high).toContain('iki katta 48 adet')
  })
})

describe('a result that was sent', () => {
  const HERE = 'https://ornek.test/konteynere-kac-palet-sigar/'
  const hashOf = (q: unknown) => addressOf(q, HERE).slice(HERE.length)
  const IDS = ['cnt-20dc', 'cnt-40dc', 'cnt-40hc']
  const mine: Question = { pallet: 'ozel', own: [1140, 980], height: 1125, weight: 640, stack: true, gap: 15, vehicle: 'cnt-40hc', ids: IDS }
  const back = (q: unknown) => sentIn(hashOf(q), raw => read(raw, IDS))

  it('opens as the same calculation', async () => {
    expect(back({ ...mine, ids: undefined })).toEqual(mine)
    expect(await answer(back(mine)!, now)).toEqual(await answer(mine, now))
  })
  it('takes nothing that the fields would not', () => {
    const wrong: unknown[] = [
      null, 7, 'x', [], {}, { ...mine, pallet: 'dev' }, { ...mine, own: [1200] }, { ...mine, own: [1200, 1e9] }, { ...mine, own: ['1200', 800] },
      { ...mine, height: 99 }, { ...mine, height: 3001 }, { ...mine, weight: -1 }, { ...mine, weight: null }, { ...mine, gap: 101 },
      { ...mine, stack: 'evet' }, { ...mine, vehicle: 'semi-tente-136' }, { ...mine, vehicle: '__proto__' },
    ]
    for (const q of wrong) expect(back(q), JSON.stringify(q)).toBeNull()
    // The vehicles of the page are its own, and nothing else comes along.
    expect(back({ ...mine, ids: ['yok'], html: '<b>' })).toEqual(mine)
  })
})
