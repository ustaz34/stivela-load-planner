import { beforeEach, describe, expect, it, vi } from 'vitest'
import { assign, measure, understand, unfold, type Setup } from '../src/io/detect'
import { pointedAt, recall, remember } from '../src/io/habit'
import { openText } from '../src/io/xlsx'

const box = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v) }, removeItem: (k: string) => { box.delete(k) } })
beforeEach(() => box.clear())

const HEAD = 'Ürün\tEbat\tAdet\tKg'
const open = (text: string, chosen?: number) => { const g = openText(text)[0]; return { rows: unfold(g), own: understand(g, chosen) } }
const week = (kg: number) => open(`${HEAD}\nMakine\t120x100x120\t3\t${kg}\nKasa\t120x80x90\t2\t${kg / 2}`)
const say = (s: Setup | null) => s && s.columns.map(c => `${c.role}${c.unit ? `/${c.unit}` : ''}${c.guessed ? '?' : ''}`).join(' ')

describe('what was corrected in a list', () => {
  it('holds for the next one with the same heading, whatever its numbers', () => {
    const a = week(420)
    expect(say(a.own)).toBe('name size/cm? qty gross/kg?')
    expect(recall(a.rows, a.own)).toBe(null)
    remember(a.rows, a.own, assign(a.own, 3, 'grossAll'), false)
    const b = week(560), as = recall(b.rows, b.own)
    expect(say(b.own)).toBe('name size/cm? qty gross/kg?')
    // The unit of the sizes was a guess, so it stays one; the weight is not in doubt any more.
    expect(say(as)).toBe('name size/cm? qty grossAll/kg')
    // Other capitals, accents and spaces are the same heading, another word is not.
    const c = open('ürün \tEBAT\t Adet\tKG\nMasa\t120x100x120\t3\t420')
    expect(say(recall(c.rows, c.own))).toBe('name size/cm? qty grossAll/kg')
    const d = open('Ürün\tEbat\tKoli\tKg\nMasa\t120x100x120\t3\t420')
    expect(recall(d.rows, d.own)).toBe(null)
  })
  it('keeps units, columns left out and the decimal sign that were chosen', () => {
    const text = 'Ürün\tEbat\tAdet\tKg\tHacim\nMakine\t120x100x120\t1\t1.250\t1,44\nKasa\t120x80x90\t2\t1.420\t0,864'
    const a = open(text), mine = { ...assign(measure(a.own, 1, 'in'), 4, 'skip'), decimal: '.' as const }
    remember(a.rows, a.own, mine, false)
    const b = open(text), as = recall(b.rows, b.own)!
    expect([say(as), as.decimal]).toEqual([say(mine)!.replace('kg?', 'kg'), '.'])
  })
  it('is forgotten when the own reading of the program is taken again', () => {
    const a = week(420)
    remember(a.rows, a.own, assign(a.own, 3, 'grossAll'), false)
    remember(a.rows, a.own, a.own, false)
    expect(recall(a.rows, a.own)).toBe(null)
    expect(JSON.parse(box.get('loadplan.tables')!)).toEqual([])
  })
  it('finds a heading again that had to be pointed at', () => {
    const text = `Firma\tÖrnek\nHazırlayan\tDepo\nMal\tDış\tKap\tAğr\nMakine\t120x100x120\t3\t420\nKasa\t120x80x90\t2\t230`
    const a = open(text, 2)
    expect(pointedAt(a.rows)).toBe(undefined)
    remember(a.rows, a.own, a.own, true)
    expect(pointedAt(open(`Belge\t4711\n${text}`).rows)).toBe(3)
    // Lists that were read well by themselves are none of its business.
    expect(pointedAt(week(1).rows)).toBe(undefined)
  })
  it('stays small, and does without storage or a proper heading', () => {
    for (let i = 0; i < 90; i++) { const a = open(`Ürün ${i}\tEbat\tAdet\tKg\nMakine\t120x100x120\t3\t420`); remember(a.rows, a.own, assign(a.own, 3, 'grossAll'), false) }
    expect(JSON.parse(box.get('loadplan.tables')!)).toHaveLength(60)
    const none = open('Makine\t120x100x120\t3\t420\nKasa\t120x80x90\t2\t230')
    remember(none.rows, none.own, assign(none.own, 3, 'grossAll'), false)
    expect(recall(none.rows, none.own)).toBe(null)
    for (const bad of ['7', '[1,null,{}]', '{"a":1}', 'x']) { box.set('loadplan.tables', bad); const a = week(420); expect(recall(a.rows, a.own)).toBe(null); expect(pointedAt(a.rows)).toBe(undefined) }
  })
})
