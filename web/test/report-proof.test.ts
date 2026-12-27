// The securing calculation on paper says what the panel says, line by line, and nothing twice.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Job } from '../src/report/compose'
import type { Fonts } from '../src/report/font'
import type { Secured } from '../src/report/securing'
import type { Op, Page } from '../src/report/sheet'
import type { Securing } from '../src/ui/lashing/answer'
import samples from './lashing.json'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { compose, PARTS } = await import('../src/report/compose')
const { openFonts } = await import('../src/report/font')
const { proofWords } = await import('../src/report/proof')
const { layoutOf } = await import('../src/scene/layout')
const { calculation, symbols } = await import('../src/ui/lashing/lines')
const { lang } = await import('../src/i18n')

let fonts: Fonts
beforeAll(async () => { fonts = await openFonts(async f => new Uint8Array(readFileSync(new URL(`../src/report/fonts/${f}.ttf`, import.meta.url)))) })
const fixture = JSON.parse(readFileSync(new URL('../dev/fixture.json', import.meta.url), 'utf8'))
const LANGS = ['tr', 'en', 'de'] as const
const sample = (name: string) => structuredClone(samples.find(s => s.name === name)!.answer) as unknown as Securing

function job(answers: (Securing | null)[], o: Partial<Job> = {}): Job {
  const { name, items, stops, fleet, rules } = structuredClone(fixture.doc), { plan } = structuredClone(fixture)
  plan.vehicles = answers.map(() => plan.vehicles[0])
  return {
    load: { name, items, stops, fleet, rules }, plan, papers: Object.fromEntries('no order date sender receiver loadingPlace deliveryPlace carrier driver plate trailerPlate seal preparedBy note'.split(' ').map(k => [k, ''])) as unknown as Job['papers'],
    name, legal: 'TR+EU', lang: 'tr', parts: Object.fromEntries(PARTS.map(p => [p, p === 'proof'])) as Job['parts'], landscape: false, company: '', logo: null, shot: null, outlines: fleet.map((f: { vehicle: Parameters<typeof layoutOf>[0] }) => layoutOf(f.vehicle)),
    securing: { choices: { stf: 250 }, answers: answers as unknown as (Secured | null)[] }, version: '1.0.0', engine: '0.1.0', at: Date.UTC(2026, 11, 23, 10), ...o,
  }
}
/** The pages of the calculation, and all their words without spaces. */
function proof(answers: (Securing | null)[], o: Partial<Job> = {}) {
  const { pages } = compose(job(answers, o), fonts), before = lang.value
  lang.value = o.lang ?? 'tr'
  const { title } = proofWords()
  lang.value = before
  const own = pages.filter(p => p.ops.some(x => x.k === 'text' && x.s.startsWith(title)))
  return { pages: own, all: pages, text: own.flatMap(p => p.ops.flatMap(x => (x.k === 'text' ? [x.s] : []))).join('').replace(/\s/g, '') }
}
const flat = (s: string) => s.replace(/_(?=\p{L})/gu, '').replace(/\s/g, '')
function outside(p: Page) {
  const wide = (o: Extract<Op, { k: 'text' }>) => (fonts[o.face].shape(o.s).width * o.size) / 1000
  return p.ops.filter(o => o.k === 'text' && !o.turn && (o.x < 39 || o.x + wide(o) > p.w - 27.7 || o.y > p.h - 18 || o.y < 28))
}

describe.each(LANGS)('the calculation on paper (%s)', l => {
  it('has every line of the departure in its order, and the meaning of every letter', () => {
    for (const { name } of samples) {
      const s = sample(name), { text, pages } = proof([s], { lang: l }), before = lang.value
      lang.value = l
      const blocks = calculation(s, s.states[0]).filter(b => !b.key.startsWith('cross')), letters = symbols(blocks)
      lang.value = before
      expect(pages.length, name).toBeGreaterThan(0)
      let at = 0
      for (const b of blocks) for (const piece of [b.title, b.said, b.on ?? '', ...b.steps.flatMap(x => [x.what, x.eq ?? '', ...x.sums.flatMap(k => [k.of ?? '', k.text, k.is])]), b.clause]) {
        const i = text.indexOf(flat(piece), at)
        expect(i, `${name}, ${b.title}: ${piece}`).toBeGreaterThanOrEqual(at)
        at = i + flat(piece).length
      }
      for (const [k, means] of letters) expect(text.slice(at), name).toContain(flat(k) + flat(means))
    }
  })
  it('stays inside its page and needs no letter the fonts do not have', () => {
    for (const { name } of samples) for (const [i, p] of proof([sample(name)], { lang: l }).pages.entries()) {
      expect(outside(p), `${name}, page ${i + 1}`).toEqual([])
      for (const o of p.ops) if (o.k === 'text') expect(fonts[o.face].shape(o.s).whole, `${name}: ${o.s}`).toBe(true)
    }
  })
})

describe('the calculation on paper', () => {
  const none = (r: ReturnType<typeof proof>) => expect(r.pages).toEqual([])
  it('is there with choices for the securing only, and when it is wanted', () => {
    const s = sample('trailer'), parts = Object.fromEntries(PARTS.map(p => [p, p !== 'proof'])) as Job['parts']
    none(proof([s], { securing: null }))
    none(proof([s], { parts }))
    expect(proof([s]).pages).toHaveLength(2)
  })
  it('leaves out a vehicle without a complete answer and goes on with the next', () => {
    const broken = { ...sample('trailer'), states: [{ ...sample('trailer').states[0], counts: undefined }] } as unknown as Securing
    none(proof([null]))
    none(proof([broken]))
    expect(proof([null, broken, sample('machine')]).pages).toHaveLength(1)
  })
  it('keeps to what fixes the number after a stop, and says so once', () => {
    const s = sample('trailer')
    s.states.push({ ...s.states[1], after: 2 })
    const { text } = proof([s]), { short, after } = proofWords()
    expect(text.split(flat(short))).toHaveLength(2)
    const rest = text.slice(text.indexOf(flat(after(1, ''))))
    for (const b of calculation(s, s.states[1])) expect(rest.includes(flat(b.title) + flat(b.said)), b.title).toBe(calculation(s, s.states[1], true).some(x => x.title === b.title))
  })
  it('stays short on a round trip with many stops', () => {
    const s = sample('trailer'), long = { ...s, states: [s.states[0], ...Array.from({ length: 12 }, (_, i) => ({ ...s.states[1], after: i + 1 }))] }
    expect(proof([long]).pages.length).toBeLessThan(7)
  })
})
