// The document: goods, stops, vehicles and papers of one shipment. Every change goes
// through `edit`, which makes it undoable and saves it.
import { computed, signal } from '@preact/signals'
import { underLaw } from '../data/legal'
import { RULES } from '../data/rules'
import type { Axles, Body, Built, FleetEntry, Group, Item, Kind, Load, Loaded, Rules, Stop, Turn, Vec3, Vehicle } from '../model'
import { count } from '../model'
import { keep, kept } from './storage'

export interface Goods extends Item {
  /** Index into the ink palette. */
  color: number
}

/** What is printed on the papers. All free text. */
export interface Papers {
  no: string
  order: string
  date: string
  sender: string
  receiver: string
  loadingPlace: string
  deliveryPlace: string
  carrier: string
  driver: string
  plate: string
  trailerPlate: string
  seal: string
  preparedBy: string
  note: string
}

/** Whose weight limits apply: Turkish roads, the European Union, or both on one trip. */
export type Legal = 'TR' | 'EU' | 'TR+EU'

/** Choices of the securing calculation. Its panel owns the names and the defaults. */
export type Securing = Record<string, number | string | boolean>

/** A vehicle loaded by hand. Goods and vehicle are named by their ids, so that other
 *  changes in the lists do not matter. */
export interface HandLoaded { vehicle: string; groups: (Omit<Group, 'item'> & { item: string })[] }

export interface Doc {
  /** Tells saved shipments apart (io/library.ts); a shipment that was never saved may have none. */
  id?: string
  name: string
  items: Goods[]
  stops: Stop[]
  fleet: FleetEntry[]
  rules: Rules
  papers: Papers
  legal: Legal
  securing: Securing
  /** The first vehicles of the plan as far as they were arranged by hand. */
  loaded: HandLoaded[]
}

export { RULES }
export const PAPERS: Papers = {
  no: '', order: '', date: '', sender: '', receiver: '', loadingPlace: '', deliveryPlace: '', carrier: '', driver: '', plate: '', trailerPlate: '', seal: '', preparedBy: '', note: '',
}

export const newId = () => Math.random().toString(36).slice(2, 9)

export function emptyDoc(fleet: FleetEntry[]): Doc {
  return { name: '', items: [], stops: [], fleet, rules: { ...RULES }, papers: { ...PAPERS }, legal: 'TR+EU', securing: {}, loaded: [] }
}

/** Least used colour, so that neighbours in the list differ. */
export function nextColor(items: Goods[], inks = 12) {
  const used = new Array(inks).fill(0)
  for (const i of items) used[i.color % inks]++
  return used.indexOf(Math.min(...used))
}

export function newGoods(items: Goods[], part: Partial<Goods> = {}): Goods {
  return {
    id: newId(), name: '', size: [0, 0, 0], weight: 0, qty: 0, turn: 'upright', topLoad: null, floorOnly: false, stop: 0, kind: 'carton',
    color: nextColor(items), ...part,
  }
}

// ------------------------------------------------------------------ reading foreign data

const number = (v: unknown, least = 0, most = 1e9, otherwise = 0) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : otherwise
  return Math.min(most, Math.max(least, n))
}
const text = (v: unknown, most = 200) => (typeof v === 'string' ? v.slice(0, most) : '')
const oneOf = <T extends string>(v: unknown, all: readonly T[], otherwise: T): T => (all.includes(v as T) ? (v as T) : otherwise)
const triple = (v: unknown): Vec3 => [0, 1, 2].map(i => Math.round(number((v as number[])?.[i], 0, 100000))) as Vec3
const list = (v: unknown) => (Array.isArray(v) ? v : [])

