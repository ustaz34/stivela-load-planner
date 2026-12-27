// One text, several ways to read it: as a table, as sentences, as sentences with a table between them.
// These say which way is taken where they differ, and that hardly anything can stop the reader.
import { describe, expect, it } from 'vitest'
import { gather } from '../src/io/detect'
import { judge, ways } from '../src/io/judge'
import { lists, read } from '../src/io/lists'
import { tablesIn } from '../src/io/rows'

const goods = (text: string) => { const l = lists(judge(text))[0]; return gather(l.grid, read(l)).rows.flatMap(({ good: g }) => (g ? [`${g.qty} × ${g.name || '?'} ${g.size.map(x => x / 10).join('x')}, ${Number(g.weight.toFixed(1))} kg`] : [])) }
const way = (text: string) => ways(text)[0].way

describe('tables inside a text', () => {
  it('lined up with blanks below a letter', () => {
    const text = ['Sayın Yetkili,', 'aşağıdaki yük için fiyat rica ederiz:', '', 'Ürün              Ambalaj      Adet   Ölçü (cm)       Brüt', 'Seramik fayans    palet          12   120x80x145      1.050 kg', 'Yapıştırıcı       palet           4   120x80x110        900 kg', 'Derz dolgu        torba          60   40x60x10           20 kg', '', 'Paletler istiflenmez.', 'Saygılarımızla'].join('\n')
    expect(goods(text)).toEqual(['12 × Seramik fayans 120x80x145, 1050 kg', '4 × Yapıştırıcı 120x80x110, 900 kg', '60 × Derz dolgu 40x60x10, 20 kg'])
  })
  it('with bars, dots, dashes or arrows', () => {
    for (const sep of [' | ', ' ..... ', ' - ', ' -> ', ' / ']) {
      const text = [['Masa', '10 adet', '160x80x75 cm', '35 kg'], ['Dolap', '4 adet', '200x60x55 cm', '80 kg']].map(r => r.join(sep)).join('\n')
      expect([sep, goods(text)]).toEqual([sep, ['10 × Masa 160x80x75, 35 kg', '4 × Dolap 200x60x55, 80 kg']])
    }
  })
  it('whose size stands below it for all rows', () => {
    const text = 'Ürün\tPalet\tKg/palet\nUn\t10\t900\nŞeker\t6\t950\n\nBütün paletler 80x120x150 cm'
    expect(goods(text)).toEqual(['10 × Un 80x120x150, 900 kg', '6 × Şeker 80x120x150, 950 kg'])
  })
  it('whose rows are numbered packages', () => {
    expect(goods('Koli 1   60x40x40   12 kg\nKoli 2   50x40x30   8 kg')).toEqual(['1 × Koli 1 60x40x40, 12 kg', '1 × Koli 2 50x40x30, 8 kg'])
    expect(goods('Palet A\t120x80x145\t600\nPalet B\t120x80x100\t450')).toEqual(['1 × Palet A 120x80x145, 600 kg', '1 × Palet B 120x80x100, 450 kg'])
  })
  it('a heading says more than the figures', () => {
    expect(goods('Ölçü (cm)       Ağırlık (kg)\n60x40x40        12\n50x40x30         8')).toEqual(['1 × ? 60x40x40, 12 kg', '1 × ? 50x40x30, 8 kg'])
  })
  it('a quantity in kilograms is no number of pieces', () => {
    const l = lists(judge('Malzeme\tMiktar\tBirim\tEbat\nPirinç\t1250\tKG\t80x120x100\nBidon\t12\tADET\t40x30x40'))[0], { rows } = gather(l.grid, read(l))
    expect(rows.filter(r => r.good).map(r => [r.good!.qty, r.state])).toEqual([[0, 'bad'], [12, 'good']])
  })
  it('sentences with commas are none', () => {
    expect(tablesIn(['Merhaba, 3 palet var, 80x120x145, 612 kg'])).toEqual([])
    expect(goods('Merhaba, 3 palet var, 80x120x145, 612 kg')).toEqual(['3 × ? 80x120x145, 612 kg'])
  })
})

