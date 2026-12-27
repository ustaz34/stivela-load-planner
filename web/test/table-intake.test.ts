import { beforeAll, describe, expect, it, vi } from 'vitest'
import { assign, combine, gather, measure, understand, type Good, type Setup } from '../src/io/detect'
import type { Doc } from '../src/state/doc'
import { readText } from '../src/io/csv'

vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
type Intake = typeof import('../src/io/intake')
type Docs = typeof import('../src/state/doc')
let io: Intake, docs: Docs
beforeAll(async () => { [io, docs] = await Promise.all([import('../src/io/intake'), import('../src/state/doc')]) })

const good = (name: string, stop = '', part: Partial<Good> = {}): Good => ({ name, size: [600, 400, 300], weight: 10, qty: 5, kind: 'carton', turn: null, topLoad: null, floorOnly: false, stop, key: name + stop, ...part })
const start = (stops: string[], goods: [string, number][]): Doc => {
  const d = docs.emptyDoc([])
  for (const [name, stop] of goods) d.items.push(docs.newGoods(d.items, { name, stop, qty: 1, size: [100, 100, 100] }))
  return { ...d, stops: stops.map(name => ({ name })) }
}
const take = (d: Doc, goods: Good[], part = {}) => io.takeIn(d, { goods, replace: false, turn: 'upright', stop: 0, unnamed: n => `Kalem ${n}`, numbered: n => `${n}. durak`, ...part })
const say = (d: Doc) => `${d.stops.map(s => s.name).join(', ')} | ${d.items.map(i => `${i.name} ${i.stop}`).join(', ')}`

describe('goods join the shipment', () => {
  it('brings its stops along, in the order of the rows', () => {
    expect(say(take(start([], []), [good('a', 'Köln'), good('b', 'Hamburg'), good('c', 'KÖLN '), good('d', 'Bremen')]))).toBe('Köln, Hamburg, Bremen | a 0, b 1, c 0, d 2')
  })
  it('finds the stops that are there already', () => {
    expect(say(take(start(['Hamburg', 'Köln'], [['x', 1]]), [good('a', 'köln'), good('b', 'Bremen'), good('c')], { stop: 1 }))).toBe('Hamburg, Köln, Bremen | x 1, a 1, b 2, c 1')
  })
  it('gives goods that had no stop the first one', () => {
    expect(say(take(start([], [['x', 0]]), [good('a', 'Köln')]))).toBe('1. durak, Köln | x 0, a 1')
  })
  it('sorts stops that are only numbers', () => {
    expect(say(take(start([], []), [good('a', '3'), good('b', '1'), good('c', '10'), good('d', '3')]))).toBe('1. durak, 3. durak, 10. durak | a 1, b 0, c 2, d 1')
  })
  it('replaces the list and drops the stops nobody goes to', () => {
    const before = start(['Hamburg', 'Köln', 'Bremen'], [['x', 0], ['y', 2]])
    expect(say(take(before, [good('a', 'Bremen'), good('b', 'Berlin'), good('c', 'Hamburg')], { replace: true }))).toBe('Hamburg, Bremen, Berlin | a 1, b 2, c 0')
    // A list that says nothing about stops leaves them alone.
    expect(say(take(before, [good('a')], { replace: true, stop: 2 }))).toBe('Hamburg, Köln, Bremen | a 2')
  })
  it('leaves the stops out when there are more than the program can hold', () => {
    const goods = Array.from({ length: 21 }, (_, i) => good(`g${i}`, `Yer ${i}`)), before = start(['Köln'], [])
    expect(io.planStops(before, { goods, replace: false, numbered: String })).toMatchObject({ stops: [{ name: 'Köln' }], fresh: [], tooMany: 22 })
    expect(new Set(take(before, goods).items.map(i => i.stop))).toEqual(new Set([0]))
  })
  it('keeps what the table says and fills in the rest', () => {
    const d = take(start([], []), [good('', '', { turn: 'any', kind: 'drum', topLoad: 40, floorOnly: true }), good('b')], { turn: 'fixed' })
    expect(d.items.map(({ id, ...i }) => i)).toEqual([
      { name: 'Kalem 1', size: [600, 400, 300], weight: 10, qty: 5, turn: 'any', topLoad: 40, floorOnly: true, stop: 0, kind: 'drum', color: 0 },
      { name: 'b', size: [600, 400, 300], weight: 10, qty: 5, turn: 'fixed', topLoad: null, floorOnly: false, stop: 0, kind: 'carton', color: 1 },
    ])
    expect(d.items[0].id).not.toBe(d.items[1].id)
  })
  it('stays within what a shipment can hold, so that nothing is lost when it is opened again', () => {
    const d = take(start([], [['x', 0]]), Array.from({ length: 2500 }, (_, i) => good('n'.repeat(300) + i, 'S'.repeat(300), { size: [2e6, 400, 300], qty: 5e7, weight: 5e7 })))
    expect(d.items.length).toBe(2000)
    expect(docs.revive(JSON.parse(JSON.stringify(d)))).toEqual(d)
  })
})