function reviveAxles(a: any): Axles {
  if (a?.type !== 'semi' && a?.type !== 'rigid') return { type: 'none' }
  const names = a.type === 'semi'
    ? ['kingpin', 'group', 'wheelbase', 'fifth', 'tareSteer', 'tareDrive', 'tareGroup', 'maxSteer', 'maxDrive', 'maxGroup', 'maxGross']
    : ['front', 'rear', 'tareFront', 'tareRear', 'maxFront', 'maxRear', 'maxGross']
  const o: Record<string, unknown> = { type: a.type }
  for (const n of names) {
    if (typeof a[n] !== 'number' || !Number.isFinite(a[n])) return { type: 'none' }
    o[n] = a[n]
  }
  for (const n of ['maxKingpin', 'tareKingpin']) if (typeof a[n] === 'number' && Number.isFinite(a[n])) o[n] = a[n]
  for (const n of ['groupAxles', 'driveAxles', 'frontAxles', 'rearAxles']) if (Number.isInteger(a[n]) && a[n] > 0 && a[n] < 7) o[n] = a[n]
  for (const n of ['groupSpacing', 'driveSpacing', 'frontSpacing', 'rearSpacing']) if (Number.isInteger(a[n]) && a[n] > 0 && a[n] < 10000) o[n] = a[n]
  for (const n of ['eased', 'intermodal']) if (a[n] === true) o[n] = true
  return o as Axles
}

export function reviveVehicle(v: any): Vehicle | null {
  const inner = triple(v?.inner)
  if (inner.some(n => n < 100)) return null
  const body = (v.body ?? {}) as Partial<Body>
  return {
    id: text(v.id, 60) || newId(),
    name: text(v.name, 80),
    kind: oneOf(v.kind, ['semi', 'container', 'rigid', 'van'] as const, 'semi'),
    ...(['tilt', 'box', 'reefer'].includes(v.look) ? { look: v.look } : {}),
    inner,
    door: Array.isArray(v.door) ? [Math.round(number(v.door[0], 100, 20000, inner[1])), Math.round(number(v.door[1], 100, 20000, inner[2]))] : null,
    payload: number(v.payload, 1, 1e6, 24000),
    tare: number(v.tare, 0, 1e6),
    blocked: list(v.blocked).filter(b => Array.isArray(b) && b.length === 6).slice(0, 12).map(b => b.map((n: unknown) => Math.round(number(n, 0, 100000)))),
    axles: reviveAxles(v.axles),
    body: { front: number(body.front, 0, 2, 0.4), side: number(body.side, 0, 2, 0.3), rear: number(body.rear, 0, 2, 0.25), mu: number(body.mu, 0, 1, 0.3) },
  }
}

function reviveGoods(i: any, before: Goods[], stops: number): Goods {
  const g = newGoods(before, {
    id: text(i?.id, 60) || newId(),
    name: text(i?.name, 120),
    size: triple(i?.size),
    weight: number(i?.weight, 0, 1e6),
    qty: Math.round(number(i?.qty, 0, 1e6)),
    turn: oneOf<Turn>(i?.turn, ['any', 'upright', 'fixed'], 'upright'),
    topLoad: typeof i?.topLoad === 'number' && i.topLoad >= 0 ? i.topLoad : null,
    floorOnly: i?.floorOnly === true,
    stop: Math.round(number(i?.stop, 0, Math.max(0, stops - 1))),
    kind: oneOf<Kind>(i?.kind, ['carton', 'pallet', 'crate', 'drum'], 'carton'),
    ...(Number.isInteger(i?.color) && i.color >= 0 && i.color < 64 ? { color: i.color } : {}),
  })
  const built = i?.built && reviveBuilt(i.built, g, stops)
  return built ? { ...g, built } : g
}

/** What stands on a pallet, or nothing if the parts do not fit together. */
function reviveBuilt(b: any, pallet: Goods, stops: number): Built | null {
  const goods: Goods[] = []
  for (const i of list(b?.goods).slice(0, 60)) goods.push(reviveGoods({ ...i, built: null }, goods, stops))
  const groups: Group[] = list(b?.groups).slice(0, 2000).map(g => ({ item: Number.isInteger(g?.item) ? g.item : -1, pos: triple(g?.pos), unit: triple(g?.unit), n: triple(g?.n) }))
  const empty = triple(b?.pallet?.size), deck = [0, 1].map(k => Math.round(number(b?.deck?.[k], 0, 1e5))) as [number, number]
  const on = goods.map(() => 0)
  let pieces = 0
  for (const g of groups) {
    const n = count(g)
    if (!goods[g.item] || n < 1 || (pieces += n) > 5000 || [0, 1, 2].some(k => g.unit[k] < 1 || g.pos[k] + g.unit[k] * g.n[k] > pallet.size[k] + 1)) return null
    on[g.item] += n
  }
  const sound = pieces > 0 && goods.every((g, k) => g.qty === on[k]) && [0, 1].every(k => empty[k] > 0 && deck[k] + empty[k] <= pallet.size[k] + 1) && empty[2] < pallet.size[2]
  return sound ? { pallet: { name: text(b.pallet?.name, 60), size: empty, weight: number(b.pallet?.weight, 0, 1e4) }, deck, goods, groups } : null
}

