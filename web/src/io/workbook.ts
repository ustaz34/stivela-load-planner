// The shipment as sheets of a workbook: goods, vehicles, axle loads and the loading order.
// The goods sheet has the headings that the import knows, so it can be changed and read in
// again. Words for the same things are those of the printed plan.
import { NAME } from '../brand'
import { AS_OF } from '../data/legal'
import { kg, num, metres } from '../format'
import { pick, strings } from '../i18n'
import { count, type AxleGroup, type Issue, type Turn, type Vehicle, type VehiclePlan } from '../model'
import { words as printed } from '../report/words'
import { shutOut } from '../ui/leftout'
import { askedShare, unweighed } from '../ui/balance/statics'
import type { Doc } from '../state/doc'
import type { Planned } from '../state/plan'
import { issueWords, say } from '../ui/issues'
import type { Look, OutCell, OutSheet } from './xlsx'

const words = strings({
  tr: {
    goods: 'Yük listesi', pallets: 'Paletler', pallet: 'Palet', number: 'Palet sayısı', perPallet: 'Bir palette', overall: 'Toplam parça', gross: 'Paletin ağırlığı (kg)', vehicles: 'Araçlar', order: 'Yükleme sırası', vehicle: (i: number) => `${i}. araç`, head: (i: number, type: string, n: string, kg: string) => `${i}. araç: ${type}, ${n} parça, ${kg}`, total: 'Toplam', yes: 'evet', stopNo: (i: number) => `${i}. durak`,
    name: 'Ad', qty: 'Adet', length: 'Uzunluk (cm)', width: 'Genişlik (cm)', height: 'Yükseklik (cm)', each: 'Birim ağırlık (kg)', all: 'Toplam ağırlık (kg)', volume: 'Toplam hacim (m³)', kind: 'Tür', turn: 'Nasıl çevrilebilir', topLoad: 'Üst yük sınırı (kg)', floor: 'Yalnızca tabana konur', stop: 'Durak',
    turns: { any: 'Her yöne', upright: 'Dik kalır', fixed: 'Hiç dönmez' } as Record<Turn, string>, loaded: 'Yüklenen', left: 'Dışarıda kalan', why: 'Neden', byHand: 'elle düzenleniyor, henüz araca konmadı',
    no: 'No', type: 'Araç', pieces: 'Parça', fill: 'Doluluk', cargo: 'Yük hacmi (m³)', mass: 'Yük (kg)', payload: 'Taşıma sınırı (kg)', used: 'Dolu boy (m)', free: 'Boş kalan boy (m)', checks: 'Sınırlar ve bulgular', within: 'Ağırlık ve dingil yükleri sınırları aşmıyor', light: 'Ağırlık taşıma sınırını aşmıyor', unweighed: (names: string) => `Ağırlığı girilmemiş kalem var: ${names}. Ağırlık sınırları tam denetlenemedi.`, noWeight: 'ağırlık girilmemiş',
    block: 'Blok', item: 'Mal', how: 'Diziliş', long: 'Parça boyu (cm)', wide: 'Parça eni (cm)', high: 'Parça yüksekliği (cm)', x: 'Ön duvardan (cm)', y: 'Sol duvardan (cm)', z: 'Tabandan (cm)', weight: 'Ağırlık (kg)',
    as: (side: number, high: number, rows: number) => [side > 1 && `${side} yan yana`, high > 1 && `${high} kat`, rows > 1 && `${rows} sıra`].filter(Boolean).join(', ') || 'tek parça',
    reading: 'Satırlar yükleme sırasındadır; blok numaraları yazdırılan plandakilerle aynıdır. Uzaklıklar bloğun ön duvara, sol duvara ve tabana bakan yüzüne kadardır. Sol taraf sürüş yönüne göredir. Parça ölçüleri araçtaki duruşuna göredir: boy araç boyunca, en araç enince.',
  },
  en: {
    goods: 'Goods', pallets: 'Pallets', pallet: 'Pallet', number: 'Number of pallets', perPallet: 'On one pallet', overall: 'Pieces in total', gross: 'Weight of the pallet (kg)', vehicles: 'Vehicles', order: 'Loading order', vehicle: i => `Vehicle ${i}`, head: (i, type, n, kg) => `Vehicle ${i}: ${type}, ${n} pieces, ${kg}`, total: 'Total', yes: 'yes', stopNo: i => `Stop ${i}`,
    name: 'Name', qty: 'Quantity', length: 'Length (cm)', width: 'Width (cm)', height: 'Height (cm)', each: 'Weight each (kg)', all: 'Total weight (kg)', volume: 'Total volume (m³)', kind: 'Type', turn: 'How it may be turned', topLoad: 'Load on top (kg)', floor: 'Must stand on the floor', stop: 'Stop',
    turns: { any: 'Any way', upright: 'Upright', fixed: 'Not at all' }, loaded: 'Loaded', left: 'Left out', why: 'Reason', byHand: 'being arranged by hand, not in a vehicle yet',
    no: 'No.', type: 'Vehicle', pieces: 'Pieces', fill: 'Filled', cargo: 'Cargo volume (m³)', mass: 'Cargo (kg)', payload: 'Payload limit (kg)', used: 'Length used (m)', free: 'Free length (m)', checks: 'Limits and findings', within: 'Weight and axle loads are within the limits', light: 'Weight is within the payload limit', unweighed: names => `Goods without a weight: ${names}. The weight limits could not be checked in full.`, noWeight: 'no weight given',
    block: 'Block', item: 'Goods', how: 'Arrangement', long: 'Piece length (cm)', wide: 'Piece width (cm)', high: 'Piece height (cm)', x: 'From front wall (cm)', y: 'From left wall (cm)', z: 'Above floor (cm)', weight: 'Weight (kg)',
    as: (side, high, rows) => [side > 1 && `${side} side by side`, high > 1 && `${high} high`, rows > 1 && `${rows} rows`].filter(Boolean).join(', ') || 'single piece',
    reading: 'The rows follow the loading order; block numbers are those of the printed plan. Distances go to the face of the block that looks towards the front wall, the left wall and the floor. Left is seen in driving direction. Pieces are measured as they stand in the vehicle: length along it, width across it.',
  },
  de: {
    goods: 'Ladung', pallets: 'Paletten', pallet: 'Palette', number: 'Zahl der Paletten', perPallet: 'Auf einer Palette', overall: 'Stück insgesamt', gross: 'Gewicht der Palette (kg)', vehicles: 'Fahrzeuge', order: 'Ladereihenfolge', vehicle: i => `Fahrzeug ${i}`, head: (i, type, n, kg) => `Fahrzeug ${i}: ${type}, ${n} Stück, ${kg}`, total: 'Summe', yes: 'ja', stopNo: i => `Stopp ${i}`,
    name: 'Name', qty: 'Menge', length: 'Länge (cm)', width: 'Breite (cm)', height: 'Höhe (cm)', each: 'Gewicht je Stück (kg)', all: 'Gesamtgewicht (kg)', volume: 'Gesamtvolumen (m³)', kind: 'Art', turn: 'Darf gedreht werden', topLoad: 'Auflast (kg)', floor: 'Muss auf dem Boden stehen', stop: 'Stopp',
    turns: { any: 'Beliebig', upright: 'Aufrecht', fixed: 'Gar nicht' }, loaded: 'Verladen', left: 'Nicht verladen', why: 'Grund', byHand: 'wird von Hand angeordnet, noch in keinem Fahrzeug',
    no: 'Nr.', type: 'Fahrzeug', pieces: 'Stück', fill: 'Füllgrad', cargo: 'Ladevolumen (m³)', mass: 'Ladung (kg)', payload: 'Nutzlast (kg)', used: 'Belegte Länge (m)', free: 'Freie Länge (m)', checks: 'Grenzen und Befunde', within: 'Gewicht und Achslasten innerhalb der Grenzen', light: 'Gewicht innerhalb der Nutzlast', unweighed: names => `Ware ohne Gewicht: ${names}. Die Gewichtsgrenzen ließen sich nicht vollständig prüfen.`, noWeight: 'Gewicht fehlt',
    block: 'Block', item: 'Ware', how: 'Anordnung', long: 'Stücklänge (cm)', wide: 'Stückbreite (cm)', high: 'Stückhöhe (cm)', x: 'Ab Stirnwand (cm)', y: 'Ab linker Wand (cm)', z: 'Über Boden (cm)', weight: 'Gewicht (kg)',
    as: (side, high, rows) => [side > 1 && `${side} nebeneinander`, high > 1 && `${high} hoch`, rows > 1 && `${rows} Reihen`].filter(Boolean).join(', ') || 'Einzelstück',
    reading: 'Die Zeilen folgen der Ladereihenfolge; die Blocknummern sind die des gedruckten Plans. Gemessen wird bis zu der Seite des Blocks, die zur Stirnwand, zur linken Wand und zum Boden zeigt. Links gilt in Fahrtrichtung. Die Stückmaße gelten so, wie das Stück im Fahrzeug steht: Länge in Fahrzeuglängsrichtung, Breite quer dazu.',
  },
})

