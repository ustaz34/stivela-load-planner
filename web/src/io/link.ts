// A plan inside an address: https://…/#y=1… What follows the # is never sent to a server,
// so the link itself carries goods, plan and papers to the phone on the dock.
//
//   1            version of everything below
//   base64url    two check bytes, then deflated bytes
//   z            end mark; some programs drop a "-" or "_" at the end of an address
//
// The deflated bytes are a small binary JSON that spells out no field name it knows and no
// larger number a second time. The place of a block is written as "like an earlier one" or
// "behind an earlier one", which makes about five bytes for a whole block.
import { deflateSync, Inflate } from 'fflate'
import type { Lang } from '../i18n'
import { count, extent, type Group, type Leftover, type Plan, type Vec3, type Vehicle, type VehiclePlan } from '../model'
import { revive, type Doc, type Goods, type GoodsLoad } from '../state/doc'
import { SHAPES, TEXT as COMMON_TEXT, VEHICLES, WORDS } from './link-common'

export interface Parcel {
  load: GoodsLoad
  plan: Plan
  /** Number of every vehicle in the plan of the office, counted from 1. */
  nos: number[]
  papers: Doc['papers']
  legal: Doc['legal']
  securing: Doc['securing']
  /** Language of the office. */
  lang: Lang
}

/** broken: cut while copying, or never a link of ours. newer: made by a later version. */
export class LinkError extends Error {
  constructor(readonly fault: 'broken' | 'newer') { super(fault) }
}
const broken = () => new LinkError('broken')

export const MARK = '#y='
/** The same plan, but it opens in the program at once and not on the loading dock. */
export const OPEN = '#p='
const VERSION = '1', END = 'z'
// Bounds for links from outside. A large real plan stays far below them.
const MOST_TEXT = 200_000, MOST_BYTES = 600_000, MOST_VEHICLES = 999, MOST_PIECES = 200_000
/** In all vehicles together. */
export const MOST_BLOCKS = 20_000

// ------------------------------------------------------------------ values as bytes

// 0…159 is the number itself, 160…207 one of the first 48 larger numbers of the tables,
// 208…215 a whole number times ten to the power of -3 to +4. The rest are marks.
const SMALL = 160, KNOWN = 48, TENS = 211
const MINUS = 216, FLOAT = 217, NULL = 218, NO = 219, YES = 220, TEXT = 221, WORD = 222, LIST = 223, OBJECT = 224, TABLE = 225, NONE = 226, EMPTY = 227, MORE = 228, SPLIT = 229

type Row = Record<string, unknown>
const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const tens = (m: number, e: number) => (e < 0 ? m / 10 ** -e : m * 10 ** e)

class Writer {
  bytes: number[] = []
  private numbers: number[] = []
  private texts = [...WORDS]

  private size(n: number) {
    for (; n > 127; n = Math.floor(n / 128)) this.bytes.push((n & 127) | 128)
    this.bytes.push(n)
  }

  private number(v: number, table: boolean) {
    if (Number.isInteger(v) && v >= 0 && v < SMALL) { this.bytes.push(v); return }
    if (table) {
      const at = this.numbers.indexOf(v)
      if (at >= 0) { this.bytes.push(SMALL + at); return }
      if (this.numbers.length < KNOWN) this.numbers.push(v)
    }
    if (v < 0) { this.bytes.push(MINUS); v = -v }
    for (let e = 4; e >= -3; e--) {
      const m = Math.round(tens(v, -e))
      if (m < 2 ** 45 && tens(m, e) === v) { this.bytes.push(TENS + e); this.size(m); return }
    }
    this.bytes.push(FLOAT, ...new Uint8Array(new Float64Array([v]).buffer))
  }

  private text(s: string) {
    const at = this.texts.indexOf(s)
    if (at >= 0) { this.bytes.push(WORD); this.size(at); return }
    if (s.length > 2) this.texts.push(s)
    const b = new TextEncoder().encode(s)
    this.bytes.push(TEXT)
    this.size(b.length)
    for (const x of b) this.bytes.push(x)
  }