/** Turns anything that looks like a document into a sound one. Returns null when hopeless. */
export function revive(raw: unknown): Doc | null {
  const d = raw as any
  if (!d || typeof d !== 'object' || !Array.isArray(d.items)) return null
  const stops = list(d.stops).slice(0, 20).map(s => ({ name: text(s?.name, 80) }))
  const items: Goods[] = []
  for (const i of d.items.slice(0, 2000)) items.push(reviveGoods(i, items, stops.length))
  const fleet: FleetEntry[] = []
  for (const f of list(d.fleet).slice(0, 12)) {
    const vehicle = reviveVehicle(f?.vehicle)
    if (vehicle) fleet.push({ vehicle, count: typeof f.count === 'number' ? Math.round(number(f.count, 0, 1000)) : null, cost: number(f.cost, 0, 1e9) })
  }
  const r = d.rules ?? {}
  const papers = { ...PAPERS }
  for (const k of Object.keys(PAPERS) as (keyof Papers)[]) papers[k] = text(d.papers?.[k], 2000)
  const securing: Securing = {}
  if (d.securing && typeof d.securing === 'object')
    for (const [k, v] of Object.entries(d.securing).slice(0, 40)) if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length < 60)) securing[k.slice(0, 40)] = v
  return {
    ...(typeof d.id === 'string' && d.id ? { id: d.id.slice(0, 40) } : {}),
    name: text(d.name, 120),
    items, stops, fleet,
    rules: {
      gap: Math.round(number(r.gap, 0, 200)),
      keepOrder: r.keepOrder !== false,
      useAxles: r.useAxles !== false,
      support: number(r.support, 0.5, 1, RULES.support),
      level: Math.round(number(r.level, 0, 30, RULES.level)),
    },
    papers,
    legal: oneOf<Legal>(d.legal, ['TR', 'EU', 'TR+EU'], 'TR+EU'),
    securing,
    loaded: list(d.loaded).slice(0, 200).map(v => ({
      vehicle: text(v?.vehicle, 60),
      groups: list(v?.groups).slice(0, 20000).map(g => ({ item: text(g?.item, 60), pos: triple(g?.pos), unit: triple(g?.unit), n: triple(g?.n) })),
    })),
  }
}

// ------------------------------------------------------------------ editing

export const doc = signal<Doc>(emptyDoc([]))

const past = signal<Doc[]>([])
const future = signal<Doc[]>([])
export const canUndo = computed(() => past.value.length > 0)
export const canRedo = computed(() => future.value.length > 0)

let lastKey = ''
let lastTime = 0
let timer: ReturnType<typeof setTimeout> | 0 = 0

function save() {
  clearTimeout(timer)
  timer = setTimeout(store, 350)
}

function store() {
  clearTimeout(timer)
  timer = 0
  keep('doc', doc.peek())
}
// A page that is closed right after the last key must not lose it. Phones often end a page in
// the background without another word.
globalThis.addEventListener?.('pagehide', () => { if (timer) store() })
globalThis.document?.addEventListener('visibilitychange', () => { if (timer && document.hidden) store() })

/** Applies a change. Changes with the same `key` in quick succession undo as one. */
export function edit(change: (d: Doc) => Doc, key = '') {
  const before = doc.value
  const after = change(before)
  if (after === before) return
  const now = performance.now()
  if (!key || key !== lastKey || now - lastTime > 1200) past.value = [...past.value.slice(-99), before]
  lastKey = key
  lastTime = now
  future.value = []
  doc.value = after
  save()
}

/** A pallet of another size is no longer the one that the program built. Another weight only
 *  says what the scales showed. */
const REBUILT = ['size', 'kind'] as const

export const editGoods = (id: string, part: Partial<Goods>, key = '') =>
  edit(d => ({ ...d, items: d.items.map(i => {
    if (i.id !== id) return i
    const { built, ...rest } = i
    return { ...rest, ...(built && !REBUILT.some(k => k in part) ? { built } : {}), ...part }
  }) }), key && `${id}.${key}`)

