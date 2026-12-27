// The sample report on the site: the shipment beside tools/sample.mjs, planned and printed by
// the program. It is made with every build; this says what it has to show whatever the engine
// does with the shipment tomorrow.
import { describe, expect, it, vi } from 'vitest'
import { count, type VehiclePlan } from '../src/model'
import shipment from '../tools/sample-load.json'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { sampleJob, samples } = await import('../src/site/sample')
const { compose } = await import('../src/report/compose')
const { openFonts } = await import('../src/report/font')
const { SAMPLE_FILE } = await import('../src/site/sample-file')
const { now } = await import('../src/site/calc/now')
// @ts-expect-error: the types here are those of a browser, not of Node.
const { readFileSync } = await import('node:fs')

const job = sampleJob('tr')
const mine = job.plan.vehicles[0]
const pieces = shipment.items.reduce((n, i) => n + i.qty, 0)

describe('the shipment of the sample report', () => {
  it('is cartons and pallets for three stops in one TIR', () => {
    expect(shipment.stops).toHaveLength(3)
    expect(new Set(shipment.items.map(i => i.kind))).toEqual(new Set(['carton', 'pallet']))
    expect(new Set(shipment.items.map(i => i.stop))).toEqual(new Set([0, 1, 2]))
    expect(job.load.fleet[0].vehicle).toMatchObject({ kind: 'semi', name: 'Tenteli TIR 13,6 m' })
    expect(job.plan.vehicles).toHaveLength(1)
    expect(job.plan.left).toEqual([])
    expect(mine.groups.reduce((n, g) => n + count(g), 0)).toBe(pieces)
  })

  it('puts no pallet on top of other goods, as no loader would', () => {
    const pallets = mine.groups.filter(g => shipment.items[g.item].kind === 'pallet')
    expect(pallets.length).toBeGreaterThan(0)
    for (const g of pallets) expect(g.pos[2], shipment.items[g.item].name.tr).toBe(0)
  })

  it('stands on the axles within every limit, at the start and after each stop', async () => {
    const { stats } = now<VehiclePlan>('arrange', job.load, mine) as VehiclePlan
    expect(stats.issues).toEqual([])
    const all = [stats, ...job.trip![0]!.stats]
    expect(all).toHaveLength(3)
    for (const s of all) {
      expect(s.axles.length).toBeGreaterThan(0)
      for (const a of s.axles) expect(a.load, a.group).toBeLessThanOrEqual(a.max)
    }
    // The weight by hand, from the list itself.
    expect(stats.weight).toBeCloseTo(shipment.items.reduce((s, i) => s + i.qty * i.weight, 0), 6)
  })

  it('is held by straps in every state of the trip, and needs some', () => {
    const { states } = job.securing!.answers[0]!
    expect(states).toHaveLength(3)
    expect(states[0].count).toBeGreaterThan(0)
    for (const s of states) {
      expect(s.bearable, `after stop ${s.after}`).toBe(true)
      expect(s.count).toBeLessThanOrEqual(job.securing!.answers[0]!.pairs)
    }
  })

  it('names no firm', async () => {
    const fonts = await openFonts(async f => new Uint8Array(readFileSync(`src/report/fonts/${f}.ttf`)))
    const said = compose(job, fonts).pages.flatMap(p => p.ops.flatMap(o => (o.k === 'text' ? [o.s] : []))).join(' ')
    expect(said).toContain('Firmanızın adı')
    expect(said).not.toMatch(/A\.Ş|Ltd|undefined|\bNaN\b/)
    expect(said).not.toContain('Kayış tek başına yetmez')
  })

  it('comes as a file below 1 MB in each language', async () => {
    const all = await samples()
    expect(all.map(([name]) => name)).toEqual(Object.values(SAMPLE_FILE))
    for (const [name, pdf] of all) {
      expect(new TextDecoder().decode(pdf.slice(0, 8)), name).toBe('%PDF-1.7')
      expect(pdf.length, name).toBeLessThan(1_000_000)
      expect(pdf.length, name).toBeGreaterThan(30_000)
    }
  })
})
