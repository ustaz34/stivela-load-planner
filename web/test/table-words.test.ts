// What the window says about a row or a whole list. The figures must be in it, in each of the three languages.
import { afterEach, describe, expect, it } from 'vitest'
import { lang, LANGS, type Lang } from '../src/i18n'
import type { Note, Role } from '../src/io/detect'
import { explain, words } from '../src/ui/table/words'

const ALL = Object.keys(LANGS) as Lang[]
const say = (l: Lang, ...notes: Note[]) => { lang.value = l; return explain(notes, false) }
afterEach(() => { lang.value = 'tr' })

describe('words of the import window', () => {
  it('has a sentence for every note', () => {
    for (const l of ALL) {
      lang.value = l
      for (const code of Object.keys(words().remarks) as Note['code'][]) for (const [a, b] of [['1200|800|1450', 4], [250, 24], ['C', 'D'], ['2400|7020', 6]]) {
        const text = [false, true].map(on => explain([{ code, a, b, role: 'qty' as Role }], on)).join('\n')
        expect([l, code, text]).toEqual([l, code, expect.not.stringMatching(/undefined|null|\[object|^\s*$/)])
        expect([l, code, text.split('\n').every(s => /[.…]$/.test(s))]).toEqual([l, code, true])
      }
    }
  })
  it('a weight for the whole row', () => {
    expect(say('tr', { code: 'rowWeight', a: 1250 })).toBe('1.250 kg satırın toplamı. Adedi yazarken bir parçanın ağırlığını da yazın.')
    expect(say('en', { code: 'rowWeight', a: 1250 })).toContain('1,250 kg is the weight of the whole row')
    expect(say('de', { code: 'rowWeight', a: 1250 })).toContain('1.250 kg wiegt die ganze Zeile')
  })
  it('products without a number of cartons', () => {
    expect(say('tr', { code: 'loose', a: 240 })).toBe('Koli ya da palet sayısı boş; adet sütunundaki 240 alındı.')
    expect(say('tr', { code: 'loose', a: 250, b: 24 })).toBe('Koli sayısı boş; 250 ürün 24 adetlik kolilere bölündü: 11 koli.')
    expect(say('en', { code: 'loose', a: 250, b: 24 })).toContain('250 products at 24 per carton make 11.')
    expect(say('de', { code: 'loose', a: 250, b: 24 })).toContain('250 Artikel zu 24 je Karton ergeben 11.')
  })
  it('a total that was divided', () => {
    expect(say('tr', { code: 'shared', a: 7020, b: 10 })).toBe('Toplam 7.020 kg, tek tek yazmadığı için 10 parçaya bölündü. Parçaların gerçek ağırlığını biliyorsanız yazın.')
    expect(say('tr', { code: 'shared', a: '2400|7020', b: 6 })).toBe('Toplam 7.020 kg. Öbür kalemlerin ağırlığı düşüldü; kalan 2.400 kg, tek tek yazmadığı için 6 parçaya bölündü. Parçaların gerçek ağırlığını biliyorsanız yazın.')
    for (const l of ALL) {
      const sum = l === 'en' ? '7,020 kg' : '7.020 kg', left = l === 'en' ? '2,400 kg' : '2.400 kg', many = say(l, { code: 'shared', a: '2400|7020', b: 6 }), one = say(l, { code: 'shared', a: '2400|7020', b: 1 })
      expect([l, [sum, left, ' 6 '].filter(x => !many.includes(x))]).toEqual([l, []])
      // Nothing is divided where one piece is left.
      expect([l, [sum, left].filter(x => !one.includes(x)), /\b1 (parça|piece|Stück)/.test(one)]).toEqual([l, [], false])
    }
  })
  it('what found no goods, four of them at most', () => {
    expect(say('tr', { code: 'over', a: '2 keson' })).toBe('Metinde geçen “2 keson” hiçbir ürüne yazılmadı. Listeyi metinle karşılaştırın.')
    expect(say('en', { code: 'over', a: '2 keson\n400 kg' })).toBe('“2 keson”, “400 kg” belong to no goods here. Compare the list with the text.')
    expect(say('de', { code: 'over', a: 'a\nb\nc\nd\ne' })).toBe('„a“, „b“, „c“, „d“ … wurden keiner Ware zugeordnet. Vergleichen Sie die Liste mit dem Text.')
  })
  it('says one thing once: a figure that cannot be read is not missing as well', () => {
    expect(say('tr', { code: 'badNumber', a: '12 ya da 14', role: 'qty' }, { code: 'noQty' })).toBe('Adet (koli, palet): “12 ya da 14” sayı olarak okunamadı.')
    expect(say('tr', { code: 'badNumber', a: 'x', role: 'gross' }, { code: 'noQty' })).toContain('Adet yok.')
  })
  it('a text or a sheet without goods', () => {
    for (const l of ALL) { lang.value = l; expect([l, /80x120x145/.test(words().nothingSaid), words().nothing.length > 40]).toEqual([l, true, true]) }
  })
})
