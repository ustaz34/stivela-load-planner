// Arranging blocks by hand. The document holds every block of the vehicles while this
// goes on, so undo and redo work as everywhere else; the plan on the stage follows the
// document. Goods that are taken out wait outside until they are put back or left to the
// planner.
import { batch, computed, effect, signal } from '@preact/signals'
import { at, boxOf, carve, clash, fault, letDown, lift, nook, overlap, settle, slide, support, turned, type Box, type Fault, type Place, type Room } from '../edit/blocks'
import { tool } from '../engine/tools'
import type { Group, Item, Leftover, Loaded, Vec3, Vehicle, VehiclePlan } from '../model'
import { count, extent } from '../model'
import { doc, edit, handLoaded, load, undo, type Doc, type GoodsLoad, type HandLoaded } from './doc'
import { active, atRest, editing, planned, playing, replan, step, stopSearch } from './plan'
import { shown } from './stage'
import { chosen, chosenGroup, tab } from './ui'

export { editing }

/** Where a dragged block would go, while it is on its way. */
export const flying = signal<Place | null>(null)

const within = (p: Box, q: Box) => [0, 1, 2].every(k => p.a[k] >= q.a[k] && p.b[k] <= q.b[k])

export function roomOf(l: GoodsLoad, v: Vehicle): Room {
  return {
    size: v.inner, gap: l.rules.gap, support: l.rules.support ?? 1, level: l.rules.level ?? 0,
    blocked: v.blocked.map(b => at([b[0], b[1], b[2]], [b[3], b[4], b[5]])),
  }
}

/** Goods that are in no vehicle, by row. */
export const outside = computed<{ item: number; qty: number }[]>(() => {
  const p = planned.value
  if (!p) return []
  const left = p.load.items.map(i => i.qty)
  for (const v of p.plan.vehicles) for (const g of v.groups) left[g.item] -= count(g)
  return left.map((qty, item) => ({ item, qty })).filter(r => r.qty > 0)
})

/** The block in hand. */
export const held = computed(() => {
  const s = shown.value, k = chosenGroup.value
  return editing.value && s && k !== null && s.plan.groups[k] ? { index: k, group: s.plan.groups[k], item: s.load.items[s.plan.groups[k].item] } : null
})

/** What is wrong with the block in hand where it stands. */
export const trouble = computed<Fault>(() => {
  const s = shown.value, h = held.value
  if (!s || !h) return null
  return fault(boxOf(h.group), s.plan.groups.filter((_, i) => i !== h.index).map(boxOf), roomOf(s.load, s.type))
})

const byId = (l: GoodsLoad, vehicles: { fleet: number; groups: Group[] }[]): HandLoaded[] =>
  vehicles.map(v => ({ vehicle: l.fleet[v.fleet].vehicle.id, groups: v.groups.map(g => ({ item: l.items[g.item].id, pos: g.pos, unit: g.unit, n: g.n })) }))

/** What was there when moving by hand began; `wrote` if beginning changed the document. */
let began: { doc: Doc; planned: NonNullable<typeof planned.value>; wrote: boolean } | null = null

/** Moving by hand begins with the plan on screen, or with the first one for goods that have
 *  only just been changed. */
export function startEditing() {
  stopSearch()
  atRest(begin)
}

function begin() {
  const p = planned.peek()
  if (!p || !p.plan.vehicles.length || editing.peek()) return
  const loaded = byId(p.load, p.plan.vehicles)
  batch(() => {
    playing.value = false
    step.value = Infinity
    editing.value = true
    const wrote = JSON.stringify(loaded) !== JSON.stringify(doc.peek().loaded)
    if (wrote) edit(d => ({ ...d, loaded }))
    began = { doc: doc.peek(), planned: p, wrote }
    chosenGroup.value = null
    chosen.value = null
    tab.value = 'edit'
  })
}

/** Ends moving by hand. The planner finds room for whatever is still outside. */
export function stopEditing() {
  batch(() => {
    // Looked and touched nothing: the plan stays as it was, and nothing is held in place
    // that was not held before.
    if (editing.peek() && began && doc.peek() === began.doc) {
      if (began.wrote) undo()
      // Going back made the load anew; a plan of an older one would count as out of date.
      planned.value = { ...began.planned, load: load.value }
    }
    began = null
    editing.value = false
    chosenGroup.value = null
    chosen.value = null
    flying.value = null
    if (tab.peek() === 'edit') tab.value = 'summary'
  })
}

