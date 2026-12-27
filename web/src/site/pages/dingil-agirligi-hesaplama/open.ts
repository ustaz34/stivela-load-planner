// The loads as goods of that length, as wide as fits through the door and a metre high.
import type { Sent } from '../../calc/open'
import { num } from '../../../format'
import { described, laid, type Load, type Setup } from './axle'

export function sent(setup: Setup, loads: Load[]): Sent {
  const v = described(setup), [L, W, H] = v.inner
  const w = Math.min(W, v.door?.[0] ?? W), h = Math.min(1000, H, v.door?.[1] ?? H)
  const all = loads.map(l => laid(l, L))
  return {
    name: `Dingil hesabı, ${num(all.reduce((n, l) => n + l.weight, 0))} kg`, vehicle: setup.vehicle, custom: v,
    goods: all.map((l, i) => ({ name: `Yük ${i + 1}`, size: [l.length, w, h], weight: l.weight, kind: 'crate' as const })),
    groups: all.map((l, i) => ({ item: i, pos: [l.at, Math.round((W - w) / 2), 0], unit: [l.length, w, h], n: [1, 1, 1] })),
  }
}
