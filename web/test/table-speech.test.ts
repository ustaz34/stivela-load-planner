// What people write below, behind and between the figures of a load: that one of them was wrong, that some
// of it is gone, what an empty pallet weighs, which share of a sum is whose.
import { describe, expect, it } from 'vitest'
import { gather } from '../src/io/detect'
import { judge } from '../src/io/judge'
import { lists, read } from '../src/io/lists'

const look = (text: string) => { const l = lists(judge(text))[0]; return gather(l.grid, read(l)) }
const goods = (text: string) => look(text).rows.flatMap(({ good: g }) => (g ? [`${g.qty} × ${g.name || '?'} ${g.size.map(x => x / 10).join('x')}, ${Number(g.weight.toFixed(1))} kg`] : []))
const over = (text: string) => look(text).notes.find(n => n.code === 'over')?.a

describe('one value for each of the goods', () => {
  it('weights in the order of the sizes', () => {
    for (const text of [
      'Üç sandık var: 120x80x90, 140x80x100 ve 160x100x110 cm. Ağırlıkları sırasıyla 210, 260 ve 340 kg.',
      'Three crates: 120x80x90, 140x80x100 and 160x100x110 cm. Weights 210, 260 and 340 kg.',
      'Drei Kisten: 120x80x90, 140x80x100 und 160x100x110 cm. Gewichte 210, 260 und 340 kg.'
    ]) expect(goods(text)).toEqual(['1 × ? 120x80x90, 210 kg', '1 × ? 140x80x100, 260 kg', '1 × ? 160x100x110, 340 kg'])
  })
  it('a number of pieces and a weight are no such values', () => {
    expect(goods('Ürün: Koltuk, miktar 12, 48 kg, 90x85x95')).toEqual(['12 × Koltuk 90x85x95, 48 kg'])
  })
})

describe('a figure that somebody takes back', () => {
  const both = ['12 × un 80x120x150, 900 kg', '6 × şeker 80x120x140, 950 kg'], load = '10 palet un 80x120x150 900 kg, 6 palet şeker 80x120x140 950 kg. '
  it('goes to the goods whose name stands beside it, wherever they are', () => {
    for (const said of ['Pardon, un 12 palet olacak, 10 değil.', 'Pardon, un 12 palet olacak.', 'Un 12 palet, 10 değil.', 'Un 10 değil 12 palet.', '10 değil 12 palet olacak.']) expect([said, goods(load + said)]).toEqual([said, both])
    expect(goods(load + 'Un 12 palet, 10 değil. Şeker 900 kg olacak, 950 değil.')).toEqual(['12 × un 80x120x150, 900 kg', '6 × şeker 80x120x140, 900 kg'])
  })
  it('in English and German', () => {
    expect(goods('10 pallets flour 80x120x150 900 kg, 6 pallets sugar 80x120x140 950 kg. Sorry, flour is 12 pallets, not 10.')).toEqual(['12 × flour 80x120x150, 900 kg', '6 × sugar 80x120x140, 950 kg'])
    expect(goods('10 Paletten Mehl 80x120x150 900 kg, 6 Paletten Zucker 80x120x140 950 kg. Korrektur: Mehl 12 Paletten, nicht 10.')).toEqual(['12 × Mehl 80x120x150, 900 kg', '6 × Zucker 80x120x140, 950 kg'])
    expect(goods('7 Paletten Fliesen 80x120x90, 1.100 kg je Palette. Korrektur: 9 Paletten, nicht 7.')).toEqual(['9 × Fliesen 80x120x90, 1100 kg'])
  })
  it('one side or a whole size', () => {
    expect(goods('8 palet cam 100x120x160, 640 kg. Yükseklik 160 değil 135 olacak.')).toEqual(['8 × cam 100x120x135, 640 kg'])
    expect(goods('8 palet cam 100x120x160, 640 kg. Yükseklik 135 cm olacak, 160 değil.')).toEqual(['8 × cam 100x120x135, 640 kg'])
    expect(goods('50 koli bardak 60x40x30 9 kg. Koli 60x40x30 değil 60x40x25.')).toEqual(['50 × bardak 60x40x25, 9 kg'])
  })
  it('below a table', () => {
    const table = 'Ürün\tPalet\tEbat\tBrüt kg\nUn\t10\t80x120x150\t900\nŞeker\t6\t80x120x140\t950\n\n'
    expect(goods(`${table}Şeker 6 değil 7 palet.`)).toEqual(['10 × Un 80x120x150, 900 kg', '7 × Şeker 80x120x140, 950 kg'])
  })
})

