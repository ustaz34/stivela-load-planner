import { describe, expect, it } from 'vitest'
import research from '../../research/araclar.json'
import { containers, PALLETS, TYPES } from '../src/site/pages/konteyner-olculeri/data'
import { onFloor } from './site-floor'

const all = await containers()

describe('sizes of containers', () => {
  it('have outer sizes that are the named feet', () => {
    // ISO boxes are named in feet: 8 ft wide, 8 ft 6 in or, as high cube, 9 ft 6 in high.
    const feet = (ft: number) => Math.round(ft * 304.8)
    for (const { id, short, outer } of TYPES) {
      const long = Number(/^\d+/.exec(short)![0])
      // A 20 ft box is an inch and a half short, so that two fit the place of a 40 ft one.
      expect(outer[0], id).toBe(long === 20 ? feet(19.875) : feet(long))
      expect(outer[2], id).toBe(Math.ceil((/HC|PW/.test(short) ? 9.5 : 8.5) * 304.8))
      expect(outer[1], id).toBe(id === 'cnt-45hcpw' ? 2500 : Math.floor(feet(8)))
    }
  })
  it('have room inside their outer sizes', () => {
    for (const c of all) c.inner.forEach((v, i) => expect(v, `${c.id} ${i}`).toBeLessThan(c.outer[i]))
  })
  it('carry on the road what the research worked out by itself: 40 t less tractor, chassis and box', () => {
    for (const c of all) {
      const found = research.vehicles.find(v => v.id === c.id)!
      expect(c.road, c.id).toBe((found.payload_kg_road_40t as { with_daf_xf: number }).with_daf_xf)
      expect([c.tare, c.payload], c.id).toEqual([found.tare_kg, found.payload_kg])
    }
  })
})

describe('pallets on the floor', () => {
  it('are at least as many as in straight lanes, and no more than the floor holds', () => {
    for (const c of all) for (const [kind, pallet] of Object.entries(PALLETS)) onFloor(c[kind as 'euro'], c.inner, pallet, `${c.id} ${kind}`)
  })
  it('are the numbers the trade knows', () => {
    const euro = Object.fromEntries(all.map(c => [c.id, c.euro]))
    expect(euro).toMatchObject({ 'cnt-20dc': 11, 'cnt-40dc': 25, 'cnt-40hc': 25, 'cnt-45hcpw': 33 })
    const published = research.vehicles.find(v => v.id === 'cnt-45hcpw')!.pallet_places!
    expect(all.find(c => c.id === 'cnt-45hcpw')).toMatchObject({ euro: published.eur_1200x800, industrial: published.ind_1200x1000 })
  })
})

describe('cartons', () => {
  it('are at least as many as when all face one way, and never more than the room', () => {
    for (const c of all) {
      const [L, W, H] = c.inner, rows = (a: number, b: number) => Math.floor(L / a) * Math.floor(W / b) * Math.floor(H / 400)
      expect(c.cartons, c.id).toBeGreaterThanOrEqual(Math.max(rows(600, 400), rows(400, 600)))
      expect(c.cartons * 0.096, c.id).toBeLessThanOrEqual(c.volume)
    }
  })
})
