// The plan on screen as a parcel, and the ways a parcel leaves this page: address or file.
import { SLUG } from '../../brand'
import { asBuilt } from '../../data/legal'
import { lang } from '../../i18n'
import { docOf, fits, MARK, onlyVehicle, pack, unpack, type Parcel } from '../../io/link'
import { qr, type Qr } from '../../io/qr'
import { doc, load } from '../../state/doc'
import { busy, planned, type Planned } from '../../state/plan'

/** The plan on screen if it was made for the goods as they are now, and whether the program is
 *  still at it. For a moment after every change the old plan is on screen. */
export function onScreen(): { plan: Planned | null; busy: boolean } {
  const p = planned.value
  return { plan: p?.load === load.value ? p : null, busy: busy.value }
}

export function here({ load: goods, plan }: Planned): Parcel {
  const d = doc.value
  // Vehicles travel as they were entered. What the law allows is worked out again at the other
  // end, perhaps for other roads.
  const fleet = goods.fleet.map(f => ({ ...f, vehicle: asBuilt(f.vehicle) }))
  return { load: { ...goods, fleet }, plan, nos: plan.vehicles.map((_, i) => i + 1), papers: d.papers, legal: d.legal, securing: d.securing, lang: lang.value }
}

/** Something to load at all: a plan can also say that nothing fits. */
export const hasLoad = (p: Pick<Parcel, 'plan'>) => p.plan.vehicles.some(v => v.groups.length)

/** Address of this page if it can carry a plan to another device: not inside another page
 *  that owns the address, not from a disk or an unnamed origin. */
export function base(at: Pick<Location, 'origin' | 'protocol' | 'pathname'> = location, inside = globalThis.window !== globalThis.window?.top): string | null {
  return inside || at.origin === 'null' || !/^https?:$/.test(at.protocol) ? null : at.origin + at.pathname
}

/** An address that only this computer understands. */
export const isLocal = (address: string) => /^https?:\/\/([\w-]+\.)*(localhost|127(\.\d+){3}|\[::1\])(?=[:/]|$)/.test(address)

/** The largest code that a phone still reads from 6 cm of paper. */
const MOST_VERSION = 25

/** Null when the plan is too large to be opened from a link. */
export const linkOf = (from: string, p: Parcel) => (fits(p) ? from + MARK + pack(p) : null)

/** Address of one vehicle and its code; no code when it would be too fine to read. */
export function codeOf(from: string, p: Parcel, vehicle: number): { link: string | null; code: Qr | null } {
  const link = linkOf(from, onlyVehicle(p, vehicle))
  return { link, code: link ? qr(link, { most: MOST_VERSION }) : null }
}

/** The program's own file (io/library.ts) with the plan as it would travel in a link. Like the
 *  link, it keeps the cost of the trip to itself. */
export function toFile(p: Parcel) {
  const d = docOf(p)
  return JSON.stringify({ [SLUG]: 1, saved: new Date().toISOString(), doc: { ...d, fleet: d.fleet.map(f => ({ ...f, cost: 0 })) }, plan: fits(p) ? pack(p) : undefined }, null, 1)
}

/** The plan out of such a file, or null. */
export async function fromFile(file: Blob): Promise<Parcel | null> {
  if (file.size > 5e6) return null
  try {
    const plan = JSON.parse(await file.text())?.plan, p = typeof plan === 'string' ? unpack(plan) : null
    return p && hasLoad(p) ? p : null
  } catch {
    return null
  }
}
