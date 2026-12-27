// Small lists and messages that somebody once read wrong without a word: cancelled rows, what is carried to the next
// page, pounds said once above a table, a dozen, sacks on pallets … Each stands in `tables/looks.txt` with a line that
// says what it is about, what has to come out, and every note the window shows beside it: a warning that gets lost is a
// fault as well.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyGrid, pack } from '../src/io/csv'
import { gather } from '../src/io/detect'
import { spoken } from '../src/io/judge'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'

type Grid = Parameters<typeof lists>[0]
interface Look { name: string; lines: string[]; sheet: boolean; merged: number[][]; want: string[] }

const LOOKS: Look[] = (readFileSync(new URL('./tables/looks.txt', import.meta.url), 'utf8') as string).split(/^=====\n/m).map(block => {
  const [name, ...all] = block.replace(/\n$/, '').split('\n'), cut = all.findIndex(l => /^=[>=]/.test(l)), head = /^\[sheet(.*)\]$/.exec(all[0])
  return { name: name.replace(/^# /, ''), lines: all.slice(head ? 1 : 0, cut), sheet: !!head, merged: (head?.[1].trim().split(' ') ?? []).filter(Boolean).map(m => m.split(',').map(Number)), want: all.slice(cut) }
})
/** "12" is a number in the sheet, "\"12\"" is text. */
const cell = (s: string) => (s === '' ? null : /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : s.replace(/^"([\d.]+)"$/, '$1'))
function sheet(l: Look): Grid {
  const rows = l.lines.map(line => line.split('\t').map(cell))
  return spoken(pack({ ...emptyGrid(), rows, merged: l.merged, lines: rows.map((_, i) => i + 1) } as Grid))
}
const one = (n: number, digits: number) => String(Number(n.toFixed(digits)))
/** What the window shows: the goods, then its notes and why rows were left out. */
function seen(grid: Grid): string[] {
  const [l] = lists(grid), { rows, notes } = gather(l.grid, read(l))
  const codes = [...new Set([...notes, ...rows.flatMap(r => r.notes)].map(n => n.code)), ...rows.flatMap(r => (r.why && r.why !== 'text' ? [r.why] : []))]
  return [...rows.flatMap(({ good: g }) => (g ? [`=> ${g.qty} | ${g.name} | ${g.size.map(v => one(v / 10, 1)).join('x')} | ${one(g.weight, 2)}`] : [])), ['==', ...codes].join(' ')]
}

describe('what was read wrong once', () => {
  it.each(LOOKS.map(l => [l.name, l] as const))('%s', (_, l) => {
    expect(seen(l.sheet ? sheet(l) : openText(l.lines.join('\n'))[0])).toEqual(l.want)
  })
  // Pasted from the sheet into the window, where numbers have a comma. Cells that were joined are single ones then.
  it('and pasted instead of opened, the goods stay the same', () => {
    const goods = (said: string[]) => said.filter(s => s.startsWith('=>') && !s.includes('0x0x0')), unsized = (said: string[]) => /unsized|noSize/.test(said[said.length - 1])
    const other = LOOKS.filter(l => l.sheet && !l.merged.length).flatMap(l => {
      const comma = /\d,\d/.test(l.lines.join()) || !/"\d+\.\d+"/.test(l.lines.join())
      const text = l.lines.map(line => line.split('\t').map(cell).map(v => (typeof v === 'number' && comma ? String(v).replace('.', ',') : String(v ?? ''))).join('\t')).join('\n')
      const got = seen(openText(text)[0])
      return String(goods(got)) === String(goods(l.want)) && unsized(got) === unsized(l.want) ? [] : [[l.name, ...got]]
    })
    // Among sentences "2 keson iptal" takes two from eight; the rows of a sheet stay, and the window asks.
    expect(other).toEqual([[expect.stringContaining('two of eight are cancelled'), '=> 10 | Ofis Masası | 160x80x10 | 42', '=> 6 | Keson | 45x60x60 | 31', '==']])
  })
})
