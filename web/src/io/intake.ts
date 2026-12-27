// Turns the goods a table tells of into goods of the shipment.
import type { Stop, Turn } from '../model'
import { newGoods, type Doc, type Goods } from '../state/doc'
import { fold, type Good } from './detect'

/** As many as the program can hold (state/doc.ts, `revive`), and as many pieces of one kind as the
 *  engine plans (planner.rs). */
export const MOST = { goods: 2000, stops: 20, qty: 60_000 }

const keyOf = (stop: string) => fold(stop).replace(/\s+/g, ' ').trim()

/** The stops of a table in the order of their rows. Plain numbers are sorted and get a word. */
export function stopsOf(goods: Good[], numbered: (n: number) => string): { key: string; name: string }[] {
  const names = new Map<string, string>()
  for (const stop of new Set(goods.map(g => g.stop))) { const key = keyOf(stop); if (key && !names.has(key)) names.set(key, stop.trim().slice(0, 80)) }
  const list = [...names].map(([key, name]) => ({ key, name }))
  if (!list.length || !list.every(s => /^\d{1,4}$/.test(s.key))) return list
  return list.sort((a, b) => Number(a.key) - Number(b.key)).map(s => ({ key: s.key, name: numbered(Number(s.key)) }))
}

export interface Intake {
  goods: Good[]
  replace: boolean
  /** For cartons the table says nothing about. */
  turn: Turn
  /** Stop for goods the table names none for. */
  stop: number
  /** Names for goods without one and for stops that only have a number. */
  unnamed: (n: number) => string
  numbered: (n: number) => string
}

export interface Stops {
  /** What the shipment has afterwards. */
  stops: Stop[]
  /** Where each stop of the table is among them. */
  at: Map<string, number>
  /** Names that were not there before. */
  fresh: string[]
  /** How many there would be, when that is more than the program can hold. The table's stops
   *  are left out altogether then. */
  tooMany: number
}

export function planStops(d: Doc, o: Pick<Intake, 'goods' | 'replace' | 'numbered'>): Stops {
  const wanted = stopsOf(o.goods, o.numbered), at = new Map<string, number>(), fresh: string[] = []
  if (!wanted.length) return { stops: d.stops, at, fresh, tooMany: 0 }
  const names = new Set(wanted.map(s => keyOf(s.name)))
  const stops = o.replace ? d.stops.filter(s => names.has(keyOf(s.name))) : [...d.stops]
  // Goods that are there already went to the only, unnamed destination.
  if (!o.replace && d.items.length && !stops.length) stops.push({ name: o.numbered(1) })
  const known = new Map(stops.map((s, i) => [keyOf(s.name), i]))
  for (const s of wanted) {
    let i = known.get(keyOf(s.name))
    if (i === undefined) { i = stops.length; stops.push({ name: s.name }); known.set(keyOf(s.name), i); fresh.push(s.name) }
    at.set(s.key, i)
  }
  return stops.length > MOST.stops ? { stops: d.stops, at: new Map(), fresh: [], tooMany: stops.length } : { stops, at, fresh, tooMany: 0 }
}

export function takeIn(d: Doc, o: Intake): Doc {
  const { stops, at } = planStops(d, o), items: Goods[] = o.replace ? [] : [...d.items]
  for (const g of o.goods.slice(0, MOST.goods - items.length)) {
    items.push(newGoods(items, {
      name: (g.name || o.unnamed(items.length + 1)).slice(0, 120), size: g.size.map(n => Math.min(n, 100000)) as Good['size'], weight: Math.min(g.weight, 1e6), qty: Math.min(g.qty, 1e6),
      kind: g.kind, turn: g.turn ?? o.turn, topLoad: g.topLoad, floorOnly: g.floorOnly, stop: Math.min(at.get(keyOf(g.stop)) ?? o.stop, Math.max(0, stops.length - 1)),
    }))
  }
  return { ...d, items, stops }
}
