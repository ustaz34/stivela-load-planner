// What still fits into the vehicle on the stage, one kind of goods at a time. Works by
// itself as soon as the planner rests; taking a suggestion raises the quantity and keeps
// every block where it is.
import { effect, signal } from '@preact/signals'
import { crew } from '../engine/crew'
import { tool } from '../engine/tools'
import type { Group, VehiclePlan } from '../model'
import { edit, load, type GoodsLoad } from './doc'
import { active, adopt, editing, planned, playing, pulse, vehicle } from './plan'

/** `advise::Extra` */
export interface Extra { item: number; qty: number; groups: Group[] }

export interface Room {
  load: GoodsLoad
  plan: VehiclePlan
  /** The best first. Comes in one piece: rows that move while somebody reaches for one would
   *  add the wrong goods. */
  list: Extra[]
  /** Kinds of goods still to be looked at. */
  open: number
  /** Kinds that were left out because the list is long. */
  skipped: number
}

export const room = signal<Room | null>(null)

/** Tries of the packing engine per kind. */
const BUDGET = 300
/** Kinds looked at without being asked. */
const FIRST = 12

let stop = () => {}

const volume = (l: GoodsLoad, i: number) => l.items[i].size.reduce((a, b) => a * b, 1)

function look(l: GoodsLoad, plan: VehiclePlan, all: boolean) {
  stop()
  const kinds = l.items.map((_, i) => i).sort((a, b) => l.items[b].qty * volume(l, b) - l.items[a].qty * volume(l, a))
  const now = all ? kinds : kinds.slice(0, FIRST)
  const found: Extra[] = [], known = room.peek()
  room.value = { load: l, plan, list: known?.plan === plan ? known.list : [], open: now.length, skipped: kinds.length - now.length }
  // The engine must not see what was put in by hand; those blocks are in the plan.
  const { loaded: _, ...rest } = l
  stop = crew<Extra>(now.map(i => ({ name: 'fillUp', args: [rest, plan, i, BUDGET] })), {
    each(_, e) {
      const r = room.peek()
      if (!r || r.plan !== plan) return
      if (e.qty > 0) found.push(e)
      const open = r.open - 1
      room.value = { ...r, open, list: open ? r.list : found.sort((a, b) => b.qty * volume(l, b.item) - a.qty * volume(l, a.item)) }
    },
    error() { room.value = null },
  })
}

export const lookAtAll = () => { const r = room.peek(); if (r) look(r.load, r.plan, true) }

/** Starts looking whenever the plan has come to rest. */
export function startFilling() {
  let timer = 0
  effect(() => {
    const p = planned.value, v = vehicle.value
    const rest = p && v && !pulse.value.running && !editing.value && !playing.value
    clearTimeout(timer)
    if (room.peek() && room.peek()!.plan !== v) { stop(); room.value = null }
    if (rest && !room.peek()) timer = window.setTimeout(() => look(p.load, v, false), 500)
  })
}

/** A suggestion is being taken: a second press would add the pieces twice. */
export const taking = signal(false)

/** Orders the suggested pieces on top. The plan stays as it is with these pieces in it; no
 *  search starts that could move anything. */
export async function take(e: Extra) {
  const r = room.peek(), p = planned.peek()
  if (!r || !p || taking.peek()) return
  const at = p.plan.vehicles.indexOf(r.plan)
  if (at < 0) return
  taking.value = true
  try {
    const { loaded: _, ...rest } = r.load
    const grown = await tool<VehiclePlan>('arrange', rest, { ...r.plan, groups: [...r.plan.groups, ...e.groups] })
    if (planned.peek() !== p || active.peek() !== at || load.peek() !== r.load) return
    const id = r.load.items[e.item].id
    edit(d => ({ ...d, items: d.items.map(i => (i.id === id ? { ...i, qty: i.qty + e.qty } : i)) }))
    adopt({ ...p.plan, vehicles: p.plan.vehicles.map((v, i) => (i === at ? grown : v)) })
  } finally {
    taking.value = false
  }
}
