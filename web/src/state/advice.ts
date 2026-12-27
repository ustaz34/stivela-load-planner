// Carton advice: what is asked, and what the engine has answered so far.
import { signal } from '@preact/signals'
import { crew } from '../engine/crew'
import { tool } from '../engine/tools'
import type { Group, Rules, Vec3, Vehicle } from '../model'
import type { Goods } from './doc'

/** `advise::Carton` */
export interface Carton { size: Vec3; weight: number; turn: Goods['turn']; topLoad: number | null; floorOnly: boolean; /** Stacked no higher than the door. */ pallet?: boolean }
/** `advise::Sweep` */
export interface Sweep { range: number; step: number; height: number; volume: [number, number] }
/** `advise::Cell` */
export interface MapCell { size: Vec3; volume: number; count: number | null }
/** `advise::Change` */
export interface Change { size: Vec3; by: Vec3; count: number; gain: number; gainShare: number; volume: number }
/** `advise::Capacity` */
export interface Capacity { count: number; limitedByWeight: boolean; layout: Group[] }

export const cartonOf = (g: Pick<Goods, 'size' | 'weight' | 'turn' | 'topLoad' | 'floorOnly' | 'kind'>): Carton => ({ size: g.size, weight: g.weight, turn: g.turn, topLoad: g.topLoad, floorOnly: g.floorOnly, pallet: g.kind === 'pallet' })
export const cellsAlong = (s: Sweep) => 2 * Math.floor(s.range / s.step) + 1

/** Counts for one height, row by row; rows that are not ready are missing. */
export const map = signal<(MapCell[] | undefined)[]>([])
/** Rows still to come. */
export const mapOpen = signal(0)
export const best = signal<Change[]>([])
/** Finished share of the search for the best changes, 1 when it is over. */
export const bestDone = signal(1)
export const trouble = signal<string | null>(null)

let stopMap = () => {}
let stopBest = () => {}

/** Fills `map` from the middle outwards. */
export function askMap(vehicle: Vehicle, rules: Rules, carton: Carton, sweep: Sweep) {
  stopMap()
  const n = cellsAlong(sweep), mid = (n - 1) / 2
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b)
  const rows: (MapCell[] | undefined)[] = Array(n)
  map.value = Array(n)
  mapOpen.value = n
  trouble.value = null
  stopMap = crew<MapCell[]>(order.map(r => ({ name: 'cartonMap', args: [vehicle, rules, carton, sweep, r * n, (r + 1) * n] })), {
    each(i, cells) {
      rows[order[i]] = cells
      mapOpen.value--
      map.value = rows.slice()
    },
    error: e => { trouble.value = e.message; mapOpen.value = 0 },
  })
}

const SHARES = 24
const TOP = 6

/** Looks through all sizes around the present one; `best` grows while it works. */
export function askBest(vehicle: Vehicle, rules: Rules, carton: Carton, sweep: Sweep) {
  stopBest()
  best.value = []
  bestDone.value = 0
  let found: Change[] = [], done = 0, round = 0
  stopBest = crew<Change[]>(Array.from({ length: SHARES }, (_, i) => ({ name: 'bestChanges', args: [vehicle, rules, carton, sweep, TOP * 2, i, SHARES] })), {
    async each(_, more) {
      const mine = ++round
      found = found.concat(more)
      bestDone.value = Math.min(0.99, ++done / SHARES)
      const merged = await tool<Change[]>('mergeChanges', found, TOP)
      if (mine === round) { best.value = merged; if (done === SHARES) bestDone.value = 1 }
    },
    error: e => { trouble.value = e.message; bestDone.value = 1 },
  })
}

export function stopAdvice() { stopMap(); stopBest(); mapOpen.value = 0; bestDone.value = 1 }
