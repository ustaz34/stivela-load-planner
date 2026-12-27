// Rows copied without their heading: how often the numbers alone tell what every column is. The lists
// are made up from the sizes, weights and quantities that ordinary goods have, with a fixed seed,
// in every order people write them in.
import { describe, expect, it } from 'vitest'
import { gather } from '../src/io/detect'
import { lists, read } from '../src/io/lists'
import { openText } from '../src/io/xlsx'

let seed = 0
const chance = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
const of = <T,>(a: T[]) => a[Math.floor(chance() * a.length)], whole = (a: number, b: number) => a + Math.floor(chance() * (b - a + 1))
const spread = (by: number) => Math.exp(by * Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance()))
const litres = (d: number[]) => (d[0] * d[1] * d[2]) / 1000, down = (d: number[]) => d.sort((a, b) => b - a)

/** Sides in a unit of f mm, the weight of one piece in kg, and how many. */
interface Goods { d: number[]; kg: number; q: number; f: number }
const carton = (): Goods => {
  const d = [...down([of([30, 35, 38, 40, 42, 45, 48, 50, 52, 55, 58, 60, 60, 60, 65, 70, 75, 80]), of([20, 25, 28, 30, 32, 35, 38, 40, 40, 40, 45, 50])]), of([15, 18, 20, 22, 25, 28, 30, 32, 35, 36, 40, 40, 45, 50, 60])]
  const kg = Math.max(1, Math.min(35, litres(d) * 0.18 * spread(0.45))), to = of([1, 10])
  return { d, kg: Math.round(kg * to) / to, q: chance() < 0.5 ? of([10, 20, 24, 25, 30, 40, 48, 50, 60, 72, 80, 96, 100, 120, 150, 200, 240, 300, 400, 500]) : whole(2, 400), f: 10 }
}
const pallet = (): Goods => ({ d: [...of([[80, 120], [120, 80], [100, 120], [120, 100]]), chance() < 0.7 ? whole(16, 42) * 5 : whole(80, 215)], kg: chance() < 0.6 ? whole(15, 110) * 10 : whole(150, 1150), q: whole(1, 33), f: 10 })
const machine = (): Goods => { const d = down([whole(10, 45), whole(8, 23), whole(6, 25)]).map(x => x * 10); return { d, kg: Math.max(40, Math.round(litres(d) * 0.025 * spread(0.6)) * 10), q: of([1, 1, 1, 2, 3, 4, 6]), f: 10 } }
const furniture = (): Goods => { const d = down([whole(9, 44), whole(8, 22), whole(1, 20)]).map(x => x * 5); return { d, kg: Math.max(3, Math.round(litres(d) * 0.16 * spread(0.5))), q: of([4, 5, 8, 10, 12, 15, 20, 24, 30, 40, 50, 60]), f: 10 } }
const written = (g: Goods, f: number): Goods => ({ ...g, d: g.d.map(x => (x * g.f) / f), f })
const KINDS: Record<string, () => Goods> = {
  cartons: carton, pallets: pallet, machines: machine, furniture, 'pallets and cartons': () => (chance() < 0.5 ? pallet() : carton()),
  'cartons in mm': () => written(carton(), 1), 'pallets in mm': () => written(pallet(), 1), 'pallets and machines in metres': () => written(chance() < 0.5 ? pallet() : machine(), 1000),
  'panels in mm': () => { const d = [whole(60, 280) * 10, whole(20, 120) * 10, of([16, 18, 20, 22, 25, 30, 40, 50, 60, 80])]; return { d, kg: Math.max(1, Math.round((litres(d) / 1000) * 5 * spread(0.3)) / 10), q: whole(4, 120), f: 1 } },
}
/** What stands in a row, in its order: name, number of the row, quantity, three sides or one size, weight. */
const ORDERS = ['name q sides kg', 'name sides q kg', 'name sides kg q', 'q sides kg', 'sides q kg', 'sides kg q', 'no name q sides kg', 'no name sides q kg', 'q name sides kg', 'name sides kg', 'name sides q', 'name q sides', 'sides q', 'name size q kg', 'name size kg q', 'name q size kg', 'name size q', 'name size kg']
const NAMES = ['Tekstil', 'Havlu', 'Bornoz', 'Vida', 'Fayans', 'Seramik', 'Boya', 'Makarna', 'Zeytin', 'Kablo', 'Pompa', 'Motor', 'Masa', 'Dolap', 'Cam', 'Perde', 'Halı', 'Oyuncak', 'Kitap', 'Filtre', 'Musluk', 'Koltuk', 'Yatak', 'Profil', 'Kapak']

/** Whether a list of this kind, written in this order, comes back as it was made. */
function right(order: string, kind: string): boolean {
  const goods = Array.from({ length: of([2, 2, 3, 3, 4, 5, 6, 8]) }, KINDS[kind]), parts = order.split(' ')
  const cell = (g: Goods, i: number, p: string) => (p === 'name' ? of(NAMES) : p === 'no' ? i + 1 : p === 'sides' ? g.d.join('\t') : p === 'size' ? g.d.join('x') : p === 'q' ? g.q : g.kg)
  const text = goods.map((g, i) => parts.map(p => String(cell(g, i, p)).replace(/\./g, ',')).join('\t')).join('\n')
  const want = goods.map(g => [parts.includes('q') ? g.q : 1, ...g.d.map(x => Math.round(x * g.f)), parts.includes('kg') ? g.kg : 0].join())
  const [l] = lists(openText(text)[0]), { rows } = gather(l.grid, read(l))
  return rows.flatMap(({ good: g }) => (g ? [[g.qty, ...g.size, Number(g.weight.toFixed(2))].join()] : [])).join(';') === want.join(';')
}

describe('lists without a heading', () => {
  // The rest can hardly be told by anybody: "4 | 3300 kg" may weigh four machines or each of them.
  it.each(ORDERS.map((order, i) => [order, i] as const))('%s', (order, i) => {
    seed = i + 1
    const kinds = Object.keys(KINDS), share = kinds.map(k => Array.from({ length: 8 }, () => right(order, k)).filter(Boolean).length / 8)
    expect(share.reduce((a, b) => a + b) / share.length, kinds.map((k, n) => `${k} ${share[n]}`).join(', ')).toBeGreaterThan(0.9)
  })
})