/** Forgets everything that was arranged by hand. */
export function backToAutomatic() {
  batch(() => {
    stopEditing()
    edit(d => ({ ...d, loaded: [] }))
    replan()
  })
}

// ------------------------------------------------------------------ changes

/** Puts the new places on the stage at once; the figures follow from the engine. Whatever is
 *  done next, however quickly, starts from them. */
function change(make: (groups: Group[]) => Group[], hold: Group | null) {
  const s = shown.peek(), p = planned.peek()
  if (!s || !p || !editing.peek()) return
  const vehicles = p.plan.vehicles.map((v, i) => (i === s.index ? { ...v, groups: make(v.groups.slice()) } : v))
  batch(() => {
    edit(d => ({ ...d, loaded: byId(p.load, vehicles) }))
    planned.value = { load: load.peek(), plan: { vehicles, left: leftOver(load.peek(), vehicles, p.plan.left) } }
    chosenGroup.value = hold ? vehicles[s.index].groups.indexOf(hold) : null
    flying.value = null
  })
}

/** What is in no vehicle. A reason that the planner has given stays. */
function leftOver(l: GoodsLoad, vehicles: { groups: Group[] }[], had: Leftover[]): Leftover[] {
  const left = l.items.map(i => i.qty)
  for (const v of vehicles) for (const g of v.groups) left[g.item] -= count(g)
  return left.flatMap((qty, item) => (qty > 0 ? [{ item, qty, reason: had.find(h => h.item === item)?.reason ?? ('noRoom' as const) }] : []))
}

const put = (index: number, g: Group) => change(all => { all[index] = g; return all }, g)

export function moveTo(index: number, pos: Vec3) {
  const g = shown.peek()?.plan.groups[index]
  if (g && g.pos.some((v, k) => v !== pos[k])) put(index, { ...g, pos })
  else if (g) stay(index)
}

/** Nothing changed: the picture goes back to the plan. */
function stay(index: number) { chosenGroup.value = index; flying.value = null }

/** The block in hand, everything else in the vehicle, and the room. */
function around() {
  const s = shown.peek(), h = held.peek()
  return s && h && { index: h.index, group: h.group, item: h.item, box: boxOf(h.group), others: s.plan.groups.filter((_, i) => i !== h.index).map(boxOf), room: roomOf(s.load, s.type) }
}

/** Slides the block in hand along the hold until it touches something. */
export const pushTo = (axis: 0 | 1, way: 1 | -1) => nudge(axis, way * 1e6)

/** Moves the block in hand by some millimetres, as far as nothing is in the way. */
export function nudge(axis: 0 | 1, by: number) {
  const a = around()
  if (a) moveTo(a.index, slide(a.box, axis, by, a.others, a.room))
}

/** Puts the block in hand at a distance from the front wall or the left wall. */
export function placeAt(axis: 0 | 1, mm: number) {
  const a = around()
  if (!a) return
  const to = [...a.group.pos] as Vec3
  to[axis] = Math.round(Math.max(0, Math.min(a.room.size[axis] + a.room.gap - extent(a.group)[axis], mm)))
  moveTo(a.index, letDown(a.box, to, a.others, a.room))
}

/** Height the block in hand could be raised or lowered to, or null. */
export const liftOf = (way: 1 | -1): number | null => {
  const s = shown.value, h = held.value
  return s && h ? lift(boxOf(h.group), way, s.plan.groups.filter((_, i) => i !== h.index).map(boxOf), roomOf(s.load, s.type)) : null
}

export function raise(way: 1 | -1) {
  const h = held.peek(), z = liftOf(way)
  if (h && z !== null) moveTo(h.index, [h.group.pos[0], h.group.pos[1], z])
}

const fitsHold = (room: Room) => (g: Group) => extent(g).every((d, k) => d <= room.size[k] + (k < 2 ? room.gap : 0))

/** Whether there is another way round in which the block is not larger than the hold. */
export function canTurn(): boolean {
  const s = shown.value, h = held.value
  if (!s || !h) return false
  const room = roomOf(s.load, s.type)
  return turned(h.group, h.item, room.gap, fitsHold(room)) !== h.group
}

