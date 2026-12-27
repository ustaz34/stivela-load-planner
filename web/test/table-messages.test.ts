// 1,500 made-up messages, tables and forms in Turkish, English and German, each with the goods that somebody
// who reads carefully takes from it. "=>" stands before what the reader takes from the text as well, "=!" before
// what it does not read right yet. A change that spoils one text shows it here; one that mends a text turns its "=!"
// into "=>". Sides are in centimetres, "?" where the text leaves one open, "~" where their order is open; weights
// parted by "/" are all acceptable. How many the reader got right before anybody had looked at them stands in
// docs/gelistirme/LISTE.md: these here were used to mend it, so their share says nothing about the next text.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fold, gather } from '../src/io/detect'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'

interface Goods { n: number; name: string; size: number[]; kg: number; bad: boolean }
interface Wanted { n: number; name: string; size: (number | null)[]; kg: number[]; any: boolean; flat: boolean }

const wanted = (line: string): Wanted => {
  const [, n, name, any, flat, size, kg] = /^=[>!] (\d+) × (.*) \| (~?)(<?)(\S+) \| (\S+) \| \S+$/.exec(line)!
  return { n: Number(n), name: name === '?' ? '' : name, any: any !== '', flat: flat !== '', size: size.split('x').map(v => (v === '?' ? null : Number(v))), kg: kg.split('/').map(Number) }
}
const TEXTS = (readFileSync(new URL('./tables/messages.txt', import.meta.url), 'utf8') as string).split(/^=====\n/m).map(block => {
  const at = block.search(/^=[>!] /m), lines = block.slice(at).trim().split('\n')
  return { text: block.slice(0, at).trimEnd(), open: lines[0].startsWith('=!'), want: lines[0].endsWith(' -') ? [] : lines.map(wanted) }
})

function goodsIn(text: string): Goods[] {
  const [l] = lists(openText(text)[0])
  return gather(l.grid, read(l)).rows.flatMap(({ good: g, state }) => (g ? [{ n: g.qty, name: g.name, size: g.size.map(v => v / 10), kg: g.weight, bad: state === 'bad' }] : []))
}
/** Equal goods in several rows are one kind of goods. */
function merged<T extends { n: number }>(list: T[], key: (t: T, i: number) => string): T[] {
  const out = new Map<string, T>()
  list.forEach((t, i) => { const k = key(t, i), x = out.get(k); if (x) x.n += t.n; else out.set(k, { ...t }) })
  return [...out.values()]
}
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.06, b * 0.006), up = (a: number, b: number) => a - b
const open = (w: Wanted) => w.size.every(v => v === null)
function fits(g: Goods, w: Wanted): boolean {
  if (g.n !== w.n || !w.kg.some(v => (v ? near(g.kg, v) || Math.abs(g.kg - v) < v * 0.01 : !g.kg))) return false
  if (open(w) || (w.flat && !g.size[0] && !g.size[1])) return true
  // Length and width may stand the other way round.
  const want = w.size.map((v, k) => v ?? g.size[k]), put = (s: number[]) => (w.any ? [...s].sort(up) : [...s.slice(0, 2).sort(up), s[2]]), a = put(g.size), b = put(want)
  return a.every((v, k) => near(v, b[k]))
}
/** Whether the goods are those that are wanted, and whether they are called the same. */
function compare(text: string, want: Wanted[]): { right: boolean; named: boolean } {
  let goods: Goods[] = []
  try { goods = goodsIn(text) } catch (e) { if ((e as { code?: string }).code !== 'empty') throw e }
  const left = merged(goods, g => `${g.size.map(v => Math.round(v * 10))} ${Math.round(g.kg * 10)} ${g.bad}`), all = merged(want, (w, i) => (w.size.includes(null) ? `${i}` : `${w.size} ${w.kg} ${w.any}`))
  const called = (s: string) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim()
  let right = true, named = true
  for (const w of [...all].sort((a, b) => Number(open(a)) - Number(open(b)))) {
    const k = left.findIndex(g => fits(g, w))
    if (k < 0) { if (!open(w)) right = false; continue }
    const [g] = left.splice(k, 1)
    if (w.name && !called(g.name).includes(called(w.name)) && !(called(g.name) && called(w.name).includes(called(g.name)))) named = false
  }
  // What has no size in the text may be left out, or stand there as a row that is incomplete.
  if (left.length && !((!want.length || want.some(open)) && left.every(g => g.bad))) right = false
  return { right, named: right && named }
}

describe('messages', () => {
  const PARTS = 10, step = Math.ceil(TEXTS.length / PARTS)
  let named = 0, seen = 0
  it('are all there', () => expect([TEXTS.length, TEXTS.filter(t => t.open).length]).toEqual([1500, 75]))
  it.each(Array.from({ length: PARTS }, (_, i) => i))('are read as before (part %i)', i => {
    const spoiled: string[] = [], mended: string[] = []
    for (const t of TEXTS.slice(i * step, (i + 1) * step)) {
      const got = compare(t.text, t.want)
      seen++
      if (got.named) named++
      if (got.right === t.open) (t.open ? mended : spoiled).push(t.text)
    }
    expect({ spoiled, mended }).toEqual({ spoiled: [], mended: [] })
  }, 120_000)
  it('and the goods keep their names', () => { if (seen === TEXTS.length) expect(named).toBeGreaterThanOrEqual(1227) })
})
