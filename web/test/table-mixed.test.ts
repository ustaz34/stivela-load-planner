// Messages that hold a table and sentences, two tables, or a form below a list: every part is read by what
// reads it best (src/io/blocks.ts), and what stands in one of them must not get lost beside the others.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { gather, type Harvest } from '../src/io/detect'
import { judge } from '../src/io/judge'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'

const look = (text: string) => { const l = lists(judge(text))[0]; return gather(l.grid, read(l)) }
const goods = (text: string) => look(text).rows.flatMap(({ good: g }) => (g ? [`${g.qty} × ${g.name || '?'} ${g.size.map(x => x / 10).join('x')}, ${Number(g.weight.toFixed(1))} kg`] : []))

describe('one list out of', () => {
  it('a mail above a file', () => expect(goods('Dear team, please quote: 6 crates, 1.5 x 1.2 x 1.1 m, gross weight 4.8 t total, ex works Manisa.\n\n"order","item","qty","parcel_dimensions_cm","parcel_weight_g"\n"5521","Dog bed L","12","90x70x20","3200"\n"5521","Scratching post","8","60x45x45","6800"'))
    .toEqual(['6 × ? 150x120x110, 800 kg', '12 × Dog bed L 90x70x20, 3.2 kg', '8 × Scratching post 60x45x45, 6.8 kg']))
  it('a sentence below a table', () => expect(goods('Ürün\tAdet\tEbat\tKg\nUn\t3\t80x120x100\t400\nŞeker\t5\t80x120x120\t450\n\nAyrıca 4 palet AdBlue var, 120x100x115, 1.100 kg.'))
    .toEqual(['3 × Un 80x120x100, 400 kg', '5 × Şeker 80x120x120, 450 kg', '4 × AdBlue 120x100x115, 1100 kg']))
  it('a sentence above a file', () => expect(goods("20 palet parke taşı, palet 100x100, yükseklik 95, palet 1350 kg. Toplam 27 ton, iki araç olacak.\n\nÜrün Adı,Koli Adedi,Koli Boyutları,Koli Brüt Ağırlığı\nZeytinyağı 1 lt (12'li),70,34x26x31 cm,12.6 kg\nSirke 500 ml (20'li),45,40x32x24 cm,14.1 kg"))
    .toEqual(['20 × parke taşı 100x100x95, 1350 kg', "70 × Zeytinyağı 1 lt (12'li) 34x26x31, 12.6 kg", "45 × Sirke 500 ml (20'li) 40x32x24, 14.1 kg"]))
  it('two tables with different signs between their cells', () => expect(goods('Malzeme Tanımı\tSayı\tÖlçüleri\tAğırlığı\nRedüktör\t4\t70x55x60\t185 kg\nElektrik motoru 45 kW\t4\t95x60x65\t320 kg\n\nNo;Ürün;Koli;L(cm);W(cm);H(cm);GW(kg)\n1;Tişört;55;60;40;35;16,5\n2;Eşofman altı;40;60;40;40;18'))
    .toEqual(['4 × Redüktör 70x55x60, 185 kg', '4 × Elektrik motoru 45 kW 95x60x65, 320 kg', '55 × Tişört 60x40x35, 16.5 kg', '40 × Eşofman altı 60x40x40, 18 kg']))
  it('a form below a table in blanks', () => expect(goods('SKU    Description          Pallets   Pallet size (mm)   Height (mm)   Total GW (kg)\n7741   Floor cleaner 5L           9   1200 x 1000               1450           6,930\n7752   Dish soap 1L               6   1200 x 800                1600           3,720\n\nKap sayısı: 1\nMal: Jeneratör\nBoy: 420\nEn: 160\nYükseklik: 230\nBrüt ağırlık: 3850'))
    .toEqual(['9 × Floor cleaner 5L 120x100x145, 770 kg', '6 × Dish soap 1L 120x80x160, 620 kg', '1 × Jeneratör 420x160x230, 3850 kg']))
  it('lines that repeat what they mean below a table with a heading', () => expect(goods('No.\tGoods\tPkgs\tKind\tMeas. (cm)\tTtl G.W.\n1\tSolar panels\t4\tpallets\t228 x 115 x 125\t3,480 kgs\n2\tInverters\t1\tpallet\t120 x 80 x 100\t260 kgs\n\nPalet\t5\ten 80\tboy 120\th 145\tbrüt 420\nPalet\t3\ten 100\tboy 120\th 160\tbrüt 515\nKoli\t18\ten 40\tboy 60\th 40\tbrüt 14'))
    .toEqual(['4 × Solar panels 228x115x125, 870 kg', '1 × Inverters 120x80x100, 260 kg', '5 × ? 120x80x145, 420 kg', '3 × ? 120x100x160, 515 kg', '18 × ? 60x40x40, 14 kg']))
  it('the number of packages in front of their size', () => expect(goods('Marks\tNo. & kind of pkgs\tDescription\tGross wt (total)\tMeasurement\nKL/1-4\t4 wooden cases\tTextile machine parts\t2,600 kgs\t4 x 135x105x95 cm\nKL/5-6\t2 cartons\tElectrical spares\t48 kgs\t2 x 50x40x30 cm\n\nPlease collect 500 pcs brake discs packed in 5 pallets as well, each pallet 120x80x90 cm and 650 kg'))
    .toEqual(['4 × Textile machine parts 135x105x95, 650 kg', '2 × Electrical spares 50x40x30, 24 kg', '5 × brake discs 120x80x90, 650 kg']))
  it('inches and centimetres', () => expect(goods('Line;Part No;Description;No. of Ctns;Ctn Dim (inch);GW/Ctn (lbs)\n1;HX-220;Hose clamps;40;16x12x10;38\n2;HX-315;Couplings;24;20x14x12;52\n\nsalı İzmir: makine parçası 3 sandık (140x110x90) sandık 380kg'))
    .toEqual(['40 × Hose clamps 40.7x30.5x25.4, 17.2 kg', '24 × Couplings 50.8x35.6x30.5, 23.6 kg', '3 × makine parçası 140x110x90, 380 kg']))
  it('millimetres of a sheet below a table in centimetres', () => expect(goods('Ürün\tPlt Adet\tPalet Ölçüsü\tPalet Yük.\tToplam Brüt\nUn 25 kg\t13\t100x120\t160\t13.650\nİrmik 25 kg\t7\t100x120\t140\t6.370\n\n5 paket DKP sac, plaka ölçüsü 1500 x 3000 mm, paket kalınlığı 6 cm, paket ağırlığı 2.100 kg.'))
    .toEqual(['13 × Un 25 kg 100x120x160, 1050 kg', '7 × İrmik 25 kg 100x120x140, 910 kg', '5 × DKP sac 150x300x6, 2100 kg']))
  it('millimetres in one line, centimetres in the next', () => expect(goods('2 kasa makine 1200x1000x900 310 kg\n8 palet şeker 80x120x140 cm 700 kg'))
    .toEqual(['2 × makine 120x100x90, 310 kg', '8 × şeker 80x120x140, 700 kg']))
  it('the same without any unit', () => expect(goods('2 kasa makine 1200x1000x900 310 kg\n8 palet şeker 80x120x140 700 kg'))
    .toEqual(['2 × makine 120x100x90, 310 kg', '8 × şeker 80x120x140, 700 kg']))
  it('a correction below a table', () => expect(goods('Merhaba,\n\nÜrün\tAdet\tEbat\tKg\nUn\t3\t80x120x100\t400\nŞeker\t5\t80x120x120\t450\n\nŞeker 5 değil 6 palet olacak, iyi çalışmalar.'))
    .toEqual(['3 × Un 80x120x100, 400 kg', '6 × Şeker 80x120x120, 450 kg']))
  it('cities above their goods', () => expect(goods('Münih\n3 palet 80x120x145 612 kg/palet\n\nBerlin\n3 palet 80x120x145 612 kg/palet\n30 koli aksesuar 9 kg'))
    .toEqual(['3 × ? 80x120x145, 612 kg', '3 × ? 80x120x145, 612 kg']))
  it('and what has no size is said', () => {
    const { rows } = look('Münih\n3 palet 80x120x145 612 kg/palet\n\nBerlin\n3 palet 80x120x145 612 kg/palet\n30 koli aksesuar 9 kg')
    expect(rows.filter(r => r.why === 'noSize')).toHaveLength(1)
  })
})

