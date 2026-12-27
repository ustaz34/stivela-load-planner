import { describe, expect, it, vi } from 'vitest'
import file from '../dev/dock.json'
import { DOCK, TONGUES, type DockWords, type Tongue } from '../src/data/dock-words'
import type { Parcel } from '../src/io/link'
import type { Group, Plan } from '../src/model'
import { revive, type GoodsLoad } from '../src/state/doc'
import { begin, blockSizes, elapsed, finish, go, jobId, jobs, keepStacked, loaded, move, note, planOf, stacked, stop, store } from '../src/ui/dock/job'
import { firstTongue, talk } from '../src/ui/dock/say'
import { stepOf } from '../src/ui/dock/steps'
import { stacksOf } from '../src/ui/dock/stacks'
import { PALLET } from './pallet-fixtures'

const doc = revive(file.doc)!
const load: GoodsLoad = { name: doc.name, items: doc.items, stops: doc.stops, fleet: doc.fleet, rules: doc.rules }
const inner = load.fleet[0].vehicle.inner
const parcel: Parcel = { load, plan: file.plan as unknown as Plan, nos: [1], papers: doc.papers, legal: doc.legal, securing: {}, lang: 'tr' }
const g = (item: number, pos: number[], unit: number[], n: number[]) => ({ item, pos, unit, n }) as Group
const box = (i: number) => load.items.findIndex(x => x.name.startsWith(['Bornoz', 'Çorap'][i]))

