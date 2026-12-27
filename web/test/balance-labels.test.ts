import { describe, expect, it } from 'vitest'
import { arrange, boxOf, type Box, type Label } from '../src/ui/balance/labels'

const inside: Box = { x0: 0, x1: 300, y0: 0, y1: 200 }
const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const label = (key: string, text: string, ...places: [number, number][]): Label => ({ key, lines: [text], places: places.map(([x, y]) => ({ x, y, at: 'start' })) })

describe('names in a drawing', () => {
  it('take their first place when nothing is in the way', () => {
    const [a] = arrange([label('a', 'Drive axle', [20, 50], [120, 50])], inside, [], [])
    expect(a.place.x).toBe(20)
  })

  it('make way for names that came before, for points and for the curve', () => {
    const two = arrange([label('a', 'Drive axle', [20, 50]), label('b', 'Trailer axles', [30, 55], [30, 90])], inside, [], [])
    expect(two.map(l => l.place.y)).toEqual([50, 90])
    expect(arrange([label('a', 'Drive axle', [20, 50], [20, 90])], inside, [{ x0: 40, x1: 58, y0: 40, y1: 58 }], [])[0].place.y).toBe(90)
    expect(arrange([label('a', 'Drive axle', [20, 50], [20, 90])], inside, [], [{ x: 40, y: 48 }])[0].place.y).toBe(90)
  })

  it('cross a thin line only when there is no other place', () => {
    const line = [{ x0: 40, x1: 42, y0: 0, y1: 70 }]
    expect(arrange([label('a', 'Drive axle', [20, 50], [20, 90])], inside, [], [], line)[0].place.y).toBe(90)
    expect(arrange([label('a', 'Drive axle', [20, 50])], inside, [], [], line)[0].place.y).toBe(50)
  })

  it('cross as little of a thin line as they can', () => {
    // Along the first place runs a line, through the second one passes another.
    const lines = [{ x0: 0, x1: 300, y0: 44, y1: 48 }, { x0: 40, x1: 42, y0: 0, y1: 200 }]
    expect(arrange([label('a', 'Drive axle', [20, 50], [20, 90])], inside, [], [], lines)[0].place.y).toBe(90)
  })

  it('take the next form when the first one has no place', () => {
    const long = label('a', 'Drive axle at least 25%', [200, 50]), short = { ...label('a', '', [200, 50]), lines: ['Drive axle', 'at least 25%'] }
    expect(arrange([long, short], inside, [], []).map(l => l.lines)).toEqual([['Drive axle', 'at least 25%']])
    expect(arrange([{ ...long, places: [{ x: 20, y: 50, at: 'start' }] }, short], inside, [], []).map(l => l.lines.length)).toEqual([1])
  })

  it('stay inside the drawing or are left out', () => {
    expect(arrange([label('a', 'Achsaggregat des Aufliegers', [200, 50])], inside, [], [])).toEqual([])
    expect(arrange([label('a', 'Drive axle', [20, 5])], inside, [], [])).toEqual([])
  })

  it('never cover each other in a crowd', () => {
    const many = Array.from({ length: 40 }, (_, i) => label(`l${i}`, 'x'.repeat(4 + (i % 9)), ...Array.from({ length: 12 }, (_, k): [number, number] => [(i * 37 + k * 53) % 260, 14 + ((i * 29 + k * 17) % 180)])))
    const out = arrange(many, inside, [], [])
    expect(out.length).toBeGreaterThan(10)
    const boxes = out.map(l => boxOf(l.lines, l.place))
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => expect(meet(a, b)).toBe(false)))
  })
})