/** More vehicles than this share one sheet for the loading order. */
export const SPLIT = 30

export interface Wanted { goods: boolean; vehicles: boolean; order: boolean }
export interface Workbook { sheets: OutSheet[]; /** For the head of the printed pages and the file name. */ title: string }

/** The fewest decimals that show all of these numbers, three at most. */
const lookOf = (values: Iterable<number>): Look => {
  let d = 0
  for (const v of values) while (d < 3 && Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) > 1e-6) d++
  return (['int', 'one', 'two', 'three'] as const)[d]
}
/** Millimetres as centimetres; nothing for a size that is missing. */
const cm = (mm: number) => (mm ? mm / 10 : null)
const over = (v: number, limit: number) => limit > 0 && v > limit + 0.5
/** Whole kilograms, red when over the limit. */
const mark = (v: number, limit: number): OutCell => (over(v, limit) ? { v: Math.round(v), bad: true } : Math.round(v))

/** `p` must be a plan for these goods, or null. `byHand`: blocks are still being moved, so what
 *  is outside was taken out and has not failed to fit. `firm` is the name typed for the
 *  papers; it stands above the line that says what made the file. */
export function workbook(d: Doc, p: Planned | null, want: Wanted, now = new Date(), byHand = false, firm = ''): Workbook {
  const w = words(), o = printed(), name = d.name.trim() || o.unnamed, no = d.papers.no.trim()
  const when = new Intl.DateTimeFormat(pick({ tr: 'tr-TR', en: 'en-GB', de: 'de-DE' }), { dateStyle: 'medium', timeStyle: 'short' }).format(now)
  const made = `${o.made(NAME)}, ${when}`
  const end = [...(firm ? [firm] : []), made]
  const planned = !!p && (want.vehicles || want.order)
  return {
    title: `${planned ? o.title : w.goods}${no ? ` ${no}` : ''}: ${name}`,
    sheets: [
      ...(want.goods ? [goods(d, p, end, byHand), ...pallets(d, end)] : []),
      ...(p?.plan.vehicles.length && want.vehicles ? vehicles(d, p, end) : []),
      ...(p?.plan.vehicles.length && want.order ? order(p, [o.aid, ...end]) : []),
    ],
  }
}

