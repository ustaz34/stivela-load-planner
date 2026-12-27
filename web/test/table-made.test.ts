// Thousands of tables from `tables/made.ts`, opened as a workbook is and pasted as text. Beside each group stand the
// ones that are not read right: tables with a single "Brüt" or "Gross weight" that fits one carton as well as the whole
// line. There the reader takes the heavier reading and the window says so. What a change spoils shows up here by number.
import { describe, expect, it } from 'vitest'
import { emptyGrid, pack } from '../src/io/csv'
import { gather } from '../src/io/detect'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'
import { office, packing, plain, type Made } from './tables/made'

type Grid = Parameters<typeof lists>[0]
const opened = (rows: Made['rows'], merged: Made['merged'] = []): Grid => pack({ ...emptyGrid(), rows: rows.map(r => [...r]), merged, lines: rows.map((_, i) => i + 1) })
const text = (rows: Made['rows'], sign: string, comma: boolean) => {
  const wide = Math.max(...rows.map(r => r.length)), cell = (v: string | number | null) => (typeof v === 'number' && comma ? String(v).replace('.', ',') : String(v ?? ''))
  return rows.map(r => Array.from({ length: wide }, (_, i) => cell(r[i] ?? null)).join(sign)).join('\n')
}
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.06, b * 0.006), flat = ([l, w, h]: number[]) => [Math.max(l, w), Math.min(l, w), h]
function goodsIn(grid: Grid) {
  const [l] = lists(grid), { rows, notes } = gather(l.grid, read(l))
  return { goods: rows.flatMap(({ good: g }) => (g ? [{ q: g.qty, s: flat(g.size.map(v => v / 10)), kg: g.weight, name: g.name }] : [])), said: [...notes, ...rows.flatMap(r => r.notes)].map(n => n.code as string) }
}
function right(grid: Grid, want: Made['want']): { right: boolean; said: string[] } {
  const { goods, said } = goodsIn(grid), left = [...goods]
  const all = want.every(w => {
    const k = left.findIndex(g => g.q === w.q && flat(w.s).every((v, i) => near(g.s[i], v)) && near(g.kg, w.kg) && g.name.includes(w.name))
    return k >= 0 && left.splice(k, 1).length === 1
  })
  return { right: all && !left.length, said }
}
/** The goods of a table as people would say them: "3 × 60x40x30 12.5 kg". */
const told = (rows: Made['rows'], merged?: Made['merged']) => goodsIn(opened(rows, merged)).goods.map(g => `${g.q} × ${g.s.map(v => Math.round(v * 10) / 10).join('x')} ${Math.round(g.kg * 100) / 100} kg`)
const pasted = (lines: string) => goodsIn(openText(lines)[0]).goods.map(g => `${g.q} × ${g.s.map(v => Math.round(v * 10) / 10).join('x')} ${Math.round(g.kg * 100) / 100} kg`)

const GROUPS: [string, (seed: number) => Made, number[]][] = [
  ['plain lists', plain, []],
  ['packing lists for export', packing, [1559]],
  ['lists with letterhead, carton numbers and subtotals', office, []],
]
describe('tables made from numbers', () => {
  for (const [name, make, open] of GROUPS) {
    it(`${name} are read from a workbook`, () => {
      const wrong: number[] = [], silent: number[] = []
      for (let seed = 1; seed <= 2000; seed++) {
        const t = make(seed), got = right(opened(t.rows, t.merged), t.want)
        if (!got.right) { wrong.push(seed); if (!got.said.length) silent.push(seed) }
      }
      expect({ wrong, silent }).toEqual({ wrong: open, silent: [] })
    }, 120_000)
    it(`${name} are read when they are pasted`, () => {
      const wrong: number[] = []
      for (let seed = 1; seed <= 100; seed++) {
        const t = make(seed)
        if (!open.includes(seed) && !right(openText(text(t.rows, seed % 2 ? '\t' : ';', t.comma))[0], t.want).right) wrong.push(seed)
      }
      expect(wrong).toEqual([])
    }, 120_000)
  }
})