describe('the choice', () => {
  it('leaves a list with a heading as it was, when the other ways say the same', () => {
    const text = 'Ürün\tEbat\tKoli\tBrüt\nHavlu\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14\nToplam koli\t120\nToplam brüt\t1824'
    expect(judge(text).known).toBeUndefined()
    expect(goods(text)).toEqual(['72 × Havlu 60x40x40, 16 kg', '48 × Bornoz 60x40x40, 14 kg'])
  })
  it('takes sentences for sentences and tables for tables', () => {
    expect([way('3 palet tekstil 80x120x145 cm, 612 kg'), way('Ürün\tEbat\tKoli\tBrüt\nHavlu\t60x40x40\t72\t16\nBornoz\t60x40x40\t48\t14')]).toEqual(['told', 'table'])
  })
  it('of two ways the one that leaves no figure out', () => {
    const text = 'Hallo Frau Demirel,\nbitte Abholung am Mittwoch:\n\n2\tPaletten Gussteile\t1240\t835\t970\t680\n5\tPalette Lagerschalen\t1200\t800\t650\t390\n1\tKiste Welle\t3150\t400\t450\t520\n\nMaße in mm, Gewicht in kg je Stück.\nGruß'
    expect(goods(text)).toEqual(['2 × Paletten Gussteile 124x83.5x97, 680 kg', '5 × Palette Lagerschalen 120x80x65, 390 kg', '1 × Kiste Welle 315x40x45, 520 kg'])
  })
  it('says how many goods it found, and none where there are none', () => {
    expect(judge('3 palet 80x120x145 612 kg, 2 koli 60x40x40 12 kg').goods).toBe(2)
    expect(judge('Merhaba, yarın arar mısın?').goods ?? 0).toBe(0)
  })
})

describe('whatever is pasted', () => {
  const PIECES = ['3 palet', '80x120x145', '612 kg', 'and', 've', 'with', 'of', 'und', '|', '\t', '\n', '    ', ',', ':', '(', ')', '1.', '12', 'toplam', 'her biri', '40HC', 'je', '-', 'x', '/', 'en 80', 'Havlu', 'S.No', 'Ürün', 'Adet', 'Kg', 'Ø58x88', '2 adet', '=', '\u00a0', '🚚', '0532 000 22 33', '12.03.2026', '900 euro', '%']
  it('the reader comes to an end and never throws', () => {
    let seed = 7
    const chance = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let i = 0; i < 1500; i++) {
      const text = Array.from({ length: 1 + Math.floor(chance() * 40) }, () => PIECES[Math.floor(chance() * PIECES.length)]).join(chance() < 0.5 ? ' ' : '')
      const g = judge(text)
      for (const l of lists(g)) for (const { good } of gather(l.grid, read(l)).rows) if (good) expect([text, good.size.every(Number.isFinite), Number.isFinite(good.weight), good.qty >= 0]).toEqual([text, true, true, true])
    }
  })
  it.each(['3 palet and', 'koli with', '12 pallets of', '3 palet ve', '80x120x', 'x', '1x', '(', 'toplam', 'Kg:', '12 kg/', 'her'])('a text that stops in the middle: %s', text => { expect(() => judge(text)).not.toThrow() })
  // Each of these is read in less than a second. A rule that goes over the same letters again and again needs
  // six for the first, twenty for the second and a minute for the last.
  it.each([' ', 'küp ', '.', '\t', '-', '|', '1 ', '1"', '1\t', '1x', '3-5 ', 'her ', 'a: 1  ', '(', '\u00a0', '12 High Street ', 'yükseklik 5 ', '80x120 ', '800 / 825  '])('nothing said over and over again holds it up: %j', piece => {
    for (const [before, behind] of [['ab', 'b'], ['3 palet 80x120 ', '\n1\t2'], ['Ürün   Adet   Ebat        Kg\nUn     3      80x120x100  400\n', '']]) {
      const text = before + piece.repeat(Math.floor(29000 / piece.length)) + behind, from = performance.now()
      judge(text)
      expect(performance.now() - from).toBeLessThan(5000)
    }
  }, 30000)
  it('long lists take their time, but not for ever', () => {
    const chat = '3 palet tekstil 80x120x145 cm, 612 kg, 2 koli 60x40x40 12 kg\n', from = Date.now()
    expect(judge(chat.repeat(300)).goods).toBe(600)
    expect(judge(chat.repeat(900)).rows.length).toBe(1800)
    expect(Date.now() - from).toBeLessThan(30000)
  })
})
