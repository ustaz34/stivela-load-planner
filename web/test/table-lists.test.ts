// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { gather, promise, type Grid } from '../src/io/detect'
import { lists, read, type List } from '../src/io/lists'
import { copied, openBook, openText } from '../src/io/xlsx'

const file = (name: string) => openBook(new Uint8Array(readFileSync(new URL(`./tables/${name}`, import.meta.url))))[0]
/** "Hamburg 11-13: 700, 8100 kg, fits qty": what a list holds. */
const tell = (l: List) => {
  const h = gather(l.grid, read(l)), goods = h.rows.flatMap(r => r.good ?? [])
  return `${l.whole ? 'all' : l.label} ${l.grid.lines[0]}-${l.grid.lines[l.grid.lines.length - 1]}: ${goods.reduce((n, g) => n + g.qty, 0)}, ${Math.round(goods.reduce((n, g) => n + g.qty * g.weight, 0))} kg${h.notes.map(n => (n.role ? `, ${n.code} ${n.role}` : '')).join('')}`
}
const paste = (text: string) => lists(openText(text)[0])

describe('several lists on one sheet', () => {
  it('shipments below each other', () => {
    expect(lists(file('iki-sevkiyat-tr.xlsx')).map(tell)).toEqual(['all 1-15: 1744, 19920 kg, fits qty, fits grossAll', '1. SEVKİYAT - HAMBURG (34 ABC 123) 1-7: 920, 13440 kg, fits qty, fits grossAll', '2. SEVKİYAT - MÜNİH (34 DEF 456) 9-15: 824, 6480 kg, fits qty, fits grossAll'])
  })
  it('a column that names the shipment; its parts read the columns like the whole list', () => {
    const all = lists(file('sevk-plani-tr.xlsx'))
    expect(all.map(tell)).toEqual(['all 1-7: 242, 23664 kg', 'S-101 1-4: 22, 20810 kg', 'S-102 1-6: 100, 2110 kg', 'S-103 1-7: 120, 744 kg'])
    expect(all.map(l => l.of)).toEqual([3, 3, 3, 3])
    // The whole comes first and is the one to begin with.
    expect(all.every(l => promise(l.grid) <= promise(all[0].grid))).toBe(true)
  })
  it('a shipment number that is merged or written once', () => {
    const body = 'Araç No\tÜrün\tEbat\tKoli\tBrüt Kg\n34 ABC 1\tHavlu\t60x40x40\t72\t16\n\tBornoz\t60x40x40\t48\t14\n34 DEF 2\tPerde\t120x30x30\t10\t12\nTOPLAM\t\t\t130\t'
    expect(paste(body).map(tell)).toEqual(['all 1-5: 130, 1944 kg, fits qty', '34 ABC 1 1-3: 120, 1824 kg', '34 DEF 2 1-4: 10, 120 kg'])
    const g: Grid = { ...openText(body)[0], merged: [[1, 0, 2, 0]] }
    expect(lists(g).map(tell)).toEqual(paste(body).map(tell))
  })
  it('shipments under one heading, each with its name above its goods', () => {
    const head = 'Stok Adı\tAdet\tUzunluk (cm)\tGenişlik (cm)\tYükseklik (cm)\tAğırlık (kg)'
    const one = 'Havlu\t120\t60\t40\t40\t9\nBornoz\t90\t60\t40\t40\t12\nNevresim\t64\t50\t40\t35\t10', two = 'Yastık\t200\t60\t40\t30\t4\nYorgan\t150\t60\t50\t40\t8\nPike\t80\t50\t40\t30\t7'
    const told = (a: string, b: string, heading = 1) => [`all 1-11: 704, 5360 kg, fits qty`, `${a} 1-6: 274, 2800 kg, fits qty`, `${b} ${heading}-11: 430, 2560 kg, fits qty`]
    expect(paste(`${head}\n1. SEVKİYAT\n${one}\nTOPLAM\t274\n2. SEVKİYAT\n${two}\nTOPLAM\t430`).map(tell)).toEqual(told('1. SEVKİYAT', '2. SEVKİYAT'))
    // The first name may stand above the heading.
    expect(paste(`TIR 1 - Hamburg\n${head}\n${one}\nTOPLAM\t274\nTIR 2 - Köln\n${two}\nTOPLAM\t430`).map(tell)).toEqual(told('TIR 1 - Hamburg', 'TIR 2 - Köln', 2))
    expect(paste(`${head}\nContainer 1 (40' HC)\n${one}\nContainer 2 (20')\n${two}`).map(tell)).toEqual([`all 1-9: 704, 5360 kg`, `Container 1 (40' HC) 1-5: 274, 2800 kg`, `Container 2 (20') 1-9: 430, 2560 kg`])
    // Groups of goods, pallets and one shipment alone are no shipments.
    for (const [a, b] of [['BANYO GRUBU', 'YATAK GRUBU'], ['Palet 1', 'Palet 2'], ['1. SEVKİYAT', 'YATAK GRUBU'], ['1. SEVKİYAT', '1. SEVKİYAT']]) expect(paste(`${head}\n${a}\n${one}\n${b}\n${two}`).map(l => l.of), a + b).toEqual([0])
    // Goods above the first name belong to none.
    expect(paste(`${head}\nPerde\t10\t120\t30\t30\t12\n1. SEVKİYAT\n${one}\n2. SEVKİYAT\n${two}`).map(l => l.of)).toEqual([0])
  })
  it('trucks side by side, with an empty column between them or without', () => {
    for (const gap of ['\t', '']) {
      const all = paste(`1. ARAÇ\t\t\t\t${gap}2. ARAÇ\nÜrün\tEbat\tAdet\tKg\t${gap}Ürün\tEbat\tAdet\tKg\nHavlu\t60x40x40\t100\t16\t${gap}Çorap\t40x30x30\t200\t5\nBornoz\t60x40x40\t150\t14\t${gap}Perde\t120x30x30\t80\t12`)
      expect(all.map(tell)).toEqual(['1. ARAÇ 1-4: 250, 3700 kg', '2. ARAÇ 1-4: 280, 1960 kg'])
    }
  })
  it('a list with other columns below, such as a summary, is a list of its own', () => {
    const all = paste('Ürün\tEbat\tKoli\tBrüt Kg\nHavlu\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14\n\nÖZET\nTeslim Yeri\tKoli Adedi\tToplam Kg\nHamburg\t72\t1152\nMünih\t48\t672')
    expect(all.map(l => [l.label, l.whole, l.of])).toEqual([['', false, 2], ['ÖZET', false, 2]])
    expect(tell(all[0])).toBe(' 1-3: 120, 1824 kg')
    expect(promise(all[0].grid)).toBeGreaterThan(promise(all[1].grid))
  })
  it('the heading of every printed page does not make a new list', () => {
    const page = 'Ürün\tEbat\tKoli\tBrüt Kg\n'
    expect(paste(`${page}Havlu\t60x40x40\t72\t16\n${page}Bornoz\t60x40x40\t48\t14\n`.repeat(3)).map(l => [l.of, l.whole])).toEqual([[0, true]])
    for (const name of ['tekstil-tr', 'beyaz-esya-tr', 'katalog-tr', 'packing-list-en', 'teile-de', 'paletten-de', 'pallets-us', 'basliksiz', 'karma-koli-tr', 'formul', 'ara-toplam-tr', 'beden-tr', 'parsiyel-tr', 'palet-koli-tr']) expect(lists(file(`${name}.xlsx`)).map(l => l.of), name).toEqual([0])
  })
  it('survives next to nothing and many shipments', () => {
    for (const t of ['a', 'x\ty', 'Araç\n1\n2\n3', 'Ürün\tKoli\nÜrün\tKoli\nÜrün\tKoli']) expect(paste(t).length, t).toBe(1)
    const many = 'Sevk No\tÜrün\tEbat\tKoli\n' + Array.from({ length: 200 }, (_, i) => `S-${i}\tHavlu\t60x40x40\t1`).join('\n')
    expect(paste(many).map(l => l.of)).toEqual([0])
  })
})

