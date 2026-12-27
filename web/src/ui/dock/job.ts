// The loading of one vehicle: how far it is, what was missing, how long it took. Kept on the
// device, so that a closed page or an empty battery costs nothing but the pause.
import { hash, MOST_BLOCKS, onlyVehicle, pack, unpack, type Parcel } from '../../io/link'
import { count } from '../../model'
import { keep, kept } from '../../state/storage'

export const WHYS = ['notFound', 'damaged', 'noRoom'] as const
export type Why = (typeof WHYS)[number]
export interface Short { n: number; why: Why | null; note: string }

/** What was looked at before and after: hold clean, hold sound, goods at the doors secured. */
export type Checks = [boolean, boolean, boolean]

export interface Job {
  id: string
  /** The plan of this vehicle, packed. The planner may have found another one since. */
  plan: string
  name: string
  /** Number of the vehicle, counted from 1. */
  no: number
  pieces: number
  blocks: number
  /** Blocks loaded so far, which is also the number of the next one. */
  at: number
  short: Record<number, Short>
  who: string
  plate: string
  seal: string
  checks: Checks
  began: number
  ended: number | null
  /** Working time so far, and since when the clock runs again; null while it stands. */
  spent: number
  since: number | null
  /** Last sign of life. A page that was closed counts as a pause from then on. */
  beat: number
}

/** The same goods in the same places make the same job, whatever the papers say. */
export function jobId(p: Parcel, index: number) {
  const own = onlyVehicle(p, index)
  const v = own.plan.vehicles[0]
  const text = JSON.stringify([own.nos[0], own.load.fleet[0].vehicle.inner, own.load.items.map(i => [i.name, i.size]), v.groups.map(g => [g.item, g.pos, g.unit, g.n])])
  const bytes = new TextEncoder().encode(text)
  return hash(bytes).toString(36) + hash(bytes, 0x9dc5811c).toString(36)
}

export function begin(p: Parcel, index: number, by: Pick<Job, 'who' | 'plate' | 'checks'>, now = Date.now()): Job {
  const own = onlyVehicle(p, index)
  const { stats, groups } = own.plan.vehicles[0]
  return {
    id: jobId(p, index), plan: pack(own), name: p.load.name, no: own.nos[0], pieces: stats.pieces, blocks: groups.length,
    at: 0, short: {}, seal: own.papers.seal, ...by, began: now, ended: null, spent: 0, since: now, beat: now,
  }
}

export const elapsed = (j: Job, now = Date.now()) => j.spent + (j.since === null ? 0 : Math.max(0, now - j.since))
export const stop = (j: Job, now = Date.now()): Job => ({ ...j, spent: elapsed(j, now), since: null, beat: now })
export const go = (j: Job, now = Date.now()): Job => ({ ...j, since: j.since ?? now, ended: null, beat: now })

/** Moves on or back. After the last block the clock stops; going back starts it again. */
export function move(j: Job, at: number, now = Date.now()): Job {
  const to = Math.min(j.blocks, Math.max(0, at))
  return { ...(to === j.blocks ? { ...stop(j, now), ended: j.ended ?? now } : go(j, now)), at: to }
}
export const finish = (j: Job, now = Date.now()): Job => ({ ...stop(j, now), ended: j.ended ?? now })

export const missing = (j: Job, k: number) => j.short[k]?.n ?? 0

/** Pieces in the vehicle, given the size of every block. */
export const loaded = (j: Job, sizes: readonly number[]) => sizes.reduce((s, n, k) => s + (k < j.at ? n - missing(j, k) : 0), 0)

export function note(j: Job, k: number, s: Short): Job {
  const short = { ...j.short }
  if (s.n || s.note) short[k] = s
  else delete short[k]
  return { ...j, short }
}

// ------------------------------------------------------------------ on the device

const MOST = 8
const str = (v: unknown, most = 200) => (typeof v === 'string' ? v.slice(0, most) : '')
const whole = (v: unknown, most: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most ? (v as number) : 0)
const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

/** Stored jobs, the latest first. A clock that was running when the page closed is stopped. */
export function jobs(raw: unknown = kept('dock')): Job[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, MOST).flatMap((r): Job[] => {
    const began = time(r?.began), id = str(r?.id, 40), plan = str(r?.plan, 200_000)
    if (!id || !plan || !began) return []
    const blocks = whole(r.blocks, MOST_BLOCKS), beat = Math.max(began, time(r.beat) ?? 0), since = time(r.since)
    const short: Job['short'] = {}
    for (const [k, s] of Object.entries(r.short ?? {}) as [string, any][]) {
      if (/^\d{1,5}$/.test(k) && Number(k) < blocks) short[Number(k)] = { n: whole(s?.n, 200_000), why: WHYS.find(w => w === s?.why) ?? null, note: str(s?.note, 500) }
    }
    return [{
      id, plan, blocks, short, began, beat, name: str(r.name), no: whole(r.no, 999), pieces: whole(r.pieces, 200_000), at: Math.min(blocks, whole(r.at, MOST_BLOCKS)),
      who: str(r.who), plate: str(r.plate), seal: str(r.seal), checks: [0, 1, 2].map(i => r.checks?.[i] === true) as Checks,
      ended: time(r.ended), spent: Math.max(0, time(r.spent) ?? 0) + (since ? Math.max(0, beat - since) : 0), since: null,
    }]
  })
}

/** False when the browser keeps nothing; the job then lives as long as the page. */
export const store = (j: Job): boolean => keep('dock', [j, ...jobs().filter(o => o.id !== j.id)].slice(0, MOST))

/** Plan of a stored job, or null when it cannot be read any more. */
export function planOf(j: Job): Parcel | null {
  try {
    const p = unpack(j.plan)
    return p.plan.vehicles[0].groups.length === j.blocks ? p : null
  } catch {
    return null
  }
}
export const blockSizes = (p: Parcel) => p.plan.vehicles[0].groups.map(count)

/** Pallets that stand ready for a loading, by their place in the list of its pallets. */
const ready = (): [string, number[]][] => {
  const all = kept('dock.stacked')
  return Array.isArray(all) ? all.filter(e => Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1])).slice(0, MOST) : []
}
export const stacked = (id: string): number[] => ready().find(e => e[0] === id)?.[1].filter(n => Number.isInteger(n)) ?? []
export const keepStacked = (id: string, done: number[]) => keep('dock.stacked', [[id, done], ...ready().filter(e => e[0] !== id)].slice(0, MOST))
