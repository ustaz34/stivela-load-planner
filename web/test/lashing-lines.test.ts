import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Securing } from '../src/ui/lashing/answer'
import samples from './lashing.json'

vi.stubGlobal('navigator', { languages: ['tr-TR'] })
const { lang } = await import('../src/i18n')
const { read } = await import('../src/format')
const { calculation, ranges, symbols } = await import('../src/ui/lashing/lines')

const all = samples.map(s => ({ name: s.name, answer: s.answer as unknown as Securing }))
afterAll(() => { lang.value = 'tr' })

/** A pocket calculator: numbers in the reader's language, + − · / and brackets, sin and cos of degrees. */
function key(text: string): number {
  const parts = text.replace(/[\u00a0\u202f]/g, '').match(/sin|cos|[\d.,]+|[()+\-−·/°]/g) ?? []
  if (parts.join('') !== text.replace(/\s/g, '')) throw new Error(`cannot be typed in: ${text}`)
  let i = 0
  const one = (): number => {
    const t = parts[i++]
    if (t === '(') { const v = sum(); if (parts[i++] !== ')') throw new Error(`bracket: ${text}`); return v }
    if (t === '−' || t === '-') return -one()
    if (t === 'sin' || t === 'cos') { const v = (one() * Math.PI) / 180; if (parts[i++] !== '°') throw new Error(`angle: ${text}`); return Math[t](v) }
    const v = read(t)
    if (Number.isNaN(v)) throw new Error(`number ${t}: ${text}`)
    return v
  }
  const product = (): number => { let v = one(); while (parts[i] === '·' || parts[i] === '/') v = parts[i++] === '·' ? v * one() : v / one(); return v }
  const sum = (): number => { let v = product(); while (parts[i] === '+' || parts[i] === '−') v = parts[i++] === '+' ? v + product() : v - product(); return v }
  const v = sum()
  if (i !== parts.length) throw new Error(`left over: ${text}`)
  return v
}

describe('the calculation line by line', () => {
  for (const l of ['tr', 'en', 'de'] as const) it(`gives the printed number when it is typed in again (${l})`, () => {
    lang.value = l
    const wrong: string[] = []
    let lines = 0
    for (const { name, answer } of all) for (const t of answer.states) for (const b of calculation(answer, t)) for (const s of b.steps) for (const x of s.sums) {
      if (!x.text || /^\d+ \p{L}+$/u.test(x.text)) continue
      const [is] = x.is.split(/[ \u00a0]/), digits = is.split(l === 'en' ? '.' : ',')[1]?.length ?? 0
      const typed = x.text.endsWith(' daN') ? key(x.text.slice(0, -4)) / 100 : key(x.text)
      // Two units of the last digit; a strap force that is multiplied brings its own rounding along.
      const straps = Number(/− (\d+) ·/.exec(x.text)?.[1] ?? 0), room = 2 * 10 ** -digits + straps * 0.0005
      if (Math.abs(typed - read(is.replace('−', '-'))) > room) wrong.push(`${name}, ${b.title}, ${s.what}: ${x.text} = ${typed}, printed ${x.is}`)
      lines++
    }
    expect(wrong).toEqual([])
    expect(lines).toBeGreaterThan(200)
  })
  it('explains every letter of its equations', () => {
    for (const { name, answer } of all) for (const t of answer.states) {
      const blocks = calculation(answer, t), known = symbols(blocks).map(([k]) => k).sort((a, b) => b.length - a.length)
      expect(known.length, name).toBeGreaterThan(3)
      for (const s of blocks.flatMap(b => b.steps)) expect(known.reduce((eq, k) => eq.replaceAll(k, ''), (s.eq ?? '').replace(/sin|cos/g, '')), `${name}: ${s.eq}`).not.toMatch(/\p{L}/u)
    }
  })
  /** The section numbers in a title: "Yana kayma, Bölüm 1–3, 5". */
  const numbers = (title: string) => [...(title.split('Bölüm ')[1] ?? '').matchAll(/(\d+)(?:–(\d+))?/g)].flatMap(([, a, b = a]) => Array.from({ length: Number(b) - Number(a) + 1 }, (_, i) => Number(a) + i))
  const apart = () => {
    // Four stacks that stand free, the second one like the first, the third too heavy for its straps.
    const s = structuredClone(all.find(a => a.name === 'machine')!.answer), [t] = s.states, own = t.checks.filter(c => c.members.length === 1)
    t.sections = [0, 1, 2, 3].map(() => structuredClone(t.sections[0]))
    t.checks = t.sections.flatMap((_, section) => own.map(c => ({ ...structuredClone(c), members: c.members.map(m => ({ ...m, section, need: m.need * (section === 2 ? 9 : 1) })) })))
    return { s, t, kinds: own.length }
  }
  it('writes a requirement of several sections once, with a line for each', () => {
    lang.value = 'tr'
    const { s, t, kinds } = apart(), blocks = calculation(s, t).filter(b => b.key !== 'rules' && !b.key.startsWith('cross'))
    expect(blocks.length).toBeLessThan(kinds * 3)
    // No section gets lost, and none is there twice.
    for (const name of new Set(blocks.map(b => b.title.split(', Bölüm')[0]))) expect(blocks.filter(b => b.title.startsWith(`${name}, Bölüm`)).flatMap(b => numbers(b.title)).sort(), name).toEqual([1, 2, 3, 4])
    // What fails is not hidden among what holds.
    for (const b of blocks) if (!b.ok) expect(numbers(b.title), b.title).toEqual([3])
    expect(blocks.some(b => !b.ok)).toBe(true)
    // Sections with the same numbers share a line that names them all.
    expect(blocks.flatMap(b => b.steps.flatMap(x => x.sums.map(k => k.of)))).toContain('Bölüm 1, 2, 4')
  })
  it('in short says of every section what fixes its number', () => {
    let seen = 0
    for (const { name, answer } of all) for (const t of answer.states) {
      const full = calculation(answer, t), brief = calculation(answer, t, true)
      expect(brief.length, name).toBeLessThanOrEqual(full.length)
      if (t.count) expect(brief.length, name).toBeGreaterThan(0)
      if (t.count && ['front', 'side', 'rear', 'tiltFront', 'tiltSide', 'tiltRear'].includes(t.by)) expect(brief.some(b => b.main), name).toBe(true)
      seen += full.length - brief.length
    }
    expect(seen).toBeGreaterThan(20)
  })
  it('writes lists of sections short', () => expect([ranges([0, 1, 2, 4]), ranges([3]), ranges([5, 4]), ranges([2, 0])]).toEqual(['1–3, 5', '4', '5, 6', '1, 3']))
})
