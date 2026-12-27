// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { combine, datedIn, gather, meanings, numberIn, orderIn, promise, rangeIn, readNumber, sizeIn, understand, yes, type Good, type Grid, type Harvest, type Setup } from '../src/io/detect'
import { openBook, openText } from '../src/io/xlsx'

declare const process: { cpuUsage(from?: { user: number; system: number }): { user: number; system: number } }
const file = (name: string) => openBook(new Uint8Array(readFileSync(new URL(`./tables/${name}`, import.meta.url)))).sort((a, b) => promise(b) - promise(a))[0]
/** "A:name B:size/cm?": every column with its meaning; a guessed unit has a question mark. */
const columns = (s: Setup) => s.columns.flatMap((c, i) => (c.role === 'skip' ? [] : [`${String.fromCharCode(65 + i)}:${c.role}${c.unit ? `/${c.unit}` : ''}${c.guessed ? '?' : ''}`])).join(' ')
const line = (g: Good) => `${g.name} | ${g.size.join('x')} | ${Number(g.weight.toFixed(2))} | ${g.qty}`
const rows = (h: Harvest) => h.rows.map(r => (r.good ? line(r.good) + (r.notes.length ? ` | ${r.state} ${r.notes.map(n => n.code).join(' ')}` : '') : `- ${r.why}`))
const table = (h: Harvest) => h.notes.map(n => (n.role ? `${n.code} ${n.role}` : n.code)).join(', ')
const all = (g: Grid, chosen?: number) => { const s = understand(g, chosen); return { s, h: gather(g, s) } }
const paste = (text: string) => all(openText(text)[0])

describe('headings in three languages', () => {
  const words: Record<string, string> = {
    name: 'Ürün Adı|Ürün|ÜRÜN TANIMI|Malzeme|Malzeme Açıklaması|Malın Cinsi|CİNSİ|Açıklama|Stok Adı|Mal Tanımı|Emtia|Description|Description of Goods|Item|Item Name|Product|Commodity|Goods|Article|Bezeichnung|Artikelbezeichnung|Artikel|Warenbezeichnung|Materialkurztext|Benennung|Produktname|Ürün Tarifi|Parça Adı|Yedek Parça Tanımı|Yük Cinsi|Yük Tanımı',
    more: 'Stok Kodu|Ürün Kodu|Malzeme No|Kod|Item No.|SKU|Part Number|Style No|Artikel-Nr.|Art.-Nr.|Materialnummer|Renk|Colour|Farbe|Model Kodu|Marka|Seri No|Parça No|Parça Kodu|Piece No.|Stücknummer',
    size: 'Koli Ölçüsü|KOLİ EBADI (CM)|Ebat|Boyutlar|Ölçüler (ExBxY)|Size|Carton Size (cm)|Dimensions LxWxH mm|Maße (LxBxH)|Abmessungen|Kartonmaße cm|Packmaß|L x B x H|En x Boy x Yükseklik|En/Boy/Yük|Meas.|MEASUREMENTS (CM)|Dış Ölçü|Außenmaße|Größe|Palet Ölçüsü|ENxBOYxYÜK|CTN. SIZE|Çap x Yükseklik (cm)|Ø x H',
    length: 'Boy|BOY (CM)|Uzunluk|Length|L (cm)|Länge|Länge (mm)|L|Koli Boyu|Länge [mm]|Boy (m)|Derinlik|Tiefe|Koli Ölçüsü Boy|Carton Measurement (cm) L',
    width: 'En|En (cm)|Genişlik (mm)|Width|W|B|Breite|Koli Eni|Breite mm|W (cm)|Carton Dimension W',
    height: 'Yükseklik|Yük.|Height|H|Höhe|Höhe (mm)|Koli Yüksekliği|H (cm)|Kalınlık|KOLİ YÜK.|Yük (cm)',
    across: 'Çap|Çap (cm)|Ø|Ø (mm)|Dış Çap|Rulo Çapı|Bobin çapı cm|Diameter|Outer diameter|Durchmesser|Außendurchmesser',
    qty: "Makara Adedi|Parça Sayısı|Koli Adedi|Koli Sayısı|KOLİ|Kap Adedi|Kasa Adedi|Adet|Miktar|Palet Sayısı|CTNS|No. of Cartons|No. Cartons|Nos. Pkgs|# of ctns|Number of packages|Qty|Q'TY|QTY (CTNS)|Quantity|Menge|Anzahl|Anzahl Kartons|Kartons|Kolli|Packstücke|Toplam Koli|TOPLAM KOLİ ADEDİ|PKGS|Kartonanzahl|Koli Adedi / Ctn Qty|KOLİ ADEDİ CTN QTY|Sevk Adedi|Liefermenge|Anzahl Behälter",
    pieces: 'Toplam Adet|Total PCS|Total Qty|Gesamtmenge|Stück gesamt|QTY (PCS)|Stück|T. Adet',
    inner: 'Koli İçi Adet|Koli İçi|Adet/Koli|PCS/CTN|Pcs per carton|Stück/Karton|Stück je Karton|VPE|Units per carton|PCS / CTN|Stk/Karton|Koli/Palet|Füllmenge',
    range: 'Koli No|CTN NO.|C/NO.|Carton Nos|CTN#|Karton-Nr.|Kolli-Nr.|KOLİ NUMARASI|Paletten-Nr.|Kap No|Marks & Nos|Behälter-Nr.',
    gross: 'Brüt KG|Brüt Ağırlık (kg)|Birim Brüt Ağırlık|Ağırlık|Ağırlık (gr)|Kg|G.W.|G.W. (KGS)|Gross Weight|Gr. Wt.|G.W./CTN|Weight|Weight per unit|Gewicht|Bruttogewicht|Brutto kg|Gewicht/Stk|Einzelgewicht|Brüt/Koli|Koli Ağırlığı|Weight (lbs)|Kg/Koli',
    grossAll: 'Toplam Brüt|T. Brüt KG|TOPLAM BRÜT AĞIRLIK|Toplam Kg|Total G.W.|T.G.W.|Total weight|Gesamtgewicht|Brutto gesamt|Total Gross Weight (kg)|Top. Brüt',
    net: 'Net KG|N.W.|Net Weight (kg)|Nettogewicht|Net|Netto|N.W. (KGS)|Nt. Wt.', netAll: 'Toplam Net|Total Net Weight|Netto gesamt|T.N.W.|T. NET',
    volume: 'Hacim|M3|Toplam m³|MEAS (CBM)|CBM|Volume m3|Volumen|Koli Hacmi|TOTAL CBM',
    stop: 'Varış Yeri|Teslim Yeri|Müşteri|Mağaza|Şehir|Destination|Ship To|Consignee|Empfänger|Zielort|Entladestelle|Durak|Boşaltma Yeri|Alıcı Adı|Stop|Lieferort|Teslim Adresi',
    kind: 'Ambalaj Türü|Ambalaj Şekli|Packaging|Package Type|Verpackungsart|Ladungsträger|Birim|Ölçü Birimi|Unit|Einheit|ME|Tür|Kap Cinsi',
    upright: 'Dik Taşınmalı|This side up|nicht kippen|Dik|Nasıl çevrilebilir|How it may be turned|Darf gedreht werden',
    tilt: 'Yan Yatar mı|Tiltable|kippbar', floor: 'Yalnızca tabana konur|Must stand on the floor|Muss auf dem Boden stehen', stack: 'İstif|İstiflenebilir|Max. Kat|Stackable|stapelbar|Stapelfaktor', topLoad: 'Üst Yük (kg)|Üst yük sınırı|Auflast (kg)|Load on top|Max. Auflast',
    nothing: 'Barkod|GTİP|Sıra No|S.No|No|Desi|Teslim Tarihi|Sipariş No|Birim Fiyat|Tutar|KDV|Delivery Date|Unit Price|Amount|HS Code|Remarks|Lieferdatum|Pos.|Einzelpreis|Bemerkung|Zolltarifnummer|Lieferschein-Nr.|Notlar|Lieferant|Teslim Şekli|EAN|Volumetric Weight|Hacimsel Ağırlık|Lademeter|Gümrük Tarife No|Dara|Dara (kg)|Tare|İç Çap|Masura Çapı|Gramaj (gr/m²)',
  }
  it.each(Object.entries(words))('%s', (role, list) => {
    for (const t of list.split('|')) expect([t, meanings(t)[0]?.[0] ?? 'nothing']).toEqual([t, role])
  })
  it('knows the plainest words of other languages', () => {
    const lists = { name: 'Désignation des marchandises|Descrizione merce|Descripción|Denumire marfă', qty: 'Nb colis|Nombre de colis|Quantité|Numero di colli|N. colli|Nº de bultos|Cantidad|Nr. colete|Cantitate', length: 'Longueur|Lunghezza|Largo|Lungime', width: 'Largeur (cm)|Larghezza|Ancho|Lățime', height: 'Hauteur|Altezza|Alto|Înălțime', gross: 'Poids brut (kg)|Peso lordo|Peso bruto|Greutate brută', net: 'Poids net|Peso netto|Peso neto|Greutate netă' }
    for (const [role, list] of Object.entries(lists)) for (const t of list.split('|')) expect([t, meanings(t)[0]?.[0]]).toEqual([t, role])
  })
  it('knows the order of the sides', () => {
    const order = Object.fromEntries(['ExBxY', 'LxBxH', 'BxTxH', 'HxBxT', 'W x H x D', 'YxExB', 'En-Boy-Yükseklik', 'Boy x En', 'En/Boy', 'Maße L/B/H (mm)', 'Koli Ölçüsü'].map(t => [t, orderIn(t).join('')]))
    // Where length, width and height stand.
    expect(order).toEqual({ ExBxY: '102', LxBxH: '012', BxTxH: '102', HxBxT: '210', 'W x H x D': '201', YxExB: '210', 'En-Boy-Yükseklik': '102', 'Boy x En': '012', 'En/Boy': '102', 'Maße L/B/H (mm)': '012', 'Koli Ölçüsü': '012' })
  })
})