describe('forms, whose questions stand below each other', () => {
  const goods = (text: string) => { const l = paste(text), s = read(l[0]); return { l, s, h: gather(l[0].grid, s) } }
  const rows = (text: string) => goods(text).h.rows.flatMap(({ good: g }) => (g ? [`${g.qty} × ${g.name} ${g.size.join('x')}, ${Number(g.weight.toFixed(1))} kg${g.stop && `, ${g.stop}`}${g.topLoad === 0 ? ', nothing on top' : ''}`] : []))
  it.each<[string, string, string[]]>([
    ['a Turkish load request', 'YÜK BİLGİ FORMU\t\nYükleme yeri\tBursa\nBoşaltma yeri\tHamburg\nYükleme tarihi\t12.03.2026\nMalın cinsi\tTekstil\nPalet adedi\t12\nPalet ölçüsü (cm)\t80x120x145\nBrüt ağırlık\t7.344 kg\nİstiflenebilir mi\tHayır\nAraç tipi\tTenteli tır', ['12 × Tekstil 800x1200x1450, 612 kg, Hamburg, nothing on top']],
    ['colons behind the questions', 'Varış:\tHamburg\nMal cinsi:\tMakine\nAdet:\t2\nEn (cm):\t180\nBoy (cm):\t250\nYükseklik (cm):\t200\nAğırlık (kg):\t1850', ['2 × Makine 2500x1800x2000, 1850 kg, Hamburg']],
    ['English', 'Shipment details\t\nPlace of delivery\tHamburg, DE\nCommodity\tCotton towels\nNo. of pallets\t12\nDimensions (cm)\t120x80x145\nGross weight (kgs)\t7344\nStackable\tNo', ['12 × Cotton towels 1200x800x1450, 612 kg, Hamburg, DE, nothing on top']],
    ['German', 'Entladestelle\tHamburg\nWare\tTextilien\nAnzahl Paletten\t12\nMaße (LxBxH)\t120x80x145 cm\nBruttogewicht gesamt\t7.344 kg\nStapelbar\tnein', ['12 × Textilien 1200x800x1450, 612 kg, Hamburg, nothing on top']],
    ['goods side by side', 'Ürün\tHavlu\tBornoz\tPerde\nEn (cm)\t40\t40\t30\nBoy (cm)\t60\t60\t120\nYükseklik (cm)\t40\t40\t30\nKoli adedi\t72\t48\t20\nBrüt (kg)\t16\t14\t12', ['72 × Havlu 600x400x400, 16 kg', '48 × Bornoz 600x400x400, 14 kg', '20 × Perde 1200x300x300, 12 kg']],
    ['two halves about the same goods', 'Gönderici\tÖrnek A.Ş.\tAlıcı\tMuster GmbH\nYükleme yeri\tBursa\tBoşaltma yeri\tHamburg\nMal cinsi\tHavlu\tKap adedi\t12 palet\nKap ölçüsü\t80x120x145\tBrüt ağırlık\t7.344 kg', ['12 × Havlu 800x1200x1450, 612 kg, Hamburg']],
    ['two halves about different goods', 'Ürün\tHavlu\tÜrün\tBornoz\nEbat\t60x40x40\tEbat\t60x40x30\nKoli\t72\tKoli\t48\nKg\t16\tKg\t14', ['72 × Havlu 600x400x400, 16 kg', '48 × Bornoz 600x400x300, 14 kg']],
    ['one block below the other', '1. ÜRÜN\t\nMal cinsi\tMakine\nAdet\t2\nÖlçü (cm)\t250x180x200\nAğırlık (kg)\t1850\n\n2. ÜRÜN\t\nMal cinsi\tYedek parça\nAdet\t5\nÖlçü (cm)\t60x40x40\nAğırlık (kg)\t22,5', ['2 × Makine 2500x1800x2000, 1850 kg', '5 × Yedek parça 600x400x400, 22.5 kg']],
    ['units in cells of their own', 'Mal cinsi\tGranit plaka\t\nPalet adedi\t6\tpalet\nBoy\t2,8\tm\nEn\t1,6\tm\nYükseklik\t0,125\tm\nToplam brüt\t8.700\tkg', ['6 × Granit plaka 2800x1600x125, 1450 kg']],
    ['answers that do not stand in one column', 'Mal cinsi\tHavlu\t\t\nPalet adedi\t\t12\t\nPalet ölçüsü\t\t\t80x120x145 cm\nToplam brüt\t7.344 kg\t\t', ['12 × Havlu 800x1200x1450, 612 kg']],
    ['sentences in the cells of one column', 'Yük listesi\n3 palet tekstil 80x120x145 cm 612 kg/palet\n72 koli havlu 60x40x40 cm 16 kg/koli', ['3 × tekstil 800x1200x1450, 612 kg', '72 × havlu 600x400x400, 16 kg']],
  ])('%s', (_, text, want) => expect(rows(text)).toEqual(want))
  it('says how it was read, and where a value stood without a unit', () => {
    expect(goods('Mal cinsi\tTekstil\nPalet adedi\t12\nPalet ölçüsü\t80x120x145\nToplam brüt\t7.344 kg').h.notes.map(n => n.code)).toEqual(['form', 'unitGuess'])
  })
  it('takes the table of an e-mail, unless it only holds the letter', () => {
    const cell = (c: string) => `<td>${c}</td>`, table = (rows: string[][]) => `<html><body><table>${rows.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</table></body></html>`
    const form = [['Malın cinsi', 'Tekstil'], ['Palet adedi', '12'], ['Palet ölçüsü', '80x120x145 cm'], ['Toplam brüt', '7.344 kg']], letter = 'Merhaba,\n3 palet tekstil 80x120x145 cm, 612 kg/palet'
    // Some mail programs put every cell on a line of its own in the text.
    const [a] = copied(form.flat().join('\n'), table(form)).flatMap(lists), [b] = copied(letter, table([[letter.replace('\n', '<br>')]])).flatMap(lists)
    expect([a, b].map(l => gather(l.grid, read(l)).rows.flatMap(r => (r.good ? `${r.good.qty} × ${r.good.name} ${r.good.weight}` : [])))).toEqual([['12 × Tekstil 612'], ['3 × tekstil 612']])
    expect([a.grid.form, !!b.grid.known]).toEqual([true, true])
    expect(copied('Ürün\tAdet\nHavlu\t3', '').map(g => g.rows.length)).toEqual([2])
  })
  it('leaves lists alone, with a letterhead above or a summary below', () => {
    const list = 'Ürün\tEbat\tKoli\tBrüt\nHavlu\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14'
    for (const t of [list, 'Fatura No\tEXP2026\t\t\nTarih\t12.03.2026\t\t\nAlıcı\tMuster GmbH\t\t\n\t\t\t\n' + list, list + '\nToplam koli\t120\nToplam brüt\t1824', 'Ürün\tEn\tBoy\tYük\tAdet\tKg\nKoli\t40\t60\t40\t72\t16\nPalet\t80\t120\t145\t3\t612\nSandık\t100\t100\t100\t2\t400', 'Havlu\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14']) {
      const { l } = goods(t)
      expect([t, l[0].grid.form, l[0].grid.known]).toEqual([t, undefined, undefined])
    }
    expect(goods('Teklif no\t1204\nGeçerlilik\t30 gün\nÖdeme\tPeşin').l[0].grid.form).toBeUndefined()
  })
})