  value(v: unknown, table = false) {
    if (typeof v === 'number') this.number(v, table)
    else if (v === '') this.bytes.push(EMPTY)
    else if (typeof v === 'string') this.text(v)
    else if (Array.isArray(v)) {
      if (v.length > 1 && v.every(isRow)) this.table(v)
      else { this.bytes.push(LIST); this.size(v.length); for (const x of v) this.value(x) }
    } else if (isRow(v)) for (const k of this.shape([v], OBJECT)) this.value(v[k])
    else this.bytes.push(v === undefined ? NONE : v === null ? NULL : v ? YES : NO)
    return this
  }

  /** Objects of one kind, field by field: equal neighbours cost next to nothing. */
  private table(rows: Row[]) {
    const keys = this.shape(rows, TABLE)
    this.size(rows.length)
    for (const k of keys) {
      const cells = rows.map(r => r[k])
      const n = Array.isArray(cells[0]) ? cells[0].length : 0
      if (n && n < 9 && cells.every(c => Array.isArray(c) && c.length === n)) {
        this.bytes.push(SPLIT, n)
        for (let i = 0; i < n; i++) for (const c of cells) this.value((c as unknown[])[i], true)
      } else for (const c of cells) this.value(c, true)
    }
  }

  /** Names the known set of fields that fits best and spells out any others. */
  private shape(rows: Row[], mark: number): string[] {
    const keys = [...new Set(rows.flatMap(r => Object.keys(r).filter(k => r[k] !== undefined)))]
    const cost = (s: string[]) => s.length + keys.filter(k => !s.includes(k)).length * 5
    const best = SHAPES.reduce((a, s) => (cost(s) < cost(a) ? s : a))
    const more = keys.filter(k => !best.includes(k))
    if (more.length) this.bytes.push(MORE)
    this.bytes.push(mark, SHAPES.indexOf(best))
    if (more.length) { this.size(more.length); for (const k of more) this.value(k) }
    return [...best, ...more]
  }
}

/** Reads what a Writer wrote. Every step takes at least one byte, so bad input ends soon. */
class Reader {
  private at = 0
  private numbers: number[] = []
  private texts = [...WORDS]
  constructor(private bytes: Uint8Array) {}

  get done() { return this.at === this.bytes.length }

  private byte() {
    if (this.at >= this.bytes.length) throw broken()
    return this.bytes[this.at++]
  }

  private size() {
    let n = 0
    for (let k = 1; k < 2 ** 50; k *= 128) {
      const b = this.byte()
      n += (b & 127) * k
      if (b < 128) return n
    }
    throw broken()
  }

  /** A number of things that are still to come, one byte each at least. */
  private many() {
    const n = this.size()
    if (n > this.bytes.length - this.at) throw broken()
    return n
  }

  private number(c: number): number {
    if (c < SMALL) return c
    if (c < MINUS) return tens(this.size(), c - TENS)
    if (c === MINUS) return -this.number(this.byte())
    if (c !== FLOAT) throw broken()
    const v = new Float64Array(Uint8Array.from({ length: 8 }, () => this.byte()).buffer)[0]
    if (!Number.isFinite(v)) throw broken()
    return v
  }

  value(table = false, depth = 0): unknown {
    if (depth > 8) throw broken()
    const c = this.byte()
    if (c < SMALL) return c
    if (c < SMALL + KNOWN) {
      if (c - SMALL >= this.numbers.length) throw broken()
      return this.numbers[c - SMALL]
    }
    if (c <= FLOAT) {
      const v = this.number(c)
      if (table && this.numbers.length < KNOWN) this.numbers.push(v)
      return v
    }
    switch (c) {
      case NONE: return undefined
      case NULL: return null
      case NO: return false
      case YES: return true
      case EMPTY: return ''
      case WORD: {
        const i = this.size()
        if (i >= this.texts.length) throw broken()
        return this.texts[i]
      }
      case TEXT: {
        const n = this.many()
        const s = new TextDecoder().decode(this.bytes.subarray(this.at, (this.at += n)))
        if (s.length > 2) this.texts.push(s)
        return s
      }
      case LIST: return Array.from({ length: this.many() }, () => this.value(false, depth + 1))
      case MORE: case OBJECT: case TABLE: return this.objects(c, depth)
    }
    throw broken()
  }