describe('cells', () => {
  it.each<[string, ',' | '.', number]>([
    ['1.250,75', ',', 1250.75], ['1,250.75', ',', 1250.75], ['12,5', '.', 12.5], ['12.5', ',', 12.5], ['1.250', ',', 1250], ['1.250', '.', 1.25], ['1,250', '.', 1250], ['1,250', ',', 1.25],
    ['1.250.000', '.', 1250000], ["1'250", '.', 1250], ['1 250,5', ',', 1250.5], ['0.125', ',', 0.125], ['12.50', ',', 12.5], ['1234.567', ',', 1234.567],
  ])('%s with "%s" is %d', (text, sign, n) => expect(readNumber(text, sign)).toBeCloseTo(n, 9))
  it.each(['', 'a', '1,2,3.4,5', '1.2.3', '12a', '--1'])('%j is no number', t => expect(readNumber(t, ',')).toBeNaN())
  it('reads whole numbers with thousands', () => expect([readNumber('1.250', '.', true), readNumber('12.5', '.', true)]).toEqual([1250, 12.5]))
  it('reads units and words behind numbers', () => {
    const n = (t: string) => { const a = numberIn(t, ','); return a && `${a.n}${a.unit ?? ''}${a.percent ? '%' : ''}` }
    expect(['12,5 kg', '14 KGS.', 'ca. 14', '~3', '260 adet', '72 Koli', '15 kg/koli', '40 cm', '%18', '95.3%', '5 Paletten', '2 m'].map(n)).toEqual(['12.5kg', '14kg', '14', '3', '260', '72', '15kg', '40cm', '0.18%', '0.953%', '5', '2m'])
    expect(['12 EUR palet', '3 ahşap sandık', '2 sanayi paleti', '24 metal varil'].map(n)).toEqual(['12', '3', '2', '24'])
    expect(['12a', '12 EUR', '6 palet + 3 koli', 'M 8', '24" monitör', '12.12.2026', 'yok'].map(n)).toEqual([null, null, null, null, null, null, null])
  })
  it('reads sizes written in one cell', () => {
    const d = (t: string, loose = false) => { const a = sizeIn(t, ',', loose); return a && a.n.map(x => Number(x.toFixed(3))).join('|') + (a.unit ?? '') + (a.round ? ' round' : '') }
    expect(['60x40x40', '60*40*40 cm', '600 × 400 × 400 mm', '60/40/40', '60-40-40', '60X40X30 CM.', '36,5 x 57 x 38', '1.200 x 800 x 1.500', '1200x800xH1450mm', '120x80', '1,2 m x 80 cm x 1,5 m', 'Ø58 x 88 cm', '24"x20"x18"'].map(t => d(t)))
      .toEqual(['60|40|40', '60|40|40cm', '600|400|400mm', '60|40|40', '60|40|40', '60|40|30cm', '36.5|57|38', '1200|800|1500', '1200|800|1450mm', '120|80', '1200|800|1500mm', '58|88cm round', '24|20|18in'])
    // Letters in the cell say which side is which.
    expect(['En 40 Boy 60 Yük. 35', 'H38 x W40 x L60 cm', 'G80xD120xY90', 'L: 120 cm, B: 80 cm, H: 145 cm'].map(t => d(t))).toEqual(['60|40|35', '60|40|38cm', '120|80|90', '120|80|145cm'])
    expect(d('60 40 40', true)).toBe('60|40|40')
    // The g of a width among other letters is none in "500 g 12 adet".
    expect(['L 60 G 40 Y 40', 'G: 40 L: 60 Y: 40', 'Havlu 500 g 12 adet', 'Çay 1000 g 12 paket', 'Un 5 kg 4 adet'].map(t => d(t))).toEqual(['60|40|40', '60|40|40', null, null, null])
    // A height apart, a unit in brackets, a weight or a remark behind the sides.
    expect(['80x120 h:145', '80x120 (h 145 cm)', '80*120 cm, yük. 145 cm', '80x120 Höhe 145', '80x120 cm h: 1,45 m', 'h:145 80x120', 'Ø58 h:88', '24x16x16 (inch)', '1.200x800x1.500 (mm)', '60x40x40 (30 adet)'].map(t => d(t)))
      .toEqual(['80|120|145', '80|120|145cm', '80|120|145cm', '80|120|145', '800|1200|1450mm', '80|120|145', '58|88 round', '24|16|16in', '1200|800|1500mm', '60|40|40'])
    expect(['60x40x40 / 16 kg', '60x40x40-16kg', '16 kg, 60x40x40 cm', 'En:40 Boy:60 Yük:35 Kg:16', '80x120 h:145 cm 612 kg', '60x40x40 16 kg (30 adet)'].map(t => d(t))).toEqual(['60|40|40', '60|40|40', '60|40|40cm', '60|40|35', '80|120|145cm', '60|40|40'])
    expect(['80x120 - 145', '60x40x40+5', '120x80x100 (2) 120x100x90 (1)', '120x30x30 cm / 60x30x30 cm', '16 kg', '612 kg 3 palet'].map(t => d(t))).toEqual([null, null, null, null, null, null])
    expect(['12/12/2026', '2026-12-14', '60x', 'x', '60', '0x40x40', '1x2x3x4', 'Tel 0212-555-44', 'M8x40 DIN 933 Schraube verzinkt'].map(t => d(t))).toEqual([null, null, null, null, null, null, null, null, null])
  })
  it('counts carton numbers', () => {
    expect(['1-50', '1 - 50', '51~80', '1 to 5', 'KOLİ 7', '7', '1-10, 15-20', 'A12-A15', '1/50'].map(t => rangeIn(t))).toEqual([50, 50, 30, 5, 1, 1, 16, 4, 50])
    expect([rangeIn('3/12', true), rangeIn(7), rangeIn(7.5), rangeIn('9-5'), rangeIn('abc'), rangeIn('1-99999999')]).toEqual([1, 1, 0, 0, 0, 0])
  })
  it('knows yes and no', () => expect(['Evet', 'E', 'x', 'JA', '✓', 1, true, 'H', 'nein', 'no', 0, '-', 'belki', null].map(yes)).toEqual([true, true, true, true, true, true, true, false, false, false, false, false, null, null]))
})

