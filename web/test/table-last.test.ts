// Words and headings that turned up in lists nobody had written for the reader: a weight "in total", the
// name of a pallet's base, columns that hold nothing but a unit, two weights in one cell.
import { describe, expect, it } from 'vitest'
import { gather } from '../src/io/detect'
import { judge } from '../src/io/judge'
import { lists, read } from '../src/io/lists'

const look = (text: string) => { const l = lists(judge(text))[0]; return gather(l.grid, read(l)) }
const goods = (text: string) => look(text).rows.flatMap(({ good: g }) => (g ? [`${g.qty} × ${g.name || '?'} ${g.size.map(x => x / 10).join('x')}, ${Number(g.weight.toFixed(1))} kg`] : []))

describe('a weight that is said of all', () => {
  it('with the words behind it', () => {
    for (const [text, name] of [
      ['40 koli ayakkabı 60x40x40, 240 kg hepsi', 'ayakkabı'], ['40 koli ayakkabı 60x40x40, 240 kg toplam', 'ayakkabı'],
      ['40 cartons shoes 60x40x40, 240 kg in total', 'shoes'], ['40 cartons shoes 60x40x40, 240 kg all in', 'shoes'], ['40 cartons shoes 60x40x40, 240 kg altogether', 'shoes'],
      ['40 Kartons Schuhe 60x40x40, 240 kg insgesamt', 'Schuhe'], ['40 Kartons Schuhe 60x40x40, 240 kg im Ganzen', 'Schuhe']
    ]) expect([text, goods(text)]).toEqual([text, [`40 × ${name} 60x40x40, 6 kg`]])
  })
  it('and of one where they say so', () => {
    expect(goods('40 cartons shoes 60x40x40, 14 kg each')).toEqual(['40 × shoes 60x40x40, 14 kg'])
    expect(goods('40 koli ayakkabı 60x40x40, 14 kg tanesi')).toEqual(['40 × ayakkabı 60x40x40, 14 kg'])
  })
})

describe('the base of a pallet by its name', () => {
  it('in three languages', () => {
    for (const text of ['6 palet deterjan, palet tipi EPAL, yükseklik 150 cm, 620 kg', '6 pallets detergent, standard euro base, height 150 cm, 620 kg', '6 Paletten Waschmittel, Euromaß, Höhe 150 cm, 620 kg'])
      expect([text, goods(text).map(g => g.replace(/× .*? (?=\d)/, '× '))]).toEqual([text, ['6 × 120x80x150, 620 kg']])
  })
  it('said once for a list that only tells heights', () => {
    const list = 'Ware\tPaletten\tHöhe (cm)\tkg\nMehl\t4\t150\t900\nZucker\t3\t120\t850\n\n'
    expect(goods(`${list}Alles Europaletten.`)).toEqual(['4 × Mehl 120x80x150, 900 kg', '3 × Zucker 120x80x120, 850 kg'])
    expect(goods(`${list}Paletten 100x120.`)).toEqual(['4 × Mehl 100x120x150, 900 kg', '3 × Zucker 100x120x120, 850 kg'])
    // Two different ones settle nothing.
    expect(goods(`${list}Paletten 100x120.\nMehl auf Europaletten.`)).not.toEqual(['4 × Mehl 100x120x150, 900 kg', '3 × Zucker 100x120x120, 850 kg'])
  })
})

describe('columns that hold a unit', () => {
  // Sides in inches are rounded up to whole millimetres.
  it('and what stands in front of them', () => {
    expect(goods('Artikel\tMenge\tLänge\tBreite\tHöhe\tME\tBruttogewicht\tGE\nPumpe\t4\t1200\t800\t900\tMM\t310\tKG\nMotor\t2\t800\t600\t700\tMM\t185\tKG')).toEqual(['4 × Pumpe 120x80x90, 310 kg', '2 × Motor 80x60x70, 185 kg'])
    expect(goods('Item\tCartons\tL\tW\tH\tUnit\tGross\tUnit\nLamp\t30\t24\t16\t12\tin\t22\tlb')).toEqual(['30 × Lamp 61x40.7x30.5, 10 kg'])
  })
  it('a quantity in kilograms is no number of pieces', () => {
    expect(look('Ürün\tMiktar\tBirim\tEn\tBoy\tYükseklik\nUn\t500\tKG\t80\t120\t150').rows[0].good?.qty).not.toBe(500)
  })
})

