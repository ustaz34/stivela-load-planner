// Sample shipments. Sizes and weights of the goods come from published packing data
// (research/kaynaklar.md); quantities, places and the shipments are invented.
import { lang, type Lang } from '../i18n'
import type { Kind, Turn, Vec3 } from '../model'
import { PAPERS, RULES, type Doc, type Goods } from '../state/doc'
import { fromLibrary, LIBRARY } from './vehicles'

type Words = Record<Lang, string>
type Row = [names: Words, size: Vec3, weight: number, qty: number, stop: number, topLoad: number | null, turn?: Turn, kind?: Kind]

export interface Sample {
  id: string
  names: Words
  vehicle: string
  cost: number
  stops: Words[]
  rows: Row[]
  /** Choices of the securing calculation under which straps hold the load. */
  securing?: Doc['securing']
}

const same = (s: string): Words => ({ tr: s, en: s, de: s })

/** The other kind of load: heavy long before it is high. It brings the driven axle to its limit
 *  and needs its straps counted. */
export const TILES: Sample = {
  id: 'tiles', names: { tr: 'Örnek: paletli karo, iki durak', en: 'Sample: tiles on pallets, two stops', de: 'Beispiel: Fliesen auf Paletten, zwei Stopps' },
  vehicle: 'semi-tente-136', cost: 4200, stops: [same('Nürnberg'), same('Hamburg')], securing: { mats: 'floor', stf: 500 },
  rows: [
    [{ tr: 'Karo 60×60, bej', en: 'Tiles 60×60, beige', de: 'Fliesen 60×60, beige' }, [1200, 800, 750], 925, 14, 1, 0, 'upright', 'pallet'],
    [{ tr: 'Karo 60×60, gri', en: 'Tiles 60×60, grey', de: 'Fliesen 60×60, grau' }, [1200, 800, 750], 925, 10, 0, 0, 'upright', 'pallet'],
  ],
}