  private objects(c: number, depth: number): Row | Row[] {
    const more = c === MORE
    if (more) c = this.byte()
    const best = SHAPES[this.byte()]
    if (!best || (c !== OBJECT && c !== TABLE)) throw broken()
    const keys = more ? [...best, ...Array.from({ length: this.many() }, () => String(this.value(false, depth + 1)))] : best
    const n = c === TABLE ? this.many() : 1
    if (c === TABLE && !keys.length) throw broken()
    // Without a prototype, a field may have any name.
    const rows: Row[] = Array.from({ length: n }, () => Object.create(null))
    for (const k of keys) {
      let cells: unknown[]
      if (c === TABLE && this.bytes[this.at] === SPLIT) {
        this.at++
        const parts = Array.from({ length: this.many() }, () => rows.map(() => this.value(true, depth + 1)))
        if (!parts.length) throw broken()
        cells = rows.map((_, i) => parts.map(p => p[i]))
      } else cells = rows.map(() => this.value(c === TABLE, depth + 1))
      rows.forEach((r, i) => { if (cells[i] !== undefined) r[k] = cells[i] })
    }
    return c === TABLE ? rows : rows[0]
  }
}

// ------------------------------------------------------------------ blocks as small numbers

/** Which side of a piece (0 length, 1 width, 2 height) lies along the vehicle, across and up. */
export const TURNS: Vec3[] = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]]
const FREE = TURNS.length

const turned = (size: Vec3, turn: number, gap: number): Vec3 => [size[TURNS[turn][0]] + gap, size[TURNS[turn][1]] + gap, size[TURNS[turn][2]]]

/** Edges of the blocks so far along one axis, the latest first. */
class Edges {
  list: number[] = []
  add(from: number, to: number) {
    for (const v of [to, from]) {
      const at = this.list.indexOf(v)
      if (at >= 0) this.list.splice(at, 1)
      this.list.unshift(v)
    }
    // Part of the format. It keeps the work small for loads of thousands of blocks.
    if (this.list.length > 600) this.list.length = 600
  }
}

function writeBlocks(groups: Group[], items: Goods[], inner: Vec3, gap: number): number[] {
  const columns: number[][] = Array.from({ length: 8 }, () => [])
  const rest: number[] = []
  const edges = [new Edges(), new Edges(), new Edges()]
  for (const g of groups) {
    const e = extent(g)
    const turn = TURNS.findIndex((_, t) => turned(items[g.item].size, t, gap).every((v, a) => v === g.unit[a]))
    const row = [g.item, turn < 0 ? FREE : turn, ...g.n]
    if (turn < 0) rest.push(...g.unit)
    g.pos.forEach((v, a) => {
      // 0 at the near wall, 1 against the far wall, then the edges; past the list: not found.
      const at = edges[a].list.indexOf(v)
      row.push(v === 0 ? 0 : v === inner[a] - e[a] ? 1 : 2 + (at < 0 ? edges[a].list.length : at))
      if (row[5 + a] === 2 + edges[a].list.length) rest.push(v)
      edges[a].add(v, v + e[a])
    })
    row.forEach((v, i) => columns[i].push(v))
  }
  return [groups.length, ...columns.flat(), ...rest]
}

function readBlocks(from: unknown, items: Goods[], inner: Vec3, gap: number, most: number): Group[] {
  if (!Array.isArray(from) || !from.every(v => Number.isInteger(v))) throw broken()
  const n = from[0] as number
  if (!(n >= 0 && n <= most) || from.length < 1 + 8 * n) throw broken()
  let rest = 1 + 8 * n
  const more = () => { if (rest >= from.length) throw broken(); return from[rest++] as number }
  const edges = [new Edges(), new Edges(), new Edges()]
  let pieces = 0
  return Array.from({ length: n }, (_, k) => {
    const [item, turn, ...row] = Array.from({ length: 8 }, (_, c) => from[1 + c * n + k] as number)
    if (!items[item] || turn < 0 || turn > FREE) throw broken()
    const unit: Vec3 = turn === FREE ? [more(), more(), more()] : turned(items[item].size, turn, gap)
    const g: Group = { item, pos: [0, 0, 0], unit, n: [row[0], row[1], row[2]] }
    if (unit.some(v => v < 1) || g.n.some(v => v < 1)) throw broken()
    const e = extent(g)
    for (const a of [0, 1, 2] as const) {
      const s = row[3 + a], list = edges[a].list
      if (s < 0 || s > 2 + list.length) throw broken()
      g.pos[a] = s === 0 ? 0 : s === 1 ? inner[a] - e[a] : s === 2 + list.length ? more() : list[s - 2]
      edges[a].add(g.pos[a], g.pos[a] + e[a])
      // A plan moved by hand may stick out a little. Nothing real is a metre off.
      if (g.pos[a] < -1000 || g.pos[a] + e[a] > inner[a] + 1000) throw broken()
    }
    pieces += count(g)
    if (pieces > MOST_PIECES) throw broken()
    return g
  })
}

