// How every finished pallet is built: picture, contents and the plan of its layers. The
// warehouse builds the pallets from this sheet before the vehicle arrives.
import { ink } from '../data/palette'
import { layers, pile, pileSize, ranges, type Layer } from '../draw/pile'
import { kg, num, size as sizeText } from '../format'
import { strings } from '../i18n'
import type { Built, Vec3 } from '../model'
import type { Goods, GoodsLoad } from '../state/doc'
import { lookOf, mix, swatch } from './drawing'
import { BODY, GREY, INK, LABEL, RULE, STRONG, TINT, WHITE, type Press, type Type } from './press'
import { polygon, strokes } from './sheet'

export const palletWords = strings({
  tr: {
    title: 'Paletlerin dizilişi', sum: (kinds: number, n: string) => (kinds > 1 ? `${kinds} çeşit, ${n} palet` : `${n} palet`), times: (n: string) => `${n} adet`, on: (p: string) => `Boş palet: ${p}`, top: (w: string) => `Üstüne en çok ${w} konur.`, noTop: 'Üstüne palet konmaz.',
    layer: (no: string, n: string) => `${no}. kat, ${n} parça`, more: (n: string) => `Alttan üste ${n} kat`, only: 'Tek kat', stop: (n: string) => `Teslimat: ${n}`,
  },
  en: {
    title: 'How the pallets are built', sum: (kinds, n) => (kinds > 1 ? `${kinds} kinds, ${n} pallets` : n === '1' ? '1 pallet' : `${n} pallets`), times: n => `${n} of these`, on: p => `Empty pallet: ${p}`, top: w => `At most ${w} on top.`, noTop: 'No pallet on top.',
    layer: (no, n) => `Layer ${no}, ${n} pcs`, more: n => `${n} layers, from the bottom up`, only: 'One layer', stop: n => `Stop: ${n}`,
  },
  de: {
    title: 'Aufbau der Paletten', sum: (kinds, n) => (kinds > 1 ? `${kinds} Arten, ${n} Paletten` : n === '1' ? '1 Palette' : `${n} Paletten`), times: n => `${n} Stück`, on: p => `Leere Palette: ${p}`, top: w => `Auflast höchstens ${w}.`, noTop: 'Nicht stapelbar.',
    layer: (no, n) => `Lage ${no}, ${n} Stück`, more: n => `${n} Lagen, von unten nach oben`, only: 'Eine Lage', stop: n => `Stopp: ${n}`,
  },
})

type BuiltGoods = Goods & { built: Built }
export const builtIn = (load: GoodsLoad) => load.items.filter((i): i is BuiltGoods => !!i.built)

const PICTURE = 118, PLAN = 236, SMALL: Type = { ...BODY, size: 7.8 }

/** One entry per kind of pallet; `heading` writes the title where the part begins, `again`
 *  where it goes on. */