describe('packing lists', () => {
  it('Turkish textile list with letterhead, carton numbers and a total', () => {
    const { s, h } = all(file('tekstil-tr.xlsx'))
    expect(columns(s)).toBe('A:range C:name D:more E:inner F:qty G:pieces H:size/cm I:net/kg J:gross/kg K:netAll/kg L:grossAll/kg')
    expect(rows(h)).toEqual(['Tişört BEYAZ | 600x400x350 | 15 | 72', 'Tişört SİYAH | 600x400x350 | 15 | 180', 'Sweatshirt GRİ | 600x400x400 | 12 | 144', 'Havlu EKRU | 600x400x400 | 16 | 72',
      'Kot pantolon İNDİGO | 600x400x300 | 13 | 210', 'Nevresim takımı MAVİ | 600x400x300 | 10 | 144', 'Çorap KARIŞIK | 400x300x300 | 5 | 112', '- total', '- text', '- text'])
    expect(table(h)).toBe('fits qty, fits grossAll')
  })
  it('Turkish white goods with a heading in two rows and stops merged downwards', () => {
    const { s, h } = all(file('beyaz-esya-tr.xlsx'))
    expect(s.heading).toHaveLength(2)
    expect(columns(s)).toBe('C:name D:width/mm E:length/mm F:height/mm G:qty H:gross/kg I:grossAll/kg J:stop K:upright L:stack')
    expect(rows(h).slice(0, 3)).toEqual(['Kombi buzdolabı 191 cm | 630x580x1910 | 59 | 16', 'Çamaşır makinesi 8 kg | 650x600x880 | 71 | 27', 'Bulaşık makinesi 60 cm | 661x644x889 | 45.6 | 18'])
    const goods = h.rows.flatMap(r => r.good ?? [])
    expect(goods.map(g => g.stop)).toEqual([...Array(5).fill('Hamburg'), ...Array(5).fill('Rotterdam')])
    expect(goods.map(g => g.turn)).toEqual(['upright', 'upright', 'upright', 'upright', 'any', 'upright', 'upright', 'upright', 'any', 'upright'])
    // One layer: nothing on top. Three layers: two more pieces.
    expect(goods.slice(0, 3).map(g => g.topLoad)).toEqual([0, 142, 91.2])
    expect(table(h)).toBe('fits qty, fits grossAll')
  })
  it('Turkish catalogue with the usual mistakes', () => {
    const { h } = all(file('katalog-tr.xlsx'))
    expect(rows(h)).toEqual(['Ekmek kızartma makinesi | 356x614x458 | 1.85 | 40 | look asMm piece', 'Izgara ve tost makinesi | 600x410x330 | 3.6 | 60 | look netOver', 'Granit ızgara | 600x410x330 | 13.6 | 65',
      'Çay makinesi | 440x440x400 | 8 | 25', 'Elektrikli süpürge | 570x365x380 | 9.6 | 12', 'Mini fırın 50 L | 630x510x375 | 17.3 | 24', 'Buharlı ütü | 405x330x350 | 9.8 | 60'])
    expect(h.rows[0].notes.find(n => n.code === 'asMm')!.a).toBe('3560|6140|4580')
    const g = file('katalog-tr.xlsx')
    expect(gather(g, understand(g), { hidden: false, mend: false }).rows[0].good!.size).toEqual([3560, 6140, 4580])
  })
  it('English packing list with weights per line and a volume column', () => {
    const { s, h } = all(file('packing-list-en.xlsx'))
    expect(columns(s)).toBe('A:range B:name C:pieces D:inner E:qty F:netAll/kg G:grossAll/kg H:size/cm I:volume')
    expect(rows(h)).toEqual(['T-shirts, 100% cotton | 600x400x350 | 15 | 100', 'Hooded sweatshirts | 600x400x400 | 12 | 144', 'Bath towels | 600x400x400 | 16 | 72', 'Denim trousers | 600x400x300 | 13 | 210', 'Bed linen sets | 600x400x300 | 10 | 96', '- total', '- text'])
    expect(table(h)).toBe('fits qty, fits grossAll')
  })
  it('German parts list with numbers as text', () => {
    const { s, h } = all(file('teile-de.xlsx'))
    expect(columns(s)).toBe('C:name D:qty E:kind F:length/mm G:width/mm H:height/mm I:gross/kg J:grossAll/kg K:stop L:stack M:tilt')
    expect(rows(h)[3]).toBe('Großladungsträger schwer | 1140x980x750 | 450.5 | 12')
    expect(h.rows.flatMap(r => (r.good ? [[r.good.kind, r.good.turn, r.good.topLoad, r.good.stop]] : []))).toEqual([['crate', 'upright', null, 'Werk Stuttgart'], ['crate', 'upright', null, 'Werk Stuttgart'], ['pallet', 'upright', null, 'Werk München'], ['pallet', 'upright', 0, 'Werk München'], ['carton', 'any', null, 'Werk Stuttgart']])
  })
  it('German pallet list with a row for every pallet', () => {
    const { s, h } = all(file('paletten-de.xlsx'))
    expect(columns(s)).toBe('A:range B:name C:kind D:size/mm E:gross/kg F:stop')
    const goods = h.rows.flatMap(r => r.good ?? [])
    expect(goods).toHaveLength(33)
    expect(combine(goods).map(line)).toEqual(['Granatapfel | 1200x800x1834 | 415 | 8', 'Orangen | 1200x800x1944 | 697 | 15', 'Mandarinen | 1200x800x1584 | 697 | 10'])
  })
  it('American pallets in inches and pounds', () => {
    const { s, h } = all(file('pallets-us.xlsx'))
    expect(columns(s)).toBe('A:name B:qty C:length/in D:width/in E:height/in F:gross/lb G:stop H:stack')
    // 48 in = 1219.2 mm and 2,040 lb = 925.33 kg; sizes are rounded up.
    expect(rows(h)[0]).toBe('Ceramic tile | 1220x1016x813 | 925.33 | 10')
    expect(h.rows.map(r => [r.good!.topLoad, r.good!.stop])).toEqual([[0, 'Newark, NJ'], [null, 'Newark, NJ'], [0, 'Baltimore, MD']])
  })
  it('a list without a heading', () => {
    const { s, h } = all(file('basliksiz.xlsx'))
    expect(s.heading).toEqual([])
    expect(columns(s)).toBe('A:name B:length/cm? C:width/cm? D:height/cm? E:gross/kg F:qty')
    expect(rows(h)[0]).toBe('Bornoz | 600x400x400 | 14 | 260')
  })
  it('prefers the packing list to the invoice in the same file', () => {
    const g = file('iki-sayfa.xlsx'), { s, h } = all(g)
    expect(g.name).toBe('Çeki listesi')
    expect(columns(s)).toBe('A:name B:size/cm? C:qty D:netAll/kg E:grossAll/kg')
    expect(rows(h)).toEqual(['Portakal | 600x400x180 | 16.8 | 600', 'Mandalina | 400x300x180 | 10.5 | 640', 'Nar | 500x300x130 | 5 | 624', '- total'])
  })
  it('mixed cartons, hidden rows and a heading that repeats', () => {
    const g = file('karma-koli-tr.xlsx'), { s, h } = all(g)
    expect(rows(h)).toEqual(['Gömlek S | 600x400x400 | 12.5 | 10', '- part', '- part', 'Kaban | 800x500x450 | 14 | 5', '- hidden', '- heading', 'Pantolon | 600x400x300 | 13 | 20'])
    const kept = { ...g, rows: g.rows.map(row => row.map(v => (v === 'İptal edilen kalem' ? 'Eski kalem' : v))) }
    expect(rows(gather(kept, s, { hidden: true, mend: true }))[4]).toBe('Eski kalem | 800x500x450 | 14 | 5')
    // What was cancelled stays behind even where hidden rows are asked for.
    expect(rows(gather(g, s, { hidden: true, mend: true }))[4]).toBe('- gone')
  })
  it('bilingual list with a total after every product, a grand total and a summary below', () => {
    const { s, h } = all(file('ara-toplam-tr.xlsx'))
    expect(columns(s)).toBe('A:range C:name D:more E:qty F:inner G:pieces H:net/kg I:gross/kg J:size/cm K:volume')
    expect(rows(h)).toEqual(['Havlu 50x90 Beyaz | 600x400x400 | 16.05 | 40', 'Havlu 50x90 Ekru | 600x400x400 | 16.05 | 32', '- total', 'Bornoz Beyaz | 600x400x400 | 14 | 48', 'Bornoz Gri | 600x400x400 | 14 | 30', '- total', '- total', '- total', '- total'])
    expect(h.notes).toEqual([{ code: 'fits', role: 'qty', a: 150, b: 150 }, { code: 'fits', role: 'gross', a: 2247.6, b: expect.closeTo(2247.6, 6) }])
  })
  it('prefers a visible column to a hidden one, and says when only a hidden one is left', () => {
    const g = file('gizli-sutun-tr.xlsx'), { s, h } = all(g)
    expect(g.hiddenColumns).toEqual([2, 5, 8])
    expect(columns(s)).toBe('B:name D:size/cm? E:qty G:net/kg H:gross/kg')
    expect(rows(h)[0]).toBe('Çay makinesi | 440x440x400 | 8 | 120')
    expect(table(h)).toBe('unitGuess')
    const hidden = all({ ...g, hiddenColumns: [2, 3, 5, 8] })
    expect(columns(hidden.s)).toBe('B:name C:size/cm? E:qty G:net/kg H:gross/kg')
    expect(hidden.h.notes).toContainEqual({ code: 'hiddenColumns', a: '2' })
  })
  it('clothes: tells the cartons from the pieces in them by the carton numbers and the total', () => {
    const { s, h } = all(file('beden-tr.xlsx'))
    expect(columns(s)).toBe('A:range B:until C:name J:qty K:pieces L:gross/kg M:net/kg N:size/cm?')
    expect(rows(h)).toEqual(['- text', 'MAVİ | 600x400x300 | 9.8 | 12', 'MAVİ | 600x400x300 | 9.8 | 8', 'BEYAZ | 600x400x300 | 9.7 | 10', 'BEYAZ | 400x300x300 | 4.6 | 1', '- total'])
    expect(table(h)).toBe('unitGuess, fits qty')
  })
  it('groupage: names by the sender, kinds in words, warnings that keep load off', () => {
    const { s, h } = all(file('parsiyel-tr.xlsx'))
    expect(columns(s)).toBe('B:name D:stop E:qty F:kind G:size/cm? H:grossAll/kg I:volume K:care')
    expect(rows(h)[0]).toBe('Örnek Mermer | 1200x1000x600 | 900 | 6')
    expect(h.rows.flatMap(r => (r.good ? [[r.good.kind, r.good.turn, r.good.topLoad, r.good.stop]] : []))).toEqual([['crate', null, 0, 'Stuttgart'], ['pallet', 'upright', null, 'München'], ['carton', null, null, 'Augsburg'], ['carton', 'upright', null, 'Ulm']])
  })
  it('pallets with several articles are counted as pallets, not as the cartons on them', () => {
    const { s, h } = all(file('palet-koli-tr.xlsx'))
    expect(columns(s)).toBe('A:range C:name F:pieces G:size/cm H:gross/kg I:net/kg')
    expect(rows(h)).toEqual(['Kablo 3x1,5 | 800x1200x1450 | 612 | 1', '- part', 'Kablo 3x1,5 | 800x1200x1450 | 640 | 1', 'Priz | 800x1200x1600 | 310 | 1', '- part', '- part', '- total'])
    expect(table(h)).toBe('fits gross')
  })
  it('carton numbers that Excel turned into dates', () => {
    const { h } = all(file('tarih-koli-tr.xlsx'))
    expect(rows(h)).toEqual(['Havlu | 600x400x400 | 16 | 5 | look dated', 'Bornoz | 600x400x400 | 14 | 5 | look dated', 'Kot pantolon | 600x400x300 | 13 | 10 | look dated', 'Nevresim takımı | 600x400x300 | 10 | 20'])
    expect(h.rows.map(r => r.notes[0]?.b)).toEqual(['1–5', '6–10', '11–20', undefined])
    // As text they carry the name of the month in the language of the machine.
    expect(['01.May', '1-May', '5-Jan', '06.Eki', '01. Mai', 'Ara.20', 'Dec-20', '3 kasa', '12 adet', 'May'].map(v => datedIn(v)?.join('-') ?? '')).toEqual(['1-5', '1-5', '1-5', '6-10', '1-5', '12-20', '12-20', '', '', ''])
  })
  it('the same list with and without the results of its formulas', () => {
    expect(rows(all(file('formul-sonucsuz.xlsx')).h).slice(0, 3)).toEqual(rows(all(file('formul.xlsx')).h).slice(0, 3))
    expect(table(all(file('formul-sonucsuz.xlsx')).h)).toBe('stale')
  })
})