describe('goods that do not come along', () => {
  it('are named with the reason and not loaded', () => {
    for (const text of [
      '12 palet peynir 80x120x150 700 kg, 4 palet zeytin 80x120x120 820 kg. Zeytin iptal.',
      '12 palet peynir 80x120x150 700 kg, 4 palet zeytin 80x120x120 820 kg. Zeytin bu sevkiyatta yok.',
      '12 pallets peynir 80x120x150 700 kg, 4 pallets olives 80x120x120 820 kg. The olives are already gone.',
      '12 Paletten peynir 80x120x150 700 kg, 4 Paletten Oliven 80x120x120 820 kg. Die Oliven sind schon weg.'
    ]) {
      const { rows } = look(text)
      expect([text, goods(text), rows.filter(r => r.why === 'gone').length]).toEqual([text, ['12 × peynir 80x120x150, 700 kg'], 1])
    }
  })
  it('some of them', () => {
    expect(goods('12 palet peynir 80x120x150 700 kg. 2 paleti iptal oldu.')).toEqual(['10 × peynir 80x120x150, 700 kg'])
  })
  it('a row of a table, taken back below it', () => {
    const text = 'Ürün\tPalet\tEbat\tBrüt kg\nUn\t10\t80x120x150\t900\nŞeker\t6\t80x120x140\t950\nTuz\t2\t80x120x100\t1000\n\nTuz bu sevkiyatta yok.'
    expect([goods(text), look(text).rows.filter(r => r.why === 'gone').length]).toEqual([['10 × Un 80x120x150, 900 kg', '6 × Şeker 80x120x140, 950 kg'], 1])
  })
})

describe('what a weight is said of', () => {
  it('the empty pallet comes on top of what stands on it', () => {
    expect(goods('5 palet cips 80x120x180, palette 48 koli, koli net 3,2 kg, palet darası 25 kg')).toEqual(['5 × cips 80x120x180, 178.6 kg'])
    expect(goods('16 palet buğday 100x120x135, her palette 40 torba, torba 25 kg. Palet tahtası 20 kg.')).toEqual(['16 × buğday 100x120x135, 1020 kg'])
    expect(goods('4 sandık yedek parça 100x80x90, net 300 kg, dara 45 kg')).toEqual(['4 × yedek parça 100x80x90, 345 kg'])
  })
  it('and is no weight of the goods', () => {
    expect(goods('Palet darası: un paleti 22 kg, şeker paleti 18 kg.\n10 palet un 80x120x150 900 kg, 6 palet şeker 80x120x140 950 kg')).toEqual(['10 × un 80x120x150, 900 kg', '6 × şeker 80x120x140, 950 kg'])
  })
  it('the share of a sum', () => {
    for (const said of ['Brüt ağırlık 7.860 kg, bunun 2.400 kg\'ı sandıklar.', 'Toplam 7.860 kg, sandıkların ağırlığı 2.400 kg.']) expect([said, goods(`11 palet 80x120x140 ve 3 sandık 200x100x90. ${said}`)]).toEqual([said, ['11 × ? 80x120x140, 496.4 kg', '3 × ? 200x100x90, 800 kg']])
  })
  it('an exclamation mark ends a sentence and corrects nothing', () => {
    expect(goods('1 kasa çelik kalıp, çok ağır!! 240 kg, 60x60x50\n3 palet boya 80x120x110, 780 kg')).toEqual(['1 × çelik kalıp 60x60x50, 240 kg', '3 × boya 80x120x110, 780 kg'])
  })
  it('a figure that no goods can take is shown to the user', () => {
    expect(over('12 palet seramik 80x120x100, 1.050 kg. Bir öncekinde 1.180 kg gelmişti.')).toBe('1.180 kg')
    expect(over('12 palet seramik 80x120x100, 1.050 kg, 900 kg, 780 kg')).toBe('900 kg\n780 kg')
    // What a forklift lifts and what came last time belongs to no goods, and says so itself.
    for (const more of ['', ' Forklift 2.500 kg kaldırıyor.']) expect(over(`12 palet seramik 80x120x100, 1.050 kg.${more}`)).toBeUndefined()
  })
})