describe('two weights in one cell', () => {
  it('the higher one is gross', () => {
    expect(goods('Artikel\tPaletten\tMaße (cm)\tGewicht netto/brutto (kg)\nPapier\t3\t120x80x130\t800 / 825\nMappen\t2\t120x80x110\t410 / 432')).toEqual(['3 × Papier 120x80x130, 825 kg', '2 × Mappen 120x80x110, 432 kg'])
    expect(goods('Ürün\tPalet\tÖlçü\tBrüt / Net\nKağıt\t3\t120x80x130\t1.012 / 980 kg\nKarton\t2\t120x80x110\t432 / 410 kg')).toEqual(['3 × Kağıt 120x80x130, 1012 kg', '2 × Karton 120x80x110, 432 kg'])
    expect(goods('Ware: Kleber\nAnzahl: 5 Paletten\nMaße: 120 x 80 x 115 cm\nGewicht brutto/netto: 310/285 kg je Palette')).toEqual(['5 × Kleber 120x80x115, 310 kg'])
  })
  it('but not when they are far apart', () => {
    expect(goods('Artikel\tPaletten\tMaße (cm)\tGewicht (kg)\nPapier\t3\t120x80x130\t20 / 825')).toEqual(['3 × Papier 120x80x130, 0 kg'])
  })
})

describe('what is said below a table', () => {
  it('the unit of the sizes, and of what the weight is', () => {
    expect(goods('Item\tPallets\tL\tW\tH\tWeight\nTiles\t6\t48\t40\t36\t1450\nGrout\t2\t48\t40\t30\t900\n\nDimensions in inches, weight per pallet.')).toEqual(['6 × Tiles 122x101.6x91.5, 1450 kg', '2 × Grout 122x101.6x76.2, 900 kg'])
  })
  it('lines without a figure change nothing in the columns', () => {
    expect(goods('Sandık   İçerik            Adet    En    Boy   Yük.    Net     Brüt\n  4      Vana DN150          12    80    120    75     516      568\n  5      Vana DN200           6    80    120    85     498      552\n  6      Kelebek vana         4   100    120    90     380      438\n         SAYFA TOPLAMI       22                       1.394    1.558\n\nÖlçüler cm, ağırlıklar kg.                          İmza / Kaşe')).toEqual(['1 × Vana DN150 120x80x75, 568 kg', '1 × Vana DN200 120x80x85, 552 kg', '1 × Kelebek vana 120x100x90, 438 kg'])
  })
  it('cells left empty between blanks', () => {
    expect(goods('Stück   Verpackung     Ware              L      B      H    kg/Stk\n    6   Holzkiste      Gussteile       100     80     70       420\n    2   Holzkiste      Pumpen          120     90     85       310\n    4   Europalette    Stahlronden                    60       900\nMaße in cm.')).toEqual(['6 × Gussteile 100x80x70, 420 kg', '2 × Pumpen 120x90x85, 310 kg', '4 × Stahlronden 120x80x60, 900 kg'])
  })
})

describe('headings', () => {
  it('as warehouse programs write them', () => {
    expect(goods('Warenbezeichnung;Anz. HU;HU-Typ;L mm;B mm;H mm;Brutto kg\nRegalböden;5;EUP;1200;800;1450;1.012,5\nPfosten;2;EUP;1200;800;900;640,0')).toEqual(['5 × Regalböden 120x80x145, 1012.5 kg', '2 × Pfosten 120x80x90, 640 kg'])
    expect(goods('SKU;Desc;Pallets;PltType;H_mm;GW_kg_per_plt\n88-01;Wood screws;5;EUR;850;920\n88-07;Anchor bolts;2;EUR;700;870')).toEqual(['5 × Wood screws 120x80x85, 920 kg', '2 × Anchor bolts 120x80x70, 870 kg'])
    expect(goods('Description\tCases\tCase L (in)\tCase W (in)\tCase H (in)\tCase GW (lb)\nTowels\t20\t20\t16\t12\t22')).toEqual(['20 × Towels 50.8x40.7x30.5, 10 kg'])
  })
  it('E, B, Y are width, length and height', () => {
    expect(goods('Ürün\tAdet\tE\tB\tY\tKg\nDolap\t4\t60\t90\t200\t45')).toEqual(['4 × Dolap 90x60x200, 45 kg'])
  })
})