describe('pasted rows', () => {
  const cases: [string, string, string, string[]][] = [
    ['a heading in two rows whose merged cells are lost', 'Ürün\tKoli Ölçüsü (cm)\t\t\tKoli Adedi\tToplam Brüt\n\tEn\tBoy\tYük.\t\t\nHavlu\t40\t60\t40\t72\t1.152\nBornoz\t40\t60\t30\t10\t140',
      'A:name B:width/cm C:length/cm D:height/cm E:qty F:grossAll/kg', ['Havlu | 600x400x400 | 16 | 72', 'Bornoz | 600x400x300 | 14 | 10']],
    ['one heading over three columns', 'Ürün\tÖlçü\t\t\tAdet\tKg\nHavlu\t60\t40\t40\t72\t16', 'A:name B:length/cm? C:width/cm? D:height/cm? E:qty F:gross/kg', ['Havlu | 600x400x400 | 16 | 72']],
    ['German numbers', 'Bezeichnung;Länge;Breite;Höhe;Gewicht;Anzahl\nKarton A;60,5;40;40;12,5;1.250\nKarton B;80;60;40;1.012,5;3', 'A:name B:length/cm? C:width/cm? D:height/cm? E:gross/kg F:qty', ['Karton A | 605x400x400 | 12.5 | 1250', 'Karton B | 800x600x400 | 1012.5 | 3 | look heavy']],
    ['English numbers', 'Description,Length,Width,Height,Weight,Qty\n"Box, large",60.5,40,40,12.5,"1,250"', 'A:name B:length/cm? C:width/cm? D:height/cm? E:gross/kg F:qty', ['Box, large | 605x400x400 | 12.5 | 1250']],
    ['a heading in an unknown language', 'Név\tHosszúság\tSzélesség\tMagasság\tSúly\tMennyiség\nTörölköző\t60\t40\t40\t16\t72\nKöpeny\t60\t40\t30\t14\t110', 'A:name B:length/cm? C:width/cm? D:height/cm? E:gross/kg F:qty', ['Törölköző | 600x400x400 | 16 | 72', 'Köpeny | 600x400x300 | 14 | 110']],
    ['a French list with a stray size', 'Désignation\tNb\tLongueur\tLargeur\tHauteur\tPoids\nServiettes\t72\t60\t40\t40\t16,05\nPeignoirs\t48\t60\t40\t40\t14\nBouteilles\t6\t40\t30\t1200\t9', 'A:name B:qty C:length/cm? D:width/cm? E:height/cm? F:gross/kg', ['Serviettes | 600x400x400 | 16.05 | 72', 'Peignoirs | 600x400x400 | 14 | 48', 'Bouteilles | 400x300x12000 | 9 | 6 | look light']],
    ['numbers only', '60\t40\t40\t16\t72\n60\t40\t30\t14\t110', 'A:length/cm? B:width/cm? C:height/cm? D:gross/kg E:qty', [' | 600x400x400 | 16 | 72', ' | 600x400x300 | 14 | 110']],
    ['a single row', 'Bornoz\t60x40x40\t14\t260', 'A:name B:size/cm? C:gross/kg D:qty', ['Bornoz | 600x400x400 | 14 | 260']],
    ['the base of a pallet in one cell, its height in another', 'Ürün\tPalet Ölçüsü\tYükseklik\tPalet Sayısı\tBrüt Kg\nNar\t80x120\t183\t8\t415', 'A:name B:size/cm? C:height/cm? D:qty E:gross/kg', ['Nar | 800x1200x1830 | 415 | 8']],
    ['E, B, Y', 'Malzeme\tE\tB\tY\tAdet\tKg\nHavlu\t40\t60\t30\t72\t16', 'A:name B:width/cm? C:length/cm? D:height/cm? E:qty F:gross/kg', ['Havlu | 600x400x300 | 16 | 72']],
    ['L, B, H', 'Artikel\tL\tB\tH\tMenge\tkg\nTücher\t60\t40\t30\t72\t16', 'A:name B:length/cm? C:width/cm? D:height/cm? E:qty F:gross/kg', ['Tücher | 600x400x300 | 16 | 72']],
    ['metres', 'Ad\tBoy\tEn\tYükseklik\tAdet\tAğırlık\nKasa\t1,2\t0,8\t1,5\t4\t420\nKoli\t0,6\t0,4\t0,4\t10\t14', 'A:name B:length/m? C:width/m? D:height/m? E:qty F:gross/kg', ['Kasa | 1200x800x1500 | 420 | 4', 'Koli | 600x400x400 | 14 | 10']],
    ['a weight per line that only the total row gives away', 'Ad\tÖlçü\tAdet\tBrüt Kg\nA\t60x40x40\t10\t140\nB\t60x40x30\t30\t390\n\t\t40\t530', 'A:name B:size/cm? C:qty D:grossAll/kg', ['A | 600x400x400 | 14 | 10', 'B | 600x400x300 | 13 | 30', '- total']],
    ['products counted next to carton numbers', 'KOLİ NO\tMALIN CİNSİ\tADET\tNET KG\tBRÜT KG\tEBAT\n1\tGömlek\t50\t10\t11\t60x40x40\n2\tGömlek\t50\t10\t11\t60x40x40\n3\tPantolon\t30\t12\t13\t60x40x40', 'A:range B:name C:pieces D:net/kg E:gross/kg F:size/cm?', ['Gömlek | 600x400x400 | 11 | 1', 'Gömlek | 600x400x400 | 11 | 1', 'Pantolon | 600x400x400 | 13 | 1']],
    ['the third of three cartons', 'CTN NO\tITEM\tQTY\tG.W.\tDIM\n1/3\tShirts\t50\t11\t60x40x40\n2/3\tShirts\t50\t11\t60x40x40\n3/3\tJeans\t30\t13\t60x40x40', 'A:range B:name C:pieces D:gross/kg E:size/cm?', ['Shirts | 600x400x400 | 11 | 1', 'Shirts | 600x400x400 | 11 | 1', 'Jeans | 600x400x400 | 13 | 1']],
    ['cartons on numbered pallets', 'PALET NO\tÜRÜN\tKOLİ ADEDİ\tPALET ÖLÇÜSÜ\tBRÜT KG\n1\tA\t40\t80x120x180\t520\n1\tB\t10\t\t\n2\tC\t50\t80x120x180\t610', 'A:range B:name D:size/cm? E:gross/kg', ['A | 800x1200x1800 | 520 | 1', '- part', 'C | 800x1200x1800 | 610 | 1']],
    ['pallets and cartons, told apart by their base', 'Ürün\tKoli Adedi\tPalet Adedi\tBoy\tEn\tYük\tBrüt\nNar\t624\t8\t120\t80\t183\t415\nPortakal\t600\t15\t120\t80\t194\t697', 'A:name C:qty D:length/cm? E:width/cm? F:height/cm? G:gross/kg', ['Nar | 1200x800x1830 | 415 | 8', 'Portakal | 1200x800x1940 | 697 | 15']],
    ['cartons and pallets, told apart by their base', 'Ürün\tPalet Adedi\tKoli Adedi\tBoy\tEn\tYük\tBrüt\nNar\t8\t624\t50\t30\t13\t5\nPortakal\t15\t600\t60\t40\t18\t16,8', 'A:name C:qty D:length/cm? E:width/cm? F:height/cm? G:gross/kg', ['Nar | 500x300x130 | 5 | 624', 'Portakal | 600x400x180 | 16.8 | 600']],
    ['the weight of one product', 'Ürün\tKoli Adedi\tKoli İçi Adet\tEbat\tBirim Ağırlık (kg)\nHavlu\t72\t30\t60x40x40\t0,5\nÇorap\t112\t120\t40x30x30\t0,04', 'A:name B:qty C:inner D:size/cm? E:single/kg?', ['Havlu | 600x400x400 | 15 | 72', 'Çorap | 400x300x300 | 4.8 | 112']],
    ['products in total and per carton', 'Ürün\tAdet\tKoli İçi Adet\tEbat\tKg\nHavlu\t2160\t30\t60x40x40\t16\nÇorap\t1230\t120\t40x30x30\t5', 'A:name B:qty C:inner D:size/cm? E:gross/kg', ['Havlu | 600x400x400 | 16 | 2160', 'Çorap | 400x300x300 | 5 | 1230']],
    ['ordered and shipped', 'Artikel\tBestellmenge\tLiefermenge\tMaße\tGewicht\nTisch\t20\t12\t1200x800x150 mm\t22', 'A:name B:pieces C:qty D:size/mm E:gross/kg', ['Tisch | 1200x800x150 | 22 | 12']],
    ['drums', 'Malzeme\tÖlçü\tAdet\tKg\nYağ varili\tØ58 x 88 cm\t20\t190', 'A:name B:size/cm C:qty D:gross/kg', ['Yağ varili | 580x580x880 | 190 | 20']],
    ['drums and cartons, the drums with a diameter', 'Ürün\tBoy\tEn\tYükseklik\tÇap\tAdet\tKg\nKoli A\t60\t40\t40\t\t10\t16\nReçine\t\t\t88\t58\t4\t210', 'A:name B:length/cm? C:width/cm? D:height/cm? E:across/cm? F:qty G:gross/kg', ['Koli A | 600x400x400 | 16 | 10', 'Reçine | 580x580x880 | 210 | 4']],
    ['reels of paper, whose width is their height', 'BOBİN NO\tCİNSİ\tGRAMAJ (GR/M2)\tEN (CM)\tÇAP (CM)\tNET KG\tBRÜT KG\n44701\tTestliner\t120\t160\t125\t1.412\t1.420\n44702\tFluting\t100\t84\t125\t702\t708', 'A:range B:name D:width/cm E:across/cm F:net/kg G:gross/kg', ['Testliner | 1250x1250x1600 | 1420 | 1', 'Fluting | 1250x1250x840 | 708 | 1']],
    ['rolls lie', 'DESEN\tRULO ÇAPI (CM)\tRULO BOYU (CM)\tADET\tBRÜT KG\nHalı 1001\t38\t410\t6\t86\nHalı 1002\t42\t410\t4\t104', 'A:name B:across/cm C:length/cm D:qty E:gross/kg', ['Halı 1001 | 4100x380x380 | 86 | 6', 'Halı 1002 | 4100x420x420 | 104 | 4']],
    ['diameter and height in one cell, as the heading says', 'Ürün\tÇap x Yükseklik (cm)\tVaril Adedi\tVaril Brüt (kg)\nYağ\t58x88\t24\t195\nGres\t38x45\t12\t52', 'A:name B:size/cm C:qty D:gross/kg', ['Yağ | 580x580x880 | 195 | 24', 'Gres | 380x380x450 | 52 | 12']],
    ['crates on numbered pallets', 'PALET NO\tÜRÜN\tKALİBRE\tKASA ADEDİ\tPALET ÖLÇÜSÜ\tBRÜT KG\tNET KG\tDARA KG\n1\tPortakal\t4-5\t80\t80x120x210\t1.150\t1.040\t110\n2\tNar\t8-9\t96\t80x120x200\t980\t860\t120', 'A:range B:name E:size/cm? F:gross/kg G:net/kg', ['Portakal | 800x1200x2100 | 1150 | 1', 'Nar | 800x1200x2000 | 980 | 1']],
    ['the net weight, not that of the packaging', 'PALET NO\tÜRÜN\tPALET ÖLÇÜSÜ\tDARA KG\tNET KG\n1\tPortakal\t80x120x210\t110\t1.040', 'A:range B:name C:size/cm? E:net/kg', ['Portakal | 800x1200x2100 | 1040 | 1']],
    ['numbers of parts are no quantity', 'Parça No\tParça Adı\tBoy (mm)\tEn (mm)\tKalınlık (mm)\tAğırlık (kg)\tAdet\n1\tYan tabla\t2060\t590\t18\t16,5\t36\n2\tKapak\t1980\t495\t22\t14,2\t54', 'B:name C:length/mm D:width/mm E:height/mm F:gross/kg G:qty', ['Yan tabla | 2060x590x18 | 16.5 | 36', 'Kapak | 1980x495x22 | 14.2 | 54']],
    ['bins of the car industry', 'Teilenummer\tBezeichnung\tBehälter\tFüllmenge\tAnzahl Behälter\tL\tB\tH\tGewicht brutto\nA12\tHalter\tKLT 6428\t200\t48\t594\t396\t280\t18,4\nA13\tClip\tKLT 4314\t500\t24\t396\t297\t147\t6,2', 'B:name C:kind D:inner E:qty F:length/mm? G:width/mm? H:height/mm? I:gross/kg', ['Halter | 594x396x280 | 18.4 | 48', 'Clip | 396x297x147 | 6.2 | 24']],
    ['an unknown language, the quantity before the sizes', 'Наименование\tКол-во мест\tДлина\tШирина\tВысота\tВес брутто\nПолотенце\t72\t60\t40\t40\t16\nХалат\t48\t60\t40\t40\t14', 'A:name B:qty C:length/cm? D:width/cm? E:height/cm? F:gross/kg', ['Полотенце | 600x400x400 | 16 | 72', 'Халат | 600x400x400 | 14 | 48']],
    ['ditto marks', 'Ürün\tÖlçü\tAdet\tBrüt\nHavlu\t60x40x40\t72\t16\nBornoz\taynı\t10\t14', 'A:name B:size/cm? C:qty D:gross/kg', ['Havlu | 600x400x400 | 16 | 72', 'Bornoz | 600x400x400 | 14 | 10']],
    ['small parts', 'Teil\tMaße cm\tMenge\tkg\nBeschlag\t8x5x3\t400\t0,2\nScharnier\t10x6x4\t300\t0,3', 'A:name B:size/cm C:qty D:gross/kg', ['Beschlag | 80x50x30 | 0.2 | 400', 'Scharnier | 100x60x40 | 0.3 | 300']],
    ['quantities with their unit under a heading that speaks of packaging', 'Mal Cinsi\tAmbalaj\tEbatlar\tToplam Brüt (KG)\nZeytin\t1.250 KOLİ\t38 X 28 X 30\t14.375,0\nSalça\t16 PALET\t120 X 80 X 165\t15.208\nTOPLAM\t1.266 KAP\t\t29.583', 'A:name B:qty C:size/cm? D:grossAll/kg', ['Zeytin | 380x280x300 | 11.5 | 1250', 'Salça | 1200x800x1650 | 950.5 | 16', '- total']],
    ['three decimals everywhere, as business systems write them', 'Teslimat\tTanım\tTeslimat miktarı\tBrüt ağırlık\tHacim\tUzunluk\tGenişlik\tYükseklik\n80012345\tPompa\t12,000\t540,000\t2,304\t80,000\t60,000\t40,000\n80012345\tMotor\t8,000\t960,000\t1,536\t80,000\t60,000\t40,000', 'B:name C:qty D:grossAll/kg? E:volume F:length/cm? G:width/cm? H:height/cm?', ['Pompa | 800x600x400 | 45 | 12', 'Motor | 800x600x400 | 120 | 8']],
    ['the packages of a set', 'Ürün\tPaket\tPaket Ölçüsü (cm)\tPaket Kg\tAdet\nGardırop\t1/3\t206x65x12\t62\t18\n\t2/3\t120x60x20\t49\t18\n\t3/3\t90x60x15\t33\t18\nKomodin\t1/1\t55x45x40\t18\t36', 'A:name B:more C:size/cm D:gross/kg E:qty', ['Gardırop 1/3 | 2060x650x120 | 62 | 18', 'Gardırop 2/3 | 1200x600x200 | 49 | 18', 'Gardırop 3/3 | 900x600x150 | 33 | 18', 'Komodin 1/1 | 550x450x400 | 18 | 36']],
    ['first and last carton number under one heading', 'KOLİ NO\t\tÜRÜN\tEBAT\tBRÜT KG\n1\t12\tHavlu\t60x40x40\t16\n13\t20\tBornoz\t60x40x40\t14', 'A:range B:until C:name D:size/cm? E:gross/kg', ['Havlu | 600x400x400 | 16 | 12', 'Bornoz | 600x400x400 | 14 | 8']],
    ['a name written once for several colours', 'Ürün\tRenk\tEbat\tKoli\tKg\nHavlu\tBeyaz\t60x40x40\t40\t16\n\tEkru\t60x40x40\t32\t16\n\tGri\t\t30\t16\nBornoz\tBeyaz\t60x40x40\t48\t14', 'A:name B:more C:size/cm? D:qty E:gross/kg', ['Havlu Beyaz | 600x400x400 | 16 | 40', 'Havlu Ekru | 600x400x400 | 16 | 32', 'Havlu Gri | 600x400x400 | 16 | 30 | look sizeAbove', 'Bornoz Beyaz | 600x400x400 | 14 | 48']],
    ['totals whose word is not in the first cell, or missing', 'Teslim Yeri\tÜrün\tEbat\tKoli\tToplam Kg\nHamburg\tHavlu\t60x40x40\t72\t1152\nHamburg\tBornoz\t60x40x40\t48\t672\nHamburg\tTOPLAM\t\t120\t1824\nMünih\tHavlu\t60x40x40\t10\t160\nMünih\tBornoz\t60x40x40\t20\t280\nMünih\t\t\t30\t440\nMünih Toplam 30 koli\t\t\t30\t440', 'A:stop B:name C:size/cm? D:qty E:grossAll/kg', ['Havlu | 600x400x400 | 16 | 72', 'Bornoz | 600x400x400 | 14 | 48', '- total', 'Havlu | 600x400x400 | 16 | 10', 'Bornoz | 600x400x400 | 14 | 20', '- total', '- total']],
    ['pallets that are numbered, not counted, with their height apart', 'Palet\tÖlçü\tBrüt\n1\t80x120 h:145\t612\n2\t100x120 (h: 160 cm)\t850\n3\t80*120 H=90\t310', 'A:range B:size/cm? C:gross/kg', [' | 800x1200x1450 | 612 | 1', ' | 1000x1200x1600 | 850 | 1', ' | 800x1200x900 | 310 | 1']],
    ['one, two and three cartons behind the name', 'Ürün\tKoli\tÖlçü\tBrüt\nMasa\t1\t120x80x20\t32\nSandalye\t2\t60x60x90\t9\nDolap\t3\t200x60x15\t48', 'A:name B:qty C:size/cm? D:gross/kg?', ['Masa | 1200x800x200 | 32 | 1', 'Sandalye | 600x600x900 | 9 | 2', 'Dolap | 2000x600x150 | 48 | 3']],
    ['the weight in the cell with the size', 'Ürün\tKoli\tÖlçü / Ağırlık\nHavlu\t72\t60x40x40 / 16 kg\nBornoz\t48\t60x40x40 N:13 kg B:14 kg\nPerde\t10\t120x30x30', 'A:name B:qty C:size/cm?', ['Havlu | 600x400x400 | 16 | 72', 'Bornoz | 600x400x400 | 14 | 48', 'Perde | 1200x300x300 | 0 | 10 | look noWeight']],
    ['everything about the carton in one cell', 'Ürün\tKoli Bilgisi\tKoli Adedi\nHavlu\tEn:40 Boy:60 Yük:35 Kg:16\t72\nBornoz\tEn:40 Boy:60 Yük:40 Kg:14\t48', 'A:name B:size/cm? C:qty', ['Havlu | 600x400x350 | 16 | 72', 'Bornoz | 600x400x400 | 14 | 48']],
    ['the base of the pallet under its type', 'Palet tipi\tAdet\tYükseklik\tBrüt\nEUR 80x120\t12\t145\t612\nEUR 80x120\t6\t160\t700', 'A:size/cm? B:qty C:height/cm? D:gross/kg', [' | 800x1200x1450 | 612 | 12', ' | 800x1200x1600 | 700 | 6']],
    ['pallets that only have a name and a height', 'Ürün\tPalet Tipi\tPalet Adedi\tYükseklik (cm)\tKg\nHavlu\tEPAL\t12\t145\t612\nGranül\tCP1\t4\t160\t1050\nBoya\tSanayi paleti\t2\t120\t800\nMakine\tÖzel\t1\t150\t900', 'A:name B:kind C:qty D:height/cm E:gross/kg?', ['Havlu | 1200x800x1450 | 612 | 12', 'Granül | 1200x1000x1600 | 1050 | 4', 'Boya | 1200x1000x1200 | 800 | 2', 'Makine | 0x0x1500 | 900 | 1 | bad noLength noWidth']],
    ['a pallet of a tonne is none of 83 kg', 'Ürün\tEbat\tAdet\tAğırlık (kg)\tTür\nSeramik\t120x80x100\t12\t1000\tPalet', 'A:name B:size/cm? C:qty D:gross/kg? E:kind', ['Seramik | 1200x800x1000 | 1000 | 12']],
    ['a light tower on a square metre is no pallet of steel in millimetres', 'Boy\tEn\tYükseklik\tAdet\tKg\n100\t100\t350\t2\t50', 'A:length/cm? B:width/cm? C:height/cm? D:qty E:gross/kg?', [' | 1000x1000x3500 | 50 | 2']],
    ['pallets whose row holds the weight of all', 'Ürün\tEbat\tAdet\tAğırlık (kg)\nSeramik\t120x80x100\t12\t10800\nHavlu\t120x80x180\t6\t1500', 'A:name B:size/cm? C:qty D:grossAll/kg?', ['Seramik | 1200x800x1000 | 900 | 12', 'Havlu | 1200x800x1800 | 250 | 6']],
    ['units in brackets behind the size', 'Item\tQty\tSize\tWeight\nPump\t12\t24x16x16 (inch)\t35 lbs\nMotor\t4\t30x20x24 (inch)\t80 lbs', 'A:name B:qty C:size/in D:gross/lb', ['Pump | 610x407x407 | 15.88 | 12', 'Motor | 762x508x610 | 36.29 | 4']],
    ['the order of the sides below the heading', 'Ürün\tKoli\tÖlçü\tBrüt\n\t\t(Yük x En x Boy)\t\nHavlu\t72\t35x40x60\t16\nPerde\t10\t30x35x120\t12', 'A:name B:qty C:size/cm? D:gross/kg', ['Havlu | 600x400x350 | 16 | 72', 'Perde | 1200x350x300 | 12 | 10']],
    ['a caption between heading and goods', 'Ürün\tEbat\tKoli\tBrüt\nKOLİLER 60x40x40\nHavlu\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14', 'A:name B:size/cm? C:qty D:gross/kg', ['- text', 'Havlu | 600x400x400 | 16 | 72', 'Bornoz | 600x400x400 | 14 | 48']],
    ['a heading that repeats in other words', 'Ürün\tEn\tBoy\tYük.\tAdet\tKg\nHavlu\t40\t60\t40\t72\t16\nÜRÜN ADI\tEN\tBOY\tYÜKSEKLİK\tADET\tKG\nBornoz\t40\t60\t40\t48\t14', 'A:name B:width/cm? C:length/cm? D:height/cm? E:qty F:gross/kg', ['Havlu | 600x400x400 | 16 | 72', '- heading', 'Bornoz | 600x400x400 | 14 | 48']],
  ]
  it('stands drums and reels up and leaves rolls lying', () => {
    const { h } = paste('Ürün\tÇap\tYükseklik\tAdet\tKg\nReçine\t58\t88\t4\t210\nHalı\t38\t410\t6\t86')
    expect(h.rows.map(r => [r.good!.kind, r.good!.turn])).toEqual([['drum', 'upright'], ['carton', null]])
  })
  it.each(cases)('%s', (_, text, want, goods) => {
    const { s, h } = paste(text)
    expect(columns(s)).toBe(want)
    expect(rows(h)).toEqual(goods)
  })
})

