// Planning runs by itself: whenever goods, vehicles or rules change, the engine starts
// again and every better plan replaces the one on screen.
import { computed, effect, signal } from '@preact/signals'
import { Engine, type Pulse } from '../engine/client'
import { tool } from '../engine/tools'
import type { Plan, VehiclePlan } from '../model'
import { count } from '../model'
import { load, reviveVehicle, type GoodsLoad } from './doc'
import { recall, remember } from './memory'

export interface Planned {
  /** The load this plan was made for; item numbers in the plan point into it. */
  load: GoodsLoad
  plan: Plan
}

export const planned = signal<Planned | null>(null)
export const pulse = signal<Pulse>({ running: false, phase: 0, rollouts: 0, seconds: 0, workers: 0 })
/** Average fill over time, for the little progress curve. */
export const gains = signal<{ at: number; fill: number }[]>([])
export const failure = signal<string | null>(null)

/** Vehicle on the stage. */
export const active = signal(0)
/** Loading progress shown on the stage: groups below this number are in. */
export const step = signal(Infinity)
export const playing = signal(false)

export const vehicle = computed<VehiclePlan | null>(() => {
  const p = planned.value
  if (!p || !p.plan.vehicles.length) return null
  return p.plan.vehicles[Math.min(active.value, p.plan.vehicles.length - 1)]
})

/** The vehicle type behind the plan on the stage. */
export const vehicleType = computed(() => {
  const v = vehicle.value
  return v ? planned.value!.load.fleet[v.fleet].vehicle : (load.value.fleet[0]?.vehicle ?? null)
})

export const overall = (p: Plan) => (p.vehicles.length ? p.vehicles.reduce((s, v) => s + v.stats.fill, 0) / p.vehicles.length : 0)

let engine: Engine | null = null
let current: GoodsLoad | null = null
/** Changed goods that wait a moment for more changes before the engine gets them. */
let waiting: GoodsLoad | null = null
let timer = 0
/** The search for them ends with its first plan. */
let brief = false
let lastText = ''

/** The same text for the same facts, whatever order the fields were written in. */
const steady = (_: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort((a, b) => (a[0] < b[0] ? -1 : 1))) : v

/** Everything the engine looks at; names and colours do not start a new search. */
const essence = (l: GoodsLoad) => JSON.stringify([
  // Pallets have rules of their own. Other goods keep their text, and so their remembered plan.
  l.items.map(i => [i.size, i.weight, i.qty, i.turn, i.topLoad, i.floorOnly, i.stop, ...(i.kind === 'pallet' ? [i.kind] : [])]), l.stops.length,
  l.fleet.map(f => [{ ...reviveVehicle(f.vehicle), id: 0, name: 0, look: 0 }, f.count, f.cost]), l.rules, l.loaded ?? [],
], steady)

/** Blocks are being moved by hand; the planner waits until that is over. */
export const editing = signal(false)

/** Plans again at the next chance, even if the shipment looks as it did before: what is on
 *  screen was arranged by hand. */
export function replan() { lastText = '' }

export function startPlanning() {
  engine = new Engine({
    onPlan(plan) {
      if (!current) return
      failure.value = null
      planned.value = { load: current, plan }
      remember(essence(current), plan)
      if (active.value >= plan.vehicles.length) active.value = Math.max(0, plan.vehicles.length - 1)
      gains.value = [...gains.value, { at: pulse.value.seconds, fill: overall(plan) }]
    },
    onPulse(p) {
      const over = pulse.peek().running && !p.running
      pulse.value = p
      const now = planned.peek()
      if (over && now && now.load === current) remember(essence(now.load), now.plan, true)
    },
    onError: m => {
      failure.value = m
      // A plan for goods as they were before must not pass for the answer to these.
      if (planned.peek()?.load !== current) planned.value = null
    },
  })
  effect(() => {
    const l = load.value
    if (editing.value) return
    const text = essence(l)
    if (text === lastText) {
      // Only names or colours changed: keep the plan, show the new words. Until the engine has
      // answered, the plan on screen still belongs to the goods before the last change.
      if (waiting) waiting = l
      else if (current) {
        const p = planned.peek(), its = p?.load === current
        current = l
        if (its) planned.value = { load: l, plan: p!.plan }
      }
      return
    }
    lastText = text
    waiting = l
    clearTimeout(timer)
    timer = window.setTimeout(() => { const next = waiting!; waiting = null; run(next) }, planned.peek() ? 260 : 0)
  })
}