describe('figures that count no goods', () => {
  it('people, room, straps and the format of a tile', () => {
    expect(goods('12 palet fayans 120x80x90 1100 kg. Yükleme için 3 kişi gelecek, en az 6 spanzet getirin.')).toEqual(['12 × fayans 120x80x90, 1100 kg'])
    expect(goods('12 pallets tiles 120x80x90 1100 kg. We need 2 men and 6 straps.')).toEqual(['12 × tiles 120x80x90, 1100 kg'])
    expect(goods('8 Paletten Fliesen 120x80x90 1100 kg. Laderaum mindestens 6,20 x 2,45 x 2,40 m.')).toEqual(['8 × Fliesen 120x80x90, 1100 kg'])
    expect(goods("60x120'lik karo, 14 palet, palet 120x80x75, 1250 kg")).toEqual(['14 × karo 120x80x75, 1250 kg'])
  })
  it('a crate is no body of a lorry', () => {
    expect(goods('8 metal kasa oto cam. Kasa ölçüsü 180x120x160, dolu kasa 620 kg.')).toEqual(['8 × oto cam 180x120x160, 620 kg'])
  })
  it('the plate of a lorry in a chat', () => {
    expect(goods('34 ABC 123 yolda\n20 koli çay 60x40x40 12 kg')).toEqual(['20 × çay 60x40x40, 12 kg'])
  })
})

describe('sides said as people say them', () => {
  it('a metre and so many centimetres', () => {
    for (const said of ['bir metre kırk', '1 metre 40', '1,40 m']) expect([said, goods(`5 palet kablo 120x80, yüksekliği ${said}, 700 kg`)]).toEqual([said, ['5 × kablo 120x80x140, 700 kg']])
  })
})

describe('packages that have a number', () => {
  it('of so many: one each', () => {
    expect(goods('Crate 1/3: 120x80x90, 210 kg\nCrate 2/3: 120x80x90, 215 kg\nCrate 3/3: 100x80x70, 140 kg')).toEqual(['1 × Crate 1/3 120x80x90, 210 kg', '1 × Crate 2/3 120x80x90, 215 kg', '1 × Crate 3/3 100x80x70, 140 kg'])
    expect(goods('Package 1 of 3: 120x80x100 cm, 200 kg\nPackage 2 of 3: 80x60x60 cm, 90 kg\nPackage 3 of 3: 60x40x40 cm, 30 kg')).toEqual(['1 × Package 1 of 3 120x80x100, 200 kg', '1 × Package 2 of 3 80x60x60, 90 kg', '1 × Package 3 of 3 60x40x40, 30 kg'])
    expect(goods('1/3 palet: 80x120x150 450 kg\n2/3 palet: 80x120x140 430 kg\n3/3 palet: 80x120x90 210 kg')).toEqual(['1 × 1/3 palet 80x120x150, 450 kg', '1 × 2/3 palet 80x120x140, 430 kg', '1 × 3/3 palet 80x120x90, 210 kg'])
    expect(goods('Pkg\tDims (cm)\tGross (kg)\n1/3\t120x80x100\t400\n2/3\t120x80x110\t420\n3/3\t120x80x90\t380')).toEqual(['1 × ? 120x80x100, 400 kg', '1 × ? 120x80x110, 420 kg', '1 × ? 120x80x90, 380 kg'])
    expect(goods('Kasa 3/5: 120x100x90 310 kg\nKasa 4/5: 120x100x95 325 kg\nKasa 5/5: 120x100x60 180 kg')).toEqual(['1 × Kasa 3/5 120x100x90, 310 kg', '1 × Kasa 4/5 120x100x95, 325 kg', '1 × Kasa 5/5 120x100x60, 180 kg'])
  })
  it('below the number of pallets', () => {
    expect(goods('3 palet makine parçası\nKasa 1: 120x80x90 210 kg\nKasa 2: 100x80x90 180 kg')).toEqual(['1 × makine parçası 120x80x90, 210 kg', '1 × makine parçası 100x80x90, 180 kg'])
  })
})

