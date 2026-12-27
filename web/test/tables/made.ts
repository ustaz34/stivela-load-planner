// Tables made from a number, each with the goods it stands for: the same number always gives the same table. They are
// written the way people write lists in Turkish, English and German, with the headings, units, orders, sums and
// remarks changing from one to the next. No firm wrote them, so they show what the reader gets wrong and prove
// nothing about the lists of a customer.
export interface Made {
  rows: (string | number | null)[][]
  /** Headings that go over several cells: first row, first column, last row, last column. */
  merged: [number, number, number, number][]
  /** Sides in centimetres, weight of one in kilograms: 0 where the table gives none, as '' where it has no names. */
  want: { q: number; s: Size; kg: number; name: string }[]
  /** Decimals are written with a comma. */
  comma: boolean
}
type Size = [number, number, number]
type Lang = 'tr' | 'en' | 'de'
type Cell = string | number | null

function dice(seed: number) {
  let x = (seed * 2654435761) >>> 0 || 1
  const r = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 }
  return { r, pick: <X>(a: readonly X[]) => a[Math.floor(r() * a.length)], some: (p: number) => r() < p }
}
const round = (v: number, digits = 3) => Number(v.toFixed(digits))
const LANGS = ['tr', 'en', 'de'] as const

const PLAIN = {
  tr: { no: ['No', 'Sıra', 'Sıra No', '#', 'S.No'], code: ['Kod', 'Ürün Kodu', 'Stok Kodu', 'Ref'], name: ['Ürün', 'Ürün Adı', 'Malzeme', 'Malın Cinsi', 'Açıklama', 'Stok Adı', 'Ürün Açıklaması', 'Cinsi'], qty: ['Adet', 'Koli Adedi', 'Koli Sayısı', 'Palet Adedi', 'Miktar', 'Kap Adedi', 'Kap', 'Koli', 'Palet', 'Sandık Adedi'],
    l: ['Boy', 'Uzunluk'], w: ['En', 'Genişlik'], h: ['Yükseklik', 'Yük.', 'Yük'], size: ['Ölçü', 'Ebat', 'Ölçüler', 'Ebatlar', 'Koli Ölçüsü', 'Palet Ölçüsü', 'Ebat (ExBxY)', 'Ölçü (BxExY)'], kg: ['Birim Ağırlık', 'Birim Kg', 'Koli Ağırlığı', 'Birim Brüt Ağırlık', 'Brüt Ağırlık / Koli', 'Adet Ağırlığı'], all: ['Toplam Ağırlık', 'Toplam Kg', 'Toplam Brüt', 'Toplam Brüt Ağırlık'], net: ['Net Ağırlık', 'Net Kg', 'Toplam Net'], cbm: ['Hacim', 'm³', 'Toplam m3', 'Hacim (m3)'], note: ['Not', 'Açıklamalar', 'Notlar'], total: ['TOPLAM', 'Toplam', 'Genel Toplam'],
    title: ['ÇEKİ LİSTESİ', 'YÜKLEME LİSTESİ', 'Sevkiyat Listesi', 'Yükleme Planı 14.03.2026', 'PAKETLEME LİSTESİ NO: 2026/118'], foot: ['Hazırlayan: Depo', 'Teslim şekli: FCA Bursa', 'Yükleme tarihi: 12.03.2026'],
    goods: ['Çamaşır makinesi', 'Toz deterjan 5 kg', 'Plastik sandalye', 'Seramik karo 60x60', 'Zeytinyağı 1 lt x 12', 'Karton kutu', 'Motor yağı 20W50', 'Ayakkabı', 'Halı', 'Profil 40x40', 'Kapı kolu', 'Domates salçası 830 gr', 'Yatak 160x200', 'Fren balatası', 'Mutfak dolabı'], notes: ['kırılabilir', 'üst üste konmaz', '', '', 'dik taşınacak', ''] },
  en: { no: ['No', 'Item', '#', 'Pos', 'Line'], code: ['SKU', 'Part No', 'Item code', 'Article no.'], name: ['Description', 'Product', 'Goods', 'Item description', 'Commodity', 'Article', 'Product name'], qty: ['Qty', 'Quantity', 'Cartons', 'No. of cartons', 'Pallets', 'Packages', 'Pcs', 'Number of packages', 'Units', 'CTNS'],
    l: ['Length', 'L'], w: ['Width', 'W'], h: ['Height', 'H'], size: ['Dimensions', 'Dims', 'Size', 'Measurements', 'Carton size', 'LxWxH', 'Dimensions (L x W x H)'], kg: ['Unit weight', 'Weight per unit', 'Gross weight per carton', 'G.W./ctn', 'Weight each', 'Kg / pc'], all: ['Total weight', 'Total gross weight', 'Total G.W.', 'Total kg'], net: ['Net weight', 'N.W.', 'Total net weight'], cbm: ['CBM', 'Volume', 'Total CBM', 'Volume (m3)'], note: ['Remarks', 'Notes', 'Comment'], total: ['TOTAL', 'Total', 'Grand total', 'Totals'],
    title: ['PACKING LIST', 'Packing List No. 2026-118', 'Loading list', 'Shipment to Rotterdam', 'Load plan 14/03/2026'], foot: ['Prepared by: warehouse', 'Incoterm: FCA Bursa', 'Loading date: 12/03/2026'],
    goods: ['Washing machine', 'Olive oil 1 l x 12', 'Plastic chair', 'Ceramic tiles 60x60', 'Engine oil 20W50', 'Shoes', 'Door handle', 'Tomato paste 830 g', 'Mattress 160x200', 'Brake pads', 'Kitchen cabinet', 'Office desk', 'LED panel 60x60', 'Paint 15 l', 'Cable drum'], notes: ['fragile', 'do not stack', '', '', 'this side up', ''] },
  de: { no: ['Pos', 'Pos.', 'Nr.', 'Lfd. Nr.', '#'], code: ['Art.-Nr.', 'Artikelnummer', 'Material-Nr.', 'SAP-Nr.'], name: ['Bezeichnung', 'Artikel', 'Ware', 'Warenbezeichnung', 'Artikelbezeichnung', 'Produkt', 'Material'], qty: ['Menge', 'Anzahl', 'Stück', 'Kartons', 'Paletten', 'Anzahl Kolli', 'Stk', 'Anz.', 'Kolli'],
    l: ['Länge', 'L'], w: ['Breite', 'B'], h: ['Höhe', 'H'], size: ['Maße', 'Abmessungen', 'Abmessung', 'Kartonmaß', 'LxBxH', 'Maße (LxBxH)'], kg: ['Gewicht pro Stück', 'Einzelgewicht', 'Stückgewicht', 'Gewicht/Stk', 'Bruttogewicht je Karton'], all: ['Gesamtgewicht', 'Gewicht gesamt', 'Bruttogewicht gesamt', 'Gesamt kg'], net: ['Nettogewicht', 'Netto', 'Netto gesamt'], cbm: ['Volumen', 'cbm', 'Volumen gesamt', 'Volumen (m³)'], note: ['Bemerkung', 'Hinweis', 'Anmerkung'], total: ['Summe', 'Gesamt', 'GESAMT', 'Summe:'],
    title: ['PACKLISTE', 'Ladeliste Nr. 2026-118', 'Lieferschein 4711', 'Sendung nach Bursa', 'Verladeliste 14.03.2026'], foot: ['Erstellt von: Lager', 'Lieferbedingung: FCA Bursa', 'Verladetermin: 12.03.2026'],
    goods: ['Waschmaschine', 'Olivenöl 1 l x 12', 'Plastikstuhl', 'Fliesen 60x60', 'Motoröl 20W50', 'Schuhe', 'Türgriff', 'Tomatenmark 830 g', 'Matratze 160x200', 'Bremsbeläge', 'Küchenschrank', 'Schreibtisch', 'LED-Panel 60x60', 'Farbe 15 l', 'Kabeltrommel'], notes: ['zerbrechlich', 'nicht stapelbar', '', '', 'stehend', ''] },
}