describe('correcting what a column means', () => {
  const grid = readText('Ad;Adet;En;Boy;Yük;Ölçü;Brüt\nKutu;10;40;60;30;60x40x30;12\nKasa;5;40;60;40;60x40x40;14')
  const roles = (s: Setup) => s.columns.map(c => c.role + (c.unit ? `/${c.unit}${c.guessed ? '?' : ''}` : '')).join(' ')
  const s = understand(grid)
  it('starts from what was understood', () => expect(roles(s)).toBe('name qty skip skip skip size/cm? gross/kg'))
  it('moves a meaning to another column', () => {
    expect(roles(assign(s, 6, 'qty'))).toBe('name skip skip skip skip size/cm? qty')
    expect(roles(assign(s, 1, 'skip'))).toBe('name skip skip skip skip size/cm? gross/kg')
    expect(roles(assign(s, 1, 'more'))).toBe('name more skip skip skip size/cm? gross/kg')
    expect(roles(assign(s, 6, 'grossAll'))).toBe('name qty skip skip skip size/cm? grossAll/kg')
    expect(gather(grid, assign(s, 6, 'grossAll')).rows.map(r => r.good?.weight)).toEqual([1.2, 2.8])
  })
  it('takes either one column for all sides or three', () => {
    const length = assign(s, 3, 'length'), three = assign(assign(length, 2, 'width'), 4, 'height')
    expect(roles(length)).toBe('name qty skip length/cm skip skip gross/kg')
    expect(roles(three)).toBe('name qty width/cm length/cm height/cm skip gross/kg')
    for (const x of [s, three]) expect(gather(grid, x).rows.map(r => r.good?.size)).toEqual([[600, 400, 300], [600, 400, 400]])
    expect(roles(assign(three, 5, 'size'))).toBe('name qty skip skip height/cm size/cm gross/kg')
  })
  it('sets one unit for all sides whose unit was a guess', () => {
    const t = understand(readText('Ad;Adet;En;Boy;Yük;Brüt\nKutu;10;40;60;30;12\nKasa;5;40;60;40;14')), mm = measure(t, 2, 'mm')
    expect(roles(t)).toBe('name qty width/cm? length/cm? height/cm? gross/kg')
    expect(roles(mm)).toBe('name qty width/mm length/mm height/mm gross/kg')
    expect(roles(measure(mm, 2, 'm'))).toBe('name qty width/m length/mm height/mm gross/kg')
    expect(roles(measure(t, 5, 'lb'))).toBe('name qty width/cm? length/cm? height/cm? gross/lb')
  })
})

it('points at rows without a stop when others have one', () => {
  const g = readText('Ad;Adet;Ölçü;Brüt;Teslim Yeri\nA;1;60x40x30;12;Köln\nB;1;60x40x30;12;\nC;1;60x40x30;12;Bremen')
  expect(gather(g, understand(g)).rows.map(r => r.notes.map(n => n.code).join())).toEqual(['', 'noStop', ''])
})

it('merges rows without touching them', () => {
  const list = [good('a', '', { weight: 10, qty: 2, topLoad: 50 }), good('b'), good('a', '', { weight: 10.6, qty: 1, topLoad: 40 }), good('a', '', { weight: 20 })], before = structuredClone(list)
  expect(combine(list).map(g => `${g.name} ${g.qty} x ${g.weight} (${g.topLoad})`)).toEqual(['a 3 x 10.2 (40)', 'b 5 x 10 (null)', 'a 5 x 20 (null)'])
  expect(list).toEqual(before)
})
