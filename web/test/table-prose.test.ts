import { describe, expect, it } from 'vitest'
import { tabular } from '../src/io/csv'
import { gather } from '../src/io/detect'
import { lists, read } from '../src/io/lists'
import { told } from '../src/io/prose'
import { openText } from '../src/io/xlsx'

const look = (text: string) => { const [l] = lists(openText(text)[0]), s = read(l); return { s, h: gather(l.grid, s) } }
/** "3 × tekstil 800x1200x1450, 612 kg, pallet" for every kind of goods, "- total" and the like for other lines. */
const rows = (text: string) => look(text).h.rows.map(({ good: g, why, state }) => (g ? `${g.qty} × ${g.name || '?'} ${g.size.join('x')}, ${Number(g.weight.toFixed(1))} kg, ${g.kind}${g.topLoad === 0 ? ', nothing on top' : ''}${state === 'bad' ? ', incomplete' : ''}` : `- ${why}`))
const notes = (text: string) => look(text).h.notes.map(n => n.code)

describe('goods told in a message', () => {
  const cases: [string, string, string[]][] = [
    ['an e-mail with greeting, total and telephone', 'Merhaba,\nBursa çıkışlı yük için fiyatınızı rica ederiz.\n\n3 palet tekstil 80x120x145 cm, toplam 1.836 kg\n72 koli havlu 60x40x40 cm 16 kg/koli\n\nToplam 75 kap, 2.988 kg\nTel: 0532 000 00 00',
      ['- text', '- text', '3 × tekstil 800x1200x1450, 612 kg, pallet', '72 × havlu 600x400x400, 16 kg, carton', '- total', '- text']],
    ['messages copied from a chat', '[14:22, 12.03.2026] Ayşe: 3 palet 80x120x145 1.836 kg istiflenmez\n12.03.2026 14:25 - Ayşe: 1 sandık makine 250*180*200 cm 1.850 kg', ['3 × ? 800x1200x1450, 612 kg, pallet, nothing on top', '1 × makine 2500x1800x2000, 1850 kg, crate']],
    ['labels below each other', 'Ürün: Makine\nAdet: 2\nÖlçü: 250x180x200 cm\nAğırlık: 1.850 kg\n\nÜrün: Yedek parça\nAdet: 5\nÖlçü: 60x40x40 cm\nAğırlık: 22,5 kg', ['2 × Makine 2500x1800x2000, 1850 kg, carton', '5 × Yedek parça 600x400x400, 22.5 kg, carton']],
    ['English', '- 3 pallets 120x80x145 cm, 612 kgs each\n- 2 crates machinery 250 x 180 x 200 cm, total 3,700 kgs, not stackable', ['3 × ? 1200x800x1450, 612 kg, pallet', '2 × machinery 2500x1800x2000, 1850 kg, crate, nothing on top']],
    ['German, two kinds in one sentence', 'Guten Tag,\nbitte um ein Angebot für 4 Paletten 120x80x160 cm, je 450 kg, nicht stapelbar und 2 Kisten 200x100x120 cm, zusammen 1.200 kg.', ['- text', '4 × ? 1200x800x1600, 450 kg, pallet, nothing on top', '2 × ? 2000x1000x1200, 600 kg, crate']],
    ['a sentence', 'Selam, elimizde 12 palet seramik var, palet ölçüleri 100x120x95 cm, brüt ağırlıkları 1.250 kg, Kütahya’dan Köln’e.', ['12 × seramik 1000x1200x950, 1250 kg, pallet']],
    ['two kinds in one line without any sign between them', '3 palet tekstil 80x120x145 her biri 612 kg 2 palet seramik 100x120x95 her biri 1.150 kg', ['3 × tekstil 800x1200x1450, 612 kg, pallet', '2 × seramik 1000x1200x950, 1150 kg, pallet']],
    ['sizes in front of the quantities', '80x120x145 cm 3 palet tekstil 612 kg/palet, 100x120x95 cm 2 palet seramik 1.100 kg/palet', ['3 × tekstil 800x1200x1450, 612 kg, pallet', '2 × seramik 1000x1200x950, 1100 kg, pallet']],
    ['the quantity as a factor', '3 x 80x120x145 612 kg/adet\n80x120x100x2 400 kg/adet\n4x(60x40x40) 16 kg', ['3 × ? 800x1200x1450, 612 kg, carton', '2 × ? 800x1200x1000, 400 kg, carton', '4 × ? 600x400x400, 16 kg, carton']],
    ['a list with numbers and dashes', '1) Dolap 200x60x55 cm 80 kg 4 adet\n2. Masa - 10 - 160x80x75 cm - 35 kg', ['4 × Dolap 2000x600x550, 80 kg, carton', '10 × Masa 1600x800x750, 35 kg, carton']],
    ['a number without a word for the package', '72 havlu 60x40x40 16 kg\n48 bornoz 60x40x40 14 kg', ['72 × havlu 600x400x400, 16 kg, carton', '48 × bornoz 600x400x400, 14 kg, carton']],
    ['the height apart from the base, or missing', '6 palet 80x120, yükseklik 160 cm, 540 kg/palet\n2 palet 100x120 h:145 700 kg/palet\n1 palet 80x120 300 kg', ['6 × ? 800x1200x1600, 540 kg, pallet', '2 × ? 1000x1200x1450, 700 kg, pallet', '1 × ? 800x1200x0, 300 kg, pallet, incomplete']],
    ['pallets that only have a name and a height', 'Merhaba,\n33 europalet yükseklik 180 cm toplam 18.480 kg\n2 sanayi paleti h 120 cm 900 kg/palet\n1 Europalette Höhe 145 cm 300 kg/Palette\nyükseklik en çok 270 cm olsun', ['- text', '33 × ? 1200x800x1800, 560 kg, pallet', '2 × ? 1200x1000x1200, 900 kg, pallet', '1 × ? 1200x800x1450, 300 kg, pallet', '- text']],
    ['words that join the goods of a mail or say what a weight is counted by name nothing', '12 palet 120x80x160 cm, palet başına 450 kg.\nAyrıca 40 koli 60x40x40, kolisi 18 kg.\nBir de 3 adet sandık 200x100x110, her biri 380 kg.\nAlso 2 pallets 120x100x150 cm, per pallet 300 kg.\nAyrıca havlu 5 koli 60x40x40 cm 12 kg', ['12 × ? 1200x800x1600, 450 kg, pallet', '40 × ? 600x400x400, 18 kg, carton', '3 × sandık 2000x1000x1100, 380 kg, crate', '2 × ? 1200x1000x1500, 300 kg, pallet', '5 × havlu 600x400x400, 12 kg, carton']],
    ['a product whose name begins with a joining word keeps it', '3 koli Plus Havlu 60x40x40 cm 12 kg', ['3 × Plus Havlu 600x400x400, 12 kg, carton']],
    ['a product with a word for sizes in its name keeps it', '3 koli Plus Size Mont 60x40x40 cm 12 kg\n4 boxes jackets size 60x40x40 12 kg', ['3 × Plus Size Mont 600x400x400, 12 kg, carton', '4 × jackets 600x400x400, 12 kg, carton']],
    ['the day of the load is no name', 'Yarınki yük: 8 palet 120x80x150 cm 400 kg\nTomorrow’s load: 2 pallets 120x80x100 cm 300 kg', ['8 × ? 1200x800x1500, 400 kg, pallet', '2 × ? 1200x800x1000, 300 kg, pallet']],
    ['the ways of saying that nothing goes on top', '3 sandık 200x100x110 380 kg, üstüne yük binmesin\n2 sandık 200x100x110 380 kg, üstüne bir şey konmasın\n1 sandık 200x100x110 380 kg, istiflenmesin', ['3 × ? 2000x1000x1100, 380 kg, crate, nothing on top', '2 × ? 2000x1000x1100, 380 kg, crate, nothing on top', '1 × ? 2000x1000x1100, 380 kg, crate, nothing on top']],
    ['a named pallet between commas', '12 euro palet tekstil, yükseklik 145 cm, her biri 612 kg', ['12 × tekstil 1200x800x1450, 612 kg, pallet']],
    ['drums', '24 varil Ø58x88 cm 195 kg/varil\n10 varil 58x88 cm 195 kg/varil', ['24 × ? 580x580x880, 195 kg, drum', '10 × ? 580x580x880, 195 kg, drum']],
    ['tons, metres and decimal commas', '1 jeneratör 4,5 m x 2,2 m x 2,4 m 8,5 ton\n3 palet 80,5x120x145,5 cm 612,5 kg/palet', ['1 × jeneratör 4500x2200x2400, 8500 kg, carton', '3 × ? 805x1200x1455, 612.5 kg, pallet']],
    ['pallets with cartons on them', '3 palet (120 koli) 80x120x145 612 kg/palet', ['3 × ? 800x1200x1450, 612 kg, pallet']],
    ['gross and net', '3 palet 80x120x145 brüt 612 kg/palet net 580 kg/palet', ['3 × ? 800x1200x1450, 612 kg, pallet']],
    ['a height of its own, then other goods behind a full stop', '12 palet 100x120, yükseklik 160 cm, tanesi 700 kg. 5 koli 40x30x30, 8 kg.', ['12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']],
    ['the same in English', '12 pallets 100x120, height 160 cm, 700 kg each. 5 cartons 40x30x30, 8 kg each.\n12 pallets 100x120, height 160 cm, 700 kg each, and 5 cartons 40x30x30, 8 kg each', ['12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton', '12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']],
    ['the same in German', '12 Paletten 100x120, Höhe 160 cm, je 700 kg. Außerdem 5 Kartons 40x30x30, je 8 kg.', ['12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']],
    ['other goods in a new sentence', '12 palet 100x120x160, 700 kgs. 5 koli 40x30x30, 8 kg.\n12 palet 100x120x160, 700 kg. Ayrıca 5 koli 40x30x30, 8 kg.', ['12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton', '12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']],
    ['a mark that stays with the goods before the full stop', '12 palet 100x120x160, 700 kg, istiflenmez. 5 koli 40x30x30, 8 kg.', ['12 × ? 1000x1200x1600, 700 kg, pallet, nothing on top', '5 × ? 400x300x300, 8 kg, carton']],
    ['the weight in front of the size', '12 palet tanesi 700 kg, 100x120x160 cm.\n5 koli 8 kg, 40x30x30 cm', ['12 × ? 1000x1200x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']],
    ['a named pallet and its height between commas, then other goods', '12 euro palet, yükseklik 160 cm, her biri 700 kg, 5 koli 40x30x30 cm 8 kg\n12 euro pallets, height 160 cm, 700 kg each, 5 cartons 40x30x30 cm 8 kg\n12 Europaletten, Höhe 160 cm, je 700 kg, 5 Kartons 40x30x30 cm 8 kg',
      Array(3).fill(['12 × ? 1200x800x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']).flat()],
    ['a height in front of the goods it belongs to', '5 koli 40x30x30 8 kg, yükseklik 160 cm, 12 palet 100x120, 700 kg', ['5 × ? 400x300x300, 8 kg, carton', '12 × ? 1000x1200x1600, 700 kg, pallet']],
    ['a height that stands behind the weight as well', '12 euro palet, her biri 700 kg, yükseklik 160 cm, 5 koli 40x30x30 cm 8 kg', ['12 × ? 1200x800x1600, 700 kg, pallet', '5 × ? 400x300x300, 8 kg, carton']],
    ['one line of figures behind a word', 'Yük: 12 palet, 100x120x160 cm, 700 kg, navlun 1.200 EUR', ['12 × ? 1000x1200x1600, 700 kg, pallet']],
    ['prices, which name nothing', 'Hedef fiyat 1.250 €, 3 palet tekstil 80x120x145 612 kg/palet\n3 euro palet h:145 612 kg/palet, 900 euro navlun\n12 euro palet h:145 612 kg/palet', ['3 × tekstil 800x1200x1450, 612 kg, pallet', '3 × ? 1200x800x1450, 612 kg, pallet', '12 × ? 1200x800x1450, 612 kg, pallet']],
    ['the vehicle beside the goods, and a vehicle that is the goods', '1 tır yük: 33 palet 80x120x160 700 kg/palet\n1 araç 450x180x150 cm 1.500 kg', ['33 × ? 800x1200x1600, 700 kg, pallet', '1 × araç 4500x1800x1500, 1500 kg, carton']],
    ['what stands on the pallets', '3 palet (40 koli 60x40x40) 80x120x145 612 kg/palet', ['3 × ? 800x1200x1450, 612 kg, pallet']],
    ['goods without a size in front of others', '2 palet tekstil 300 kg/palet, 3 palet seramik 80x120x145 612 kg/palet', ['2 × tekstil 0x0x0, 300 kg, pallet, incomplete', '3 × seramik 800x1200x1450, 612 kg, pallet']],
    ['pallets and what is on them, both with a number', '3 palet, 120 koli 80x120x145 612 kg/palet', ['3 × ? 800x1200x1450, 612 kg, pallet']],
    ['containers are no goods', '1x40HC İzmir - Hamburg\n10 palet 114x114x210 cm 980 kg/palet', ['- text', '10 × ? 1140x1140x2100, 980 kg, pallet']],
  ]
  it.each(cases)('%s', (_, text, want) => expect(rows(text)).toEqual(want))

  const TWO = ['12 × ? 1000x1200x1600, 700 kg, pallet', '12 × ? 800x1200x1450, 612 kg, pallet']
  it.each([
    'Toplam 24 palet: 12 palet 100x120x160 700 kg, 12 palet 80x120x145 612 kg', 'Toplam 24 palet, 12 palet 100x120x160 700 kg, 12 palet 80x120x145 612 kg', 'Toplam 24 palet, 15.744 kg, 12 palet 100x120x160 700 kg, 12 palet 80x120x145 612 kg',
    'Toplam 24 palet (12 palet 100x120x160 700 kg, 12 palet 80x120x145 612 kg)', '24 palet, 12 adet 100x120x160 700 kg, 12 adet 80x120x145 612 kg', '1 TIR, 24 palet: 12 palet 100x120x160 700 kg, 12 palet 80x120x145 612 kg',
    '24 palet yükümüz var, 12 tanesi 100x120x160 700 kg, 12 tanesi 80x120x145 612 kg', '24 palet var; 12’si 100x120x160 cm 700 kg, 12’si 80x120x145 cm 612 kg', '24 palet: 12’si 100x120x160 700 kg, kalanı 80x120x145 612 kg',
    '24 pallets in total, of which 12 pallets 100x120x160 700 kg each and 12 pallets 80x120x145 612 kg each', '24 pallets: 12 pallets 100x120x160 700 kg each, the rest 80x120x145 612 kg each',
    'Insgesamt 24 Paletten, davon 12 Paletten 100x120x160 je 700 kg, 12 Paletten 80x120x145 je 612 kg', '24 Paletten, davon 12 Paletten 100x120x160 je 700 kg, die übrigen 80x120x145 je 612 kg',
    'Toplam 24 palet:\n12 palet 100x120x160 700 kg\n12 palet 80x120x145 612 kg', '24 palet yükümüz var:\n12 palet 100x120x160 700 kg\n12 palet 80x120x145 612 kg',
    '12 palet 100x120x160 700 kg ve 12 palet 80x120x145 612 kg, toplam ağırlık 15.744 kg',
  ])('does not load the sum besides the goods: %s', text => {
    const { h } = look(text)
    expect([rows(text).filter(r => !r.startsWith('-')), h.rows.flatMap(r => (r.good ? [] : r.notes.map(n => n.code))), h.notes.filter(n => n.code === 'differs')]).toEqual([TWO, [], []])
  })
  it('takes the total for what the weights mean, wherever it stands', () => {
    const goods = ['3 × ? 800x1200x1450, 612 kg, pallet', '2 × ? 1000x1200x950, 682 kg, pallet']
    for (const t of ['Toplam 5 palet 3.200 kg: 3 palet 80x120x145 612 kg, 2 palet 100x120x95 682 kg', 'Toplam 5 palet 3.200 kg:\n3 palet 80x120x145 612 kg\n2 palet 100x120x95 682 kg', '3 palet 80x120x145 612 kg, 2 palet 100x120x95 682 kg, toplam 5 palet 3.200 kg'])
      expect([t, rows(t).filter(r => !r.startsWith('-')), notes(t)]).toEqual([t, goods, ['unitGuess', 'fits', 'fits']])
    expect(notes('Toplam 6 palet 3.200 kg:\n3 palet 80x120x145 612 kg\n2 palet 100x120x95 682 kg')).toEqual(['unitGuess', 'differs', 'fits'])
  })
  it('reads a list that is lined up with blanks, whatever commas are in it', () => {
    const list = (...lines: string[]) => rows(lines.join('\n'))
    expect(list('Ürün    Ölçü    Adet    Kg', 'Çay    60x40x40    12    13', 'Kahve    60x40x40    10    13,5')).toEqual(['12 × Çay 600x400x400, 13 kg, carton', '10 × Kahve 600x400x400, 13.5 kg, carton'])
    expect(list('Item    Size    Qty    Weight', 'Tea, green    60x40x40    12    13.2', 'Coffee, black    60x40x40    10    13.5')).toEqual(['12 × Tea, green 600x400x400, 13.2 kg, carton', '10 × Coffee, black 600x400x400, 13.5 kg, carton'])
    expect(list('Ürün        En    Boy   Yükseklik   Adet   Kg', 'Çay         60,5  40    40          12     13,2', 'Kahve       60    40    40          10     13')).toEqual(['12 × Çay 400x605x400, 13.2 kg, carton', '10 × Kahve 400x600x400, 13 kg, carton'])
    expect(list('Ürün    Ölçü    Adet    İçerik    Kg', 'Çay    60x40x40    12    24 adet 500 g    13', 'Kahve    60x40x40    10    12 adet 1000 g    13,5')).toEqual(['12 × Çay 600x400x400, 13 kg, carton', '10 × Kahve 600x400x400, 13.5 kg, carton'])
  })
  it('keeps names with grams and pieces in them, which are no size', () => {
    expect(rows('Havlu 500 g 12 adet\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14')).toEqual(['72 × Havlu 500 g 12 adet 600x400x400, 16 kg, carton', '48 × Bornoz 600x400x400, 14 kg, carton'])
  })

  const LINE = '3 palet 80x120x145 612 kg/palet'
  const asked = (text: string) => { const g = told(text); return g?.asked === undefined ? null : g.rows.map(r => r[g.asked!]).filter(Boolean) }
  it.each(['Münih', 'Münih:', '*Münih*', 'MÜNİH', 'Münih için'])('asks whether "%s" above goods is a stop', head => {
    const name = head === 'MÜNİH' ? head : 'Münih'
    expect(asked(`${head}\n${LINE}\n${LINE}\n\nBerlin\n${LINE}`)).toEqual([name, name, 'Berlin'])
  })
  it('asks nothing about greetings, signatures, one name or goods above the first name', () => {
    for (const t of [`Merhaba\n${LINE}\n\nTeşekkürler\n${LINE}`, `Hallo\n${LINE}\nViele Grüße\n${LINE}`, `Münih\n${LINE}`, `${LINE}\nMünih\n${LINE}\nBerlin\n${LINE}`, `Münih\n${LINE}\nBerlin\n${LINE}\nAhmet`.replace('Berlin\n', ''), `Yükleme yarın sabah erkenden olacak\n${LINE}\nBerlin\n${LINE}`]) expect([t, asked(t)]).toEqual([t, null])
  })
  it('makes no stops before the reader agrees', () => {
    const { h } = look(`Münih\n${LINE}\nBerlin\n${LINE}`)
    expect(h.rows.flatMap(r => r.good?.stop ?? [])).toEqual(['', ''])
  })
  it('points out goods that are ordered without a size', () => {
    const { h } = look('Merhaba\n1.200 koli tişört 60x40x35 1.250 gr\n30 koli aksesuar 9 kg\nToplam 1.230 koli')
    expect(h.rows.map(r => [r.state, r.why ?? null])).toEqual([['none', 'text'], [expect.stringMatching(/good|look/), null], ['look', 'noSize'], ['none', 'total']])
    expect(h.rows[1].good).toMatchObject({ qty: 1200, weight: 1.25 })
  })
  it('keeps the text next to what was read', () => {
    const [g] = openText('Merhaba\n\n3 palet tekstil 80x120x145 cm, toplam 1.836 kg')
    expect([g.rows, g.lines]).toEqual([[['Merhaba', null, null, null, null], ['3 palet tekstil 80x120x145 cm, toplam 1.836 kg', 'tekstil', '3 palet', '80x120x145 cm', 1836]], [1, 3]])
  })
  it('says when a weight could be of one piece or of all', () => {
    expect(notes('3 palet 80x120x145 612 kg')).toEqual(['unitGuess', 'eachGuess'])
    expect(notes('30 palet 80x120x145 9000 kg')).toEqual(['unitGuess', 'totalGuess'])
    expect(notes('3 palet 80x120x145, tanesi 612 kg')).toEqual(['unitGuess'])
    expect(notes('3 palet 80x120x145 cm, toplam 612 kg')).toEqual([])
    expect(notes('12 euro palet, yükseklik 145 cm, her biri 612 kg')).toEqual(['baseNamed'])
  })
  it('compares the total line with the goods', () => {
    expect(notes('3 palet 80x120x145 toplam 1.800 kg\n2 palet 80x120x100 toplam 900 kg\nToplam 5 palet 2.700 kg').filter(c => c === 'fits')).toHaveLength(2)
    expect(notes('3 palet 80x120x145 toplam 1.800 kg\nToplam 4 palet 1.800 kg')).toContain('differs')
  })
  it('leaves tables to the table reader', () => {
    for (const t of ['Ürün\tEbat\tAdet\nHavlu\t60x40x40\t72', 'Havlu;72 koli;60x40x40;16 kg\nBornoz;48 koli;60x40x40;14 kg', 'Havlu, 72 koli, 60x40x40, 16 kg\nBornoz, 48 koli, 60x40x40, 14 kg', 'Havlu,72,60x40x40,16\nBornoz,48,60x40x40,14', 'Ürün      Ebat      Adet\nHavlu     60x40x40   72', '1x40 HC ve 2x20 DC lazım, 24.000 kg', 'Yarın görüşelim mi?', '']) expect([t, told(t)]).toEqual([t, null])
    expect(told('ITEM\tCTNS\tKG\nT-SHIRT\t40\t10.6\nPOLO\t20\t11.5\nCARTON SIZE: 60 X 40 X 35 CM')).toBe(null)
    for (const c of [';', ',', '|']) expect(told(['Ürün', 'Koli ölçüsü', 'Adet', 'Brüt'].join(c) + '\n' + ['Havlu', '60x40x40 cm dış', '72', '16'].join(c) + '\n' + ['Bornoz', '60x40x40 cm dış', '48', '14'].join(c))).toBe(null)
    // Count and weight in the name of the goods make no sentence of a row: the columns behind it have
    // figures of their own.
    const bags = [['Malzeme', 'Ebat', 'Koli', 'Brüt'], ['Çimento 25 kg torba 40 adet', '100x120x110', '6', '1.020'], ['Alçı 30 kg torba 40 adet', '100x120x120', '4', '1.220']]
    for (const c of ['    ', ';', '\t', ' | ', ', ']) {
      expect([c, told(bags.map(r => r.join(c)).join('\n'))]).toEqual([c, null])
      expect([c, told(bags.slice(1).map(r => r.join(c)).join('\n'))]).toEqual([c, null])
    }
    expect(rows(bags.map(r => r.join('    ')).join('\n'))).toEqual(['6 × Çimento 25 kg torba 40 adet 1000x1200x1100, 1020 kg, carton', '4 × Alçı 30 kg torba 40 adet 1000x1200x1200, 1220 kg, carton'])
    expect(told('Un 5 kg 4 adet paket    60x40x40    12 koli    22 kg\nŞeker    60x40x40    10 koli    21 kg')).toBe(null)
    // Bullets of a word processor are followed by a tab, which parts no cells.
    expect(rows('•\t3 palet 80x120x145 612 kg/palet\n•\t2 palet 100x120x95 700 kg/palet')).toHaveLength(2)
    // A list without a heading whose cells carry their units: its first row is goods as well.
    expect(rows('Havlu;72 koli;60x40x40;16 kg\nBornoz;48 koli;60x40x40;14 kg')).toEqual(['72 × Havlu 600x400x400, 16 kg, carton', '48 × Bornoz 600x400x400, 14 kg, carton'])
  })
  it('knows on the page what is worth opening', () => {
    expect(['3 palet 80x120x145 612 kg', 'Merhaba, 72 koli 60 x 40 x 40 cm havlu var', 'a\tb1', 'Ürün;Adet\nHavlu;3', '6 palet 80x120, yükseklik 160 cm', '3 EUR palet h:145 612 kg'].map(tabular)).toEqual([true, true, true, true, true, true])
    expect(['80x120x145', '12 palet', '1x40 HC lazım', 'https://example.com/a?b=1x2x3', 'Hamburg', 'tel 0532 000 00 00', '\t', ''].map(tabular)).toEqual([false, false, false, false, false, false, false, false])
  })
  it('does not get lost in texts made to be slow', () => {
    const n = 100000, S = '3 palet 80x120x145 612 kg '
    for (const t of ['1 '.repeat(n), `1${' '.repeat(n)}`, '1x'.repeat(n), 'a'.repeat(n * 5), '1 x 1 '.repeat(n / 3), '1,'.repeat(n), S + '-'.repeat(n), S + ' '.repeat(n) + '1'.repeat(n), `${S}${', toplam 3 kg'.repeat(n / 60)}\n`.repeat(20), `3 palet ${'(4 koli 60x40x40) '.repeat(1000)}${S}`, `24 palet, ${'kalanı 80x120x145 612 kg, '.repeat(700)}`, (S + '\n').repeat(3000), S.repeat(4000)]) {
      const at = performance.now()
      told(t); tabular(t)
      expect([t.slice(0, 12), performance.now() - at < 8000]).toEqual([t.slice(0, 12), true])
    }
  }, 60000)
})