function goods(d: Doc, p: Planned | null, notes: string[], byHand: boolean): OutSheet {
  // In the order of unloading: the import takes the order of the stops from the order of the rows.
  const w = words(), o = printed(), items = d.items.filter(i => i.name.trim() || i.qty || i.size.some(Boolean)).sort((a, b) => a.stop - b.stop)
  const left = new Map<string, { n: number; why: string }>()
  p?.plan.left.forEach(l => {
    const id = p.load.items[l.item]?.id ?? '', e = left.get(id), door = l.reason === 'tooBig' ? shutOut(p.load, l.item) : null
    const why = byHand && l.reason === 'noRoom' ? w.byHand : door ? o.shut(`${metres(door[0])} × ${metres(door[1])}`) : o.leftWhy[l.reason]
    left.set(id, { n: (e?.n ?? 0) + l.qty, why: [e?.why, why].filter(Boolean).join(', ') })
  })
  const size = lookOf(items.flatMap(i => i.size.map(v => v / 10))), mass = lookOf(items.map(i => i.weight)), top = lookOf(items.map(i => i.topLoad ?? 0))
  return {
    name: w.goods, total: w.total, notes,
    columns: [
      { title: w.name }, { title: w.qty, look: 'int', sum: true }, { title: w.length, look: size }, { title: w.width, look: size }, { title: w.height, look: size },
      { title: w.each, look: mass }, { title: w.all, look: mass, sum: true }, { title: w.volume, look: 'three', sum: true },
      { title: w.kind }, { title: w.turn }, { title: w.topLoad, look: top }, { title: w.floor },
      ...(d.stops.length ? [{ title: w.stop }] : []),
      ...(left.size ? [{ title: w.loaded, look: 'int' as const, sum: true }, { title: w.left, look: 'int' as const, sum: true }, { title: w.why }] : []),
    ],
    rows: items.map((i): OutCell[] => {
      const out = left.get(i.id)
      return [
        i.name.trim() || o.nameless, i.qty || null, cm(i.size[0]), cm(i.size[1]), cm(i.size[2]), i.weight || null, i.qty * i.weight || null, (i.qty * i.size[0] * i.size[1] * i.size[2]) / 1e9 || null,
        o.kind[i.kind], w.turns[i.turn], i.topLoad, i.floorOnly ? w.yes : null,
        ...(d.stops.length ? [stopName(d.stops, i.stop)] : []),
        ...(left.size ? [i.qty - (out?.n ?? 0), out ? { v: out.n, bad: true as const } : null, out?.why ?? null] : []),
      ]
    }),
  }
}