describe('goods on pallets', () => {
  it('several kinds on the same pallets are loaded once, with what they weigh', () => {
    expect(goods('40 koli havlu 60x40x40 12 kg, 20 koli nevresim 60x40x50 14 kg, hepsi 4 palet üzerinde 80x120x180')).toEqual(['4 × havlu, nevresim 80x120x180, 190 kg'])
    expect(goods('40 cartons towels 60x40x40 12 kg, 20 cartons bedding 60x40x50 14 kg, all on 4 pallets 80x120x180')).toEqual(['4 × towels, bedding 80x120x180, 190 kg'])
    expect(goods('40 Kartons Handtücher 60x40x40 12 kg, 20 Kartons Bettwäsche 60x40x50 14 kg, alles auf 4 Paletten 80x120x180')).toEqual(['4 × Handtücher, Bettwäsche 80x120x180, 190 kg'])
  })
  it('or with the sum that is given for all', () => {
    const list = '320 cartons mugs 42x32x28, 14.5 kg\n180 cartons plates 31x31x24, 11 kg\n', end = 'Palletised on 10 pallets, each 120x100x165 cm. Total gross weight incl. pallets: 7,020 kg.'
    for (const sum of ['', 'TOTAL CARTONS: 500\n']) expect(goods(list + sum + end)).toEqual(['10 × mugs, plates 120x100x165, 702 kg'])
  })
  it('other pallets beside them are goods of their own', () => {
    expect(goods('40 koli havlu 60x40x40 12 kg, 20 koli nevresim 60x40x50 14 kg, 4 palet fayans 80x120x90 1100 kg')).toEqual(['40 × havlu 60x40x40, 12 kg', '20 × nevresim 60x40x50, 14 kg', '4 × fayans 80x120x90, 1100 kg'])
  })
})

describe('tables whose columns were lost on the way', () => {
  it('parted by single blanks, as copied from a PDF', () => {
    expect(goods('Ürün Adet En Boy Yükseklik Ağırlık\nMasa 10 80 160 75 35\nDolap 4 60 200 55 80\nSehpa 12 60 60 45 9')).toEqual(['10 × Masa 160x80x75, 35 kg', '4 × Dolap 200x60x55, 80 kg', '12 × Sehpa 60x60x45, 9 kg'])
    expect(goods('No Artikel Anzahl L B H Gewicht kg\n1 Pumpe 4 120 80 90 210\n2 Motor 2 140 90 100 380\n3 Ventil 12 60 40 40 18')).toEqual(['4 × Pumpe 120x80x90, 210 kg', '2 × Motor 140x90x100, 380 kg', '12 × Ventil 60x40x40, 18 kg'])
  })
  it('a name that takes two lines leaves the figures where they are', () => {
    const { rows } = look('Açıklama\tKoli\tKoli ölçüsü\tKoli kg\nPamuklu nevresim takımı\nçift kişilik, beyaz\t40\t60x40x50\t14\nHavlu 50x90 cm\nlacivert\t60\t60x40x40\t12')
    expect(rows.flatMap(({ good: g }) => (g ? [[g.qty, ...g.size, g.weight]] : []))).toEqual([[40, 600, 400, 500, 14], [60, 600, 400, 400, 12]])
  })
  it('numbered pallets, with the cartons on each', () => {
    expect(goods('Pal.\tInhalt\tKartons\tMaße\tGewicht kg\n1\tSchrauben\t24\t80x120x90\t620\n2\tMuttern\t24\t80x120x90\t640\n3\tScheiben\t30\t80x120x110\t580')).toEqual(['1 × Schrauben 80x120x90, 620 kg', '1 × Muttern 80x120x90, 640 kg', '1 × Scheiben 80x120x110, 580 kg'])
  })
  it('a column that says how many stand on each pallet is no quantity', () => {
    for (const head of ['Palete dizilim', 'Paletteki koli', 'Palet başı koli', 'Cartons per pallet', 'Kartons je Palette']) expect([head, goods(`Ürün\tPalet\t${head}\tPalet ölçüsü\tPalet kg\nUn\t10\t40\t80x120x150\t900\nŞeker\t6\t44\t80x120x140\t950`)]).toEqual([head, ['10 × Un 80x120x150, 900 kg', '6 × Şeker 80x120x140, 950 kg']])
  })
  it('a list of lorries is no load', () => {
    expect(goods('Araç\tİç ölçü (m)\tTaşıma\tPalet\nTenteli tır\t13,60 x 2,45 x 2,70\t24 ton\t33 euro\n10 teker\t7,40 x 2,45 x 2,50\t12 ton\t18 euro')).toEqual([])
  })
})

