// What a shipment keeps under `securing`, by the names the engine reads. Panel, report and
// braking test all read the choices here, so that they calculate with the same ones.
import type { Securing as Kept } from '../../state/doc'
import type { Floor, Leg, RuleSet } from './answer'

export interface Options {
  rules: RuleSet
  legs: Leg[]
  walls: string
  front: number
  side: number
  rear: number
  lowFront: number
  lowSide: number
  old: boolean
  testLoad: number
  pair: string
  mu: number
  floor: Floor
  clean: boolean
  mats: 'none' | 'floor' | 'all'
  stf: number
  lc: number
  point: number
  frame: boolean
  bar: number
  loops: number
  fillFront: boolean
  fillSide: boolean
  fillRear: boolean
}

const LEGS: Leg[] = ['road', 'rail', 'seaA', 'seaB', 'seaC']
const among = (...all: unknown[]) => (v: unknown) => all.includes(v)
const within = (least: number, most: number) => (v: unknown) => typeof v === 'number' && v >= least && v <= most
const yes = (v: unknown) => typeof v === 'boolean'
const name = (v: unknown) => typeof v === 'string' && /^\w{1,40}$/.test(v)
const split = (v: string) => v.split(/[\s,+]+/).filter(Boolean)

/** Limits of what can be typed in and of what files and links may bring. */
export const LIMITS = { share: [0, 2], testLoad: [0, 1e5], mu: [0.05, 1], stf: [50, 2000], lc: [100, 20000], force: [0, 1e4] } as const
const share = within(...LIMITS.share), force = within(...LIMITS.force)

const SOUND: Record<keyof Options, (v: unknown) => boolean> = {
  rules: among('en', 'ctu', 'vdi'), legs: v => typeof v === 'string' && split(v).length > 0 && split(v).every(l => (LEGS as string[]).includes(l)),
  walls: name, front: share, side: share, rear: share, lowFront: share, lowSide: share, old: yes, testLoad: within(...LIMITS.testLoad),
  pair: name, mu: within(...LIMITS.mu), floor: among('plywood', 'aluminium', 'steel'), clean: yes, mats: among('none', 'floor', 'all'),
  stf: within(...LIMITS.stf), lc: within(...LIMITS.lc), point: force, frame: yes, bar: force, loops: among(0, 1, 2), fillFront: yes, fillSide: yes, fillRear: yes,
}

/** The choices as the engine wants them; what is missing it decides itself. */
export function read(kept: Kept): Partial<Options> {
  const o: Record<string, unknown> = {}
  for (const k of Object.keys(SOUND) as (keyof Options)[]) if (SOUND[k](kept[k])) o[k] = k === 'legs' ? LEGS.filter(l => split(kept.legs as string).includes(l)) : kept[k]
  return o as Partial<Options>
}

/** Names of choices that this version does not know or that make no sense: from a newer
 *  version, or from a file somebody wrote by hand. `read` leaves them out. */
export const strange = (kept: Kept) => Object.keys(kept).filter(k => kept[k] !== '' && !(Object.hasOwn(SOUND, k) && SOUND[k as keyof Options](kept[k])))