/** Lists of one line per article: a number, the sides in one cell or three, weights of one or of all. */
export function plain(seed: number): Made {
  const { r, pick, some } = dice(seed), lang: Lang = pick(LANGS), H = PLAIN[lang]
  const unit = pick(['cm', 'cm', 'cm', 'mm', 'm'] as const), f = unit === 'mm' ? 10 : unit === 'm' ? 0.01 : 1
  const pallets = some(0.35), n = 1 + Math.floor(r() * 9), apart = some(0.55), said = pick(['head', 'head', 'cell', 'none'] as const)
  const goods = Array.from({ length: n }, () => {
    const s: Size = pallets ? [pick([120, 80, 100]), pick([80, 100, 120]), 60 + Math.floor(r() * 140)] : [20 + Math.floor(r() * 100), 15 + Math.floor(r() * 70), 10 + Math.floor(r() * 80)]
    if (pallets && s[0] === s[1]) { s[0] = 120; s[1] = 80 }
    const kg = pallets ? 80 + Math.floor(r() * 900) : Math.max(1, Math.round(s[0] * s[1] * s[2] / 1e6 * (100 + r() * 400) * 2) / 2)
    return { q: pallets ? 1 + Math.floor(r() * 24) : 1 + Math.floor(r() * 300), s, kg, name: pick(H.goods) }
  })
  type G = (typeof goods)[0]
  type Column = [heading: string, of: (g: G, i: number) => Cell, sum: ((g: G[]) => number) | null]
  const weight = pick(['kg', 'kg', 'all', 'both', 'none'] as const), u = said === 'head' ? pick([` (${unit})`, ` ${unit}`, ` [${unit}]`, `/${unit}`]) : ''
  const cols: Column[] = []
  if (some(0.4)) cols.push([pick(H.no), (_, i) => i + 1, null])
  if (some(0.35)) { const start = 1000 + Math.floor(r() * 9000), word = some(0.5); cols.push([pick(H.code), (_, i) => (word ? `AB-${start + i * 7}` : start + i * 7), null]) }
  const written = (v: number) => (lang === 'en' ? String(round(v * f)) : String(round(v * f)).replace('.', ',')), cell = (v: number) => (said === 'cell' ? `${written(v)} ${unit}` : round(v * f))
  const qty: Column = [pick(H.qty), g => g.q, g => g.reduce((s, x) => s + x.q, 0)], onPallets = /pal/i.test(qty[0]), inCartons = /koli|karton|carton|ctn|kap\b|kolli/i.test(qty[0])
  const x = pick(['x', 'x', ' x ', '*', 'X', '×']), three = (s: Size) => s.map(written).join(x) + (said === 'cell' ? ` ${unit}` : '')
  // Nobody writes the size of a carton beside a number of pallets.
  let h = pick(H.size)
  while ((onPallets && /koli|karton|carton/i.test(h)) || (inCartons && /pal/i.test(h))) h = pick(H.size)
  const widthFirst = /ExBxY/.test(h), side = (words: string[], k: 0 | 1 | 2): Column => [pick(words) + u, g => cell(g.s[k]), null]
  const sizes: Column[] = apart ? (some(0.25) ? [side(H.w, 1), side(H.l, 0), side(H.h, 2)] : [side(H.l, 0), side(H.w, 1), side(H.h, 2)]) : [[h + u, g => three(widthFirst ? [g.s[1], g.s[0], g.s[2]] : g.s), null]]
  const kgs: Column[] = [], unitOf = some(0.5) ? pick([' (kg)', ' kg', ' [kg]']) : '', head = (t: string) => (/kg/i.test(t) ? t : t + unitOf)
  if (weight === 'kg' || weight === 'both') { let t = pick(H.kg); while ((onPallets || /pal/i.test(h)) && /koli|karton|carton|ctn/i.test(t)) t = pick(H.kg); kgs.push([head(t), g => g.kg, null]) }
  if (weight === 'all' || weight === 'both') kgs.push([head(pick(H.all)), g => round(g.kg * g.q), g => round(g.reduce((s, y) => s + y.kg * y.q, 0))])
  if (weight !== 'none' && some(0.2)) kgs.push([head(pick(H.net)), g => round(g.kg * g.q * 0.94), g => round(g.reduce((s, y) => s + y.kg * y.q * 0.94, 0))])
  const middle = (some(0.5) ? [[qty], sizes, kgs] : some(0.5) ? [sizes, [qty], kgs] : [sizes, kgs, [qty]]).flat(), m3 = (g: G) => g.s[0] * g.s[1] * g.s[2] * g.q / 1e6
  if (some(0.25)) middle.push([pick(H.cbm), g => round(m3(g)), g => round(g.reduce((s, y) => s + m3(y), 0))])
  const named = some(0.9)
  if (named) cols.push([pick(H.name), g => g.name, null])
  cols.push(...middle)
  if (some(0.2)) cols.push([pick(H.note), () => pick(H.notes) || null, null])
  const rows: Made['rows'] = some(0.35) ? [[pick(H.title)]] : []
  rows.push(cols.map(c => c[0]), ...goods.map((g, i) => cols.map(c => c[1](g, i))))
  if (some(0.4)) { const at = cols.findIndex(c => !c[2]); rows.push(cols.map((c, i) => (i === at ? pick(H.total) : c[2] ? c[2](goods) : null))) }
  if (some(0.15)) rows.push([pick(H.foot)])
  return { rows, merged: [], comma: lang !== 'en', want: goods.map(g => ({ q: g.q, s: g.s, kg: weight === 'none' ? 0 : g.kg, name: named ? g.name : '' })) }
}