/** What stands on the pallets that the program built, one line per kind of goods. */
function pallets(d: Doc, end: string[]): OutSheet[] {
  const w = words(), o = printed(), rows = d.items.filter(i => i.built && i.qty > 0)
  if (!rows.length) return []
  const all = rows.flatMap(i => i.built!.goods), size = lookOf([...rows, ...all].flatMap(i => i.size.map(v => v / 10))), mass = lookOf([...rows, ...all].map(i => i.weight))
  return [{
    name: w.pallets, total: w.total, notes: end,
    columns: [
      { title: w.pallet }, { title: w.number, look: 'int', sum: true }, { title: w.gross, look: mass }, { title: w.item }, { title: w.perPallet, look: 'int' }, { title: w.overall, look: 'int', sum: true },
      { title: w.length, look: size }, { title: w.width, look: size }, { title: w.height, look: size }, { title: w.each, look: mass }, ...(d.stops.length ? [{ title: w.stop }] : []),
    ],
    // Facts of the pallet stand in its first line only, so that the sums are right.
    rows: rows.flatMap(i => i.built!.goods.map((g, k): OutCell[] => [
      i.name.trim() || o.nameless, k ? null : i.qty, k ? null : i.weight, g.name.trim() || o.nameless, g.qty, g.qty * i.qty, ...g.size.map(cm), g.weight || null, ...(d.stops.length ? [stopName(d.stops, i.stop)] : []),
    ])),
  }]
}

const stopName = (stops: { name: string }[], i: number) => { i = Math.min(i, stops.length - 1); return stops[i].name.trim() || words().stopNo(i + 1) }

/** What the engine found, and what the figures of the sheet show by themselves. */
function findings({ stats: s }: VehiclePlan, t: Vehicle): Issue[] {
  const all = [...s.issues], driven = s.axles.find(a => a.group === 'drive' || a.group === 'rear'), gross = s.axles.find(a => a.group === 'gross')
  const add = (code: Issue['code'], severity: Issue['severity'], value: number, limit: number, axle?: AxleGroup) => { if (!s.issues.some(i => i.code === code && i.axle === axle)) all.push({ code, severity, groups: [], value, limit, axle }) }
  if (over(s.weight, t.payload)) add('weight', 'error', s.weight, t.payload)
  for (const a of s.axles) if (over(a.load, a.max)) add('axle', 'error', a.load, a.max, a.group)
  const least = t.axles.type === 'none' || !gross ? 0 : askedShare(s, t.axles.leastDrive ?? 0).share * gross.load
  if (driven && least > driven.load + 0.5) add('axleLight', 'warning', driven.load, least, driven.group)
  return all
}

const AXLES: AxleGroup[] = ['steer', 'front', 'drive', 'rear', 'trailer', 'kingpin', 'gross']