export const SAMPLES: Sample[] = [
  {
    id: 'textile', names: { tr: 'Örnek: tekstil, Almanya, iki durak', en: 'Sample: textiles to Germany, two stops', de: 'Beispiel: Textilien, zwei Stopps' },
    vehicle: 'semi-tente-136', cost: 4200, stops: [same('Nürnberg'), same('Hamburg')],
    rows: [
      [{ tr: 'Tişört', en: 'T-shirts', de: 'T-Shirts' }, [600, 400, 350], 15, 270, 1, 86],
      [{ tr: 'Sweatshirt', en: 'Sweatshirts', de: 'Sweatshirts' }, [600, 400, 400], 12, 156, 1, 86],
      [{ tr: 'Havlu', en: 'Towels', de: 'Handtücher' }, [600, 400, 400], 16, 96, 1, 86],
      [{ tr: 'Nevresim takımı', en: 'Bed linen sets', de: 'Bettwäsche' }, [600, 400, 300], 10, 168, 0, 86],
      [{ tr: 'Kot pantolon', en: 'Jeans', de: 'Jeans' }, [600, 400, 300], 13, 230, 0, 86],
      [{ tr: 'Çorap ve kemer', en: 'Socks and belts', de: 'Socken und Gürtel' }, [400, 300, 300], 5, 140, 0, 36],
    ],
  },
  {
    id: 'appliances', names: { tr: 'Örnek: beyaz eşya, 40’ konteyner', en: 'Sample: appliances, 40’ container', de: 'Beispiel: Haushaltsgeräte, 40’-Container' },
    vehicle: 'cnt-40hc', cost: 1450, stops: [],
    rows: [
      [{ tr: 'Buzdolabı 191 cm', en: 'Fridge-freezer 191 cm', de: 'Kühl-Gefrier-Kombi 191 cm' }, [630, 580, 1910], 59, 32, 0, 0],
      [{ tr: 'Çamaşır makinesi 8 kg', en: 'Washing machine 8 kg', de: 'Waschmaschine 8 kg' }, [650, 600, 880], 71, 27, 0, 142],
      [{ tr: 'Bulaşık makinesi 60 cm', en: 'Dishwasher 60 cm', de: 'Geschirrspüler 60 cm' }, [661, 644, 889], 45.6, 18, 0, 91],
      [{ tr: 'Kurutma makinesi 8 kg', en: 'Tumble dryer 8 kg', de: 'Wäschetrockner 8 kg' }, [650, 585, 880], 41.5, 12, 0, 83],
      [{ tr: 'Ankastre fırın', en: 'Built-in oven', de: 'Einbaubackofen' }, [660, 660, 655], 33.2, 12, 0, 99],
      [{ tr: 'Ankastre ocak', en: 'Built-in hob', de: 'Einbaukochfeld' }, [670, 610, 180], 12.4, 24, 0, 86],
      [{ tr: 'Mikrodalga fırın', en: 'Microwave oven', de: 'Mikrowelle' }, [578, 568, 340], 20.8, 20, 0, 83],
      [{ tr: 'Tost makinesi, 4’lü koli', en: 'Toasters, carton of 4', de: 'Toaster, 4er-Karton' }, [600, 410, 330], 13.6, 65, 0, 62, 'any'],
      [{ tr: 'Kahve makinesi, 2’li koli', en: 'Coffee makers, carton of 2', de: 'Kaffeemaschinen, 2er-Karton' }, [348, 330, 520], 9, 30, 0, 51],
      [{ tr: 'Elektrikli süpürge', en: 'Vacuum cleaner', de: 'Staubsauger' }, [570, 365, 380], 9.6, 12, 0, 60, 'any'],
    ],
  },
  {
    id: 'fruit', names: { tr: 'Örnek: paletli meyve, frigorifik', en: 'Sample: palletised fruit, reefer', de: 'Beispiel: Obst auf Paletten, Kühlzug' },
    vehicle: 'semi-frigo-1331', cost: 4900, stops: [],
    rows: [
      [{ tr: 'Portakal, 40 koli', en: 'Oranges, 40 cartons', de: 'Orangen, 40 Kartons' }, [1200, 800, 1944], 697, 15, 0, 0, 'upright', 'pallet'],
      [{ tr: 'Mandalina, 64 koli', en: 'Mandarins, 64 cartons', de: 'Mandarinen, 64 Kartons' }, [1200, 800, 1584], 697, 10, 0, 0, 'upright', 'pallet'],
      [{ tr: 'Nar, 78 koli', en: 'Pomegranates, 78 cartons', de: 'Granatäpfel, 78 Kartons' }, [1200, 800, 1834], 415, 8, 0, 0, 'upright', 'pallet'],
    ],
  },
  TILES,
]

export function open(s: Sample, l: Lang = lang.peek()): Doc {
  const entry = LIBRARY.find(e => e.vehicle.id === s.vehicle) ?? LIBRARY[0]
  return {
    name: s.names[l],
    items: s.rows.map(([names, size, weight, qty, stop, topLoad, turn = 'upright', kind = 'carton'], i): Goods => ({
      id: `${s.id}-${i + 1}`, name: names[l], size: [...size], weight, qty, stop, topLoad, turn, kind, floorOnly: false, color: i,
    })),
    stops: s.stops.map(n => ({ name: n[l] })),
    fleet: [{ vehicle: fromLibrary(entry, l), count: null, cost: s.cost }],
    rules: { ...RULES }, papers: { ...PAPERS }, legal: 'TR+EU', securing: { ...s.securing }, loaded: [],
  }
}

/** Whether the goods are still those of a sample, whatever their numbers are by now. Who has
 *  written other names or sizes over them has made them his own. */
export const isSample = (d: Doc) => d.items.length > 0 && d.items.every(i => SAMPLES.some(s => s.rows.some(([names, size], n) =>
  i.id === `${s.id}-${n + 1}` && Object.values(names).includes(i.name) && String(size) === String(i.size))))

/** The shipment a first visitor sees. */
export const demo = (): Doc => open(SAMPLES[0])