describe('what these tables showed first', () => {
  const eq = (got: string[], want: string[]) => expect(got).toEqual(want)
  it('a net weight beside the total is that of the line as well', () => {
    eq(told([['Ürün', 'Koli Adedi', 'Koli Ölçüsü (cm)', 'Net Kg', 'Toplam Brüt Kg'], ['Havlu', 10, '60x40x40', 92, 100], ['Çorap', 25, '50x40x30', 172.5, 187.5]]), ['10 × 60x40x40 10 kg', '25 × 50x40x30 7.5 kg'])
    eq(told([['Artikel', 'Kartons', 'Maße (cm)', 'Gesamtgewicht', 'Nettogewicht'], ['Hose', 12, '60x40x40', 144, 132], ['Schuhe', 4, '40x30x30', 24, 22]]), ['12 × 60x40x40 12 kg', '4 × 40x30x30 6 kg'])
  })
  it('and beside the weight of one it is no second one', () => {
    eq(told([['Product', 'CTNS', 'Carton size (cm)', 'Net weight', 'G.W./ctn'], ['Towel', 10, '60x40x40', 92, 10], ['Socks', 25, '50x40x30', 172.5, 7.5]]), ['10 × 60x40x40 10 kg', '25 × 50x40x30 7.5 kg'])
  })
  it('the weight of one product is not that of a carton', () => {
    eq(told([['Artikel', 'Kartons', 'Stück/Karton', 'Maße (cm)', 'Brutto gesamt (kg)', 'Einzelgewicht (kg/Stk)'], ['Hose', 8, 6, '45x25x22', 47.2, 0.905], ['Bademantel', 12, 10, '45x26x52', 213.6, 1.638]]), ['8 × 45x25x22 5.9 kg', '12 × 45x26x52 17.8 kg'])
    eq(told([['Ürün', 'Adet', 'Koli Adedi', 'Koli Ebadı cm', 'Toplam Net Kg', 'Toplam Brüt Kg', 'Ürün Net Ağırlığı (kg)'], ['Havlu', 30, 3, '60*32*24', 33.96, 36.9, 1.132], ['Çorap', 120, 12, '54*26*31', 118.08, 128.4, 0.984]]), ['3 × 60x32x24 12.3 kg', '12 × 54x26x31 10.7 kg'])
  })
  it('tonnes are said of the whole load, but not of a column of concrete', () => {
    eq(told([['Ürün', 'Koli Adedi', 'Koli Ölçüsü (cm)', 'Tonaj'], ['Havlu', 20, '60x40x40', 0.2], ['Çorap', 50, '50x40x30', 0.375]]), ['20 × 60x40x40 10 kg', '50 × 50x40x30 7.5 kg'])
    eq(told([['Eleman', 'Adet', 'Boy (m)', 'En (m)', 'Yükseklik (m)', 'Ağırlık (ton)'], ['Beton kolon', 4, 9.5, 0.5, 0.5, 5.9], ['Beton kiriş', 6, 12, 0.4, 0.9, 10.8]]), ['4 × 950x50x50 5900 kg', '6 × 1200x40x90 10800 kg'])
  })
  it('a sum below the table tells what the column above it holds', () => {
    eq(told([['Goods', 'Pallets', 'Pallet size (cm)', 'Gross weight'], ['Socket', 2, '120x80x120', 700], ['Lock', 5, '120x80x100', 1500], ['TOTAL', 7, null, 2200]]), ['2 × 120x80x120 350 kg', '5 × 120x80x100 300 kg'])
    eq(told([['Goods', 'Pallets', 'Pallet size (cm)', 'Gross weight'], ['Socket', 2, '120x80x120', 350], ['Lock', 5, '120x80x100', 300], ['TOTAL', 7, null, 2200]]), ['2 × 120x80x120 350 kg', '5 × 120x80x100 300 kg'])
  })
  it('sides are known by "H/cm" and "Yük./mm"', () => {
    eq(told([['Artikel', 'Menge', 'Breite/cm', 'L/cm', 'H/cm'], ['Hose', 10, 40, 60, 35], ['Schuhe', 4, 30, 50, 20]]), ['10 × 60x40x35 0 kg', '4 × 50x30x20 0 kg'])
    eq(told([['Ürün', 'Adet', 'Boy/mm', 'En/mm', 'Yük./mm'], ['Koltuk', 10, 900, 800, 750], ['Masa', 4, 1200, 700, 300]]), ['10 × 90x80x75 0 kg', '4 × 120x70x30 0 kg'])
  })
  it('"B" beside "En" is the length', () => {
    eq(told([['Ürün', 'Koli', 'B', 'En', 'Yükseklik'], ['Havlu', 10, 60, 40, 35], ['Çorap', 4, 50, 30, 20]]), ['10 × 60x40x35 0 kg', '4 × 50x30x20 0 kg'])
  })
  it('inches in the heading above, in a row of their own or beside one side hold for all three', () => {
    eq(told([['Goods', 'CTNS', 'Carton size (in)', null, null], [null, null, 'L', 'W', 'H'], ['Socks', 10, 24, 16, 14], ['Lock', 4, 20, 12, 8]], [[0, 2, 0, 4], [0, 0, 1, 0], [0, 1, 1, 1]]), ['10 × 61x40.7x35.6 0 kg', '4 × 50.8x30.5x20.4 0 kg'])
    eq(told([['Goods', 'CTNS', 'L', 'W', 'H', 'G.W./CTN'], [null, null, 'in', 'in', 'in', 'kg'], ['Socks', 10, 24, 16, 14, 9], ['Lock', 4, 20, 12, 8, 11]]), ['10 × 61x40.7x35.6 9 kg', '4 × 50.8x30.5x20.4 11 kg'])
    eq(pasted('Artikel\tPaletten\tPalettenmaße (in)\t\t\n\t\tLänge\tBreite\tHöhe\nSocken\t3\t47\t31\t60\nSchloss\t2\t47\t39\t45'), ['3 × 119.4x78.8x152.4 0 kg', '2 × 119.4x99.1x114.3 0 kg'])
  })
  it('cartons beside a number of pallets are what stands on them', () => {
    eq(told([['Artikel', 'Kolli', 'Paletten', 'Abmessung Palette (mm)'], ['Socken', 160, 4, '1200x800x1500'], ['Schloss', 96, 2, '1200x1000x1140']]), ['4 × 120x80x150 0 kg', '2 × 120x100x114 0 kg'])
  })
  it('a date or a signature below the table is no row of it', () => {
    eq(told([['Ürün', 'Adet', 'Ölçü (cm)', 'Birim Kg'], ['Masa', 4, '120x80x75', 32], ['Yükleme tarihi: 12.03.2026']]), ['4 × 120x80x75 32 kg'])
    eq(told([['Line', 'Description', 'Quantity', 'Size (cm)'], [1, 'Chair', 12, '60x60x90'], ['Loading date: 12/03/2026']]), ['12 × 60x60x90 0 kg'])
  })
  it('two lines cut by semicolons are a table', () => {
    eq(pasted('Ürün Açıklaması;Sandık Adedi;Palet Ölçüsü\nMakine;3;120x80x140'), ['3 × 120x80x140 0 kg'])
    eq(pasted('No;Size;Number of packages;Notes\n1;60x40x40;12;fragile\n2;50x30x20;8;'), ['12 × 60x40x40 0 kg', '8 × 50x30x20 0 kg'])
  })
  it('a name may have sides in it, and a remark is no name', () => {
    const names = (rows: Made['rows']) => goodsIn(opened(rows)).goods.map(g => g.name)
    eq(names([['Cinsi', 'Koli Adedi', 'Ebat/mm', 'Birim Ağırlık', 'Açıklamalar'], ['Profil 40x40', 65, '300x300x160', 5, 'kırılabilir'], ['Seramik karo 60x60', 107, '340x330x340', 4, null], ['Yatak 160x200', 7, '1090x390x150', 16.5, null]]), ['Profil 40x40', 'Seramik karo 60x60', 'Yatak 160x200'])
  })
})
