import { describe, expect, it } from 'vitest'
import { CHAPTERS, type Guide, type Part } from '../src/data/guide'
import { DE } from '../src/data/guide/de'
import { EN } from '../src/data/guide/en'
import { TR } from '../src/data/guide/tr'

const files = import.meta.glob(['../src/**/*.{ts,tsx}', '!../src/data/guide/**', '!../src/site/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const program = Object.values(files).join('\n')
const sentences = (p: Part): string[] => (typeof p === 'string' ? [p] : 'steps' in p ? p.steps : 'note' in p ? [p.note] : p.list.flat())
const all = (g: Guide) => CHAPTERS.flatMap(c => g[c].parts.flatMap(sentences))

describe('user guide', () => {
  it.each([['Turkish', TR], ['English', EN], ['German', DE]] as [string, Guide][])('names in %s are those on the screen', (_, g) => {
    const names = new Set(all(g).flatMap(s => [...s.matchAll(/«([^»]+)»/g)].map(m => m[1])))
    expect(names.size).toBeGreaterThan(25)
    expect([...names].filter(n => !program.includes(`'${n}'`))).toEqual([])
    for (const s of all(g)) expect((s.match(/«/g) ?? []).length, s).toBe((s.match(/»/g) ?? []).length)
  })

  it('says the same in every language', () => {
    const shape = (g: Guide) => CHAPTERS.map(c => g[c].parts.map(p => (typeof p === 'string' ? 'text' : 'steps' in p ? p.steps.length : 'note' in p ? 'note' : p.list.map(([n]) => n.includes('«')))))
    expect(shape(EN)).toEqual(shape(TR))
    expect(shape(DE)).toEqual(shape(TR))
    const named = (g: Guide) => all(g).map(s => (s.match(/«/g) ?? []).length)
    expect(named(EN)).toEqual(named(TR))
    expect(named(DE)).toEqual(named(TR))
  })
})
