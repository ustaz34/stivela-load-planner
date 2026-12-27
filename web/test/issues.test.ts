// @ts-expect-error: the types here are those of a browser, not of Node.
import { existsSync, readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { say } = await import('../src/ui/issues')
const { lang } = await import('../src/i18n')
const { LIBRARY } = await import('../src/data/vehicles')
const file = (name: string) => new URL('../src/engine/pkg/' + name, import.meta.url)

// The engine says how far off the middle the load is, never to which side.
it('names the side to which the load leans, as the engine finds it', async ctx => {
  if (!existsSync(file('loadplan.js'))) return ctx.skip()
  const wasm = await import(/* @vite-ignore */ file('loadplan.js').href)
  wasm.initSync({ module: readFileSync(file('loadplan_bg.wasm')) })
  const { vehicle } = LIBRARY.find(e => e.vehicle.kind === 'semi')!, W = vehicle.inner[1], unit = [1200, 800, 1000]
  const load = { name: '', stops: [{ name: '' }], rules: { gap: 0, keepOrder: false, useAxles: false }, fleet: [{ vehicle: { ...vehicle, name: '' }, count: null, cost: 0 }], items: [{ id: 'a', name: '', size: unit, weight: 500, qty: 3, turn: 'fixed', topLoad: null, floorOnly: false, stop: 0, kind: 'crate', color: 0 }] }
  const at = (y: number) => JSON.parse(wasm.arrange(JSON.stringify(load), JSON.stringify({ fleet: 0, groups: [{ item: 0, pos: [0, y, 0], unit, n: [3, 1, 1] }], stats: { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] } }))).stats
  const words = (y: number) => { const s = at(y), i = s.issues.find((i: any) => i.code === 'sideBalance'); return i ? say(i, vehicle, s) : '' }
  const off = ((W - 800) / 20).toLocaleString('tr-TR')
  expect(words(0)).toBe(`Ağırlık merkezi ortadan ${off} cm solda`)
  expect(words(W - 800)).toBe(`Ağırlık merkezi ortadan ${off} cm sağda`)
  expect(words((W - 800) / 2)).toBe('')
  try {
    lang.value = 'en'; expect([words(0), words(W - 800)].map(s => /left|right/.exec(s)?.[0])).toEqual(['left', 'right'])
    lang.value = 'de'; expect([words(0), words(W - 800)].map(s => /links|rechts/.exec(s)?.[0])).toEqual(['links', 'rechts'])
  } finally { lang.value = 'tr' }
})

it('words a pallet on cartons and a stack above the door, as the engine finds them', async ctx => {
  if (!existsSync(file('loadplan.js'))) return ctx.skip()
  const wasm = await import(/* @vite-ignore */ file('loadplan.js').href)
  wasm.initSync({ module: readFileSync(file('loadplan_bg.wasm')) })
  const { vehicle } = LIBRARY.find(e => e.vehicle.id === 'cnt-40dc')!
  const goods = (id: string, kind: string, size: number[]) => ({ id, name: id, size, weight: 100, qty: 4, turn: 'upright', topLoad: null, floorOnly: false, stop: 0, kind, color: 0 })
  const load = { name: '', stops: [{ name: '' }], rules: { gap: 0, keepOrder: false, useAxles: false }, fleet: [{ vehicle: { ...vehicle, name: '' }, count: null, cost: 0 }], items: [goods('p', 'pallet', [1200, 800, 1190]), goods('k', 'carton', [1200, 800, 400])] }
  const found = (groups: unknown[]) => {
    const stats = JSON.parse(wasm.arrange(JSON.stringify(load), JSON.stringify({ fleet: 0, groups, stats: { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] } }))).stats
    return stats.issues.filter((i: any) => i.code === 'palletBase' || i.code === 'stackDoor').map((i: any) => { expect(i.severity).toBe('warning'); return say(i, vehicle, stats) })
  }
  const at = (item: number, z: number, high: number) => ({ item, pos: [0, 0, z], unit: load.items[item].size, n: [1, 1, high] })
  const onCartons = [at(1, 0, 1), at(0, 400, 1)], tooHigh = [at(0, 0, 2)]
  expect(found(onCartons)).toEqual(['Palet, koli ya da başka yükün üstünde duruyor'])
  expect(found(tooHigh)).toEqual(['Üst üste paletler kapıdan yüksek: 238 cm, kapı 227,5 cm'])
  expect(found([at(0, 0, 1), at(1, 1190, 2)])).toEqual([])
  try {
    lang.value = 'en'; expect(found(tooHigh)).toEqual(['Stacked pallets are higher than the door: 238 cm, door 227.5 cm'])
    lang.value = 'de'; expect(found(onCartons)).toEqual(['Eine Palette steht auf Kartons oder anderer Ware'])
  } finally { lang.value = 'tr' }
})