export function palletPlans(p: Press, load: GoodsLoad, heading: (title: string, aside: string, need: number) => void, again: (title: string) => void, nameless: string) {
  const w = palletWords(), rows = builtIn(load)
  if (!rows.length) return
  const room = rows.reduce<Vec3>((m, g) => m.map((v, k) => Math.max(v, g.size[k])) as Vec3, [1, 1, 1])
  heading(w.title, w.sum(rows.length, num(rows.reduce((s, g) => s + g.qty, 0))), 130)
  const several = load.stops.length > 1
  for (const g of rows) {
    const plan = layers(g.built.groups), tiers = plan.reduce((s, l) => s + l.no.length, 0)
    const goods = g.built.goods, textW = p.width - PICTURE - PLAN - 14
    const facts = [w.on(`${g.built.pallet.name}, ${num(g.built.pallet.weight, 1)} kg`), g.topLoad ? w.top(kg(g.topLoad)) : w.noTop, ...(several ? [w.stop(load.stops[g.stop]?.name ?? '')] : [])]
    const h = Math.max(104, 38 + goods.length * 11 + facts.length * 9.6 + 6)
    if (p.room(h)) again(w.title)
    const x = p.left, y = p.y
    p.rect(x, y, p.width, h, { line: RULE, width: 0.5 })
    picture(p, g, room, x + 5, y + 5, PICTURE - 10, h - 10)
    const tx = x + PICTURE + 4
    const n = p.text(tx + textW - 6, y + 14, w.times(num(g.qty)), { face: 'narrow-bold', size: 11.5 }, { align: 'right' })
    p.text(tx, y + 14, g.name.split(':')[0].trim() || nameless, { face: 'sans-bold', size: 10.5, color: INK }, { max: textW - n - 14 })
    p.text(tx, y + 24.5, `${sizeText(g.size)}, ${kg(g.weight, 1)}`, SMALL, { max: textW - 8 })
    let line = y + 38
    goods.forEach((c, k) => {
      swatch(p, tx, line - 7, 13, 8, lookOf(k, c.color), 0.4)
      p.text(tx + 17, line, `${num(c.qty)} × ${c.name.trim() || nameless}`, STRONG, { max: textW - 25 })
      line += 11
    })
    line += 1
    for (const f of facts) { p.text(tx, line, f, { ...SMALL, color: GREY }, { max: textW - 8 }); line += 9.6 }
    p.line(p.right - PLAN - 6, y, p.right - PLAN - 6, y + h, RULE, 0.5)
    p.text(p.right - PLAN, y + 9.5, tiers > 1 ? w.more(num(tiers)) : w.only, LABEL, { max: PLAN - 6 })
    plans(p, g, plan, p.right - PLAN, y + 13, PLAN - 5, h - 16)
    p.y += h + 5
  }
}

/** Seen from above, one drawing for every layer that looks different. */
function plans(p: Press, g: BuiltGoods, plan: Layer[], x: number, y: number, w: number, h: number) {
  const [L, W] = g.size, shown = plan.slice(0, 12), caption = 9
  let best = { k: 0, columns: 1 }
  for (let columns = 1; columns <= shown.length; columns++) {
    const lines = Math.ceil(shown.length / columns), k = Math.min((w / columns - 6) / L, (h / lines - caption) / W)
    if (k > best.k) best = { k, columns }
  }
  const { k, columns } = best, lines = Math.ceil(shown.length / columns), cw = w / columns, ch = h / lines, words = palletWords()
  shown.forEach((l, i) => {
    const at = x + (i % columns) * cw, top = y + Math.floor(i / columns) * ch
    const { deck, pallet } = g.built
    p.text(at, top + 6.6, words.layer(ranges(l.no), num(l.pieces.length)), { ...SMALL, size: 7.4 }, { max: cw - 4 })
    p.rect(at + deck[0] * k, top + caption + deck[1] * k, pallet.size[0] * k, pallet.size[1] * k, { fill: TINT, line: GREY, width: 0.4 })
    for (const q of l.pieces) swatch(p, at + q.x * k, top + caption + q.y * k, q.w * k, q.h * k, lookOf(q.item, g.built.goods[q.item].color), 0.5)
  })
}

const TONE = { top: 0.45, left: 0.2, right: -0.18 } as const

/** The pallet in perspective, in one scale with the others. */
function picture(p: Press, g: BuiltGoods, room: Vec3, x: number, y: number, w: number, h: number) {
  const [W, H] = pileSize(room), [ow, oh] = pileSize(g.size), k = Math.min(w / W, h / H)
  const x0 = x + (w - ow * k) / 2, y0 = y + h - oh * k
  const on = (v: number[]) => v.map((n, i) => n * k + (i % 2 ? y0 : x0))
  for (const a of pile(g.size, g.built)) {
    const c = a.group < 0 ? '#b98d5c' : ink(g.built.goods[g.built.groups[a.group].item].color), t = TONE[a.side]
    const dark = mix(c, INK, 0.62)
    p.path(polygon(...on(a.at)), { fill: mix(c, t < 0 ? INK : WHITE, Math.abs(t)), line: dark, width: a.group < 0 ? 0.25 : 0.5 })
    if (a.joints.length) p.path(strokes(on(a.joints)), { line: dark, width: 0.25 })
  }
}