describe('a unit at one weight column', () => {
  const weights = (s: Setup) => s.columns.flatMap(c => (c.role === 'gross' || c.role === 'grossAll' || c.role === 'net' || c.role === 'netAll' ? [`${c.role}/${c.unit}`] : [])).join(' ')
  const sums = (h: Harvest) => h.rows.flatMap(r => (r.good && r.notes.some(n => n.code === 'sums') ? [r.good.name] : []))
  const each = (h: Harvest) => h.rows.flatMap(r => (r.good ? [Number(r.good.weight.toFixed(2))] : []))

  it('holds for the total beside it that names none', () => {
    const { s, h } = paste('Item\tDimensions (inch)\tCTNS\tG.W. (lbs)\tTotal G.W.\nTowel\t24x16x16\t240\t24.2\t5808\nRobe\t24x16x16\t80\t23\t1840\nTOTAL\t\t320\t\t7648')
    expect(weights(s)).toBe('gross/lb grossAll/lb')
    expect(sums(h)).toEqual([])
    // 7,648 lb are 3,469.07 kg.
    expect(h.notes.filter(n => n.code === 'differs')).toEqual([])
    expect(each(h)).toEqual([10.98, 10.43])
  })
  it('is not handed on where two are named', () => {
    const { s } = paste('Item\tSize (cm)\tCTNS\tG.W. (kg)\tN.W. (lbs)\tTotal G.W.\nTowel\t60x40x40\t10\t12\t22\t120\nRobe\t60x40x40\t20\t11\t20\t220')
    expect(weights(s)).toBe('gross/kg net/lb grossAll/kg')
  })
  it('is taken from the cells as well as from a heading', () => {
    const { s, h } = paste('Item\tSize (cm)\tCTNS\tG.W.\tTotal G.W.\nTowel\t60x40x40\t10\t24.2 lbs\t242\nRobe\t60x40x40\t20\t23 lbs\t460')
    expect(weights(s)).toBe('gross/lb grossAll/lb')
    expect(sums(h)).toEqual([])
  })
  it('does not turn cartons into tonnes because their total is', () => {
    const { s, h } = paste('Ürün\tEbat (cm)\tKoli Adedi\tKoli Ağırlığı\tToplam Ağırlık (ton)\nHavlu\t60x40x40\t240\t12\t2,88\nBornoz\t60x40x40\t80\t15\t1,2')
    expect(weights(s)).toBe('gross/kg grossAll/t')
    expect(sums(h)).toEqual([])
    expect(each(h)).toEqual([12, 15])
  })
  it('nor grams into the total that is written in kilograms', () => {
    const { s, h } = paste('Ürün\tEbat (cm)\tKoli Adedi\tAğırlık (gr)\tToplam Ağırlık\nKart\t30x20x20\t240\t500\t120\nZarf\t30x20x20\t100\t800\t80')
    expect(weights(s)).toBe('gross/g grossAll/kg')
    expect(sums(h)).toEqual([])
    expect(each(h)).toEqual([0.5, 0.8])
  })
  it('leaves cartons in grams as they are where only the total names kilograms', () => {
    const { s, h } = paste('Ürün\tEbat (cm)\tKoli Adedi\tAğırlık\tToplam Ağırlık (kg)\nKart\t30x20x20\t240\t500\t120\nZarf\t30x20x20\t100\t800\t80')
    expect(weights(s)).toBe('gross/g grossAll/kg')
    expect(each(h)).toEqual([0.5, 0.8])
    const net = paste('Ürün\tEbat (cm)\tKoli Adedi\tNet Ağırlık\tToplam Net (kg)\nKart\t30x20x20\t240\t450\t108\nZarf\t30x20x20\t100\t700\t70')
    expect(each(net.h)).toEqual([0.45, 0.7])
  })
  it('does not weigh a carton in grams because its contents are', () => {
    const { s, h } = paste('Ürün\tEbat (cm)\tKoli Adedi\tNet (gr)\tBrüt Ağırlık\nBisküvi\t40x30x20\t200\t400\t10,5\nGofret\t40x30x20\t100\t350\t9,0')
    expect(weights(s)).toBe('net/g gross/kg')
    expect(each(h)).toEqual([10.5, 9])
  })
  it('gives gross grams to a net that is a little less', () => {
    const { s } = paste('Ürün\tEbat (cm)\tKoli Adedi\tBrüt (gr)\tNet\nKart\t30x20x20\t240\t500\t450\nZarf\t30x20x20\t100\t800\t700')
    expect(weights(s)).toBe('gross/g net/g')
  })
  it('never puts a load on top into grams', () => {
    const { h } = paste('Ürün\tEbat (cm)\tKoli Adedi\tAğırlık (gr)\tÜst Yük\nKart\t30x20x20\t240\t500\t40\nZarf\t30x20x20\t100\t800\t40')
    expect(h.rows.flatMap(r => (r.good ? [r.good.topLoad] : []))).toEqual([40, 40])
  })
  it('holds for gross beside net', () => {
    const { s } = paste('Item\tSize (in)\tCTNS\tN.W. (lbs)\tG.W.\nTowel\t24x16x16\t240\t22\t24\nRobe\t24x16x16\t80\t20\t23')
    expect(weights(s)).toBe('net/lb gross/lb')
  })
})