// ------------------------------------------------------------------ parcels

/** Figures of a vehicle that need no engine: no axle loads and no findings. */
export function figures(load: GoodsLoad, type: Vehicle, groups: Group[]): VehiclePlan['stats'] {
  const hold = (type.inner[0] * type.inner[1] * type.inner[2]) / 1e9
  let pieces = 0, volume = 0, weight = 0, length = 0
  const m = [0, 0, 0]
  for (const g of groups) {
    const it = load.items[g.item], n = count(g), e = extent(g), kg = n * it.weight
    pieces += n
    volume += (n * it.size[0] * it.size[1] * it.size[2]) / 1e9
    weight += kg
    length = Math.max(length, g.pos[0] + e[0] - load.rules.gap)
    for (const a of [0, 1, 2]) m[a] += kg * (g.pos[a] + e[a] / 2 - (a < 2 ? load.rules.gap / 2 : 0))
  }
  const cog = (weight > 0 ? m.map(v => v / weight) : [type.inner[0] / 2, type.inner[1] / 2, 0]) as Vec3
  return { pieces, volume, fill: volume / hold, weight, weightFill: weight / type.payload, length, cog, axles: [], issues: [] }
}

/** The part of a parcel that concerns one vehicle: its goods in the numbers it carries. */
export function onlyVehicle(p: Parcel, index: number): Parcel {
  const v = p.plan.vehicles[index]
  const loaded = p.load.items.map((_, i) => v.groups.reduce((s, g) => s + (g.item === i ? count(g) : 0), 0))
  const used = loaded.flatMap((n, i) => (n ? [i] : []))
  return {
    ...p,
    load: { ...p.load, items: used.map(i => ({ ...p.load.items[i], qty: loaded[i] })), fleet: [p.load.fleet[v.fleet]] },
    plan: { vehicles: [{ ...v, fleet: 0, groups: v.groups.map(g => ({ ...g, item: used.indexOf(g.item) })) }], left: [] },
    nos: [p.nos[index]],
  }
}

/** Whether a plan is small enough to be read again at the other end. */
export const fits = (p: Parcel) =>
  p.plan.vehicles.length <= MOST_VEHICLES && p.plan.vehicles.reduce((n, v) => n + v.groups.length, 0) <= MOST_BLOCKS && p.plan.vehicles.every(v => v.stats.pieces <= MOST_PIECES)

export function pack(p: Parcel): string {
  const { load, plan } = p
  // The cost of a trip is nobody's business on the dock, so it stays out.
  const used = load.fleet.filter((_, i) => plan.vehicles.some(v => v.fleet === i))
  const bytes = Uint8Array.from(new Writer().value({
    fleet: used.map(f => ({ vehicle: f.vehicle, count: f.count })),
    name: load.name,
    items: load.items.map(({ id: _, ...i }) => i),
    stops: load.stops,
    trips: plan.vehicles.map((v, i) => ({ fleet: used.indexOf(load.fleet[v.fleet]), no: p.nos[i], blocks: writeBlocks(v.groups, load.items, load.fleet[v.fleet].vehicle.inner, load.rules.gap) })),
    left: plan.left,
    rules: load.rules,
    papers: p.papers,
    legal: p.legal,
    lang: p.lang,
    ...(Object.keys(p.securing).length ? { securing: p.securing } : {}),
  }).bytes)
  const small = deflateSync(bytes, { level: 9, mem: 12, dictionary: dictionary() })
  const all = new Uint8Array(small.length + 2)
  all.set(check(bytes))
  all.set(small, 2)
  let s = ''
  for (const b of all) s += String.fromCharCode(b)
  return VERSION + btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') + END
}