const EXPORT = {
  tr: { no: ['No', 'Sıra', 'Satır'], code: ['Stok Kodu', 'Ürün Kodu', 'Model No', 'GTİP No'], name: ['Ürün', 'Malzeme Adı', 'Malın Cinsi', 'Ürün Adı', 'Açıklama'], pcs: ['Adet', 'Toplam Adet', 'Ürün Adedi', 'Miktar (Adet)'], ctn: ['Koli', 'Koli Adedi', 'Koli Sayısı', 'Toplam Koli'], per: ['Koli İçi Adet', 'Adet/Koli', 'Koli İçi', 'Koli İçi Miktar'], pal: ['Palet', 'Palet Adedi', 'Palet Sayısı'], onPal: ['Koli/Palet', 'Palet İçi Koli', 'Paletteki Koli'],
    size: ['Koli Ölçüsü', 'Koli Ebadı', 'Koli Ölçüleri'], palSize: ['Palet Ölçüsü', 'Palet Ebadı', 'Palet Ölçüleri'], l: 'Boy', w: 'En', h: 'Yükseklik', over: ['Koli Ölçüleri', 'Koli Ebadı', 'Ölçüler'], gw: ['Brüt', 'Brüt Ağırlık', 'Brüt Kg'], nw: ['Net', 'Net Ağırlık', 'Net Kg'], allGw: ['Toplam Brüt', 'Toplam Brüt Ağırlık', 'Toplam Brüt Kg'], allNw: ['Toplam Net', 'Toplam Net Ağırlık', 'Toplam Net Kg'], oneGw: ['Koli Brüt', 'Koli Brüt Ağırlık', 'Koli Başı Brüt'], cbm: ['Hacim', 'M3', 'Toplam M3'], stack: ['İstiflenebilir', 'Üst Üste Konur mu'], yes: ['Evet', 'Hayır'], to: ['Teslim Yeri', 'Şehir', 'Müşteri'], cities: ['Ankara', 'İzmir', 'Bursa', 'Adana'], total: 'TOPLAM', price: ['Fiyat', 'Tutar'],
    goods: ['Bardak takımı', 'Havlu 50x90', 'Diş fırçası', 'Tencere seti', 'Priz', 'Ampul 9W', 'Kablo 3x1,5', 'Bant 45mmx100m', 'Çorap', 'Defter A4', 'Musluk', 'Kilit'] },
  en: { no: ['No.', 'Item No', 'Line'], code: ['SKU', 'Style No', 'HS Code', 'Part number'], name: ['Description of goods', 'Description', 'Product', 'Item', 'Goods'], pcs: ['Qty (pcs)', 'Total pcs', 'Pieces', 'Quantity (PCS)', 'PCS'], ctn: ['CTNS', 'No. of cartons', 'Cartons', 'Total cartons', 'Carton Qty'], per: ['PCS/CTN', 'Pcs per carton', 'Qty/ctn', 'Units per carton'], pal: ['Pallets', 'No. of pallets', 'PLTS'], onPal: ['Ctns/pallet', 'Cartons per pallet', 'CTN/PLT'],
    size: ['Carton size', 'Carton dimensions', 'Ctn size', 'Meas. of carton'], palSize: ['Pallet size', 'Pallet dimensions', 'Pallet dims'], l: 'L', w: 'W', h: 'H', over: ['Carton size', 'Carton dimensions', 'Measurement'], gw: ['G.W.', 'Gross weight', 'GW'], nw: ['N.W.', 'Net weight', 'NW'], allGw: ['Total G.W.', 'Total gross weight', 'T.G.W.'], allNw: ['Total N.W.', 'Total net weight', 'T.N.W.'], oneGw: ['G.W./CTN', 'Gross weight per carton', 'GW/ctn'], cbm: ['CBM', 'Total CBM', 'Volume'], stack: ['Stackable', 'Stackable?'], yes: ['Yes', 'No'], to: ['Destination', 'Consignee', 'Ship to'], cities: ['Hamburg', 'Lyon', 'Milan', 'Vienna'], total: 'TOTAL', price: ['Unit price', 'Amount'],
    goods: ['Glass set', 'Towel 50x90', 'Tooth brush', 'Cookware set', 'Socket', 'LED bulb 9W', 'Cable 3x1.5', 'Tape 45mmx100m', 'Socks', 'Notebook A4', 'Faucet', 'Lock'] },
  de: { no: ['Pos.', 'Lfd. Nr.', 'Nr.'], code: ['Artikelnummer', 'Materialnummer', 'Zolltarifnummer'], name: ['Bezeichnung', 'Artikelbezeichnung', 'Ware', 'Artikel'], pcs: ['Stückzahl', 'Stück', 'Menge (Stk)', 'Gesamtmenge Stück'], ctn: ['Kartons', 'Anzahl Kartons', 'Karton-Anzahl', 'Kolli'], per: ['Stück/Karton', 'Stk. pro Karton', 'Inhalt je Karton', 'VPE'], pal: ['Paletten', 'Anzahl Paletten', 'Pal.'], onPal: ['Kartons/Palette', 'Kartons je Palette', 'Kartons pro Palette'],
    size: ['Kartonmaße', 'Kartonabmessungen', 'Kartonmaß'], palSize: ['Palettenmaße', 'Palettenmaß', 'Abmessung Palette'], l: 'Länge', w: 'Breite', h: 'Höhe', over: ['Kartonmaße', 'Abmessungen', 'Maße Karton'], gw: ['Brutto', 'Bruttogewicht'], nw: ['Netto', 'Nettogewicht'], allGw: ['Gesamt brutto', 'Bruttogewicht gesamt', 'Gesamtgewicht brutto'], allNw: ['Gesamt netto', 'Nettogewicht gesamt'], oneGw: ['Brutto/Karton', 'Bruttogewicht pro Karton', 'Gewicht je Karton'], cbm: ['Volumen', 'cbm', 'Volumen m³'], stack: ['Stapelbar', 'stapelbar?'], yes: ['ja', 'nein'], to: ['Empfänger', 'Lieferort', 'Zielort'], cities: ['Hamburg', 'München', 'Wien', 'Graz'], total: 'Summe', price: ['Preis', 'Betrag'],
    goods: ['Gläserset', 'Handtuch 50x90', 'Zahnbürste', 'Topfset', 'Steckdose', 'LED-Lampe 9W', 'Kabel 3x1,5', 'Klebeband 45mmx100m', 'Socken', 'Heft A4', 'Armatur', 'Schloss'] },
}