describe('what was said of one part does not hold for the other', () => {
  it('millimetres of a table below a mail', () => expect(goods('Für die Tour nach Graz heute noch verladen:\n- 12 Pal. Mineralwasser, EPAL, 145 hoch, Gesamtgewicht 9.840 kg\n- 3 Pal. Leergut (Europalette, 1,80 m hoch, je ca. 190 kg)\n\nMaterial     Bezeichnung       Anz   Laenge   Breite   Hoehe   Gew_Brutto\n4711-08      Dichtprofile        3     1200      800     950          285\n4711-12      Gummimatten         2     1600     1200     600          640\nMasse in mm, Gewicht in kg'))
    .toEqual(['12 × Mineralwasser 120x80x145, 820 kg', '3 × Leergut 120x80x180, 190 kg', '3 × Dichtprofile 120x80x95, 285 kg', '2 × Gummimatten 160x120x60, 640 kg']))
  it('inches of a form above a list', () => expect(goods('Pieces: 4\nPackaging: Pallets\nDims (in): 48x48x60\nTotal weight: 3,680 lbs\nCommodity: paper cups\n\n5 palet tuğla 100x100x120 tanesi 1100 kg\n3 palet kiremit 100x120x90 950 şer kg'))
    .toEqual(['4 × paper cups 122x122x152.4, 417.3 kg', '5 × tuğla 100x100x120, 1100 kg', '3 × kiremit 100x120x90, 950 kg']))
  it('centimetres of a table above sides in millimetres', () => expect(goods('Sandık   İçerik                   Adet    En    Boy   Yük.    Net     Brüt\n  4      Küresel vana DN150         12    80    120    75     516      568\n  5      Küresel vana DN200          6    80    120    85     498      552\nÖlçüler cm, ağırlıklar kg.\n\n4 stacks of empty pallets as well, each stack 1200x1000 and about 1.6m high, roughly 250kg a stack'))
    .toEqual(['4 × Küresel vana DN150 120x80x75, 568 kg', '5 × Küresel vana DN200 120x80x85, 552 kg', '4 × ? 120x100x160, 250 kg']))
  it('a weight of all below a list with weights of one', () => expect(goods("#  Ürün                 Paket   Paket ebatı     Paket kg\n1  Yemek masası         12      180x100x15      48\n2  Sandalye (2'li)      36      55x60x95        14\nToplam 48 paket\n\nMalzeme: Rulman\nKap adedi: 4\nAmbalaj cinsi: Sandık\nSandık dış ölçüsü: 80x60x50 cm\nAğırlık: 600 kg"))
    .toEqual(['12 × Yemek masası 180x100x15, 48 kg', "36 × Sandalye (2'li) 55x60x95, 14 kg", '4 × Rulman 80x60x50, 600 kg']))
  it('the sum of a list above another load of as many pallets', () => expect(goods('NO   DESCRIPTION / MALIN CİNSİ        PALLETS   CARTONS   PALLET SIZE (CM)   G.W. (KG)\n1    Cotton T-shirts / Pamuklu tişört  4         160       120*80*165         1240\n2    Sweatshirts / Sweatshirt          3         90        120*80*180         870\n     TOTAL                             7         250                          2110\n\nFür nächste Woche haben wir 7 Paletten Käselaibe nach Mailand. Europaletten, Höhe 1.35 m, total 4340 kg. Bitte Kühlwagen, 4 Grad.'))
    .toEqual(['4 × Cotton T-shirts / Pamuklu tişört 120x80x165, 310 kg', '3 × Sweatshirts / Sweatshirt 120x80x180, 290 kg', '7 × Käselaibe 120x80x135, 620 kg']))
  it('a height that was not measured yet', () => expect(goods('64 balya pamuk ipliği yüklenecek. Balyalar 140x70x90 cm, tanesi 230 kg. Bunun dışında 2 palet numune göndermek istiyoruz, paletler 80x120, yüksekliklerini daha ölçmedik, her biri 150 kg kadar.'))
    .toEqual(['64 × pamuk ipliği 140x70x90, 230 kg', '2 × numune göndermek 80x120x0, 150 kg']))
})

