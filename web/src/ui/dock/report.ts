// What became of the plan: a short text for the office, in any language of the dock.
import { NAME } from '../../brand'
import type { Parcel } from '../../io/link'
import { count } from '../../model'
import { elapsed, loaded, missing, type Job } from './job'
import type { Talk } from './say'

/** Loaded and planned pieces of every kind of goods. */
export function tally(j: Job, p: Parcel) {
  const planned = p.load.items.map(() => 0), done = p.load.items.map(() => 0)
  p.plan.vehicles[0].groups.forEach((g, k) => {
    planned[g.item] += count(g)
    if (k < j.at) done[g.item] += count(g) - missing(j, k)
  })
  return p.load.items.map((item, i) => ({ item, planned: planned[i], done: done[i] })).filter(r => r.planned)
}

export const vehicleName = (j: Job, p: Parcel, t: Talk) => t.list([t.put(t.w.vehicle, j.no), p.load.fleet[0].vehicle.name].filter(Boolean))

/** "Blok 12, Havlu: 3 koli eksik (Hasarlı). Not: …" for every block with a remark. */
export function remarks(j: Job, p: Parcel, t: Talk) {
  const w = t.w
  return Object.entries(j.short).map(([k, s]) => {
    const g = p.plan.vehicles[0].groups[Number(k)], item = p.load.items[g.item]
    const parts = [s.n ? `${t.put(w.short, t.count(item.kind, s.n))}${s.why ? ` (${w[s.why]})` : ''}` : '', s.note.trim().replace(/\s+/g, ' ')].filter(Boolean)
    return `${w.block} ${t.num(Number(k) + 1)}, ${t.goods(item)}: ${parts.join('. ')}`
  })
}

export function reportText(j: Job, p: Parcel, t: Talk): string {
  const w = t.w, end = j.ended ?? j.beat
  const sizes = p.plan.vehicles[0].groups.map(count)
  const rows = tally(j, p), left = rows.filter(r => r.done < r.planned)
  const line = (label: string, value: string) => (value ? [`${label}: ${value}`] : [])
  const tick = (on: boolean, s: string) => `${on ? '[x]' : '[ ]'} ${s}`
  const lines = [
    [j.name, vehicleName(j, p, t)].filter(Boolean),
    [
      ...line(w.plate, j.plate), ...line(w.seal, j.seal), ...line(w.who, j.who),
      ...line(w.from, t.clock(j.began)), ...line(w.to, t.clock(end)), ...line(w.time, t.time(elapsed(j, end))),
    ],
    [
      `${w.loaded}: ${t.num(loaded(j, sizes))} / ${t.count('piece', j.pieces)}`,
      ...(j.at < j.blocks ? [`${w.block}: ${t.num(j.at)} / ${t.num(j.blocks)}`] : []),
      ...rows.map(r => `  ${t.goods(r.item)}: ${t.num(r.done)} / ${t.count(r.item.kind, r.planned)}`),
    ],
    left.length ? [`${w.notLoaded}:`, ...left.map(r => `  ${t.count(r.item.kind, r.planned - r.done)}, ${t.goods(r.item)}`)] : [w.complete],
    Object.keys(j.short).length ? [`${w.note}:`, ...remarks(j, p, t).map(r => '  ' + r)] : [],
    [tick(j.checks[0], w.clean), tick(j.checks[1], w.sound), tick(j.checks[2], w.doorCheck)],
    [NAME],
  ]
  return `${[[w.done], ...lines].filter(b => b.length).map(b => b.join('\n')).join('\n\n')}\n`
}