describe('rows that need a look', () => {
  it('says what is missing and keeps the rest', () => {
    const { h } = paste('Ad\tEn\tBoy\tYükseklik\tAdet\tKg\nA\t40\t60\t\t5\t10\nB\ta40\t60\t40\t5\t10\nC\t40\t60\t40\t\t10\nD\t40\t60\t40\t12a\t10\nE\t40\t60\t40\t3\t\nF\t\t\t\t3\t10\nG\t40\t60\t40\t2,5\t10\nH\t40\t60\t40\t0\t10\nBaşlık satırı')
    expect(rows(h)).toEqual(['A | 600x400x0 | 10 | 5 | bad noHeight', 'B | 600x0x400 | 10 | 5 | bad badNumber noWidth', 'C | 600x400x400 | 10 | 0 | bad noQty', 'D | 600x400x400 | 10 | 0 | bad badNumber noQty', 'E | 600x400x400 | 0 | 3 | look noWeight', 'F | 600x400x400 | 10 | 3 | look sizeAbove', 'G | 600x400x400 | 10 | 3 | look fraction', '- zero', '- text'])
    expect(h.rows[1].notes[0]).toMatchObject({ code: 'badNumber', role: 'width', a: 'a40' })
  })
  it('a row in another unit, with weights and without', () => {
    expect(rows(paste('Ad\tÖlçü (cm)\tAdet\tKg\nA\t60x40x40\t5\t14\nB\t600x400x300\t5\t12\nC\t6x4x3\t5\t12').h)).toEqual(['A | 600x400x400 | 14 | 5', 'B | 600x400x300 | 12 | 5 | look asMm', 'C | 600x400x300 | 12 | 5 | look asCm'])
    expect(rows(paste('Ad\tEn\tBoy\tYükseklik\tAdet\nA\t40\t60\t40\t10\nB\t400\t600\t300\t10\nC\t40\t60\t30\t12').h)[1]).toBe('B | 600x400x300 | 0 | 10 | look asMm')
  })
  it('weights that cannot be', () => {
    expect(rows(paste('Ad\tÖlçü (cm)\tAdet\tKg\nSünger\t200x120x100\t10\t8\nKülçe\t30x20x20\t10\t200\nKoli\t60x40x40\t10\t12').h)).toEqual(['Sünger | 2000x1200x1000 | 8 | 10 | look light', 'Külçe | 300x200x200 | 200 | 10 | look heavy', 'Koli | 600x400x400 | 12 | 10'])
  })
  it('columns that contradict each other', () => {
    expect(rows(paste('Item\tCTN SIZE (CM)\tCTNS\tG.W./CTN\tTotal G.W.\tCBM\nA\t60x40x40\t10\t14\t140\t0.96\nB\t60x40x40\t10\t14\t160\t0.96\nC\t60x40x40\t10\t14\t140\t1.44').h).map(r => r.split(' | ')[4] ?? '')).toEqual(['', 'look sums', 'look volume'])
    expect(rows(paste('Ürün\tToplam Adet\tKoli İçi Adet\tEbat\tKg\nHavlu\t100\t30\t60x40x40\t16').h)).toEqual(['Havlu | 600x400x400 | 16 | 4 | look cartons'])
  })
  it('quantities that are no pieces', () => expect(rows(paste('Malzeme\tMiktar\tBirim\tEbat\nPirinç\t1250\tKG\t80x120x100\nBidon\t12\tADET\t40x30x40').h)).toEqual(['Pirinç | 800x1200x1000 | 0 | 0 | bad badNumber noQty', 'Bidon | 400x300x400 | 0 | 12']))
  it('says which columns were only guessed from their numbers', () => {
    const { h } = paste('Név\tHosszúság\tSzélesség\tMagasság\tSúly\tMennyiség\nTörölköző\t60\t40\t40\t16\t72\nPeignoir\t60\t40\t30\t14\t110')
    expect(h.notes[0]).toMatchObject({ code: 'columnGuess', a: '1|2|3|4|5' })
    expect(table(paste('Ürün\tEbat cm\tAdet\tKg\nA\t60x40x40\t10\t14').h)).toBe('')
    expect(table(paste('Ürün\tKoli Bilgisi\tKoli Adedi\nHavlu\t60x40x40 cm 16 kg\t72').h)).toBe('columnGuess, besideSize')
    expect(paste('Palet Tipi\tAdet\tYükseklik (cm)\tBrüt (kg)\nEUR\t12\t145\t612\nEUR\t6\t160\t700').h.notes).toContainEqual({ code: 'baseNamed', a: 2 })
  })
  it('a list without names and sizes has no total lines, only goods without a size', () => {
    expect(rows(paste('Sipariş No\tMüşteri\tKg\tParça\n4401\tABC Ltd\t84\t6\n4402\tDEF A.Ş.\t310\t12').h).map(r => r.split(' | ').pop())).toEqual(['bad noSize', 'bad noSize'])
  })
  it('tables without quantity, weight or gross weight', () => {
    expect(table(paste('Ürün\tEbat cm\nA\t60x40x40\nB\t60x40x30').h)).toBe('noQtyColumn, noWeightColumn')
    expect(table(paste('Ürün\tEbat cm\tAdet\tNet Kg\nA\t60x40x40\t10\t13').h)).toBe('netOnly')
    expect(table(paste('Ürün\tİç Ölçü (cm)\tAdet\tBrüt Kg\nA\t60x40x40\t10\t13').h)).toBe('inside')
  })
  it('a total line that does not match', () => {
    const { h } = paste('Ürün\tEbat cm\tKoli Adedi\tToplam Brüt\nA\t60x40x40\t10\t130\nB\t60x40x40\t20\t260\nTOPLAM\t\t31\t390')
    expect(h.notes).toEqual([{ code: 'differs', role: 'qty', a: 31, b: 30 }, { code: 'fits', role: 'grossAll', a: 390, b: 390 }])
  })
  it('a decimal sign that can be read both ways', () => {
    expect(paste('Ürün\tEbat\tAdet\tKg\nA\t60x40x40\t10\t1.250').s).toMatchObject({ decimal: ',', either: true })
    expect(paste('Item\tSize\tQty\tKg\nA\t60x40x40\t10\t1.250').s).toMatchObject({ decimal: '.', either: true })
    expect(paste('Ürün\tEbat\tAdet\tKg\nA\t60x40x40\t10\t1.250\nB\t60x40x40\t10\t12,5\nC\t60x40x40\t10\t12,5\nD\t60x40x40\t10\t12,5\nE\t60x40x40\t10\t1,5').s).toMatchObject({ decimal: ',', either: false })
  })
})