/** Reads a packed parcel. Throws a LinkError for anything that is not a sound plan. */
export function unpack(text: string): Parcel {
  const s = /^[\w-]*/.exec(text)![0]
  if (s.length > MOST_TEXT) throw broken()
  if (/^[2-9]/.test(s)) throw new LinkError('newer')
  if (s[0] !== VERSION || !s.endsWith(END)) throw broken()
  try {
    const all = Uint8Array.from(atob(s.slice(1, -1).replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
    const bytes = inflate(all.subarray(2))
    if (String(check(bytes)) !== String([all[0], all[1]])) throw broken()
    const r = new Reader(bytes)
    const raw = r.value() as Row
    if (!r.done) throw broken()
    return sound(raw)
  } catch (e) {
    throw e instanceof LinkError ? e : broken()
  }
}

function sound(raw: Row): Parcel {
  const doc = revive(raw)
  const trips = raw?.trips
  if (!doc?.items.length || !doc.fleet.length || !Array.isArray(trips) || !trips.length || trips.length > MOST_VEHICLES) throw broken()
  if (doc.items.some(i => i.size.some(v => v < 1))) throw broken()
  const load: GoodsLoad = { name: doc.name, items: doc.items, stops: doc.stops, fleet: doc.fleet, rules: doc.rules }
  let blocks = 0
  const vehicles = trips.map((t: Row) => {
    const fleet = t?.fleet as number, type = doc.fleet[fleet]?.vehicle
    if (!type) throw broken()
    const groups = readBlocks(t.blocks, doc.items, type.inner, doc.rules.gap, MOST_BLOCKS - blocks)
    blocks += groups.length
    return { fleet, groups, stats: figures(load, type, groups) }
  })
  const left = (Array.isArray(raw.left) ? raw.left : []).filter((l: Row): l is Row & Leftover =>
    Number.isInteger(l?.item) && !!doc.items[l.item as number] && Number.isInteger(l.qty) && ['tooBig', 'tooHeavy', 'noRoom'].includes(l.reason as string)).map(({ item, qty, reason }) => ({ item, qty, reason }))
  return {
    load,
    plan: { vehicles, left },
    nos: trips.map((t: Row, i) => (Number.isInteger(t.no) && (t.no as number) > 0 && (t.no as number) < 1000 ? (t.no as number) : i + 1)),
    papers: doc.papers, legal: doc.legal, securing: doc.securing,
    lang: (['tr', 'en', 'de'] as const).find(l => l === raw.lang) ?? 'tr',
  }
}

/** The parcel as a document of the program. */
export const docOf = (p: Parcel): Doc => ({ ...p.load, papers: p.papers, legal: p.legal, securing: p.securing, loaded: [] })

/** FNV-1a. */
export function hash(bytes: Uint8Array, seed = 0x811c9dc5) {
  let h = seed
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193)
  return h >>> 0
}
const check = (bytes: Uint8Array) => { const h = hash(bytes); return [(h >>> 8 ^ h >>> 24) & 255, (h ^ h >>> 16) & 255] }

let known: Uint8Array | null = null
export const dictionary = () => (known ??= Uint8Array.from([...new TextEncoder().encode(COMMON_TEXT), ...VEHICLES.flatMap(v => new Writer().value(v).bytes)]))

/** Inflates piece by piece and stops at the limit: a few bytes can ask for gigabytes. */
function inflate(data: Uint8Array) {
  const parts: Uint8Array[] = []
  let total = 0
  const s = new Inflate({ dictionary: dictionary() }, p => { parts.push(p); total += p.length })
  for (let i = 0; i < data.length; i += 256) {
    s.push(data.subarray(i, i + 256), i + 256 >= data.length)
    if (total > MOST_BYTES) throw broken()
  }
  const all = new Uint8Array(total)
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  return all
}