describe('figures that count no goods', () => {
  it('tours, floors, towns, temperatures and prices', () => {
    expect(goods('Für Tour 17 morgen früh bitte:\n- 5 Pal. Mineralwasser (EUR, 160 hoch, 720 kg)\n- 30 Kartons Gläser, lose dazu, 40x30x25, je 6 kg')).toEqual(['5 × Mineralwasser 120x80x160, 720 kg', '30 × Gläser 40x30x25, 6 kg'])
    expect(goods('Piyano taşınacak, 150x65x125, 230 kilo. 3. kattan 1. kata.')).toEqual(['1 × Piyano 150x65x125, 230 kg'])
    expect(goods('Abholung: Lindenweg 12, 50667 Köln\n3 Kisten Werkzeug 120x80x90, je 310 kg')).toEqual(['3 × Werkzeug 120x80x90, 310 kg'])
    expect(goods('Goods: Olive oil\nPallets: 6 EUR\nHeight: 140 cm\nWeight: 820 kg per pallet\nTemperature: keep 14-18 C')).toEqual(['6 × Olive oil 120x80x140, 820 kg'])
  })
  it('number plates, houses, what a floor or a lorry bears', () => {
    expect(goods('Çekici 59 TR 884, dorse 59 DRS 12\n24 palet soda 100x100x120, 1.000 kg')).toEqual(['24 × soda 100x100x120, 1000 kg'])
    expect(goods('Max floor loading is 500 kg/m².\nDelivery: 66 Borough High Street, London SE1 1XQ\n8 cabinets, crated, 80 x 120 x 220 cm, 185 kg each')).toEqual(['8 × cabinets 80x120x220, 185 kg'])
    expect(goods('Fahrzeug: 12-Tonner mit Hebebühne, Nutzlast mind. 5 t\n5 Paletten Kleber 120x80x110 cm, gesamt 4.750 kg')).toEqual(['5 × Kleber 120x80x110, 950 kg'])
    expect(goods('Fabrika: Sanayi Mah. 118 ada 4 parsel, giriş saati 07.30-17.30\nEnjeksiyon makinesi: 5,2 x 1,4 x 2,1 m, 6,5 ton\n2009 model; 30 kW, 3 faz 380 V')).toEqual(['1 × Enjeksiyon makinesi 520x140x210, 6500 kg'])
    expect(goods('6 x 1000L IBC of liquid soap, 1200x1000x1150mm, 1,060kg ea')).toEqual(['6 × liquid soap 120x100x115, 1060 kg'])
  })
  it('the numbers of the fields on a waybill', () => {
    expect(goods('6 Marks   7 Number   8 Packing   9 Nature of goods     11 Gross kg    12 m3\nA-1          14      pallets     rice                 11.200       24,2\nA-2           4      pallets     lentils               3.000        5,2\n\nPallets 80 x 120, height rice 150 cm, lentils 180 cm.')).toEqual(['14 × rice 80x120x150, 800 kg', '4 × lentils 80x120x180, 750 kg'])
  })
})