describe('what nobody could read', () => {
  const left = (text: string) => look(text).notes.flatMap(n => (n.code === 'over' ? String(n.a).split('\n') : []))
  it('the lines of a table are named, one by one', () => {
    expect(left('Un 12 80 120 150 700\nŞeker 8 80 120 140 650\nTuz 4 80 120 90 900\n\n3 palet pirinç 80x120x100 600 kg')).toEqual(['Un 12 80 120 150 700', 'Şeker 8 80 120 140 650', 'Tuz 4 80 120 90 900'])
    expect(left('120.01.0045\tBURSA DEPO\tMDF Levha 18 mm\t366\t183\t1,8\tcm\t150\tAD\t88 kg\n120.01.0051\tBURSA DEPO\tSunta 16 mm\t280\t210\t1,6\tcm\t90\tAD\t62 kg\n120.02.0010\tBURSA DEPO\tKontrplak 12 mm\t244\t122\t1,2\tcm\t60\tAD\t23 kg\nÜRÜN              PALET   TOPLAM BRÜT KG   YÜKSEKLİK (CM)   NOT\nToz deterjan         11            8.250              145   üst üste konmaz\nSıvı sabun            4            3.400              130   -\nPalet ölçüsü: 80x120')).toEqual(['Toz deterjan 11 8.250 145 üst üste konmaz', 'Sıvı sabun 4 3.400 130 -'])
  })
  it('but one line full of figures may be anything', () => {
    expect(left('Gönderi takip: 8842 1107 35\n1 adet koli, 55x45x40 cm, 22 kg')).toEqual([])
    expect(left('Lieferant 70012 | Werk 0300 | Abladestelle 14\n6 Paletten Bremsscheiben 120x80x75, 880 kg')).toEqual([])
  })
})