describe('what stands around the table', () => {
  it('captions that are places are stops, titles and groups of goods are not', () => {
    const stops = (text: string) => paste(text).h.rows.flatMap(r => (r.good ? [r.good.stop] : []))
    const list = (one: string, two: string, title = '') => `${title}Ürün\tEbat\tKoli\tBrüt\n\n${one}\n\nHavlu\t60x40x40\t72\t1.152,0\nBornoz\t60x40x40\t48\t672,0\n\t\t120\t1.824,0\n\n${two}\n\nPerde\t120x30x30\t20\t240,0\n\t\t20\t240,0\n\nGENEL TOPLAM\t\t140\t2.064,0`
    expect(stops(list('HAMBURG DEPO', 'MÜNİH DEPO'))).toEqual(['HAMBURG DEPO', 'HAMBURG DEPO', 'MÜNİH DEPO'])
    expect(stops(list('HAVLU GRUBU', 'PERDE GRUBU'))).toEqual(['', '', ''])
    expect(stops(list('', '', 'MERKEZ DEPO SEVK LİSTESİ\n\n'))).toEqual(['', '', ''])
    expect(stops('Ürün\tEbat\tKoli\tBrüt\n1. DEPO\nHavlu\t60x40x40\t72\t16\n2. DEPO')).toEqual([''])
    expect(table(paste(list('HAMBURG DEPO', 'MÜNİH DEPO')).h)).toBe('unitGuess, totalGuess, fits qty, fits grossAll')
  })
  it('stops in captions between the rows', () => {
    const list = (place: string) => `Ürün\tEbat\tKoli\tBrüt Kg\nVARIŞ: HAMBURG\nHavlu\t60x40x40\t72\t16\n${place}\nBornoz\t60x40x40\t48\t14`
    expect(paste(list('Varış:\tMÜNİH')).h.rows.flatMap(r => r.good?.stop ?? [])).toEqual(['HAMBURG', 'MÜNİH'])
    // One place for everything says nothing about an order.
    expect(paste(list('Açıklama: acele')).h.rows.flatMap(r => r.good?.stop ?? [])).toEqual(['', ''])
  })
  it('one carton size below a list without sizes', () => {
    const list = 'ITEM\tCTNS\tG.W./CTN\nT-SHIRT\t40\t10.6\nPOLO\t20\t11.5\nTOTAL\t60\n\nCARTON SIZE: 60 X 40 X 35 CM'
    const { h } = paste(list)
    expect(rows(h).slice(0, 3)).toEqual(['T-SHIRT | 600x400x350 | 10.6 | 40', 'POLO | 600x400x350 | 11.5 | 20', '- total'])
    expect(h.notes[0]).toEqual({ code: 'sizeOutside', a: '600|400|350', b: 6 })
    // Two of them for two kinds of goods: in their order.
    expect(rows(paste(list + '\nCARTON SIZE: 60 X 40 X 40 CM').h).filter(r => !r.startsWith('-'))).toEqual(['T-SHIRT | 600x400x350 | 10.6 | 40', 'POLO | 600x400x400 | 11.5 | 20'])
  })
  it('a total in between that does not match says so where it stands', () => {
    const { h } = paste('Ürün\tEbat cm\tKoli\tToplam Kg\nA\t60x40x40\t10\t140\nB\t60x40x40\t20\t280\nTOPLAM\t\t32\t420\nC\t60x40x40\t5\t70\nD\t60x40x40\t6\t84\nTOPLAM\t\t11\t154\nGENEL TOPLAM\t\t41\t574')
    expect(h.rows[2]).toEqual({ state: 'look', why: 'total', notes: [{ code: 'sumOff', role: 'qty', a: 32, b: 30 }], good: null })
    expect(h.rows[5].notes).toEqual([])
    expect(table(h)).toBe('fits qty, fits grossAll')
  })
  it('totals of the parts stand for the whole when they cover it', () => {
    const { h } = paste('Ürün\tEbat cm\tKoli\tToplam Kg\nA\t60x40x40\t10\t140\nTOPLAM\t\t10\t140\nC\t60x40x40\t5\t70\nTOPLAM\t\t5\t70')
    expect(h.notes).toEqual([{ code: 'fits', role: 'qty', a: 15, b: 15 }, { code: 'fits', role: 'grossAll', a: 210, b: 210 }])
  })
  it('weights that could be of one piece or of the line', () => {
    const list = (kg: string) => table(paste(`Ürün\tEbat cm\tAdet\t${kg}\nMakine\t120x100x120\t3\t420\nKasa\t120x80x90\t2\t230`).h)
    expect(list('Kg')).toBe('eachGuess')
    expect(list('Birim Kg')).toBe('')
  })
})