export function turnHeld() {
  const a = around()
  if (!a) return
  const g = turned(a.group, a.item, a.room.gap, fitsHold(a.room)), was = extent(a.group), e = extent(g)
  if (g === a.group) return
  // Around its middle, as a hand would turn it. Without room nearby it stays at its height
  // and shows what is in the way.
  const p = settle(e, a.group.pos[0] + (was[0] - e[0]) / 2, a.group.pos[1] + (was[1] - e[1]) / 2, a.others, a.room, 400)
  put(a.index, { ...g, pos: p.fault ? [p.pos[0], p.pos[1], a.group.pos[2]] : p.pos })
}

/** Adds or takes away one slice of the block along an axis. */
export function resize(axis: 0 | 1 | 2, by: 1 | -1) {
  const h = held.peek()
  if (!h) return
  const n = [...h.group.n] as Vec3
  n[axis] += by
  if (n[axis] < 1) return takeOut()
  const g = by < 0 ? carve(h.group, [0, 0, 0], n).part : { ...h.group, n }
  put(h.index, g)
}

/** Whether the block can grow along an axis: goods are waiting outside and there is room. */
export function canGrow(axis: 0 | 1 | 2): boolean {
  const s = shown.value, h = held.value
  if (!s || !h) return false
  const n = [...h.group.n] as Vec3
  n[axis]++
  const more = { ...h.group, n }
  const free = outside.value.find(o => o.item === h.group.item)?.qty ?? 0
  if (count(more) - count(h.group) > free) return false
  const f = fault(boxOf(more), s.plan.groups.filter((_, i) => i !== h.index).map(boxOf), roomOf(s.load, s.type))
  return f === null || f === 'floating'
}

export function takeOut() {
  const h = held.peek()
  if (h) change(all => all.filter((_, i) => i !== h.index), null)
}

/** Takes everything out of this vehicle except the block in hand. */
export function onlyThis() {
  const h = held.peek()
  if (h) change(() => [h.group], h.group)
}

/** A piece of this size can be carried in: upright, end first if it has to be turned inside. */
const passes = ([along, across, up]: Vec3, it: Item, v: Vehicle) =>
  !v.door || (up <= v.door[1] && (across <= v.door[0] || (along <= v.door[0] && it.turn !== 'fixed' && Math.hypot(along, across) <= v.inner[1])))

/** Whether goods of row `item` in a block of `high` layers may stand at `b`: what is below
 *  carries them, and nothing that leaves at another stop is shut in. A pallet stands on the
 *  floor or wholly on pallets, and stacked pallets stay below the `door`. The engine's check
 *  has the last word; this keeps the program from choosing such a place itself. */
function welcome(l: GoodsLoad, groups: Group[], item: number, high: number, b: Box, door: number): boolean {
  const it = l.items[item]
  if (it.floorOnly && b.a[2] > 0) return false
  if (it.kind === 'pallet' && (b.a[2] > 0 || high > 1) && b.b[2] > door) return false
  const pallets = () => groups.filter(g => l.items[g.item].kind === 'pallet').map(boxOf)
  if (it.kind === 'pallet' && b.a[2] > 0 && support(b, pallets(), l.rules.level ?? 0) < 1 - 1e-9) return false
  return groups.every(g => {
    const o = boxOf(g), u = l.items[g.item]
    const under = o.b[2] <= b.a[2] + (l.rules.level ?? 0) && overlap(o, b) > 0
    if (under && u.topLoad !== null && (g.n[2] - 1) * u.weight + high * it.weight > u.topLoad) return false
    if (!l.rules.keepOrder || u.stop === it.stop) return true
    // Seen from the doors: does one of the two stand in front of the other?
    const inLine = clash({ a: [0, o.a[1], o.a[2]], b: [1, o.b[1], o.b[2]] }, { a: [0, b.a[1], b.a[2]], b: [1, b.b[1], b.b[2]] })
    if (u.stop < it.stop) return !under && !(inLine && b.b[0] > o.b[0])
    return !(inLine && b.a[0] < o.a[0])
  })
}

/** Puts goods from outside into the first good place: a wall as wide and high as fits.
 *  'heavy': the vehicle may not carry one more piece of them. */
