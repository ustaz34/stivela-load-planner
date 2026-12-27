import { beforeAll, describe, expect, it, vi } from 'vitest'
import { gather, understand } from '../src/io/detect'
import { openBook, writeXlsx } from '../src/io/xlsx'
import { LINES, numbers, sum, template, volume } from '../src/site/pages/ceki-listesi-ornegi/list'
import { landed } from './site-kit'

vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
let example: typeof import('../src/site/pages/ceki-listesi-ornegi/planned')
beforeAll(async () => { example = await import('../src/site/pages/ceki-listesi-ornegi/planned') })

describe('the example list', () => {
  it('adds up as a count by hand does', () => {
    // 140 + 160 + 80 + 120 + 96 cartons; 140×10 + 160×13 + 80×5 + 120×15 + 96×16 kg.
    expect([sum(() => 1), sum(l => l.gross)]).toEqual([596, 7216])
    // 140×0,072 + 160×0,072 + 80×0,036 + 120×0,084 + 96×0,096 m³.
    expect(sum(volume)).toBeCloseTo(43.776, 6)
    expect(numbers()).toEqual(['1-140', '141-300', '301-380', '381-500', '501-596'])
    for (const l of LINES) expect(l.net).toBeLessThan(l.gross)
  })
})

describe('the template', () => {
  for (const lang of ['tr', 'en'] as const) {
    it(`goes into the program without a question, headings in ${lang}`, () => {
      const [grid] = openBook(writeXlsx([template(lang)], 'x')), setup = understand(grid), read = gather(grid, setup)
      expect(setup.columns.map(c => c.role)).toEqual(['range', 'name', 'kind', 'qty', 'length', 'width', 'height', 'net', 'gross', 'stop', 'upright'])
      expect(setup.either).toBe(false)
      expect(read.notes).toEqual([])
      expect(read.rows.map(r => [r.state, r.notes])).toEqual(LINES.map(() => ['good', []]))
      expect(read.rows.map(r => r.good)).toMatchObject(LINES.map(l => ({ name: l.name, qty: l.cartons, size: l.size.map(v => v * 10), weight: l.gross, stop: l.to, kind: 'carton', turn: 'upright' })))
    })
  }
})

describe('the list opened in the program', () => {
  it('arrives complete, loaded and without a fault', async () => {
    const there = await landed(example.exampleHash())
    expect(there).toMatchObject({ pieces: 596, weight: 7216, errors: [] })
    expect(there.goods.map(g => [g.name, g.qty])).toEqual(LINES.map(l => [l.name, l.cartons]))
  })
})