describe('the user knows better', () => {
  const g = openText('Depo listesi\t\t\t\nÜrün\tEbat\tAdet\tKg\nA\t60x40x40\t10\t14')[0]
  it('picks another heading row, or none', () => {
    expect(understand(g).heading).toEqual([1])
    expect(understand(g, 0).heading).toEqual([0, 1])
    expect(understand(g, -1).heading).toEqual([])
  })
  it('survives a table of nothing, of one cell and of text only', () => {
    for (const t of ['a', '1', 'x\ty\nz\tw', 'Toplam\t5', '\t\t\n1\n\n2']) expect(() => paste(t)).not.toThrow()
    expect(understand({ ...g, rows: [], lines: [] }).columns).toEqual([])
  })
})

it('merges rows that say the same', () => {
  const good = (name: string, weight: number, qty: number): Good => ({ name, size: [600, 400, 400], weight, qty, kind: 'carton', turn: null, topLoad: null, floorOnly: false, stop: '', key: name.toLowerCase() })
  // 14 and 15 kg are one carton that was weighed twice; 20 kg is another one.
  expect(combine([good('Havlu', 14, 10), good('HAVLU', 15, 30), good('Havlu', 20, 5), good('Bornoz', 14, 1)]).map(line)).toEqual(['Havlu | 600x400x400 | 14.75 | 40', 'Havlu | 600x400x400 | 20 | 5', 'Bornoz | 600x400x400 | 14 | 1'])
})

it('reads one text across the table as a remark and a name across two columns once', () => {
  const text = 'Ürün\t\tKoli Ölçüsü (cm)\t\t\tKoli Adedi\tBrüt KG\nEV TEKSTİLİ 2026\t\t\t\t\t\t\nHavlu\t\t60\t40\t40\t72\t16\nBornoz\t\t60\t40\t30\t10\t14\n3 palet, 23.12.2026 günü saat 14:00 yüklenecek\t\t\t\t\t\t'
  const g: Grid = { ...openText(text)[0], merged: [[0, 0, 0, 1], [0, 2, 0, 4], [1, 0, 1, 6], [2, 0, 2, 1], [3, 0, 3, 1], [4, 0, 4, 6]] }
  expect(rows(all(g).h)).toEqual(['- text', 'Havlu | 600x400x400 | 16 | 72', 'Bornoz | 600x400x300 | 14 | 10', '- text'])
})

it('reads sizes whose signs have columns of their own, with and without a heading', () => {
  const body = 'Towels\t60\tx\t40\tx\t40\t72\t16\nRobes\t60\tx\t40\tx\t30\t10\t14\nJeans\t58\tx\t38\tx\t30\t36\t18'
  const goods = ['Towels | 600x400x400 | 16 | 72', 'Robes | 600x400x300 | 14 | 10', 'Jeans | 580x380x300 | 18 | 36']
  for (const heading of ['Description\tCarton size (cm)\t\t\t\t\tCtns\tG.W.\n', 'Description\tL\tx\tW\tx\tH\tCtns\tG.W.\n', '']) expect(rows(paste(heading + body).h), heading).toEqual(goods)
})

it('shares one merged weight among the pieces of all its rows', () => {
  const g: Grid = { ...openText('Ürün\tEbat cm\tKoli Adedi\tToplam Brüt\nA\t60x40x40\t10\t400\nB\t60x40x40\t30\t\nC\t60x40x40\t10\t120')[0], merged: [[1, 3, 2, 3]] }
  expect(rows(all(g).h)).toEqual(['A | 600x400x400 | 10 | 10', 'B | 600x400x400 | 10 | 30', 'C | 600x400x400 | 12 | 10'])
})

/** Milliseconds of processor time; the clock says little on a busy machine. */
const effort = (run: () => void) => { const from = process.cpuUsage(); run(); const { user, system } = process.cpuUsage(from); return (user + system) / 1000 }

it('does not get lost in tables made to be slow', () => {
  const n = 3000
  const wide = Array.from({ length: 60 }, () => Array.from({ length: 200 }, (_, c) => String(c * 7 + 3)).join('\t')).join('\n')
  expect(effort(() => paste(wide))).toBeLessThan(4000)
  const g: Grid = { ...openText('Ürün\tEbat cm\tKoli Adedi\tToplam Brüt\n' + 'a\t60x40x40\t"\t5\n'.repeat(n))[0], merged: [[1, 3, n, 3]] }
  expect(effort(() => all(g))).toBeLessThan(4000)
})

it('reads long lists quickly', () => {
  const n = 5000, text = 'Ürün\tEbat (cm)\tKoli Adedi\tBrüt Kg\tDurak\n' + Array.from({ length: n }, (_, i) => `Ürün ${i}\t${40 + (i % 30)}x40x${30 + (i % 20)}\t${1 + (i % 90)}\t${(8 + (i % 70) / 10).toFixed(1).replace('.', ',')}\tDurak ${i % 7}`).join('\n')
  let good = 0
  expect(effort(() => { good = paste(text).h.rows.filter(r => r.state === 'good').length })).toBeLessThan(3000)
  expect(good).toBe(n)
})