/** Packing lists for export: pieces, cartons and pallets side by side, headings in two rows, units in a row of
 *  their own, inches, prices, and "Brüt" for one carton as well as for the whole line. */
export function packing(seed: number): Made {
  const { r, pick, some } = dice(seed + 77777), lang: Lang = pick(LANGS), H = EXPORT[lang]
  const unit = pick(['cm', 'cm', 'cm', 'mm', 'in'] as const), f = unit === 'mm' ? 10 : unit === 'in' ? 1 / 2.54 : 1, pallets = some(0.3), n = 1 + Math.floor(r() * 10)
  const goods = Array.from({ length: n }, () => {
    const per = pick([1, 2, 4, 6, 10, 12, 20, 24, 36, 48, 100]), q = pallets ? 1 + Math.floor(r() * 12) : 1 + Math.floor(r() * 250), cartons = pick([12, 20, 24, 32, 40, 48, 60])
    let s: Size = pallets ? [120, pick([80, 100]), 70 + Math.floor(r() * 120)] : [28 + Math.floor(r() * 50), 20 + Math.floor(r() * 30), 15 + Math.floor(r() * 45)]
    if (unit === 'in') s = s.map(v => Math.round(v / 2.54) * 2.54) as Size
    const kg = pallets ? 150 + Math.floor(r() * 700) : Math.max(1, Math.round((s[0] * s[1] * s[2]) / 1e6 * (90 + r() * 380) * 10) / 10)
    return { q, per, cartons, s, kg, net: round(kg * (pallets ? 0.94 : 0.92), 2), name: pick(H.goods), code: `${pick(['AB', 'K', 'TR', 'X9'])}-${1000 + Math.floor(r() * 9000)}`, to: pick(H.cities), stack: pick(H.yes) }
  })
  type G = (typeof goods)[0]
  interface Column { h: string; u?: string; top?: string; of: (g: G, i: number) => Cell; sum?: (g: G) => number }
  const cols: Column[] = []
  if (some(0.4)) cols.push({ h: pick(H.no), of: (_, i) => i + 1 })
  if (some(0.45)) cols.push({ h: pick(H.code), of: g => g.code })
  cols.push({ h: pick(H.name), of: g => g.name })
  if (some(0.2)) cols.push({ h: pick(H.to), of: g => g.to })
  // Numbers kept as text, with points or commas between the thousands.
  const text = some(0.2), said = (v: number, digits = 2) => (text ? v.toLocaleString(lang === 'en' ? 'en-US' : 'de-DE', { maximumFractionDigits: digits }) : round(v, digits))
  if (pallets) {
    const counts: Column[] = [{ h: pick(H.pal), of: g => g.q, sum: g => g.q }, ...(some(0.6) ? [{ h: pick(H.ctn), of: (g: G) => said(g.q * g.cartons), sum: (g: G) => g.q * g.cartons }] : []), ...(some(0.4) ? [{ h: pick(H.onPal), of: (g: G) => g.cartons }] : [])]
    cols.push(...(some(0.3) ? counts.reverse() : counts))
  } else {
    const a: Column = { h: pick(H.pcs), of: g => said(g.q * g.per), sum: g => g.q * g.per }, b: Column = { h: pick(H.ctn), of: g => said(g.q), sum: g => g.q }, c: Column = { h: pick(H.per), of: g => g.per }
    cols.push(...pick([[a, b], [a, c, b], [b, c, a], [b], [b, a], [a, b, c], [b, c]]))
  }
  const apart = some(0.45), cell = (v: number) => round(v * f, 1), units = pick(['head', 'row', 'none', 'head'] as const)
  const u = units === 'head' || (unit === 'in' && units === 'none') ? ` (${unit === 'in' ? pick(['in', 'inch']) : unit})` : '', top = apart && some(0.6) ? pick(pallets ? H.palSize : H.over) : undefined
  if (apart) {
    const long = lang === 'tr' && top !== undefined ? pick(['Boy', 'B']) : H.l
    ;[long, H.w, H.h].forEach((h, k) => cols.push({ h: h + (top ? '' : u), u: unit, top: top && top + u, of: g => cell(g.s[k]) }))
  } else { const x = pick(['x', ' x ', '*', 'X']); cols.push({ h: pick(pallets ? H.palSize : H.size) + u, u: unit, of: g => g.s.map(v => (lang === 'en' ? String(cell(v)) : String(cell(v)).replace('.', ','))).join(x) }) }
  const way = pick(['line', 'each', 'both', 'gross of the line', 'gross of one', 'gross of the line'] as const), kg = units === 'head' ? pick([' (kg)', ' (KGS)', ' kg']) : '', net = some(0.5)
  const add = (h: string, of: (g: G) => number, sum = true) => cols.push({ h: /kg/i.test(h) ? h : h + kg, u: 'kg', of: g => said(of(g)), ...(sum ? { sum: of } : {}) })
  if (way === 'line') { if (net) add(pick(H.allNw), g => g.net * g.q); add(pick(H.allGw), g => g.kg * g.q) }
  if (way === 'each') add(pick(pallets ? H.gw : H.oneGw), g => g.kg, false)
  if (way === 'both') { add(pick(pallets ? H.gw : H.oneGw), g => g.kg, false); add(pick(H.allGw), g => g.kg * g.q) }
  if (way === 'gross of the line') { if (net) add(pick(H.nw), g => g.net * g.q); add(pick(H.gw), g => g.kg * g.q) }
  if (way === 'gross of one') { if (net) add(pick(H.nw), g => g.net, false); add(pick(H.gw), g => g.kg, false) }
  const m3 = (g: G) => (g.s[0] * g.s[1] * g.s[2] * g.q) / 1e6
  if (some(0.4)) cols.push({ h: pick(H.cbm), u: 'm³', of: g => said(m3(g), 3), sum: m3 })
  if (some(0.15)) cols.push({ h: pick(H.stack), of: g => g.stack })
  if (some(0.15)) cols.push({ h: pick(H.price), of: () => round(1 + r() * 900, 2) })
  const rows: Made['rows'] = [], merged: Made['merged'] = []
  if (some(0.4)) { rows.push([pick(['PACKING LIST', 'ÇEKİ LİSTESİ', 'PACKLISTE'])]); if (some(0.6)) rows.push([lang === 'tr' ? 'Tarih: 12.03.2026' : lang === 'de' ? 'Datum: 12.03.2026' : 'Date: 12/03/2026', null, null, lang === 'tr' ? 'Fatura No: 2026-118' : 'Invoice No: 2026-118']) }
  if (cols.some(c => c.top)) {
    const at = rows.length, first = cols.findIndex(c => c.top)
    rows.push(cols.map((c, i) => (c.top ? (cols[i - 1]?.top ? null : c.top) : c.h)), cols.map(c => (c.top ? c.h : null)))
    merged.push([at, first, at, first + 2], ...cols.flatMap((c, i): Made['merged'] => (c.top ? [] : [[at, i, at + 1, i]])))
  } else rows.push(cols.map(c => c.h))
  if (units === 'row') rows.push(cols.map(c => (c.u ? pick([`(${c.u})`, c.u]) : null)))
  rows.push(...goods.map((g, i) => cols.map(c => c.of(g, i))))
  if (some(0.55)) { const at = cols.findIndex(c => !c.sum); rows.push(cols.map((c, i) => (i === at ? H.total : c.sum ? said(goods.reduce((s, g) => s + c.sum!(g), 0), 3) : null))) }
  return { rows, merged, comma: lang !== 'en', want: goods.map(g => ({ q: g.q, s: g.s, kg: g.kg, name: g.name })) }
}

