import { beforeEach, describe, expect, it } from 'vitest'
import { pile, pileSize } from '../src/draw/pile'
import type { Group, Vec3 } from '../src/model'
import { count } from '../src/model'
import { doc, editGoods, emptyDoc, load, newGoods, revive, undo, type Goods } from '../src/state/doc'
import { builtOf, contents, unpack, usePallets, type Palletized } from '../src/state/pallets'
import { FLEET } from './pallet-fixtures'

const EPAL = { name: 'EPAL 1', size: [1200, 800, 144] as Vec3, weight: 25, rated: 1500 }
const shirts = newGoods([], { id: 'a', name: 'Tişört', size: [600, 400, 300], weight: 10, qty: 70, topLoad: 60 })
const jeans = newGoods([shirts], { id: 'b', name: 'Kot', size: [400, 400, 300], weight: 12, qty: 9 })
const pump = newGoods([shirts, jeans], { id: 'c', name: 'Pompa', size: [2000, 900, 900], weight: 300, qty: 1, kind: 'crate' })

/** Two full pallets of shirts, a mixed one, and a shirt too many. */
const answer: Palletized = {
  builds: [
    { groups: [{ item: 0, pos: [0, 0, 144], unit: [600, 400, 300], n: [2, 2, 5] }], size: [1200, 800, 1644], deck: [0, 0], gross: 225, topLoad: 0, count: 3, stop: 0 },
    { groups: [{ item: 1, pos: [0, 0, 144], unit: [400, 400, 300], n: [3, 1, 3] }, { item: 0, pos: [0, 400, 144], unit: [600, 400, 300], n: [2, 1, 4] }, { item: 0, pos: [0, 0, 1044], unit: [600, 400, 300], n: [1, 1, 1] }], size: [1200, 800, 1344], deck: [0, 0], gross: 223, topLoad: 0, count: 1, stop: 0 },
  ],
  left: [{ item: 0, qty: 1, reason: 'noRoom' }],
  load: { items: [{ ...shirts, floorOnly: true, turn: 'upright' }, { ...shirts, floorOnly: true, turn: 'fixed' }, { ...pump }] },
  origin: [{ build: 0 }, { build: 1 }, { item: 2 }],
}
const name = (no: number, on: { name: string; n: number }[]) => `P${no}: ${on.map(g => `${g.n} ${g.name}`).join(' + ')}`

beforeEach(() => { doc.value = { ...emptyDoc(FLEET), items: [pump, shirts, jeans] } })
const put = () => { doc.value = { ...doc.value, items: [shirts, jeans, pump] }; usePallets(answer, load.peek(), [0, 1], EPAL, name) }

describe('finished pallets in the goods list', () => {
  it('take the place of the loose goods', () => {
    put()
    const rows = doc.value.items
    expect(rows.map(i => [i.name, i.qty])).toEqual([['P1: 20 Tişört', 3], ['P2: 9 Kot + 9 Tişört', 1], ['Tişört', 1], ['Pompa', 1]])
    expect(rows[0]).toMatchObject({ kind: 'pallet', size: [1200, 800, 1644], weight: 225, topLoad: 0, floorOnly: true, turn: 'upright', color: shirts.color })
    expect(rows[1].turn).toBe('fixed')
    expect(rows[1].built!.goods.map(g => [g.name, g.qty])).toEqual([['Kot', 9], ['Tişört', 9]])
    // Blocks point into the goods of the pallet, no longer into the load.
    expect(rows[1].built!.groups.map(g => g.item)).toEqual([0, 1, 1])
    undo()
    expect(doc.value.items).toEqual([shirts, jeans, pump])
  })

  it('become the loose goods again', () => {
    put()
    unpack(doc.value.items[1].id)
    unpack(doc.value.items[0].id)
    const back = Object.fromEntries(doc.value.items.map(i => [i.name, i.qty]))
    expect(back).toEqual({ Tişört: 70, Kot: 9, Pompa: 1 })
    expect(doc.value.items.every(i => !i.built)).toBe(true)
  })

  it('survive saving, but not with parts that do not fit together', () => {
    put()
    const saved = JSON.parse(JSON.stringify(doc.value))
    expect(revive(saved)).toEqual(doc.value)
    const spoil = (change: (b: any) => void) => { const d = structuredClone(saved); change(d.items[1].built); return revive(d)!.items[1].built }
    expect(spoil(() => {})).toBeTruthy()
    expect(spoil(b => { b.groups[0].item = 7 })).toBeUndefined()
    expect(spoil(b => { b.groups[0].pos[2] = 1200 })).toBeUndefined()
    expect(spoil(b => { b.goods[0].qty = 3 })).toBeUndefined()
    expect(spoil(b => { b.groups = [] })).toBeUndefined()
    expect(spoil(b => { b.pallet.size = [5000, 800, 144] })).toBeUndefined()
    // A pallet inside a pallet is nothing that anybody builds.
    expect(spoil(b => { b.goods[0].built = b })!.goods[0].built).toBeUndefined()
  })

  it('keep their contents while the weight changes, not while the size does', () => {
    put()
    const id = doc.value.items[0].id
    editGoods(id, { weight: 231, name: 'Palet A' })
    expect(doc.value.items[0].built).toBeTruthy()
    editGoods(id, { size: [1200, 800, 1700] })
    expect(doc.value.items[0].built).toBeUndefined()
  })
})

