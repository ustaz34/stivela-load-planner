// The example packing list: what the table on the page shows, what the template holds and
// what "open in the program" sends. The headings are words that the program's reader knows.
import type { OutSheet } from '../../../io/xlsx'

export interface Line { name: string; cartons: number; size: [number, number, number]; net: number; gross: number; to: string }

/** An invented example in the order of unloading. Sizes in cm, weights per carton in kg. */
export const LINES: Line[] = [
  { name: 'Nevresim takımı', cartons: 140, size: [60, 40, 30], net: 9, gross: 10, to: 'Münih' },
  { name: 'Kot pantolon', cartons: 160, size: [60, 40, 30], net: 11.9, gross: 13, to: 'Münih' },
  { name: 'Çorap', cartons: 80, size: [40, 30, 30], net: 4.2, gross: 5, to: 'Münih' },
  { name: 'Tişört', cartons: 120, size: [60, 40, 35], net: 13.8, gross: 15, to: 'Hamburg' },
  { name: 'Havlu', cartons: 96, size: [60, 40, 40], net: 14.7, gross: 16, to: 'Hamburg' },
]

export const sum = (of: (l: Line) => number) => LINES.reduce((n, l) => n + l.cartons * of(l), 0)
/** m³ of one carton. */
export const volume = (l: Line) => (l.size[0] * l.size[1] * l.size[2]) / 1e6

export const HEADINGS = {
  tr: {
    sheet: 'Çeki listesi', file: 'ceki-listesi-sablonu', pack: 'Koli', yes: 'Evet',
    titles: ['Koli no', 'Ürün adı', 'Ambalaj türü', 'Koli adedi', 'Boy (cm)', 'En (cm)', 'Yükseklik (cm)', 'Birim net ağırlık (kg)', 'Birim brüt ağırlık (kg)', 'Teslim yeri', 'Dik taşınır'],
  },
  en: {
    sheet: 'Packing list', file: 'packing-list-template', pack: 'Carton', yes: 'Yes',
    titles: ['Carton no.', 'Description', 'Package type', 'No. of cartons', 'Length (cm)', 'Width (cm)', 'Height (cm)', 'N.W. per carton (kg)', 'G.W. per carton (kg)', 'Destination', 'This side up'],
  },
}
export type Headings = keyof typeof HEADINGS

/** "1-120", "121-216": the carton numbers as they stand on the boxes. */
export function numbers(): string[] {
  let from = 1
  return LINES.map(l => `${from}-${(from += l.cartons) - 1}`)
}

export function template(lang: Headings): OutSheet {
  const w = HEADINGS[lang], no = numbers()
  const looks = ['text', 'text', 'text', 'int', 'int', 'int', 'int', 'one', 'one', 'text', 'text'] as const
  return {
    name: w.sheet,
    columns: w.titles.map((title, i) => ({ title, look: looks[i] })),
    rows: LINES.map((l, i) => [no[i], l.name, w.pack, l.cartons, ...l.size, l.net, l.gross, l.to, w.yes]),
  }
}
