// What the trailer page shows: the program's vehicles, the openings their makers give, the
// limits of Turkish law, and counts worked out by the engine.
import { RULES } from '../../../data/rules'
import type { Capacity } from '../../../state/advice'
import { listed, vehicle } from '../../calc/fleet'
import { now } from '../../calc/now'

/** Where the figures of the trailer table stand, read 25.12.2026. Each address holds at least
 *  one of them (research/araclar.json has the sentence). Counts of pallets and cartons, volume
 *  and the load on the road are worked out here and have no source of their own. */
const SCHWARZ = 'https://schwarzmueller.com/en/vehicles/platform-vehicles/'
const KASS = 'https://WWW.AUTOHRVATSKA.HR/EasyEdit/UserFiles/Catalogs/Kassbohrer%20cerade.pdf'
export const SOURCES: [what: string, links: [name: string, address: string][]][] = [
  ['Tenteli', [
    ['Kässbohrer (boy, en, boş ağırlık)', KASS],
    ['Schmitz Cargobull (yandan yükleme)', 'https://www.cargobull.com/-/media/project/scb-sites/scb-global-site/media-center-en/brief-information-scs-universal--kp.pdf'],
    ['Schwarzmüller (arka kapı)', `${SCHWARZ}power-line-general-cargo/3-axle-power-line-sliding-tarpaulin-platform-semitrailer/`],
  ]],
  ['Mega', [
    ['Kässbohrer (boy, en)', KASS],
    ['Schwarzmüller büyük hacimli (yükseklik, arka kapı)', `${SCHWARZ}power-line-mega/3-axle-large-scale-sliding-tarpaulin-platform-semitrailer/`],
    ['Schwarzmüller mega (boş ağırlık)', `${SCHWARZ}power-line-mega/3-axle-mega-sliding-tarpaulin-platform-semitrailer/`],
    ['Krone Mega Liner (yandan yükleme)', 'https://www.krone-trailer.com/en/products/curtain-semitrailer/mega-liner/'],
  ]],
  ['Frigo', [
    ['Krone Cool Liner (iç ölçü, ünitesiz ağırlık)', 'https://www.krone-trailer.com/en/products/refrigerated-semi-trailer/cool-liner/'],
    ['Schmitz Cargobull (arka kapı)', 'https://www.cargobull.com/-/media/project/scb-sites/scb-global-site/media-center-en/brief-information-sko-cool-smart-executive-plus.pdf'],
    ['Thermo King ürün kılavuzu (soğutma ünitesinin ağırlığı)', 'https://swissclima.ch/files/thermoking/pdf/Product-Guide_2022_EN.pdf'],
  ]],
  ['Kapalı kasa', [
    ['Krone Dry Liner', 'https://www.krone-trailer.com/en/products/dry-freight-semi-trailer/dry-liner/'],
    ['Krone Dry Liner veri sayfası (arka kapının eni)', 'https://www.krone-trailer.com/fileadmin/media/downloads/EN/Trockenfracht-Sattelauflieger/Datenblaetter/Dry_Liner/Dry_Liner41-STLI_EN.pdf'],
  ]],
]

/** What the library does not hold: openings in mm from the documents above. `side`: height under the outer roof beam of a curtainsider.
 *  `rear`: the opening between the rear posts. */
export const TRAILERS: { id: string; short: string; side: number | null; rear: [number, number] }[] = [
  { id: 'semi-tente-136', short: 'Tenteli', side: 2600, rear: [2480, 2620] },
  { id: 'semi-mega-136', short: 'Mega', side: 2595, rear: [2480, 2760] },
  { id: 'semi-frigo-1331', short: 'Frigo', side: null, rear: [2460, 2630] },
  { id: 'semi-kutu-1362', short: 'Kapalı kasa', side: null, rear: [2460, 2650] },
]
export const TRUCKS = [
  { id: 'rigid-2ax-8t5', axles: 2, example: false }, { id: 'rigid-2ax-12t', axles: 2, example: false }, { id: 'rigid-2ax-16t', axles: 2, example: false },
  { id: 'rigid-2ax-18t', axles: 2, example: false }, { id: 'rigid-3ax-26t', axles: 3, example: false }, { id: 'rigid-3ax-26t-uzun', axles: 3, example: true },
  { id: 'rigid-4ax-32t-daf', axles: 4, example: true },
]
export const VANS = [
  'van-transit-uzun-ot-fwd', 'van-transit-jumbo-yt-rwd', 'van-ducato-l3h2', 'van-ducato-l4h3', 'van-master-l3h2', 'van-crafter-uzun-yt-fwd', 'van-sprinter-uzun-rwd',
  'van-sprinter-ekstra-uzun-41t',
]

export const CARTON = { size: [600, 400, 400] as [number, number, number], weight: 10 }

async function counts(id: string) {
  const v = vehicle(id), rules = RULES
  const floor = (w: number) => now<Capacity>('capacity', v, rules, { size: [1200, w, 1000], weight: 100, turn: 'upright', topLoad: null, floorOnly: true })
  return {
    euro: (await floor(800)).count, industrial: (await floor(1000)).count,
    cartons: (await now<Capacity>('capacity', v, rules, { ...CARTON, turn: 'upright', topLoad: null, floorOnly: false })).count,
  }
}

async function of(id: string) {
  const v = listed(id)
  return { id, inner: v.inner, door: v.door, blocked: v.blocked, tare: v.tare, load: vehicle(id).payload, volume: (v.inner[0] * v.inner[1] * v.inner[2]) / 1e9, ...(await counts(id)) }
}

export async function road() {
  return {
    trailers: await Promise.all(TRAILERS.map(async t => ({ ...(await of(t.id)), ...t }))),
    trucks: await Promise.all(TRUCKS.map(async t => ({ ...(await of(t.id)), ...t }))),
    vans: await Promise.all(VANS.map(of)),
  }
}
export type Road = Awaited<ReturnType<typeof road>>

/** Most outer sizes by KTY article 128 (read 25.12.2026), mm. */
export const LAW = { width: 2550, reefer: 2600, height: 4000, truck: 12_000, trailer: 12_000, semi: 16_500, drawbar: 18_750 }