// Two messages that are read right alone, pasted together: both must be there, or the window has to say that
// something is missing. This is how most of the faults were found that nobody would have noticed.
describe('two messages in one', () => {
  interface Read { goods: string[]; said: boolean; whole: boolean }
  /** What tells the reader of the window that something was left out, or guessed for one of the rows. */
  const SAYS = new Set(['over', 'noSize', 'differs'])
  const told = (h: Harvest) => h.notes.some(n => SAYS.has(n.code)) || h.rows.some(r => r.notes.length > 0)
  const open = (text: string): Read => {
    try {
      const [l] = lists(openText(text)[0]), h = gather(l.grid, read(l)), all = h.rows.flatMap(r => (r.good ? [r.good] : []))
      return { goods: all.map(g => `${g.qty}×${[...g.size.slice(0, 2)].sort((a, b) => a - b)},${g.size[2]} ${g.weight.toFixed(1)}`), said: l.of > 0 || told(h), whole: all.length > 0 && all.every(g => g.qty > 0 && g.weight > 0 && g.size.every(v => v > 0)) }
    } catch { return { goods: [], said: true, whole: false } }
  }
  /** Equal goods of both are one kind of goods. */
  const sums = (list: string[]) => { const m = new Map<string, number>(); for (const g of list) { const [n, what] = g.split('×'); m.set(what, (m.get(what) ?? 0) + Number(n)) } return [...m].map(([what, n]) => `${n}×${what}`).sort().join() }
  const texts = (readFileSync(new URL('./tables/messages.txt', import.meta.url), 'utf8') as string).split(/^=====\n/m).map(b => ({ text: b.slice(0, b.search(/^=[>!] /m)).trimEnd(), right: !/^=! /m.test(b) }))
  // The same pairs every time.
  let seed = 8
  const pick = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n) }

  // `wrong` and `silent` are how many there may be at most: what the reader does now, and hardly any more.
  it.each([[1, 200, 14, 3], [9, 200, 22, 10]])('of up to %i lines', (most, pairs, wrongs, silents) => {
    const alone = texts.filter(t => t.right && t.text.split('\n').filter(l => l.trim()).length <= most).map(t => ({ text: t.text, ...open(t.text) })).filter(t => t.whole)
    const wrong: string[] = [], silent: string[] = []
    for (let i = 0; i < pairs; i++) {
      const a = alone[pick(alone.length)], b = alone[pick(alone.length)], text = a.text + ['\n', '\n\n'][i % 2] + b.text
      if (a === b) continue
      const got = open(text)
      if (sums(got.goods) === sums([...a.goods, ...b.goods])) continue
      wrong.push(text)
      if (!got.said) silent.push(text)
    }
    // Some cannot be told apart by anybody: a total at the end, a second size without a word in between.
    expect([wrong.length <= wrongs, silent.length <= silents], `${wrong.length} wrong, ${silent.length} silent\n${silent.join('\n=====\n')}`).toEqual([true, true])
  }, 120_000)
})