describe('how many stand on one pallet', () => {
  it('or in how many cartons, and what the pallet itself measures', () => {
    for (const text of ['500 cartons 60x40x40, 20 per pallet. Pallet 120x80x170, 400 kg.', '500 Kartons 60x40x40, je 20 auf einer Palette. Palette 120x80x170, 400 kg.', '500 koli 60x40x40 18 kg, her palette 20 koli. Palet ölçüsü 120x80x170, brüt 400 kg.']) expect([text, goods(text)]).toEqual([text, ['25 × ? 120x80x170, 400 kg']])
    expect(goods('500 cartons 60x40x40, 18 kg each, 20 per pallet.')).toEqual(['500 × ? 60x40x40, 18 kg'])
  })
  it('and how many pallets that makes', () => {
    expect(goods('620 adet güneş paneli yüklenecek, her palette 31 panel var. Palet 230x113x125 cm, palet brüt 1.050 kg.')).toEqual(['20 × güneş paneli 230x113x125, 1050 kg'])
    expect(goods('620 solar panels, 31 panels per pallet. Pallet 230x113x125 cm, 1,050 kg gross per pallet.')).toEqual(['20 × solar panels 230x113x125, 1050 kg'])
    expect(goods('24 Fässer Reiniger, zu je 4 auf einer Chemiepalette 120x120. Höhe inkl. Palette 1,03 m, pro Fass brutto 228 kg, die Palette selbst 25 kg.')).toEqual(['6 × Reiniger 120x120x103, 937 kg'])
  })
})

describe('sizes and weights said by halves', () => {
  it('a pallet named by its kind, and its height', () => {
    expect(goods('8 Paletten Schokolade, Euroformat, 1,45 m hoch, brutto total 3.920 kg')).toEqual(['8 × Schokolade 120x80x145, 490 kg'])
    expect(goods('Filiale Bonn 3 Paletten, Filiale Trier 4 Paletten. Alles auf Europaletten, Höhe 160 cm, 380 kg je Palette.')).toEqual(['3 × Filiale Bonn 120x80x160, 380 kg', '4 × Filiale Trier 120x80x160, 380 kg'])
  })
  it('the same as other goods', () => {
    expect(goods('12 palet domates 80x120x160 700 kg, 5 palet biber, ölçü domatesle aynı, 520 kg')).toEqual(['12 × domates 80x120x160, 700 kg', '5 × biber 80x120x160, 520 kg'])
    expect(goods('12 pallets tomatoes 80x120x160 700 kg, 5 pallets peppers, same size as the tomatoes, 520 kg')).toEqual(['12 × tomatoes 80x120x160, 700 kg', '5 × peppers 80x120x160, 520 kg'])
  })
  it('one of two weighs this much and the other that', () => {
    for (const text of ['İki sehpa 240x80x190 cm. Biri 850 kg, diğeri 620 kg.', 'Two racks 240x80x190 cm. One weighs 850 kg, the other 620 kg.', '2 Gestelle 240x80x190 cm. Eines wiegt 850 kg, das andere 620 kg.']) expect([text, goods(text)]).toEqual([text, ['1 × ? 240x80x190, 850 kg', '1 × ? 240x80x190, 620 kg']])
  })
  it('the base in one column and the height in the next, without a heading', () => {
    for (const text of [
      '5\t120x80\t150\t610\tbebek bezi\n3\t120x80\t165\t480\tpeçete\n2\t120x100\t110\t790\tşampuan',
      'bebek bezi\t120x80\t150\t5\t610\npeçete\t120x80\t165\t3\t480\nşampuan\t120x100\t110\t2\t790'
    ]) expect(goods(text)).toEqual(['5 × bebek bezi 120x80x150, 610 kg', '3 × peçete 120x80x165, 480 kg', '2 × şampuan 120x100x110, 790 kg'])
    // Nothing says how high they are, and a weight is no height.
    expect(look('Havlu\t24\t60x40\t12\nBornoz\t18\t60x40\t14').rows.map(r => r.notes.map(n => n.code))).toEqual([['noHeight'], ['noHeight']])
  })
})