const OFFICE = {
  tr: { range: ['Koli No', 'Koli Numarası', 'Kap No'], name: ['Ürün', 'Malın Cinsi', 'Ürün Açıklaması', 'Ürün Adı'], color: ['Renk', 'Beden', 'Varyant'], colors: ['Mavi', 'Beyaz', 'Kırmızı', 'Siyah', 'M', 'XL'], pcs: ['Adet', 'Toplam Adet'], ctn: ['Koli Adedi', 'Koli Sayısı', 'Kap Adedi'], per: ['Koli İçi Adet', 'Adet/Koli'], size: ['Koli Ölçüsü (cm)', 'Koli Ebadı cm', 'Ebat (cm)', 'Ölçüler (cm) ExBxY'], gw: ['Brüt Kg', 'Brüt Ağırlık (kg)', 'Koli Brüt Kg'], nw: ['Net Kg', 'Net Ağırlık (kg)'], allGw: ['Toplam Brüt Kg', 'Toplam Brüt (kg)'], allNw: ['Toplam Net Kg'], tonnes: ['Toplam Ağırlık (ton)', 'Tonaj'], piece: ['Birim Net (kg/adet)', 'Ürün Net Ağırlığı (kg)'], sub: ['Ara Toplam', 'Ara toplam:'], total: ['GENEL TOPLAM', 'TOPLAM'], cities: ['HAMBURG', 'LYON', 'Ankara Deposu', 'İzmir Şubesi'], title: 'ÇEKİ LİSTESİ',
    letter: [['Satıcı: Örnek Tekstil A.Ş.', null, null, 'Fatura No: 2026/118'], ['Alıcı: Muster GmbH', null, null, 'Tarih: 12.03.2026'], ['Adres: Organize Sanayi 4. Cadde No: 12 Bursa']], foot: ['Toplam 7 kap mal teslim edilmiştir.', 'Araç Plakası: 16 ABC 118', 'Net: 1.250 kg Brüt: 1.380 kg'],
    goods: ['Tişört', 'Pantolon', 'Havlu', 'Nevresim takımı', 'Çorap', 'Bornoz'] },
  en: { range: ['C/No.', 'Carton No.', 'Ctn No', 'Case No.'], name: ['Description', 'Description of goods', 'Product', 'Article'], color: ['Colour', 'Size', 'Variant'], colors: ['Blue', 'White', 'Red', 'Black', 'M', 'XL'], pcs: ['Qty (pcs)', 'Total pcs', 'PCS'], ctn: ['No. of ctns', 'CTNS', 'Cartons'], per: ['Pcs/ctn', 'PCS per CTN'], size: ['Carton size (cm)', 'Meas. (cm)', 'Dimensions (cm)', 'L x W x H (cm)'], gw: ['G.W./ctn (kg)', 'Gross weight per ctn (kg)'], nw: ['N.W./ctn (kg)', 'Net weight per ctn (kg)'], allGw: ['Total G.W. (kg)', 'Total gross (kgs)'], allNw: ['Total N.W. (kg)'], tonnes: ['Total weight (t)', 'Gross tons'], piece: ['Unit net weight (kg/pc)', 'N.W. per pc (kg)'], sub: ['Subtotal', 'Sub total:'], total: ['TOTAL', 'GRAND TOTAL'], cities: ['HAMBURG', 'LYON', 'Milan DC', 'Vienna store'], title: 'PACKING LIST',
    letter: [['Exporter: Example Textile Inc.', null, null, 'Invoice No: 2026/118'], ['Consignee: Muster GmbH', null, null, 'Date: 12/03/2026'], ['Address: 4th Street No. 12, Bursa']], foot: ['Total 7 packages only.', 'Truck plate: 16 ABC 118', 'Net: 1,250 kg Gross: 1,380 kg'],
    goods: ['T-shirt', 'Trousers', 'Towel', 'Bed linen', 'Socks', 'Bathrobe'] },
  de: { range: ['Karton-Nr.', 'Kolli-Nr.', 'Karton Nr.'], name: ['Bezeichnung', 'Warenbezeichnung', 'Artikel', 'Artikelbezeichnung'], color: ['Farbe', 'Größe', 'Variante'], colors: ['Blau', 'Weiß', 'Rot', 'Schwarz', 'M', 'XL'], pcs: ['Stück gesamt', 'Menge (Stk)', 'Stück'], ctn: ['Anzahl Kartons', 'Kartons', 'Kolli'], per: ['Stück/Karton', 'Stk pro Karton'], size: ['Kartonmaß (cm)', 'Maße (cm)', 'Abmessungen cm', 'LxBxH (cm)'], gw: ['Brutto/Karton (kg)', 'Bruttogewicht je Karton (kg)'], nw: ['Netto/Karton (kg)', 'Nettogewicht je Karton (kg)'], allGw: ['Brutto gesamt (kg)', 'Gesamtgewicht brutto (kg)'], allNw: ['Netto gesamt (kg)'], tonnes: ['Gesamtgewicht (t)', 'Tonnen gesamt'], piece: ['Stückgewicht netto (kg)', 'Einzelgewicht (kg/Stk)'], sub: ['Zwischensumme', 'Zwischensumme:'], total: ['Gesamtsumme', 'SUMME'], cities: ['HAMBURG', 'LYON', 'Lager Wien', 'Filiale Graz'], title: 'PACKLISTE',
    letter: [['Absender: Beispiel Textil AG', null, null, 'Rechnung Nr.: 2026/118'], ['Empfänger: Muster GmbH', null, null, 'Datum: 12.03.2026'], ['Adresse: Industriestr. 12, 33609 Bielefeld']], foot: ['Insgesamt 7 Packstücke.', 'Kennzeichen: HH-AB 118', 'Netto: 1.250 kg Brutto: 1.380 kg'],
    goods: ['T-Shirt', 'Hose', 'Handtuch', 'Bettwäsche', 'Socken', 'Bademantel'] },
}