/** A plan for the shipment as it is now that nobody has searched for: it came with the
 *  document, by link or in a file, or grew out of the one on screen. */
let given: { essence: string; plan: Plan } | null = null

/** Shows this plan as it is; nobody searches for another one until the shipment changes. */
export function adopt(plan: Plan) { given = { essence: essence(load.peek()), plan } }

/** The figures are worked out here, whatever the sender wrote. False if the plan does not
 *  belong to the shipment. */
async function show(l: GoodsLoad, plan: Plan): Promise<boolean> {
  const { loaded: _, ...rest } = l
  const left = l.items.map(i => i.qty)
  for (const v of plan.vehicles) for (const g of v.groups) left[g.item] -= count(g)
  if (left.some(n => !(n >= 0)) || !plan.vehicles.length) return false
  const vehicles = await Promise.all(plan.vehicles.map(v => tool<VehiclePlan>('arrange', rest, v)))
  // New names may have come in the meantime; other goods have a search of their own.
  if (!current || essence(current) !== essence(l)) return true
  const full = { ...plan, vehicles }
  planned.value = { load: current, plan: full }
  pulse.value = { running: false, phase: 1, rollouts: 0, seconds: 0, workers: 0 }
  remember(essence(l), full, true)
  return true
}

function run(l: GoodsLoad) {
  // Without goods nothing is current: a late answer belongs to the ones before.
  current = l.items.length && l.fleet.length ? l : null
  gains.value = []
  step.value = Infinity
  failure.value = null
  const most = brief ? { most: 0 } : {}
  brief = false
  if (!current) {
    engine!.drop()
    planned.value = null
    return
  }
  const text = essence(l)
  const own = given?.essence === text ? given.plan : null
  given = null
  if (own) {
    engine!.drop()
    void show(l, own).catch(() => false).then(ok => { if (!ok && current && essence(current) === text) engine!.plan(current) })
    return
  }
  const old = recall(text)
  if (old?.done) {
    engine!.drop()
    planned.value = { load: l, plan: old.plan }
    if (active.value >= old.plan.vehicles.length) active.value = Math.max(0, old.plan.vehicles.length - 1)
    pulse.value = { running: false, phase: 1, rollouts: 0, seconds: 0, workers: 0 }
    return
  }
  engine!.plan(l, most, old?.plan)
}

/** Goes on searching for longer; the plan on the stage can only get better. */
export function searchLonger(seconds = 60) {
  const p = planned.peek()
  if (current) { gains.value = []; engine?.plan(current, { most: seconds, quiet: seconds }, p?.load === current ? p.plan : undefined) }
}

/** Ends the search. Goods that have only just been changed still get their first plan. */
export function stopSearch() {
  brief = !!waiting
  engine?.stop()
}

/** Whether the plan on screen may still be replaced without anybody doing anything: the
 *  search is on, or the plan is still the one for the goods before the last change. */
export const busy = computed(() => pulse.value.running || (!!planned.value && planned.value.load !== load.value && !failure.value))

/** Does something once the plan on screen stays as it is; at once if it does so already. */
export function atRest(then: () => void) {
  if (!busy.peek()) { then(); return }
  let done = false
  const off = effect(() => {
    if (busy.value || done) return
    done = true
    queueMicrotask(() => { off(); then() })
  })
}