describe('contents of a pallet', () => {
  it('are counted by kind, most pieces first', () => {
    const items: Goods[] = [shirts, jeans, pump]
    expect(contents(answer.builds[0], items)).toEqual([{ item: 0, n: 20 }])
    const b = builtOf(answer.builds[1], items, EPAL)
    expect(b.groups.reduce((s, g) => s + count(g), 0)).toBe(b.goods.reduce((s, g) => s + g.qty, 0))
  })
})

describe('picture of a pallet', () => {
  const inside = (areas: ReturnType<typeof pile>, size: Vec3) => {
    const [W, H] = pileSize(size)
    return areas.every(a => a.at.every((v, i) => v >= -1e-6 && v <= (i % 2 ? H : W) + 1e-6))
  }
  it('stays inside its frame and shows three sides of every block', () => {
    for (const b of answer.builds) {
      const areas = pile(b.size, { pallet: EPAL, deck: b.deck, groups: b.groups })
      expect(inside(areas, b.size)).toBe(true)
      b.groups.forEach((_, k) => expect(areas.filter(a => a.group === k).map(a => a.side).sort()).toEqual(['left', 'right', 'top']))
    }
  })

  /** Tops in painting order, each with the room under it. */
  const tops = (size: Vec3, groups: Group[]) => pile(size, { pallet: EPAL, deck: [0, 0], groups }).filter(a => a.side === 'top' && a.group >= 0)
  it('paints what stands in front or on top later', () => {
    const groups: Group[] = [
      { item: 0, pos: [0, 0, 744], unit: [600, 400, 300], n: [2, 2, 1] },
      { item: 0, pos: [600, 400, 144], unit: [600, 400, 300], n: [1, 1, 2] },
      { item: 0, pos: [0, 400, 144], unit: [600, 400, 300], n: [1, 1, 2] },
      { item: 0, pos: [0, 0, 144], unit: [600, 400, 300], n: [2, 1, 2] },
    ]
    expect(tops([1200, 800, 1044], groups).map(a => a.group)).toEqual([3, 2, 1, 0])
  })

  it('takes blocks apart that stand around each other in a ring', () => {
    const groups: Group[] = [
      { item: 0, pos: [600, 0, 144], unit: [600, 400, 300], n: [1, 1, 2] },
      { item: 0, pos: [0, 400, 144], unit: [600, 400, 300], n: [2, 1, 1] },
      { item: 0, pos: [0, 0, 444], unit: [400, 600, 300], n: [1, 1, 1] },
    ]
    const at = tops([1200, 800, 744], groups).map(a => a.group)
    // The upper carton of the tower comes after the one that leans over the lower row.
    expect(at.length).toBe(5)
    expect(at.indexOf(2)).toBeGreaterThan(at.lastIndexOf(1))
    expect(at.lastIndexOf(0)).toBeGreaterThan(at.indexOf(2))
    expect(at.indexOf(0)).toBeLessThan(at.indexOf(1))
  })
})
