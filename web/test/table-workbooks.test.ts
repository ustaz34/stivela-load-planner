// Sheets that others made up without knowing this program, each with the goods that its writer had in mind and that
// somebody else took from it as well. `tables/workbooks.json` holds one of them per line; `open` stands on those that
// are not read right yet. How many were right before anybody had looked at them stands in docs/gelistirme/LISTE.md:
// these here were used to mend the reader, so their share says nothing about the next sheet.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyGrid, pack } from '../src/io/csv'
import { gather } from '../src/io/detect'
import { spoken } from '../src/io/judge'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'

type Cell = string | number | null
type Block = [number, number, number, number]
interface Goods { q: number; name: string; l: number; w: number; h: number; kg: number }
interface Sheet { id: string; rows: Cell[][]; merged?: Block[]; goods: Goods[]; open?: true }

const book = (rows: Cell[][], merged: Block[] = []) => spoken(pack({ ...emptyGrid(), rows: rows.map(r => r.map(v => (typeof v === 'string' && !v.trim() ? null : v))), merged, lines: rows.map((_, i) => i + 1) }))
/** As Excel copies it: tabs between the cells, and the comma of the country in the numbers. */
const copied = (s: Sheet) => { const wide = Math.max(...s.rows.map(r => r.length)); return s.rows.map(r => Array.from({ length: wide }, (_, c) => { const v = r[c] ?? ''; return typeof v === 'number' ? (s.id.startsWith('en') ? `${v}` : `${v}`.replace('.', ',')) : /["\n\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v }).join('\t')).join('\n') }
const opened = (rows: Cell[][], merged?: Block[]) => harvest(book(rows, merged))
function harvest(grid: ReturnType<typeof book>) {
  const found = lists(grid), all = (found[0].whole ? found.slice(0, 1) : found).map(l => gather(l.grid, read(l)))
  const goods = all.flatMap(a => a.rows.flatMap(({ good: g }): Goods[] => (g ? [{ q: g.qty, name: g.name, l: g.size[0] / 10, w: g.size[1] / 10, h: g.size[2] / 10, kg: g.weight }] : [])))
  return { goods, notes: all.flatMap(a => [...a.notes, ...a.rows.flatMap(r => r.notes)]).map(n => n.code as string), short: all.some(a => a.rows.some(r => r.state === 'bad')) }
}
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.06, Math.abs(b) * 0.012), flat = (g: Goods) => [Math.max(g.l, g.w), Math.min(g.l, g.w), g.h]
/** Rows of the same goods are one kind of goods. */
function sum(list: Goods[]): Goods[] {
  const out = new Map<string, Goods>()
  for (const g of list) { const k = `${flat(g).map(v => Math.round(v * 5) / 5)} ${Math.round(g.kg * 5) / 5}`, x = out.get(k); if (x) x.q += g.q; else out.set(k, { ...g }) }
  return [...out.values()]
}
function same(got: Goods[], want: Goods[]): boolean {
  const left = sum(got)
  return sum(want).every(w => { const k = left.findIndex(g => g.q === w.q && flat(g).every((v, i) => near(v, flat(w)[i])) && near(g.kg, w.kg)); return k >= 0 && left.splice(k, 1).length === 1 }) && !left.length
}

const SHEETS = (readFileSync(new URL('./tables/workbooks.json', import.meta.url), 'utf8') as string).trim().split('\n').map(l => JSON.parse(l) as Sheet)

describe('sheets of others', () => {
  const PARTS = 6, step = Math.ceil(SHEETS.length / PARTS)
  it.each(Array.from({ length: PARTS }, (_, i) => i))('are read as before (part %i)', i => {
    const spoiled: string[] = [], mended: string[] = [], silent: string[] = []
    for (const s of SHEETS.slice(i * step, (i + 1) * step)) {
      const got = opened(s.rows, s.merged), right = same(got.goods, s.goods)
      if (right === !!s.open) (s.open ? mended : spoiled).push(s.id)
      if (!right && !got.notes.length && !got.short) silent.push(s.id)
    }
    expect({ spoiled, mended, silent }).toEqual({ spoiled: [], mended: [], silent: [] })
  }, 120_000)
  it('and as well when they are pasted', () => {
    // "Gewicht je Stück" stands over two columns there, which plain text does not say; the window then does (`totalGuess`).
    expect(SHEETS.filter(s => !same(harvest(openText(copied(s))[0]).goods, s.goods)).map(s => s.id)).toEqual(['de2-33'])
  }, 120_000)
  it('or stand further down and to the right', () => {
    const some = SHEETS.filter((_, i) => i % 7 === 3)
    expect(some.filter(s => !same(opened([[], [], ...s.rows.map(r => [null, null, ...r])], s.merged?.map(([a, b, c, d]) => [a + 2, b + 2, c + 2, d + 2])).goods, s.goods)).map(s => s.id)).toEqual([])
  }, 120_000)
})

/** The goods of a sheet as people would say them: "3 × Masa 120x80x75 45 kg". */
const told = (rows: Cell[][], merged?: Block[]) => opened(rows, merged).goods.map(g => `${g.q} × ${g.name ? `${g.name} ` : ''}${[g.l, g.w, g.h].map(v => Math.round(v * 10) / 10).join('x')} ${Math.round(g.kg * 100) / 100} kg`)

describe('what these sheets showed first', () => {
  it('a cell may say itself what its weight is that of', () => {
    expect(told([['Ware', 'Anzahl', 'Maße (cm)', 'Gewicht'], ['Pumpe', 3, '120x80x95', 'je 860 kg'], ['Ventil', 2, '80x60x60', 'zus. 340 kg']])).toEqual(['3 × Pumpe 120x80x95 860 kg', '2 × Ventil 80x60x60 170 kg'])
    expect(told([['Ürün', 'Adet', 'Ölçü cm', 'Ağırlık'], ['Kapı', 40, '210x90x8', 'tanesi 38 kg'], ['Pencere', 25, '140x120x12', 'toplam 1.050 kg']])).toEqual(['40 × Kapı 210x90x8 38 kg', '25 × Pencere 140x120x12 42 kg'])
    expect(told([['Item', 'Qty', 'Size (in)', 'Weight'], ['Motor', 2, '48x40x36', '1,650 lb ea']])).toEqual(['2 × Motor 122x101.6x91.5 748.43 kg'])
  })
  it('"#" is what Americans write for pounds', () => {
    expect(told([['Description', 'Pallets', 'Dims (in)', 'Weight each'], ['Brackets', 4, '48x40x52', '1100#']])).toEqual(['4 × Brackets 122x101.6x132.1 498.95 kg'])
  })
  it('a number of its own for every row is one package each', () => {
    expect(told([['Bundle No', 'Section', 'Length (mm)', 'Bundle W x H (mm)', 'Pcs per bundle', 'kg per pc (theor.)', 'Bundle weight (kg)'], ['BD-01', 'SHS 50x50x3', 6000, '400 x 300', 48, 26.7, 1281.6], ['BD-02', 'SHS 80x80x4', 6000, '480 x 400', 30, 57, 1710]]))
      .toEqual(['1 × SHS 50x50x3 600x40x30 1281.6 kg', '1 × SHS 80x80x4 600x48x40 1710 kg'])
  })
  it('a number of a row is no quantity, whatever stands above it', () => {
    expect(told([['Item', 'Item description', 'LxWxH [cm]', 'Pcs', 'Weight per unit [kg]'], [1, 'Office desk', '120x80x149', 2, 183], [2, 'Washing machine', '120x80x146', 22, 331]])).toEqual(['2 × Office desk 120x80x149 183 kg', '22 × Washing machine 120x80x146 331 kg'])
    expect(told([['Items', 'Contents', 'L', 'W', 'H', 'kg'], [12, 'Books', 40, 30, 25, 14], [3, 'Lamps', 60, 60, 90, 9]])).toEqual(['12 × Books 40x30x25 14 kg', '3 × Lamps 60x60x90 9 kg'])
  })
  it('thickness is the side that no other column names', () => {
    expect(told([['Bezeichnung', 'Stück', 'Breite (mm)', 'Höhe (mm)', 'Dicke (mm)', 'kg/Stück'], ['Fenster 2-flg.', 12, 1400, 1300, 120, 62]])).toEqual(['12 × Fenster 2-flg. 12x140x130 62 kg'])
  })
  it('a cable drum stands on its rims', () => {
    expect(told([['Kablo', 'Makara adedi', 'Makara çapı (cm)', 'Makara genişliği (cm)', 'Brüt kg/makara'], ['NYY 4x16', 6, 120, 80, 640]])).toEqual(['6 × NYY 4x16 120x80x120 640 kg'])
  })
  it('sizes may stand in a legend below, one for each kind of box', () => {
    const rows: Cell[][] = [['Pos', 'Artikel', 'Kistentyp', 'Anzahl Kisten', 'kg je Kiste'], [1, 'Riesling', 'E1', 40, 14], [2, 'Silvaner', 'E2', 25, 19.5], [null, null, null, null, null], ['E1 = 60 x 40 x 12,5 cm'], ['E2 = 60 x 40 x 20 cm']]
    expect(told(rows)).toEqual(['40 × Riesling 60x40x12.5 14 kg', '25 × Silvaner 60x40x20 19.5 kg'])
    expect(opened(rows).notes).toContain('legend')
  })
  it('headings with a slip of the pen are read all the same', () => {
    expect(told([['URUN', 'ADETT', 'DERNLIK CM', 'GENISLK CM', 'YUKSEKLK CM', 'KG'], ['Dolap', 6, 60, 120, 210, 95]])).toEqual(['6 × Dolap 60x120x210 95 kg'])
    expect(told([['Goods', 'QTY', 'LENGHT', 'WIDHT', 'HEIGTH', 'Weigth kg'], ['Pump', 4, 120, 80, 95, 310]])).toEqual(['4 × Pump 120x80x95 310 kg'])
  })
  it('a row may hold several packages, each with a size of its own', () => {
    const rows: Cell[][] = [[null, null, 'INDOOR UNIT', null, 'OUTDOOR UNIT', null], ['MODEL', 'SETS', 'CTN SIZE (mm)', 'G.W. (kg)', 'CTN SIZE (mm)', 'G.W. (kg)'], ['SAC-09', 120, '875x285x365', 11.5, '815x325x590', 29], ['SAC-12', 150, '875x285x365', 12, '815x325x590', 31.5]]
    expect(told(rows)).toEqual(['120 × SAC-09 INDOOR UNIT 87.5x28.5x36.5 11.5 kg', '120 × SAC-09 OUTDOOR UNIT 81.5x32.5x59 29 kg', '150 × SAC-12 INDOOR UNIT 87.5x28.5x36.5 12 kg', '150 × SAC-12 OUTDOOR UNIT 81.5x32.5x59 31.5 kg'])
    expect(opened(rows).notes).toContain('twice')
  })
  it('a message typed into one column is read as a message', () => {
    expect(told([['Merhaba, yarınki yük:'], ['12 palet seramik 120x80x95 cm, paleti 860 kg'], ['4 koli numune 60x40x40 cm 18 kg'], ['teşekkürler']])).toEqual(['12 × seramik 120x80x95 860 kg', '4 × numune 60x40x40 18 kg'])
  })
  it('a row without its quantity stays a row, and its weight is not taken for it', () => {
    expect(opened([['Ürün', 'Ebat', 'Adet', 'Kg'], ['Makine', '120x100x120', 3, 140], ['Eksik', '80x60x60', null, 9]]).goods.map(g => [g.name, g.q, g.kg])).toEqual([['Makine', 3, 140], ['Eksik', 0, 9]])
  })
})

describe('what the second set showed', () => {
  it('a row that only holds the sums above it is no load, whatever stands beside them', () => {
    expect(told([['Artikel', 'Paletten', 'Maße (cm)', 'kg je Palette'], ['Fliesen', 3, '120x80x95', 860], ['Kleber', 2, '120x80x110', 990], ['5 Pal.', null, null, 4560]])).toEqual(['3 × Fliesen 120x80x95 860 kg', '2 × Kleber 120x80x110 990 kg'])
    expect(told([['Koli Aralığı', 'Ürün', 'Koli İçi', 'Koli Ölçüsü (cm)', 'Brüt Kg'], ['1-6', 'Termos', 24, '48*32*30', 12], ['7-10', 'Matara', 20, '52*36*31', 9], ['11', 'Çanta', 30, '60*45*40', 10.5], [null, '11 koli', null, 254, null]])).toEqual(['6 × Termos 48x32x30 12 kg', '4 × Matara 52x36x31 9 kg', '1 × Çanta 60x45x40 10.5 kg'])
  })
  it('a pallet with a number of its own is one pallet, and the cartons on it are not loaded as pallets', () => {
    expect(told([['Pallet ID', 'Variety & count', 'Cartons', 'Length cm', 'Width cm', 'Height cm', 'Pallet mass kg'], ['SVP260441', 'Oranges, count 72', 80, 120, 100, 228, 1218], ['SVP260442', 'Lemons, count 113', 75, 120, 100, 216, 1152], ['2 pallets', null, 155, null, null, null, 2370]])).toEqual(['1 × Oranges, count 72 120x100x228 1218 kg', '1 × Lemons, count 113 120x100x216 1152 kg'])
    expect(told([['HU', 'Inhalt', 'Maße (cm)', 'Gewicht kg'], ['HU 340017751', 'Achsen', '120x80x90', 640], ['HU 340017752', 'Naben', '120x80x75', 480]])).toEqual(['1 × Achsen 120x80x90 640 kg', '1 × Naben 120x80x75 480 kg'])
  })
  it('cartons that share a pallet stand below its merged cells', () => {
    const rows: Cell[][] = [['Palet No', 'Ürün', 'Koli Adedi', 'Palet Ölçüsü (cm)', 'Palet Brüt Kg'], [1, 'Sabun', 20, '80x120x140', 420], [null, 'Şampuan', 16, null, null], [2, 'Krem', 30, '80x120x120', 380]]
    expect(opened(rows, [[1, 0, 2, 0], [1, 3, 2, 3], [1, 4, 2, 4]]).goods.map(g => [g.q, g.w, g.l, g.h, g.kg])).toEqual([[1, 120, 80, 140, 420], [1, 120, 80, 120, 380]])
  })
  it('headings of a program, in capitals and with lines between the words', () => {
    expect(told([['ARTIKEL_BEZ', 'VPE_ANZ', 'VPE_L_MM', 'VPE_B_MM', 'VPE_H_MM', 'VPE_KG'], ['Lager', 12, 600, 400, 300, 14.5]])).toEqual(['12 × Lager 60x40x30 14.5 kg'])
  })
  it('a unit belongs to the quantity in front of it, not to the packages behind', () => {
    expect(told([['Artikel', 'Menge', 'ME', 'Kolli', 'Maße cm', 'kg/Kolli'], ['Schrauben', 4000, 'ST', 8, '40x30x20', 22], ['Draht', 600, 'M', 3, '60x60x30', 35]])).toEqual(['8 × Schrauben 40x30x20 22 kg', '3 × Draht 60x60x30 35 kg'])
  })
  it('one heading over three columns gives the order of the sides', () => {
    expect(told([['Ürün', 'Adet', 'En-Boy-Yükseklik (cm)', null, null, 'Kg'], ['Dolap', 4, 60, 120, 210, 95], ['Masa', 6, 80, 160, 75, 42]], [[0, 2, 0, 4]])).toEqual(['4 × Dolap 120x60x210 95 kg', '6 × Masa 160x80x75 42 kg'])
    expect(told([['Ware', 'Stk', 'Läge', 'Breit', 'Hoch', 'kg'], ['Regal', 5, 180, 60, 45, 38], ['Tisch', 2, 160, 90, 78, 44]])).toEqual(['5 × Regal 180x60x45 38 kg', '2 × Tisch 160x90x78 44 kg'])
  })
  it('of beams the section is width and height, and the length stands elsewhere', () => {
    expect(told([['Bauteil', 'Stück', 'Querschnitt b/h (cm)', 'Länge (cm)', 'Gewicht kg'], ['BSH-Träger', 6, '20/60', 1200, 690]])).toEqual(['6 × BSH-Träger 1200x20x60 690 kg'])
  })
  it('gross stands behind the sign in "tare + net = gross"', () => {
    expect(told([['Produkt', 'Geb.-Anz.', 'Maße (cm)', 'Netto/Geb. kg', 'Tara+Netto = Brutto/Geb. kg'], ['Harz', 12, '60x60x90', 200, 219], ['Härter', 6, '40x40x60', 50, 56.5]])).toEqual(['12 × Harz 60x60x90 219 kg', '6 × Härter 40x40x60 56.5 kg'])
  })
  it('what was ordered is not what is sent', () => {
    expect(told([['Item', 'Ordered', 'Shipped', 'Carton (cm)', 'kg'], ['Lamp', 40, 36, '50x40x60', 7.5], ['Shade', 80, 80, '45x45x30', 3.2]])).toEqual(['36 × Lamp 50x40x60 7.5 kg', '80 × Shade 45x45x30 3.2 kg'])
  })
  it('numbers of cartons may be written out', () => {
    expect(told([['CARTOON NO', 'GOODS', 'SIZE (cm)', 'G.W.'], ['01 TO 11', 'Mugs', '40x30x30', 9.5], ['12 TO 20', 'Plates', '45x35x30', 14]])).toEqual(['11 × Mugs 40x30x30 9.5 kg', '9 × Plates 45x35x30 14 kg'])
  })
  it('names are taken from the column that names the goods, not from kinds, numbers or remarks', () => {
    expect(told([['Packstück', 'Anzahl', 'Außenmaße L x B x H (mm)', 'Bruttogewicht je Packstück (t)'], ['Kiste Fräszentrum', 1, '4200 x 2300 x 2500', 8.4], ['Palette Zubehör', 2, '1200 x 800 x 950', 0.41]])).toEqual(['1 × Kiste Fräszentrum 420x230x250 8400 kg', '2 × Palette Zubehör 120x80x95 410 kg'])
    expect(told([['Oyuncak', 'Koli', 'Boy cm', 'En cm', 'Yük cm', 'Brüt kg', 'Açıklama'], ['Akülü Jip', 14, 112, 66, 44, 17.8, 'kırmızı/beyaz karışık'], ['Akülü Motor', 10, 88, 46, 52, 11.2, '3 renk']])).toEqual(['14 × Akülü Jip 112x66x44 17.8 kg', '10 × Akülü Motor 88x46x52 11.2 kg'])
    expect(told([['Gestelltyp', 'Bauteil', 'Teile/Gestell', 'Anz. Gestelle', 'Länge mm', 'Breite mm', 'Höhe mm', 'Brutto/Gestell kg'], ['Mehrweggestell MG-44', 'Stoßfänger vorn', 12, 8, 2250, 1600, 1980, 365], ['Spezialbehälter SB-7', 'Dachhimmel', 20, 4, 2600, 1500, 1100, 288]])).toEqual(['8 × Stoßfänger vorn 225x160x198 365 kg', '4 × Dachhimmel 260x150x110 288 kg'])
    expect(told([['Klimakiste', 'Objekt', 'Kistenmaß (cm)', 'Gewicht brutto'], ['KK-1', 'Gemälde Herbst', '142 × 32 × 188', '54 kg'], ['KK-2', 'Bronzefigur', '80 × 80 × 120', '96 kg']])).toEqual(['1 × Gemälde Herbst 142x32x188 54 kg', '1 × Bronzefigur 80x80x120 96 kg'])
  })
  it('"VE" is a package in German and says nothing in Turkish', () => {
    expect(told([['Bauteil', 'Menge', 'Einheit', 'Stk je VE', 'VE', 'Anzahl VE', 'VE Maß in cm', 'VE Gewicht'], ['Traufstange', 24, 'Stk', 12, 'Bund', 2, '502x30x22', 96], ['Ankernagel', 160, 'Stk', 40, 'Gitterkorb', 4, '110x60x50', 230]])).toEqual(['2 × Traufstange 502x30x22 96 kg', '4 × Ankernagel 110x60x50 230 kg'])
    expect(told([['Ürün', 'Adet', 'En ve Boy (cm)', 'Yükseklik ve Kapak (cm)', 'Kg'], ['Sandık', 3, '80x120', 90, 260]])).toEqual(['3 × Sandık 120x80x90 260 kg'])
  })
  it('without a heading the figures say what they are, and the window says that this was a guess', () => {
    for (const [rows, want] of [
      [[['Deterjan', 3, '120x80', 135, 540], ['Kağıt havlu', 4, '120x80', 180, 165], ['Boya', 2, '120x100', 95, 780]], ['3 × Deterjan 120x80x135 540 kg', '4 × Kağıt havlu 120x80x180 165 kg', '2 × Boya 120x100x95 780 kg']],
      [[['Compost', 6, '1200x1000', 1100, 1020], ['Dog food', 4, '1200x800', 1250, 760], ['Paint', 3, '1200x800', 900, 690]], ['6 × Compost 120x100x110 1020 kg', '4 × Dog food 120x80x125 760 kg', '3 × Paint 120x80x90 690 kg']],
      [[['Hidrolik yağ', 8, 'Ø 59 x 89 cm', 192], ['Gres', 10, 'Ø 40 x 58 cm', 54], ['Solvent', 4, 'Ø 59 x 89 cm', 181]], ['8 × Hidrolik yağ 59x59x89 192 kg', '10 × Gres 40x40x58 54 kg', '4 × Solvent 59x59x89 181 kg']]
    ] as [Cell[][], string[]][]) { expect(told(rows)).toEqual(want); expect(opened(rows).notes).toContain('columnGuess') }
    // 852 kg are too much for one carton of this size: they are the weight of the row, unless the sum below says otherwise.
    const rows: Cell[][] = [['Havlu', 60, '60x40x35', 852], ['Bornoz', 40, '60x40x30', 560], ['Perde', 30, '40x40x30', 390]], want = ['60 × Havlu 60x40x35 14.2 kg', '40 × Bornoz 60x40x30 14 kg', '30 × Perde 40x40x30 13 kg']
    expect(told(rows)).toEqual(want)
    expect(opened(rows).notes).toContain('totalGuess')
    expect(told([...rows, ['TOPLAM', 130, null, 1802]])).toEqual(want)
    expect(opened([...rows, ['TOPLAM', 130, null, 1802]]).notes).not.toContain('totalGuess')
  })
  it('where the packages were not counted the pieces are loaded, and that is said', () => {
    const rows: Cell[][] = [['Ürün', 'Adet', 'Koli', 'Ölçü (cm)', 'Brüt kg'], ['Avize', 30, 10, '60x60x40', 8], ['Halı saha direği', 4, null, '300x12x12', 26]]
    expect(told(rows)).toEqual(['10 × Avize 60x60x40 8 kg', '4 × Halı saha direği 300x12x12 26 kg'])
    expect(opened(rows).notes).toContain('loose')
  })
})