/** One line per vehicle, and one per axle where the vehicle has any. */
function vehicles(d: Doc, p: Planned, end: string[]): OutSheet[] {
  const w = words(), o = printed(), names = issueWords().axles, all = p.plan.vehicles
  const type = (v: VehiclePlan) => p.load.fleet[v.fleet].vehicle
  // Tractor and rigid truck both have a front axle: one column.
  const axles = [...new Set(AXLES.filter(g => all.some(v => v.stats.axles.some(a => a.group === g))).map(g => names[g]))]
  const mass = lookOf(all.map(v => v.stats.weight))
  const lawful = all.some(v => type(v).kind !== 'van' && type(v).axles.type !== 'none')
  const basis = lawful ? o.basisLimits[1](o.law[d.legal], new Intl.DateTimeFormat(pick({ tr: 'tr-TR', en: 'en-GB', de: 'de-DE' }), { dateStyle: 'medium' }).format(new Date(AS_OF))) : o.ownLimits
  const checked = (v: VehiclePlan): OutCell => {
    const found = findings(v, type(v))
    const text = found.map(i => say(i, type(v), v.stats) + (i.groups.length ? o.at(i.groups.slice(0, 8).map(g => g + 1).join(', ') + (i.groups.length > 8 ? ' …' : '')) : '')).join('; ')
    // Without every weight nobody can say that the limits are kept.
    const unknown = unweighed(p.load.items, v.groups).map(n => n.trim() || o.nameless)
    if (unknown.length) return { v: [w.unweighed(unknown.slice(0, 3).join(', ') + (unknown.length > 3 ? ` +${num(unknown.length - 3)}` : '')), text].filter(Boolean).join(' '), bad: true }
    return !text ? (v.stats.axles.length ? w.within : w.light) : found.some(i => i.severity === 'error') ? { v: text, bad: true } : text
  }
  const sheets: OutSheet[] = [{
    name: w.vehicles, total: w.total, notes: [o.aid, basis, ...end],
    columns: [
      { title: w.no, look: 'int' }, { title: w.type }, { title: w.pieces, look: 'int', sum: true }, { title: w.fill, look: 'pct' }, { title: w.cargo, look: 'two', sum: true },
      { title: w.mass, look: mass, sum: true }, { title: w.payload, look: 'int' }, { title: w.used, look: 'two' }, { title: w.free, look: 'two' },
      ...axles.map(a => ({ title: `${a} (kg)`, look: 'int' as const })), { title: w.checks },
    ],
    rows: all.map((v, i) => {
      const t = type(v), s = v.stats
      return [
        i + 1, t.name, s.pieces, s.fill, s.volume, over(s.weight, t.payload) ? { v: s.weight, bad: true } : s.weight || null, t.payload, s.length / 1000, (t.inner[0] - s.length) / 1000,
        ...axles.map(name => { const a = s.axles.find(a => names[a.group] === name); return a ? mark(a.load, a.max) : null }), checked(v),
      ]
    }),
  }]
  const lines = all.flatMap((v, i) => v.stats.axles.map((a): OutCell[] => [
    i + 1, type(v).name, names[a.group] + (a.group === 'gross' ? '' : o.axleCount(a.axles)), Math.round(a.empty), mark(a.load, a.max), a.max > 0 ? a.max : null, a.max > 0 ? a.load / a.max : null,
  ]))
  if (lines.length) sheets.push({
    name: o.axles, notes: [o.aid, o.basisAxles[1](p.load.rules.useAxles), basis, ...end], rows: lines,
    columns: [{ title: w.no, look: 'int' }, { title: w.type }, { title: o.axleHead.group }, { title: o.axleHead.empty, look: 'int' }, { title: o.axleHead.load, look: 'int' }, { title: o.axleHead.limit, look: 'int' }, { title: o.axleHead.share, look: 'pct' }],
  })
  return sheets
}

/** The blocks in the order they go in; a sheet for every vehicle, so that each can be printed. */
function order({ load, plan }: Planned, end: string[]): OutSheet[] {
  const w = words(), o = printed(), all = plan.vehicles, { items, stops, rules } = load, apart = all.length <= SPLIT
  const groups = all.flatMap(v => v.groups), gap = (a: number) => (a < 2 ? rules.gap : 0)
  const place = lookOf(groups.flatMap(g => g.pos.map(v => v / 10))), size = lookOf(groups.flatMap(g => g.unit.map((v, a) => (v - gap(a)) / 10))), mass = lookOf(groups.map(g => count(g) * items[g.item].weight))
  const columns: OutSheet['columns'] = [
    { title: w.block, look: 'int' }, { title: w.item }, { title: w.pieces, look: 'int', sum: true }, { title: w.how }, { title: w.long, look: size }, { title: w.wide, look: size }, { title: w.high, look: size },
    { title: w.x, look: place }, { title: w.y, look: place }, { title: w.z, look: place }, ...(stops.length ? [{ title: w.stop }] : []), { title: w.weight, look: mass, sum: true },
  ]
  const rows = (v: VehiclePlan) => v.groups.map((g, k): OutCell[] => {
    const i = items[g.item], n = count(g)
    return [k + 1, i.name.trim() || o.nameless, n, w.as(g.n[1], g.n[2], g.n[0]), ...g.unit.map((s, a) => (s - gap(a)) / 10), ...g.pos.map(s => s / 10), ...(stops.length ? [stopName(stops, i.stop)] : []), n * i.weight || null]
  })
  const notes = [w.reading, ...end]
  if (!apart) return [{ name: w.order, total: w.total, notes, columns: [{ title: w.type, look: 'int' }, ...columns], rows: all.flatMap((v, i) => rows(v).map(r => [i + 1, ...r])) }]
  return all.map((v, i) => {
    const t = load.fleet[v.fleet].vehicle
    return { name: all.length > 1 ? w.vehicle(i + 1) : w.order, head: w.head(i + 1, t.name, num(v.stats.pieces), v.stats.weight ? kg(v.stats.weight) : w.noWeight), total: w.total, notes, columns, rows: rows(v) }
  })
}
