import { describe, expect, it } from 'vitest'
import law from '../../research/mevzuat.json'
import research from '../../research/araclar.json'
import { LAW, road, SOURCES } from '../src/site/pages/tir-dorse-olculeri/data'
import { onFloor } from './site-floor'

const all = await road()
const found = (id: string) => research.vehicles.find(v => v.id === id)!

describe('trailers', () => {
  it('have the openings the research read in the data sheets', () => {
    for (const t of all.trailers) {
      expect(t.rear, t.id).toEqual([found(t.id).door_mm!.w, found(t.id).door_mm!.h])
      expect(t.side ?? undefined, t.id).toBe((found(t.id) as { side_opening_h_mm?: number }).side_opening_h_mm)
    }
  })
  it('carry what the research took as the cautious load on the road', () => {
    const tente = found('semi-tente-136').payload_kg_road_40t as { cautious_default: number }
    expect(all.trailers[0].load).toBe(tente.cautious_default)
  })
  it('take the pallets their makers name', () => {
    for (const t of all.trailers) {
      expect(t.euro, t.id).toBe((found(t.id).pallet_places as { eur_1200x800: number }).eur_1200x800)
      onFloor(t.euro, t.inner, [1200, 800], t.id)
      onFloor(t.industrial, t.inner, [1200, 1000], t.id)
    }
  })
})

describe('the documents linked under the trailer table', () => {
  /** Every sentence the research quotes from an address, without spaces, dots and commas. */
  const said = new Map<string, string>()
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk)
    else if (o && typeof o === 'object') {
      const s = o as { url?: string; quote?: string }
      // The dealer who holds the Thermo King guide has moved to the double s.
      if (s.url && s.quote) { const at = s.url.replace('www.swisclima.ch', 'swissclima.ch'); said.set(at, `${said.get(at) ?? ''} ${s.quote.replace(/[ .,]/g, '')}`) }
      Object.values(o).forEach(walk)
    }
  }
  walk(research)
  const links = (what: string) => SOURCES.find(s => s[0] === what)![1].map(l => l[1])
  const stands = (what: string, figure: string) => links(what).some(at => said.get(at)?.includes(figure))

  it('each hold something the research read there', () => {
    expect(SOURCES.map(s => s[0])).toEqual(all.trailers.map(t => t.short))
    for (const [what, list] of SOURCES) for (const [, at] of list) expect(said.has(at), `${what}: ${at}`).toBe(true)
  })
  it('hold every size and empty weight of their trailer', () => {
    for (const t of all.trailers) {
      const [l, w, h] = t.inner
      // A reefer's weight is the trailer without its unit, and the unit.
      const weights = t.id === 'semi-frigo-1331' ? [7630, t.tare - 7630] : [t.tare]
      for (const figure of [l, w, t.side ?? h, h, ...t.rear, ...weights]) {
        // One maker rounds the curtainsider's and the mega's weight to tonnes.
        expect(stands(t.short, String(figure)) || stands(t.short, `${String(figure / 1000).replace('.', '')}t`), `${t.short} ${figure}`).toBe(true)
      }
    }
  })
})

describe('trucks and vans', () => {
  it('stand with as many axles as they have, and their pallets fit the floor', () => {
    for (const t of all.trucks) expect(t.id).toContain(`-${t.axles}ax-`)
    for (const v of [...all.trucks, ...all.vans]) expect(v.euro * 0.96, v.id).toBeLessThanOrEqual((v.inner[0] * v.inner[1]) / 1e6)
  })
  it('mark as examples the bodies that come from no paper', () => {
    for (const t of all.trucks) expect(t.example, t.id).toBe(found(t.id).confidence === 'low')
  })
})

describe('the sizes the road allows', () => {
  it('are those of the rows of research/mevzuat.json', () => {
    const rows = new Map<string, number>()
    const walk = (o: unknown) => {
      if (Array.isArray(o)) o.forEach(walk)
      else if (o && typeof o === 'object') {
        const r = o as { id?: string; max_m?: number }
        if (r.id && r.max_m) rows.set(r.id, r.max_m * 1000)
        Object.values(o).forEach(walk)
      }
    }
    walk(law.TR)
    const ids = { width: 'TR-D-W1', reefer: 'TR-D-W2', height: 'TR-D-H1', truck: 'TR-D-L1', trailer: 'TR-D-L2', semi: 'TR-D-L3', drawbar: 'TR-D-L4' }
    for (const [name, id] of Object.entries(ids)) expect(LAW[name as keyof typeof LAW], name).toBe(rows.get(id))
  })
})
