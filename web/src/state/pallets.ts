// Loose goods on pallets. The engine builds the pallets (crates/loadplan-core/src/pallet.rs);
// here its answer becomes rows of the goods list, and such a row becomes loose goods again.
import { count, type Built, type Group, type Item, type Vec3 } from '../model'
import { laneTool, tool } from '../engine/tools'
import { edit, newGoods, newId, type Goods, type GoodsLoad } from './doc'
import { keep, kept } from './storage'

/** An empty pallet: outer size, own weight and the load it is rated for. */
export interface PalletType { name: string; size: Vec3; weight: number; rated: number; /** Heaviest load on the lowest pallet of a stack. */ stacked?: number | null }

export interface Wishes {
  pallet: PalletType
  /** Highest total height, mm. */
  height: number
  /** How far cartons may stick out on every side, mm. */
  overhang: number
  /** Whether finished pallets may stand on each other. */
  stack: boolean
}

interface Build { groups: Group[]; size: Vec3; deck: [number, number]; gross: number; topLoad: number; count: number; stop: number }
export interface Palletized {
  builds: Build[]
  left: { item: number; qty: number; reason: 'tooBig' | 'tooHeavy' | 'noRoom' }[]
  load: { items: Item[] }
  origin: ({ build: number } | { item: number })[]
}

/** A carton that bridges the space between two deck boards carries less than on a floor, and
 *  one that sticks out over the edge still less (the careful ends of the published
 *  ranges, research/kaynaklar.md). */
const BOARDS = 0.75, EDGE = 0.6
export const strengthOn = (overhang: number) => (overhang > 0 ? BOARDS * EDGE : BOARDS)

/** Tries of the engine for every mixed pallet. An ordinary list takes a fraction of a second,
 *  and fewer tries now and then cost a pallet more. */
const TRIES = 2000

export const palletTypes = () => tool<PalletType[]>('palletTypes')

export const buildPallets = (load: GoodsLoad, items: number[], w: Wishes) =>
  laneTool<Palletized>('pallets', 'palletize', load, {
    pallet: w.pallet, height: w.height, overhang: w.overhang, gap: 0, strength: strengthOn(w.overhang), stack: w.stack ? w.pallet.stacked ?? w.pallet.rated : null, items,
  }, TRIES)

/** Kinds of goods on a pallet with the pieces of each, most pieces first. */
export function contents(b: Build, items: readonly Item[]): { item: number; n: number }[] {
  const n = new Map<number, number>()
  for (const g of b.groups) n.set(g.item, (n.get(g.item) ?? 0) + count(g))
  return [...n].map(([item, n]) => ({ item, n })).sort((a, b) => b.n - a.n || items[a.item].name.localeCompare(items[b.item].name))
}

/** What stands on the pallet, apart from the load it was built from. */
export function builtOf(b: Build, items: readonly Goods[], pallet: PalletType): Built {
  const on = contents(b, items)
  return {
    pallet: { name: pallet.name, size: pallet.size, weight: pallet.weight }, deck: b.deck,
    goods: on.map(c => { const { built: _, ...g } = items[c.item]; return { ...g, qty: c.n } }),
    groups: b.groups.map(g => ({ ...g, item: on.findIndex(c => c.item === g.item) })),
  }
}

/** Puts the finished pallets into the goods list where the loose goods stood. */
export function usePallets(p: Palletized, from: GoodsLoad, asked: number[], pallet: PalletType, name: (no: number, goods: { name: string; n: number }[]) => string) {
  const gone = new Set(asked.map(i => from.items[i].id))
  const left = new Map(p.left.map(l => [from.items[l.item].id, l.qty]))
  edit(d => {
    const kept = d.items.flatMap(i => (!gone.has(i.id) ? [i] : left.has(i.id) ? [{ ...i, qty: left.get(i.id)! }] : []))
    const first = d.items.findIndex(i => gone.has(i.id))
    const at = d.items.slice(0, first).filter(i => !gone.has(i.id)).length
    // Numbers go on where earlier pallets stopped.
    const before = d.items.filter(i => i.built).length
    const pallets: Goods[] = []
    p.builds.forEach((b, k) => {
      const built = builtOf(b, from.items, pallet), item = p.load.items[p.origin.findIndex(o => 'build' in o && o.build === k)]
      pallets.push(newGoods([...kept, ...pallets], {
        name: name(before + k + 1, built.goods.map(g => ({ name: g.name, n: g.qty }))), size: b.size, weight: b.gross, qty: b.count, topLoad: b.topLoad,
        turn: item.turn, floorOnly: item.floorOnly, stop: b.stop, kind: 'pallet', built, ...(built.goods.length === 1 ? { color: built.goods[0].color } : {}),
      }))
    })
    return { ...d, items: [...kept.slice(0, at), ...pallets, ...kept.slice(at)], loaded: d.loaded.some(v => v.groups.some(g => gone.has(g.item))) ? [] : d.loaded }
  })
}

/** Turns a row of finished pallets back into the loose goods that stand on them. */
export function unpack(id: string) {
  edit(d => {
    const row = d.items.find(i => i.id === id)
    if (!row?.built) return d
    const items = d.items.slice()
    const loose: Goods[] = []
    for (const g of row.built.goods) {
      const qty = g.qty * row.qty, same = (i: Goods) => i.id !== id && !i.built && i.name === g.name && i.weight === g.weight && i.stop === row.stop && i.size.join() === g.size.join() && i.turn === g.turn && i.topLoad === g.topLoad
      const at = items.findIndex(same)
      if (at >= 0) items[at] = { ...items[at], qty: items[at].qty + qty }
      else loose.push({ ...g, id: items.some(i => i.id === g.id) ? newId() : g.id, qty, stop: row.stop })
    }
    return { ...d, items: items.flatMap(i => (i.id === id ? loose : [i])), loaded: d.loaded.some(v => v.groups.some(g => g.item === id)) ? [] : d.loaded }
  })
}

// ------------------------------------------------------------------ what was chosen last

export const lastWishes = () => kept<Partial<Wishes>>('pallets')
export const keepWishes = (w: Wishes) => keep('pallets', w)
