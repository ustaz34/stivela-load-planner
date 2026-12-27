// What people send: mails, chats and rows copied from a sheet without its heading. Every text in
// tables/pasted.txt is followed by the goods a careful reader takes from it.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { tabular } from '../src/io/csv'
import { fold, gather } from '../src/io/detect'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'

const TEXTS = [...(readFileSync(new URL('./tables/pasted.txt', import.meta.url), 'utf8') as string).matchAll(/((?:(?!=> ).*\n)+?)((?:=> .*\n)+)/g)].map(m => [m[1].replace(/^\n+|\n+$/g, ''), m[2].trim().split('\n').map(l => l.slice(3))] as const)

/** "3 × tekstil 800x1200x1450, 612 kg, pallet" for every kind of goods; "? totalGuess" where the reader
 *  is told that the weight may be that of one piece or of all. */
function goods(text: string): string[] {
  const [l] = lists(openText(text)[0]), { rows, notes } = gather(l.grid, read(l))
  return [
    ...rows.flatMap(({ good: g, state }) => (g ? [`${g.qty} × ${g.name || '?'} ${g.size.join('x')}, ${Number(g.weight.toFixed(1))} kg, ${g.kind}${g.topLoad === 0 ? ', nothing on top' : ''}${state === 'bad' ? ', incomplete' : ''}`] : [])),
    ...notes.flatMap(n => (/^(?:total|each)Guess$/.test(n.code) ? [`? ${n.code}`] : [])),
  ]
}
const LATIN: Record<string, string> = { ı: 'i', İ: 'I', ş: 's', Ş: 'S', ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ü: 'u', Ü: 'U', ö: 'o', Ö: 'O' }
const latin = (t: string) => t.replace(/[ıİşŞçÇğĞüÜöÖ]/g, c => LATIN[c])

describe('pasted texts', () => {
  it('are all there', () => expect(TEXTS.length).toBeGreaterThan(230))
  it.each(TEXTS)('%s', (text, want) => expect(goods(text)).toEqual(want))
  it('are noticed when somebody pastes them anywhere on the page', () => expect(TEXTS.map(([t]) => t).filter(t => ![t, t.toLocaleUpperCase('tr'), latin(t)].every(tabular))).toEqual([]))
  it.each(TEXTS.filter(([t]) => /[ıİşŞçÇğĞüÜöÖ]|palet|koli|adet/i.test(t)))('in capitals and without Turkish letters: %s', (text, want) => {
    const same = want.map(fold)
    for (const t of [text.toLocaleUpperCase('tr'), latin(text), latin(text).toUpperCase()]) expect(goods(t).map(fold), t).toEqual(same)
  })
})
