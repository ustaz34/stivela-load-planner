import { describe, expect, it } from 'vitest'
import { RULES } from '../src/data/rules'
import { count as pieces, type Vec3 } from '../src/model'
import { vehicle } from '../src/site/calc/fleet'
import { now } from '../src/site/calc/now'
import { address } from '../src/site/calc/open'
import { answer, filled, FIRST, fits, typed, VEHICLES, type Question } from '../src/site/pages/koli-konteyner/count'
import { landed } from './site-kit'

const ask = (part: Partial<Question>) => answer({ ...FIRST, ...part }, now)

describe('cartons in a container', () => {
  it('are at least as many as when all face one way, and never more than the room', async () => {
    for (const size of [[600, 400, 400], [400, 300, 300], [385, 285, 210], [1200, 800, 1000]] as Vec3[]) {
      const { all } = await ask({ size, weight: 1 })
      for (const { id, count } of all) {
        const [L, W, H] = vehicle(id).inner, [l, w, h] = size
        const rows = (a: number, b: number) => Math.floor(L / a) * Math.floor(W / b) * Math.floor(H / h)
        // Wheel arches of a van take room.
        if (!vehicle(id).blocked.length) expect(count, `${size} ${id}`).toBeGreaterThanOrEqual(Math.max(rows(l, w), rows(w, l)))
        expect(filled(id, size, count), `${size} ${id}`).toBeLessThanOrEqual(1)
      }
    }
  })
  it('are counted in a short container too, where a light load leaves the driven axle light', async () => {
    const { here } = await ask({ vehicle: 'cnt-20dc' })
    expect(here).toMatchObject({ count: 265, limitedByWeight: false })
  })
  it('stop at the weight the road allows', async () => {
    for (const id of VEHICLES) {
      const { here, better } = await ask({ vehicle: id, weight: 100 })
      expect(here.limitedByWeight, id).toBe(true)
      expect(here.count * 100, id).toBeLessThanOrEqual(vehicle(id).payload)
      expect(better, id).toEqual([])
    }
  })
  it('lie as the drawing shows them', async () => {
    for (const id of VEHICLES) {
      const { here } = await ask({ vehicle: id }), [L, W, H] = vehicle(id).inner
      expect(here.layout.reduce((n, g) => n + pieces(g), 0)).toBe(here.count)
      for (const g of here.layout) for (const [k, end] of [L, W, H].entries()) expect(g.pos[k] + g.n[k] * g.unit[k], id).toBeLessThanOrEqual(end)
    }
  })
  it('that are too large or too heavy are told so', async () => {
    expect((await ask({ size: [1200, 1000, 2300] })).here.count).toBe(0)
    expect((await ask({ size: [13_000, 400, 400] })).here.count).toBe(0)
    expect((await ask({ weight: 30_000 })).here.count).toBe(0)
  })
})

describe('sizes that fit better', () => {
  it('hold what they promise', async () => {
    for (const size of [[600, 400, 400], [500, 350, 300], [800, 600, 500]] as Vec3[]) {
      const { here, better } = await ask({ size })
      for (const b of better) {
        expect((await fits(now, FIRST.vehicle, { ...FIRST, size: b.size })).count).toBe(b.count)
        expect(b.count).toBeGreaterThan(here.count)
        expect(Math.max(...b.by.map(Math.abs))).toBeLessThanOrEqual(30)
        expect(b.volume).toBeGreaterThanOrEqual(-0.0200001)
      }
    }
  })
})

describe('the plan handed to the program', () => {
  it('is the one on the page, without a fault, in every vehicle', async () => {
    for (const id of VEHICLES) for (const weight of [4, 40]) {
      const { here } = await ask({ vehicle: id, weight, turn: 'any' })
      const there = await landed(address({ name: 'x', vehicle: id, groups: here.layout, goods: [{ name: 'Koli', size: FIRST.size, weight, turn: 'any' }] }))
      expect(there, `${id} ${weight} kg`).toMatchObject({ pieces: here.count, errors: [] })
      expect(there.goods[0]).toMatchObject({ size: FIRST.size, weight, qty: here.count, turn: 'any' })
      expect(there.vehicle.payload).toBe(vehicle(id).payload)
    }
  })
  it('keeps to the rules a new shipment has', () => {
    expect(RULES).toMatchObject({ gap: 0, useAxles: true })
  })
})

describe('a question written into the address', () => {
  it('is read in cm and kg', () => {
    expect(typed('?k=eposta&koli=160x200x25&kg=30&arac=cnt-40hc')).toEqual({ size: [1600, 2000, 250], weight: 30, turn: 'upright', vehicle: 'cnt-40hc' })
    expect(typed('?koli=58.5x41x39.5&yan')).toEqual({ ...FIRST, size: [585, 410, 395], turn: 'any' })
  })
  it('is left alone where the fields would not take it', () => {
    for (const bad of ['', '?k=eposta', '?koli=', '?koli=60x40', '?koli=60x40xa', '?koli=60x40x40x40', '?koli=0x40x40', '?koli=60x40x999', '?koli=60x40x40&kg=-1', '?koli=60x40x40&kg=x', '?koli=60x40x40&arac=uydurma']) expect(typed(bad), bad).toBeNull()
  })
})