describe('goods in other words', () => {
  it('sides written out, bases by two sides', () => {
    expect(goods('iki metre on santim boyunda 4 kasa, eni 80, yüksekliği 90, 300 kg')).toEqual(['4 × ? 210x80x90, 300 kg'])
    expect(goods('6 palet un, 120/80, yükseklik 150, 900 kg')).toEqual(['6 × un 120x80x150, 900 kg'])
    expect(goods('2 skids machinery 48 x 40 x 88 in - G.W. 950 lbs each')).toEqual(['2 × machinery 122x101.6x223.6, 430.9 kg'])
  })
  it('German words that say of what the size is', () => {
    expect(goods('3 Paletten Fliesen, Palettenmaß 120x80x150, Palettengewicht 400 kg')).toEqual(['3 × Fliesen 120x80x150, 400 kg'])
    expect(goods('Palettenanzahl: 5\nPalettenmaße: 120x80x150 cm\nPalettengewicht: 400 kg')).toEqual(['5 × ? 120x80x150, 400 kg'])
    expect(goods('12 Fässer, Fasshöhe 88 cm, Fassdurchmesser 58 cm, 215 kg je Fass')).toEqual(['12 × ? 58x58x88, 215 kg'])
    expect(goods('6 Rollen, Rollenlänge 160 cm, Rollendurchmesser 40 cm, Rollengewicht 90 kg')).toEqual(['6 × ? 160x40x40, 90 kg'])
  })
  it('and Turkish ones', () => {
    expect(goods('Palet boyu 120, palet eni 80, palet yüksekliği 150, palet ağırlığı 400 kg, 3 palet')).toEqual(['3 × ? 120x80x150, 400 kg'])
  })
  it('pallets by the name of their base', () => {
    expect(goods('33 Euro mit Tierfutter, jede so 1,4 hoch. Gesamtgewicht 23,1 t.')).toEqual(['33 × Tierfutter 120x80x140, 700 kg'])
  })
  it('sides below each other tell their unit together', () => {
    expect(goods('Boy: 420\nEn: 160\nYükseklik: 230\nMal: Jeneratör\nKap sayısı: 1\nBrüt ağırlık: 3850')).toEqual(['1 × Jeneratör 420x160x230, 3850 kg'])
  })
  it('one each', () => {
    expect(goods('12 palet A 80x120x150 her biri 400 kg\n5 palet B 80x120x100 300 kg')).toEqual(['12 × ? 80x120x150, 400 kg', '5 × ? 120x80x100, 300 kg'])
    expect(goods('2 makine var: cnc torna 3,2x1,8x2,0 m 4,5 ton; kompresör 150x90x140 600 kg')).toEqual(['1 × cnc torna 320x180x200, 4500 kg', '1 × kompresör 150x90x140, 600 kg'])
  })
})

describe('what does not count', () => {
  it('how many vehicles, and what they hold', () => {
    expect(goods("2 TIR lık yük var, 33'er palet, 80x120x160, 500 kg")).toEqual(['33 × ? 80x120x160, 500 kg'])
    expect(goods('Araç kasa ölçüsü en az 620x245x250 olsun. 12 palet 80x120x150 400 kg')).toEqual(['12 × ? 80x120x150, 400 kg'])
    expect(goods('8 paket 650x50x40, 400 kg. Tır içi 13.60 zaten sığar')).toEqual(['8 × ? 650x50x40, 400 kg'])
  })
  it('a size that nobody knows yet', () => {
    expect(goods('12 palet deterjan 80x120x150 400 kg, 3 koli de var ama ölçüsünü bilmiyorum')).toEqual(['12 × deterjan 80x120x150, 400 kg'])
    expect(goods('4 sandık vana 120x100x90 600 kg. Diğer sandığın ölçüsünü depocu atacak')).toEqual(['4 × vana 120x100x90, 600 kg'])
  })
  it('the same number once more, and pallets that were not used', () => {
    expect(goods('2 kat 5er palet, yani 10 palet su, 80x120x100, 700 kg')).toEqual(['10 × su 80x120x100, 700 kg'])
    expect(goods('40 koli ayakkabı 60x40x40 14 kg, palete koymadık')).toEqual(['40 × ayakkabı 60x40x40, 14 kg'])
  })
})
