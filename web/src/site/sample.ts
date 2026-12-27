// The sample report of the site (ornek-rapor.pdf): the shipment in
// tools/sample-load.json, planned by the engine and printed by the report of the program.
// Made anew with every build of the site, so it never shows an older program. There is no
// browser here, so the first page has the side view where the program puts its 3D picture.
// tools/sample.mjs makes the files alone, to look at them.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { version } from '../../package.json'
import { underLaw } from '../data/legal'
import { LEGAL, RULES } from '../data/rules'
import { fromLibrary, LIBRARY } from '../data/vehicles'
import * as planner from '../engine/pkg/planner.js'
import { LANGS, type Lang } from '../i18n'
import type { Kind, Plan, Stats, Vec3 } from '../model'
import { compose, LOCALE, PARTS, type Job } from '../report/compose'
import { openFonts, type Fonts } from '../report/font'
import { writePdf } from '../report/pdf'
import { frontWall, optionsOf, readSecured } from '../report/securing'
import { layoutOf } from '../scene/layout'
import { PAPERS, type GoodsLoad } from '../state/doc'
import { grounded, legsOf, type Line } from '../ui/balance/statics'
import { NAME } from '../brand'
import shipment from '../../tools/sample-load.json'
import { now } from './calc/now'
import { SAMPLE_FILE } from './sample-file'

/** The search is given this many tries and no time limit, so that every computer that
 *  builds the site gets the same plan. */
const TRIES = 40_000
/** The box a visitor's own logo goes into. */
const LOGO = { w: 320, h: 160 }

function shipmentIn(l: Lang): GoodsLoad {
  const s = shipment
  const vehicle = underLaw(fromLibrary(LIBRARY.find(e => e.vehicle.id === s.vehicle)!, l), LEGAL)
  return {
    name: s.name[l], stops: s.stops.map(n => ({ name: n[l] })), fleet: [{ vehicle, count: null, cost: 0 }], rules: { ...RULES },
    items: s.items.map((i, k) => ({ id: `sample-${k + 1}`, name: i.name[l], kind: i.kind as Kind, size: i.size as Vec3, weight: i.weight, qty: i.qty, stop: i.stop, topLoad: i.topLoad, turn: 'upright', floorOnly: i.floorOnly === true, color: k })),
  }
}

let found: Plan | null = null
/** The same for every language: only the names differ. */
function plan(load: GoodsLoad): Plan {
  if (found) return found
  planner.initSync({ module: readFileSync('src/engine/pkg/planner_bg.wasm') })
  const search = new planner.LoadPlanner(JSON.stringify(load), 0)
  try {
    for (;;) {
      // Without a time to work for, one step is one piece of the search.
      const [, phase, , tries] = search.step(0)
      if (phase === 2 || tries >= TRIES) return (found = JSON.parse(search.plan()!) as Plan)
    }
  } finally { search.free() }
}

/** Everything the report of the program is made of, as its window puts it together
 *  (ui/dialogs/report.tsx), with a logo where the visitor puts his own. */
export function sampleJob(l: Lang): Job {
  const load = shipmentIn(l), made = plan(load), choices = shipment.securing
  const day = new Date()
  day.setHours(9, 0, 0, 0)
  const secure = (i: number, more = {}) => readSecured(now('securing', load, made.vehicles[i], { ...optionsOf(choices), ...more }))
  const answers = made.vehicles.map((_, i) => secure(i))
  const trip = made.vehicles.map(v => ({
    stats: legsOf(load, v.groups).slice(1).map(leg => now<Stats>('figures', load, { ...v, groups: leg.groups }) as Stats),
    lines: grounded(now<Line[]>('bounds', load.fleet[v.fleet].vehicle) as Line[]),
  }))
  return {
    load, plan: made, name: load.name!, legal: LEGAL, lang: l,
    papers: { ...PAPERS, no: shipment.papers.no[l], sender: shipment.papers.sender[l], date: new Intl.DateTimeFormat(LOCALE[l], { day: '2-digit', month: '2-digit', year: 'numeric' }).format(day) },
    parts: Object.fromEntries(PARTS.map(p => [p, true])) as Job['parts'], landscape: false,
    company: shipment.papers.sender[l], logo: { ...LOGO, jpeg: new Uint8Array(readFileSync('tools/sample-logo.jpg')) }, shot: null, outlines: load.fleet.map(f => layoutOf(f.vehicle)),
    securing: { choices, answers, open: answers.map((a, i) => (a && frontWall(a) > 0 ? secure(i, { walls: 'none' }) : null)) },
    trip, version, engine: now<string>('version') as string, at: day.getTime(),
  }
}

let fonts: Promise<Fonts> | null = null
export async function samplePdf(l: Lang): Promise<Uint8Array> {
  fonts ??= openFonts(async f => new Uint8Array(readFileSync(`src/report/fonts/${f}.ttf`)))
  const faces = await fonts, job = sampleJob(l), r = compose(job, faces)
  return writePdf(r.pages, faces, r.pictures, { title: r.title, author: job.company, subject: r.marks[0]?.title ?? '', creator: `${NAME} ${version}`, date: new Date(job.at), lang: LOCALE[l] }, r.marks)
}

export async function samples(): Promise<[file: string, pdf: Uint8Array][]> {
  const out: [string, Uint8Array][] = []
  for (const l of Object.keys(LANGS) as Lang[]) out.push([SAMPLE_FILE[l], await samplePdf(l)])
  return out
}