export function putIn(item: number): 'in' | 'full' | 'heavy' {
  const s = shown.peek(), p = planned.peek()
  let qty = outside.peek().find(o => o.item === item)?.qty ?? 0
  if (!s || !p || !qty) return 'full'
  const it = p.load.items[item], room = roomOf(s.load, s.type)
  const groups = s.plan.groups, others: Box[] = groups.map(boxOf)
  if (it.weight > 0) {
    const on = groups.reduce((w, g) => w + count(g) * p.load.items[g.item].weight, 0)
    qty = Math.min(qty, Math.floor((s.type.payload - on) / it.weight + 1e-9))
    if (qty < 1) return 'heavy'
  }
  const base: Group = { item, pos: [0, 0, 0], unit: [it.size[0] + room.gap, it.size[1] + room.gap, it.size[2]], n: [1, 1, 1] }
  const turnedBase = turned(base, { ...it, turn: it.turn === 'fixed' ? 'fixed' : 'upright' }, room.gap)
  const carries = it.floorOnly ? 1 : it.topLoad !== null && it.weight > 0 ? 1 + Math.floor(it.topLoad / it.weight) : Infinity
  const door = s.type.door?.[1] ?? Infinity, forks = it.kind === 'pallet' ? Math.max(1, Math.floor(door / it.size[2])) : Infinity
  let best: Group | null = null
  for (const b of new Set([base, turnedBase])) {
    if (!passes([b.unit[0] - room.gap, b.unit[1] - room.gap, b.unit[2]], it, s.type)) continue
    const high = Math.max(1, Math.min(carries, forks, Math.floor(room.size[2] / b.unit[2]), qty))
    // From the largest wall down to a single piece.
    for (let nz = high; nz >= 1; nz = Math.floor(nz / 2)) for (let ny = Math.max(1, Math.min(Math.floor((room.size[1] + room.gap) / b.unit[1]), Math.floor(qty / nz))); ny >= 1; ny = Math.floor(ny / 2)) {
      const g: Group = { ...b, n: [1, ny, nz] }
      if (best && count(g) <= count(best)) continue
      const pos = nook(extent(g), others, room, q => welcome(s.load, groups, item, nz, q, door))
      if (pos) best = { ...g, pos }
    }
  }
  if (!best) return 'full'
  const g = best
  change(all => [...all, g], g)
  return 'in'
}

// ------------------------------------------------------------------ plan from document

/** Figures of vehicles that have not changed are kept. */
const known = new Map<string, VehiclePlan>()

/** Keeps the plan on the stage in step with the document while blocks are moved. */
export function startEditor() {
  let round = 0
  effect(() => {
    if (!editing.value) { known.clear(); return }
    const l = load.value, d = doc.value
    const vehicles = handLoaded(d, l.items, l.fleet)
    // Undone back to before the first move, or nothing fits any more: the planner takes over.
    if (!vehicles.length) { queueMicrotask(stopEditing); return }
    void follow(l, vehicles, ++round)
  })
  const follow = async (l: GoodsLoad, vehicles: Loaded[], mine: number) => {
    const facts = JSON.stringify([l.items.map(i => [i.id, i.size, i.weight, i.topLoad, i.stop, i.turn, i.floorOnly, i.kind]), l.rules, l.fleet])
    const done = await Promise.all(vehicles.map(async v => {
      const key = JSON.stringify(v) + facts
      const had = known.get(key)
      if (had) return had
      const { loaded: _, ...rest } = l
      const got = await tool<VehiclePlan>('arrange', rest, { fleet: v.fleet, groups: v.groups, stats: EMPTY })
      known.set(key, got)
      return got
    }))
    if (mine !== round || !editing.peek()) return
    // The engine sorts the blocks into loading order and may join neighbours of the same kind.
    const was = held.peek()?.group
    batch(() => {
      if (active.peek() >= done.length) active.value = Math.max(0, done.length - 1)
      planned.value = { load: l, plan: { vehicles: done, left: leftOver(l, done, planned.peek()?.plan.left ?? []) } }
      const k = was ? (done[active.peek()]?.groups ?? []).findIndex(g => g.item === was.item && within(boxOf(was), boxOf(g))) : -1
      chosenGroup.value = k >= 0 ? k : null
      flying.value = null
    })
  }
}

const EMPTY = { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] }

/** Whether blocks are held where somebody has put them. */
export const isHandMade = () => !!load.value.loaded?.length