/** Lists as they leave an office: a letterhead, carton numbers from 1 to 20 instead of a count, names written once,
 *  towns and subtotals between the rows, tonnes, the weight of one product beside that of the line. */
export function office(seed: number): Made {
  const { r, pick, some } = dice(seed + 555555), lang: Lang = pick(LANGS), H = OFFICE[lang], n = 2 + Math.floor(r() * 9), once = some(0.25), names: string[] = []
  let next = 1
  const goods = Array.from({ length: n }, (_, i) => {
    const q = pick([1, 2, 3, 5, 8, 10, 12, 20, 25, 40, 60]), per = pick([6, 10, 12, 20, 24, 30, 48]), s: Size = [30 + Math.floor(r() * 45), 25 + Math.floor(r() * 25), 15 + Math.floor(r() * 40)]
    const kg = Math.max(2, Math.round((s[0] * s[1] * s[2]) / 1e6 * (100 + r() * 250) * 10) / 10), first = next, name = once && i && some(0.5) ? names[i - 1] : pick(H.goods)
    next += q; names.push(name)
    return { q, per, s, kg, net: round(kg * 0.92, 2), first, last: next - 1, name, color: pick(H.colors) }
  })
  type G = (typeof goods)[0]
  interface Column { h: string; of: (g: G, i: number) => Cell; sum?: (g: G) => number }
  const cols: Column[] = [], ranges = some(0.45), dash = pick(['-', ' - ', '–', '-']), count = !ranges || some(0.6)
  if (ranges) cols.push({ h: pick(H.range), of: g => (g.q === 1 ? g.first : `${g.first}${dash}${g.last}`) })
  cols.push({ h: pick(H.name), of: (g, i) => (once && i && names[i - 1] === g.name ? null : g.name) })
  if (once || some(0.3)) cols.push({ h: pick(H.color), of: g => g.color })
  const counts: Column[] = [...(count ? [{ h: pick(H.ctn), of: (g: G) => g.q, sum: (g: G) => g.q }] : []), ...(some(0.5) ? [{ h: pick(H.per), of: (g: G) => g.per }] : []), ...(some(0.6) ? [{ h: pick(H.pcs), of: (g: G) => g.q * g.per, sum: (g: G) => g.q * g.per }] : [])]
  cols.push(...(some(0.4) ? counts.reverse() : counts))
  const x = pick(['x', 'x', '*', ' x ']), h = pick(H.size), size: Column = { h, of: g => (/ExBxY/.test(h) ? [g.s[1], g.s[0], g.s[2]] : g.s).join(x) }
  const way = pick(['one', 'line', 'both', 'tonnes', 'one', 'line'] as const), kgs: Column[] = [], line = (g: G) => g.kg * g.q
  if (way === 'one' || way === 'both') { if (some(0.5)) kgs.push({ h: pick(H.nw), of: g => g.net }); kgs.push({ h: pick(H.gw), of: g => g.kg }) }
  if (way === 'line' || way === 'both') { if (some(0.5)) kgs.push({ h: pick(H.allNw), of: g => round(g.net * g.q, 2), sum: g => g.net * g.q }); kgs.push({ h: pick(H.allGw), of: g => round(line(g), 2), sum: line }) }
  if (way === 'tonnes') kgs.push({ h: pick(H.tonnes), of: g => round(line(g) / 1000, 4), sum: g => line(g) / 1000 })
  if (some(0.12)) kgs.push({ h: pick(H.piece), of: g => round(g.net / g.per) })
  cols.push(...(some(0.5) ? [size, ...kgs] : [...kgs, size]))
  const rows: Made['rows'] = []
  if (some(0.5)) { rows.push([H.title]); for (const l of H.letter) if (some(0.7)) rows.push([...l]) }
  rows.push(cols.map(c => c.h))
  const half = Math.floor(n / 2), towns = some(0.25) && n > 3, parts = some(0.25) && n > 3
  const sums = (list: G[], word: string) => { const at = cols.findIndex(c => !c.sum); return cols.map((c, i) => (i === at ? word : c.sum ? round(list.reduce((s, g) => s + c.sum!(g), 0)) : null)) }
  goods.forEach((g, i) => {
    if (towns && (i === 0 || i === half)) rows.push([pick(H.cities)])
    if (parts && i === half) rows.push(sums(goods.slice(0, half), pick(H.sub)))
    rows.push(cols.map(c => c.of(g, i)))
  })
  if (parts) rows.push(sums(goods.slice(half), pick(H.sub)))
  if (some(0.5) || parts) rows.push(sums(goods, pick(H.total)))
  if (some(0.25)) rows.push([pick(H.foot)])
  return { rows, merged: [], comma: lang !== 'en', want: goods.map(g => ({ q: g.q, s: g.s, kg: g.kg, name: g.name })) }
}
