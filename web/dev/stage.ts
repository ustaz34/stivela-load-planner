// Test page for the 3D view: /dev/stage.html?view=iso&kind=semi&t=3&dark=1
// `kind` is one of the names below or the id of a library vehicle.
import '../src/styles/fonts.css'
import { DARK, LIGHT, Stage, type ViewName } from '../src/scene/stage'
import { fromLibrary, LIBRARY } from '../src/data/vehicles'
import type { Load, Plan, Vehicle } from '../src/model'

const q = new URLSearchParams(location.search)
const load: Load = await (await fetch('./load.json')).json()
load.items.forEach((it, i) => { it.kind ??= i === 1 && q.has('mix') ? 'pallet' : i === 2 && q.has('mix') ? 'crate' : i === 5 && q.has('mix') ? 'drum' : 'carton'; it.turn ??= 'upright'; it.topLoad ??= null })
const plan: Plan = await (await fetch('./plan.json')).json()
await Promise.all(['700 40px "Sofia Sans Condensed"', '800 40px "Sofia Sans Condensed"'].map(f => document.fonts.load(f, 'ĞÜŞİÖÇ0123')))

const base = load.fleet[0].vehicle
const kinds: Record<string, Vehicle> = {
  semi: base,
  container: { ...base, kind: 'container', inner: [12032, 2352, 2698], door: [2340, 2585], axles: { type: 'none' } },
  short: { ...base, kind: 'container', inner: [5898, 2352, 2393], door: [2340, 2280], axles: { type: 'none' } },
  rigid: { ...base, kind: 'rigid', inner: [7200, 2450, 2500], door: null, axles: { type: 'none' } },
  van: { ...base, kind: 'van', inner: [4300, 1780, 1900], door: [1550, 1840], axles: { type: 'none' }, blocked: [[2300, 0, 0, 900, 200, 260], [2300, 1580, 0, 900, 200, 260]] },
}
const colors = ['#C49A6C', '#E7E1D6', '#D2A03E', '#A9503B', '#7E8450', '#3F7C7A', '#4B4F5A', '#CF8E7B', '#8DAEC6', '#7B4B63', '#B9793F', '#DBC6A0']
const stage = new Stage(document.getElementById('c') as HTMLCanvasElement)
stage.theme(q.has('dark') ? DARK : LIGHT)
stage.setNames('ÖN', 'KAPI')
function show(kind: string, mix = false, n = 0, empty = false) {
  const entry = LIBRARY.find(e => e.vehicle.id === kind)
  const v = entry ? fromLibrary(entry, 'tr') : kinds[kind]
  load.items.forEach((it, i) => { it.kind = !mix ? 'carton' : i === 1 ? 'pallet' : i === 2 ? 'crate' : i === 5 ? 'drum' : 'carton' })
  stage.setVehicle(v)
  let gs = (plan.vehicles[n] ?? plan.vehicles[0]).groups
  let items = load.items
  if (mix) {
    items = [
      { ...items[0], name: 'Bornoz' }, { ...items[1], name: 'Paletli', size: [1200, 800, 1500], weight: 420, kind: 'pallet', turn: 'upright' },
      { ...items[2], name: 'Makine', size: [1600, 1100, 1300], weight: 780, kind: 'crate', turn: 'upright' }, { ...items[3], name: 'Yağ', size: [580, 580, 880], weight: 190, kind: 'drum', turn: 'upright' },
    ]
    gs = [
      { item: 1, pos: [0, 0, 0], unit: [800, 1200, 1500], n: [3, 2, 1] }, { item: 2, pos: [2450, 40, 0], unit: [1600, 1100, 1300], n: [2, 2, 1] },
      { item: 0, pos: [2450, 40, 1300], unit: [600, 400, 400], n: [5, 5, 2] }, { item: 3, pos: [5700, 60, 0], unit: [580, 580, 880], n: [3, 4, 1] },
      { item: 1, pos: [7500, 0, 0], unit: [1200, 800, 1500], n: [2, 3, 1] },
    ]
  }
  gs = gs.filter(g => g.pos.every((p, i) => p + g.unit[i] * g.n[i] <= v.inner[i]))
  stage.setCargo(items, empty ? [] : gs, colors, false)
  stage.cargo.setStep(Infinity)
}
show(q.get('kind') ?? 'semi', q.has('mix'), Number(q.get('n') ?? 0), q.has('empty'))
if (q.has('t')) stage.cargo.setStep(Number(q.get('t')))
stage.fly((q.get('view') ?? 'iso') as ViewName, 0)
Object.assign(window, { show })
Object.assign(window, { stage })
document.title = 'ready'