export function undo() {
  const p = past.value
  if (!p.length) return
  future.value = [doc.value, ...future.value]
  doc.value = p[p.length - 1]
  past.value = p.slice(0, -1)
  lastKey = ''
  save()
}

export function redo() {
  const f = future.value
  if (!f.length) return
  past.value = [...past.value, doc.value]
  doc.value = f[0]
  future.value = f.slice(1)
  lastKey = ''
  save()
}

/** Opens another document; the old one stays reachable through undo. */
export function open(d: Doc) {
  edit(() => d)
}

/** Loads the last document, or the given one on a first visit. */
export function restore(otherwise: Doc) {
  doc.value = revive(kept('doc')) ?? otherwise
}

// ------------------------------------------------------------------ what the engine gets

/** Rows that are complete enough to plan. */
export const ready = (i: Item) => i.qty > 0 && i.size.every(n => n > 0) && i.weight >= 0

export type GoodsLoad = Omit<Load, 'items'> & { items: Goods[] }

/** The first `n` pieces of a block, each in its old place: whole rows from the front, then
 *  whole stacks of the next row, then what is left of one stack. */
function firstOf(g: Group, n: number): Group[] {
  const high = g.n[2], row = g.n[1] * high
  const rows = Math.floor(n / row), stacks = Math.floor((n % row) / high), rest = (n % row) % high
  const at = (x: number, y: number, size: Vec3): Group => ({ ...g, pos: [g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2]], n: size })
  return [
    ...(rows ? [at(0, 0, [rows, g.n[1], high])] : []),
    ...(stacks ? [at(rows, 0, [1, stacks, high])] : []),
    ...(rest ? [at(rows, stacks, [1, 1, rest])] : []),
  ]
}

/** What was arranged by hand and still agrees with goods, vehicles and rules. Blocks of
 *  goods whose size or rules have changed since go back to the planner, and so do the goods
 *  of a vehicle that is one more than there are; where only fewer pieces are ordered, the
 *  others stay where they are. */
export function handLoaded(d: Doc, items: Goods[], fleet: FleetEntry[]): Loaded[] {
  const left = items.map(i => i.qty)
  const same = (a: number[], b: number[]) => a.slice().sort((x, y) => x - y).join() === b.slice().sort((x, y) => x - y).join()
  const out = d.loaded.map(v => ({
    fleet: fleet.findIndex(f => f.vehicle.id === v.vehicle),
    groups: v.groups.flatMap(g => {
      const item = items.findIndex(i => i.id === g.item), it = items[item]
      if (!it) return []
      const own: Vec3 = [g.unit[0] - d.rules.gap, g.unit[1] - d.rules.gap, g.unit[2]]
      const lies = it.turn === 'fixed' ? own.join() === it.size.join() : it.turn === 'upright' ? own[2] === it.size[2] && same(own, it.size) : same(own, it.size)
      const n = count({ ...g, item })
      if (!lies || n < 1) return []
      const stay = Math.min(n, left[item])
      left[item] -= stay
      return stay === n ? [{ ...g, item }] : firstOf({ ...g, item }, stay)
    }),
  }))
  const free = fleet.map(f => f.count ?? Infinity)
  return out.some(v => v.fleet < 0) ? [] : out.filter(v => free[v.fleet]-- > 0)
}

/** What the load is made of. Typing the papers changes none of it, so neither the plan nor
 *  the stage starts over. */
const PARTS = (['name', 'items', 'stops', 'fleet', 'rules', 'legal', 'loaded'] as const).map(k => computed(() => doc.value[k]))

/** The shipment as the engine sees it: finished rows, vehicles with the limits of the law. */
export const load = computed<GoodsLoad>(() => {
  PARTS.forEach(p => p.value)
  const d = doc.peek()
  const last = Math.max(0, d.stops.length - 1)
  const items = d.items.filter(ready).map(i => (i.stop > last ? { ...i, stop: last } : i))
  const fleet = d.fleet.filter(f => f.count !== 0).map(f => ({ ...f, vehicle: underLaw(f.vehicle, d.legal) }))
  const loaded = d.loaded.length ? handLoaded(d, items, fleet) : []
  // An empty vehicle at the end is only wanted if something is left for it.
  while (loaded.length && !loaded[loaded.length - 1].groups.length) loaded.pop()
  return { name: d.name, stops: d.stops, fleet, rules: d.rules, items, ...(loaded.length ? { loaded } : {}) }
})