describe('words of the dock', () => {
  const PLURAL: (keyof DockWords)[] = ['piece', 'carton', 'pallet', 'crate', 'drum', 'side', 'high', 'rows']
  it.each(TONGUES)('are complete in %s', t => {
    const w = DOCK[t], tr = DOCK.tr
    for (const k of Object.keys(tr) as (keyof DockWords)[]) {
      const s = w[k]
      expect(s, k).toBeTruthy()
      if (typeof s !== 'string' || PLURAL.includes(k)) continue
      expect((s.match(/#/g) ?? []).length, k).toBe((String(tr[k]).match(/#/g) ?? []).length)
      expect(s, k).not.toMatch(/[!|]|\p{Extended_Pictographic}/u)
    }
    expect(Object.keys(w).filter(k => !(k in tr) && k !== 'rtl')).toEqual([])
  })
  it.each(TONGUES)('have a form for every number in %s', t => {
    const w = DOCK[t], rules = new Intl.PluralRules(w.tag)
    // Turkish, Persian and Uzbek nouns do not change after a number.
    if (['tr', 'fa', 'uz'].includes(t)) expect(w.plural).toEqual(['other'])
    else expect([...rules.resolvedOptions().pluralCategories].sort()).toEqual([...w.plural].sort())
    for (const k of PLURAL) {
      const forms = String(w[k]).split('|')
      expect(forms.length, k).toBeLessThanOrEqual(w.plural.length)
      expect(forms.every(f => f.trim() === f && f), k).toBe(true)
      if (['side', 'high', 'rows'].includes(k)) expect(forms[forms.length - 1], k).toContain('#')
    }
  })
  it('write Arabic and Persian from the right, with the digits printed on cartons', () => {
    expect(TONGUES.filter(t => DOCK[t].rtl)).toEqual(['ar', 'fa'])
    for (const t of ['ar', 'fa'] as Tongue[]) expect(talk(t).num(1234567890)).toMatch(/^[\d,]+$/)
  })
  it('count correctly', () => {
    const say = (t: Tongue, ns: number[]) => ns.map(n => talk(t).count('carton', n))
    expect(say('tr', [1, 24])).toEqual(['1 koli', '24 koli'])
    expect(say('de', [1, 24])).toEqual(['1 Karton', '24 Kartons'])
    expect(say('ru', [1, 2, 5, 11, 21, 24])).toEqual(['1 коробка', '2 коробки', '5 коробок', '11 коробок', '21 коробка', '24 коробки'])
    expect(say('pl', [1, 3, 5, 12, 22])).toEqual(['1 karton', '3 kartony', '5 kartonów', '12 kartonów', '22 kartony'])
    expect(say('ro', [1, 5, 19, 20, 101])).toEqual(['1 cutie', '5 cutii', '19 cutii', '20 de cutii', '101 cutii'])
    expect(say('ar', [1, 2, 3, 11, 100])).toEqual(['1 كرتونة', '2 كرتونتان', '3 كراتين', '11 كرتونة', '100 كرتونة'])
  })
  it('begin with the language chosen before, then with that of the device', () => {
    expect(firstTongue('uk', ['de-DE'], 'tr')).toBe('uk')
    expect(firstTongue(null, ['ja-JP', 'fa-IR', 'en'], 'tr')).toBe('fa')
    expect(firstTongue('xx', ['ja'], 'de')).toBe('de')
  })
})

describe('a step', () => {
  const [bornoz, corap] = [box(0), box(1)]
  const [l, w, h] = load.items[bornoz].size
  it('knows walls, distances and what it stands on', () => {
    const groups = [g(bornoz, [0, 0, 0], [l, w, h], [2, 3, 2]), g(corap, [0, inner[1] - 1200, 0], [600, 400, 300], [2, 3, 1]), g(corap, [100, 0, 2 * h], [600, 400, 300], [1, 1, 1]), g(bornoz, [2 * l, 700, 0], [l, w, h], [1, 1, 1])]
    const s = groups.map((_, k) => stepOf(load, groups, inner, k))
    expect(s[0]).toMatchObject({ pieces: 12, front: 0, left: 0, base: 0, tight: false, under: [] })
    expect(s[1].right).toBe(0)
    expect(s[2].under.map(i => i.name)).toEqual([load.items[bornoz].name])
    expect(s[3]).toMatchObject({ front: 2 * l, tight: true, left: 700, right: inner[1] - 700 - w })
    const tr = talk('tr')
    expect(tr.place(s[0])).toEqual(['sol duvara dayalı', 'ön duvara dayalı', 'tabana'])
    expect(tr.place(s[1])[0]).toBe('sağ duvara dayalı')
    expect(tr.place(s[3])).toEqual(['sol duvardan 70 cm', `ön duvardan ${talk('tr').length(2 * l)}, öndeki yüke dayalı`, 'tabana'])
    expect(tr.stack(groups[0].n)).toBe('3 yan yana, 2 kat, 2 sıra')
    expect(tr.stack(groups[2].n)).toBe('tek parça')
    expect(talk('ar').stack([2, 1, 1])).toBe('صفان')
  })
  it('does not count the free space around cartons as goods', () => {
    const wide = { ...load, rules: { ...load.rules, gap: 20 } }
    const s = stepOf(wide, [g(bornoz, [0, 0, 0], [l + 20, w + 20, h], [1, 2, 1])], [13600, 2 * w + 20, 2700], 0)
    expect(s.size).toEqual([l, 2 * w + 20, h])
    expect(s.right).toBe(0)
    expect(s.face).toEqual([w, h])
  })
  it('tells a turned carton from one on its side or on its end', () => {
    const any = { ...load, items: load.items.map(i => ({ ...i, size: [600, 400, 300] as [number, number, number], turn: 'any' as const, kind: 'carton' as const })) }
    const s = (unit: number[]) => stepOf(any, [g(0, [0, 0, 0], unit, [1, 1, 1])], inner, 0)
    expect(s([400, 600, 300])).toMatchObject({ turned: null, face: [600, 300] })
    expect(s([600, 300, 400])).toMatchObject({ turned: 'lying', face: [300, 400] })
    expect(s([400, 300, 600])).toMatchObject({ turned: 'standing', face: [300, 600] })
  })
  it('does not name a side where every side is the same', () => {
    const cube = (turn: 'any' | 'upright', size: number[], kind = 'carton') => stepOf({ ...load, items: [{ ...load.items[0], size: size as [number, number, number], turn, kind: kind as 'carton' }] }, [g(0, [0, 0, 0], size, [1, 1, 1])], inner, 0).face
    expect(cube('upright', [400, 400, 300])).toBeNull()
    expect(cube('any', [400, 400, 300])).toEqual([400, 300])
    expect(cube('any', [400, 400, 400])).toBeNull()
    expect(cube('upright', [580, 580, 880], 'drum')).toBeNull()
  })
  it('speaks in whole sentences', () => {
    const groups = [g(bornoz, [0, 0, 0], [l, w, h], [2, 3, 2]), g(bornoz, [2 * l, 700, 0], [l, w, h], [1, 2, 1])]
    const s = stepOf(load, groups, inner, 1)
    expect(talk('de').aloud(s)).toMatch(/^2 Kartons, Bornoz\. 2 nebeneinander\..* Zentimeter von der linken Wand, 1 Meter 20 Zentimeter von der Stirnwand, .*auf den Boden\./)
    expect(talk('fa').aloud(s)).not.toMatch(/[\u2066\u2069]/)
  })
})

describe('a job', () => {
  const by = { who: 'Usta', plate: '34 ABC 123', checks: [true, true, false] as [boolean, boolean, boolean] }
  const T = 1_800_000_000_000, MIN = 60_000
  const sizes = blockSizes(parcel)
  it('counts blocks, pieces and working time', () => {
    let j = begin(parcel, 0, by, T)
    expect([j.blocks, j.pieces, j.at]).toEqual([46, 667, 0])
    j = move(j, 1, T + 3 * MIN)
    expect(loaded(j, sizes)).toBe(sizes[0])
    j = note(j, 0, { n: 3, why: 'damaged', note: '' })
    expect(loaded(j, sizes)).toBe(sizes[0] - 3)
    j = stop(j, T + 5 * MIN)
    expect(elapsed(j, T + 60 * MIN)).toBe(5 * MIN)
    j = go(j, T + 60 * MIN)
    expect(elapsed(j, T + 62 * MIN)).toBe(7 * MIN)
    j = move(j, 46, T + 70 * MIN)
    expect(j).toMatchObject({ ended: T + 70 * MIN, spent: 15 * MIN, since: null })
    expect(loaded(j, sizes)).toBe(664)
    // Back from the end: the clock runs again, the break does not count.
    j = move(j, 45, T + 80 * MIN)
    expect(j.ended).toBeNull()
    expect(elapsed(j, T + 81 * MIN)).toBe(16 * MIN)
    expect(finish(j, T + 82 * MIN)).toMatchObject({ at: 45, spent: 17 * MIN, ended: T + 82 * MIN })
    expect(move(move(j, -5, T), 999, T).at).toBe(46)
    expect(note(j, 0, { n: 0, why: null, note: '' }).short).toEqual({})
  })
  it('comes back after the page was closed, without the time in between', () => {
    const j = { ...move(begin(parcel, 0, by, T), 7, T + 9 * MIN), beat: T + 12 * MIN }
    const [back] = jobs(JSON.parse(JSON.stringify([j])))
    expect(back).toMatchObject({ at: 7, since: null, spent: 12 * MIN, who: 'Usta', checks: [true, true, false] })
    const p = planOf(back)!
    expect(p.plan.vehicles[0].groups).toHaveLength(46)
    expect(p.papers.plate).toBe(parcel.papers.plate)
    expect(planOf({ ...back, plan: back.plan.slice(3) })).toBeNull()
  })
  it('is recognised in another link of the same plan, but not in another plan', () => {
    const id = jobId(parcel, 0)
    expect(jobId({ ...parcel, papers: { ...parcel.papers, plate: 'other' }, lang: 'de' }, 0)).toBe(id)
    expect(jobId(planOf(begin(parcel, 0, by, T))!, 0)).toBe(id)
    const v = parcel.plan.vehicles[0]
    expect(jobId({ ...parcel, plan: { vehicles: [{ ...v, groups: v.groups.slice(1) }], left: [] } }, 0)).not.toBe(id)
    expect(jobId({ ...parcel, nos: [2] }, 0)).not.toBe(id)
  })
  it('survives damaged storage', () => {
    for (const bad of [null, 5, 'x', {}, [null], [{ id: 'a' }], [{ id: 'a', plan: 'b', began: 'c' }]]) expect(jobs(bad)).toEqual([])
    const odd = jobs([{ id: 'a', plan: 'b', began: 5, at: 99, blocks: 4, short: { 2: { n: -4, why: 'x', note: 7 }, 9: { n: 1 }, y: {} }, checks: 'no' }])
    expect(odd[0]).toMatchObject({ at: 4, short: { 2: { n: 0, why: null, note: '' } }, checks: [false, false, false] })
    expect(store(odd[0])).toBe(false)
  })
})

describe('pallets that are built before the loading', () => {
  const built: Parcel = {
    ...parcel, load: { ...load, items: [PALLET, { ...PALLET, id: 'p2', name: 'Palet 2' }, load.items[0]] },
    plan: { vehicles: [{ ...parcel.plan.vehicles[0], groups: [g(0, [0, 0, 0], [1200, 800, 1094], [2, 1, 1]), g(2, [0, 800, 0], [600, 400, 300], [1, 1, 1]), g(0, [0, 1600, 0], [1200, 800, 1094], [1, 1, 1])] }], left: [] },
  }
  it('are counted by kind, without goods of other sorts and other vehicles', () => {
    expect(stacksOf(built).map(s => [s.item.id, s.qty])).toEqual([['p1', 3]])
    expect(stacksOf(parcel)).toEqual([])
  })
  it('stay ticked on this device, for the last loadings', () => {
    const box = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v) }, removeItem: (k: string) => { box.delete(k) } })
    for (let i = 0; i < 12; i++) keepStacked(`job${i}`, [i, i + 1])
    keepStacked('job11', [3])
    expect([stacked('job11'), stacked('job10'), stacked('job0'), stacked('none')]).toEqual([[3], [10, 11], [], []])
    for (const k of box.keys()) box.set(k, '{"no":"list"}')
    expect(stacked('job11')).toEqual([])
    vi.unstubAllGlobals()
  })
})