describe('sides said in another way', () => {
  it('a cube by one edge', () => {
    expect(goods('6 tane küp sandık, her kenarı 1 metre, 400 kg')).toEqual(['6 × ? 100x100x100, 400 kg'])
    expect(goods('64 Lampen in würfelförmigen Kartons, Kantenlänge 50 cm, je 4 kg')).toEqual(['64 × Lampen 50x50x50, 4 kg'])
    expect(goods('30 kutu, 40 cm küp, tanesi 6 kg')).toEqual(['30 × ? 40x40x40, 6 kg'])
    // Sugar in cubes is no cube.
    expect(goods('10 palet küp şeker 80x120, 150 cm yüksek, 900 kg')).toEqual(['10 × küp şeker 80x120x150, 900 kg'])
  })
  it('metres beside centimetres, and the pallet under the goods', () => {
    expect(goods("11 palet salça, paletler 1,20'ye 80, boy 130, 700 kg")).toEqual(['11 × salça 120x80x130, 700 kg'])
    expect(goods('8 palet cips, 80x120. Mal yüksekliği 150, palet de 15 santim. 210 kg')).toEqual(['8 × cips 80x120x165, 210 kg'])
  })
  it('one height for each of the goods', () => {
    for (const text of ['14 pallets rice 800 kg, 4 pallets lentils 750 kg. Pallets 80 x 120, height rice 150 cm, lentils 180 cm.', '14 palet rice 800 kg, 4 palet lentils 750 kg. Paletler 80x120, yükseklik rice 150 cm, lentils 180 cm.', '14 Paletten rice 800 kg, 4 Paletten lentils 750 kg. Paletten 80x120, Höhe rice 150 cm, lentils 180 cm.']) expect([text, goods(text)]).toEqual([text, ['14 × rice 80x120x150, 800 kg', '4 × lentils 80x120x180, 750 kg']])
  })
})

describe('forms', () => {
  it('with dots up to the colon', () => {
    expect(goods('Yükün cinsi .......: Kompresör\nAdet ..............: 2\nAmbalaj ...........: Ahşap kasa\nÖlçüler ...........: 180x90x160 cm\nBrüt ağırlık ......: 640 kg / adet')).toEqual(['2 × Kompresör 180x90x160, 640 kg'])
  })
})

describe('forms that came as text', () => {
  const press = '4 × wash basins 180x110x95, 310 kg'
  it('whatever parts the question from its answer', () => {
    const asks: [string, string][] = [['Cargo', 'wash basins'], ['Package type', 'wooden crate'], ['Number of packages', '4'], ['Size', '180 x 110 x 95 cm each'], ['Gross weight', '1240 kg total']]
    for (const sign of [': ', ' : ', ' - ', ' -> ', ' => ', ' = ', ':\n', ':\t', ' → ']) expect([sign, goods(asks.map(([q, a]) => q + sign + a).join('\n'))]).toEqual([sign, [press]])
    expect(goods('Cargo: wash basins   |  Package type: wooden crate\nNumber of packages: 4    Size: 180 x 110 x 95 cm\nGross weight: 310 kg each')).toEqual([press])
    expect(look(asks.map(([q, a]) => `${q} - ${a}`).join('\n')).rows.flatMap(r => r.good?.kind ?? [])).toEqual(['crate'])
  })
  it('answers below questions without a colon', () => {
    expect(goods('GOODS\nLaboratory furniture\nNO. OF PIECES\n7\nDIMENSIONS (L x W x H)\n150 x 75 x 92 cm\nWEIGHT PER PIECE\n64 kg')).toEqual(['7 × Laboratory furniture 150x75x92, 64 kg'])
  })
  it('several goods, one after the other', () => {
    expect(goods('1. yük cinsi: dolap\nkasa adedi: 4\nölçü: 120x80x200 cm\nkg: 180\n2. yük cinsi: masa\nkasa adedi: 6\nölçü: 160x80x75 cm\nkg: 45')).toEqual(['4 × dolap 120x80x200, 180 kg', '6 × masa 160x80x75, 45 kg'])
    expect(goods('Item 1: office chairs\nNumber of units: 40\nCarton dimensions: 62 x 62 x 48\nUnit weight: 16 kg\nItem 2: desks\nNumber of units: 12\nCarton dimensions: 165 x 85 x 15\nUnit weight: 42 kg')).toEqual(['40 × office chairs 62x62x48, 16 kg', '12 × desks 165x85x15, 42 kg'])
  })
  it('gross and net in one line, cartons on pallets, feet, a base with a name', () => {
    expect(goods('Product: LED panels\nPcs: 5 plts\nDims (cm): 120/100/155\nG.W./N.W.: 375 kg / 340 kg')).toEqual(['5 × LED panels 120x100x155, 375 kg'])
    expect(goods('Goods: wine | Packaging: cartons on pallets\nPallets: 4 | Cartons per pallet: 80\nPallet dimensions: 120 x 80 x 165 cm\nWeight per carton: 8.5 kg')).toEqual(['4 × wine 120x80x165, 680 kg'])
    expect(goods('Description: Aluminium extrusions in crate\nNo. of pkgs: 1\nLength (ft): 8\nWidth (ft): 3\nHeight (ft): 2\nWeight (lb): 240')).toEqual(['1 × Aluminium extrusions in crate 243.9x91.5x61, 108.9 kg'])
    expect(goods('Goods: Wine\nPallets: 10 EUR\nHeight: 150 cm\nWeight: 750 kg per pallet')).toEqual(['10 × Wine 120x80x150, 750 kg'])
    expect(goods('Yük bilgisi: Cam yünü\nPalet: 22\nÖlçü: 120x100\nİstif yüksekliği: 250\nAğırlık: ?')).toEqual(['22 × Cam yünü 120x100x250, 0 kg'])
  })
  it('leaves rows of goods and the forms of buildings and lorries alone', () => {
    expect(goods('1\tSERAMİK KARO 45X45\tPALET\t22\tEN:80\tBOY:120\tYÜK:85\tKG/PLT:1080\n2\tDERZ DOLGU\tPALET\t3\tEN:80\tBOY:120\tYÜK:110\tKG/PLT:920')).toEqual(['22 × SERAMİK KARO 45X45 120x80x85, 1080 kg', '3 × DERZ DOLGU 120x80x110, 920 kg'])
    expect(goods('DEPO BİLGİ FORMU\nAdres: Akçaburun Mah. Lojistik Cad. No 7, Tuzla\nKapalı alan: 2.400 m2\nTavan yüksekliği: 11,5 m\nRaf sistemi: sırt sırta, 5 kat\nPalet kapasitesi: 3.200 (80x120)\nGöz başına taşıma: 1.000 kg\nRampa sayısı: 4\nKapı ölçüsü: 300x350 cm\nAylık kira: palet başı 6 EUR')).toEqual([])
  })
})

describe('what a weight in a column is said of', () => {
  const kg = (text: string) => look(text).rows.flatMap(r => r.good?.weight ?? [])
  it('one package, unless none could be that heavy', () => {
    expect(kg('Malzeme\tAdet\tÖlçü\tAğırlık\nRedüktör\t4\t70x55x60\t185 kg\nMotor\t4\t95x60x65\t320 kg')).toEqual([185, 320])
    expect(kg('Malzeme\tAdet\tÖlçü (cm)\tAğırlık (kg)\nHavlu\t24\t60x40x35\t432\nBornoz\t12\t60x50x40\t216')).toEqual([18, 18])
  })
  it('stone and metal are heavier than anything else', () => {
    expect(kg('Eleman\tAdet\tBoy (m)\tEn (m)\tYükseklik (m)\tAğırlık (ton)\nPrefabrik kolon\t4\t9,5\t0,5\t0,5\t5,9\nPrefabrik kiriş\t6\t12\t0,4\t0,9\t10,8').map(Math.round)).toEqual([5900, 10800])
  })
  it('a pallet of eight tonnes is shown to the user', () => {
    expect(look('10 palet un 80x120x150, palet başı 8.000 kg').rows.flatMap(r => r.notes.map(n => n.code))).toEqual(['heavy'])
  })
})
