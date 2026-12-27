import { beforeEach, describe, expect, it, vi } from 'vitest'

// Under Node there is no IndexedDB, so this is the small storage. The way through IndexedDB
// was tried in a browser.
const box = new Map<string, string>()
let full = false, room = Infinity
vi.stubGlobal('localStorage', {
  getItem: (k: string) => box.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full || v.length > room) throw new Error('QuotaExceededError'); box.set(k, v) },
  removeItem: (k: string) => { box.delete(k) },
})
vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)

let lib: typeof import('../src/io/library')
let docs: typeof import('../src/state/doc')
let demo: typeof import('../src/data/demo')
let plans: typeof import('../src/state/plan')
const adopt = vi.fn()
vi.mock('../src/state/plan', async original => ({ ...(await original<object>()), adopt }))
beforeEach(async () => {
  box.clear()
  full = false
  room = Infinity
  adopt.mockClear()
  vi.resetModules()
  ;[lib, docs, demo, plans] = await Promise.all([import('../src/io/library'), import('../src/state/doc'), import('../src/data/demo'), import('../src/state/plan')])
})

const list = () => lib.entries.value!.map(e => `${e.name}${e.draft ? ' (draft)' : ''}: ${e.items} items, ${e.pieces} pieces`)
const make = (name: string, qty = 5) => { const d = docs.emptyDoc([]); return { ...d, name, items: [docs.newGoods([], { name: 'Kutu', size: [600, 400, 300], weight: 12, qty })] } }
const rename = (name: string) => docs.edit(d => ({ ...d, name }))
const file = (o: unknown) => new Blob([typeof o === 'string' ? o : JSON.stringify(o)])

describe('the shelf', () => {
  it('starts empty and keeps what is saved, the newest first', async () => {
    expect(await lib.refresh()).toEqual([])
    docs.doc.value = make('Bir')
    await lib.save()
    await lib.swap(make('İki', 7))
    vi.setSystemTime(Date.now() + 1000)
    await lib.save()
    vi.useRealTimers()
    expect(list()).toEqual(['İki: 1 items, 7 pieces', 'Bir: 1 items, 5 pieces'])
    // Another start of the program finds the same.
    lib.entries.value = null
    await lib.refresh()
    expect(list()).toEqual(['İki: 1 items, 7 pieces', 'Bir: 1 items, 5 pieces'])
  })
  it('knows whether the document on the table has changes', async () => {
    docs.doc.value = docs.emptyDoc([])
    expect(await lib.standing()).toEqual({ entry: null, changed: false })
    docs.doc.value = make('Bir')
    expect(await lib.standing()).toEqual({ entry: null, changed: true })
    const e = await lib.save()
    expect(await lib.standing()).toEqual({ entry: e, changed: false })
    rename('Bir buçuk')
    expect((await lib.standing()).changed).toBe(true)
    docs.undo()
    expect((await lib.standing()).changed).toBe(false)
    expect(e.id).toBe(docs.doc.value.id)
  })
  it('saves again under the same identity', async () => {
    docs.doc.value = make('Bir')
    await lib.save()
    rename('İki')
    await lib.save()
    expect(list()).toEqual(['İki: 1 items, 5 pieces'])
  })
  it('makes one shipment of two quick clicks', async () => {
    docs.doc.value = make('Bir')
    await Promise.all([lib.save(), lib.save()])
    expect(list()).toEqual(['Bir: 1 items, 5 pieces'])
  })
  it('says so when the browser has no room', async () => {
    docs.doc.value = make('Bir')
    await lib.refresh()
    full = true
    await expect(lib.save()).rejects.toThrow()
    expect(lib.entries.value).toEqual([])
  })
  it('does not call the shelf empty when it cannot be reached', async () => {
    box.set('loadplan.shelf', '1')
    await expect(lib.refresh()).rejects.toThrow()
    expect(lib.entries.value).toBe(null)
  })
})

describe('opening something else', () => {
  it('keeps unsaved work as a draft and never writes over a saved version', async () => {
    docs.doc.value = make('Bir')
    const saved = await lib.save()
    rename('Bir, değişmiş')
    const { draft, lost } = await lib.swap(make('İki'))
    expect([draft, lost]).toMatchObject([{ name: 'Bir, değişmiş', draft: true }, false])
    expect(draft!.id).not.toBe(saved.id)
    expect(docs.doc.value.name).toBe('İki')
    expect(new Set(list())).toEqual(new Set(['Bir, değişmiş (draft): 1 items, 5 pieces', 'Bir: 1 items, 5 pieces']))
    await lib.openEntry(saved.id)
    expect(docs.doc.value.name).toBe('Bir')
  })
  it('also has the way back through undo', async () => {
    docs.doc.value = make('Bir')
    await lib.swap(make('İki'))
    docs.undo()
    expect(docs.doc.value.name).toBe('Bir')
  })
  it('keeps one draft of a shipment, not one for every time it is left', async () => {
    docs.doc.value = make('Bir')
    const { draft } = await lib.swap(make('İki'))
    await lib.openEntry(draft!.id)
    rename('Bir, sonra')
    await lib.swap(docs.emptyDoc([]))
    expect(list().filter(s => s.startsWith('Bir'))).toEqual(['Bir, sonra (draft): 1 items, 5 pieces'])
  })
  it('leaves no draft of a sample, an empty shipment or one that is saved', async () => {
    const nothing = { draft: null, lost: false }
    docs.doc.value = demo.demo()
    expect(await lib.swap(docs.emptyDoc([]))).toEqual(nothing)
    expect(await lib.swap(demo.open(demo.SAMPLES[1], 'de'))).toEqual(nothing)
    expect(await lib.swap(make('Bir'))).toEqual(nothing)
    await lib.save()
    expect(await lib.swap(make('İki'))).toEqual(nothing)
    expect(list()).toEqual(['Bir: 1 items, 5 pieces'])
  })
  it('puts a changed sample aside', async () => {
    docs.doc.value = demo.demo()
    docs.edit(d => ({ ...d, items: d.items.slice(1) }))
    expect((await lib.swap(docs.emptyDoc([]))).draft).toMatchObject({ draft: true, items: 5 })
  })
  it('says when the browser refuses the draft', async () => {
    docs.doc.value = make('Bir')
    full = true
    expect(await lib.swap(make('İki'))).toEqual({ draft: null, lost: true })
    expect(docs.doc.value.name).toBe('İki')
    docs.undo()
    expect(docs.doc.value.name).toBe('Bir')
  })
  it('starts an empty shipment with the same vehicles and rules', () => {
    const sample = demo.demo(), mine = { ...sample, items: sample.items.slice(1), legal: 'TR' as const, papers: { ...sample.papers, plate: '34 ABC 12' } }
    expect(lib.fresh(sample).fleet.map(f => [f.vehicle.id, f.cost])).toEqual([[sample.fleet[0].vehicle.id, 0]])
    expect(lib.fresh(mine)).toMatchObject({ name: '', items: [], stops: [], legal: 'TR', fleet: mine.fleet, papers: { plate: '' } })
  })
  it('says when a saved shipment is gone', async () => {
    docs.doc.value = make('Bir')
    expect(await lib.openEntry('nowhere')).toBe(null)
    expect(docs.doc.value.name).toBe('Bir')
  })
  it('recognises a sample in any language, by its goods or as a whole', () => {
    const d = demo.open(demo.SAMPLES[2], 'de')
    expect(lib.sampleOf(d)?.id).toBe('fruit')
    expect([lib.sampleOf({ ...d, name: 'Echt' }), lib.sampleOf({ ...d, name: 'Echt' }, true)?.id, lib.sampleOf(docs.emptyDoc([]))]).toEqual([null, 'fruit', null])
  })
})

describe('the plan of a shipment', () => {
  /** What the engine does: searches, and has a plan with `n` pieces in one block. */
  const search = () => { plans.pulse.value = { ...plans.pulse.value, running: true } }
  const found = (n: number) => {
    const plan = { vehicles: [{ fleet: 0, groups: [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [1, 1, n] }], stats: {} }], left: [] } as any
    plans.planned.value = { load: docs.load.value, plan }
    plans.pulse.value = { ...plans.pulse.value, running: false }
    return plan
  }
  const settle = () => new Promise(r => setTimeout(r, 5))
  const onShelf = (id: string) => JSON.parse(box.get(`loadplan.file.${id}`)!).plan ?? null

  it('is kept with it and comes back with it', async () => {
    docs.doc.value = make('Bir')
    const plan = found(5), e = await lib.save()
    expect(onShelf(e.id)).toEqual(plan)
    await lib.swap(make('İki'))
    expect(adopt).not.toHaveBeenCalled()
    const copy = await lib.duplicate(e.id, n => `${n} (kopya)`)
    await lib.openEntry(e.id)
    await lib.openEntry(copy!.id)
    expect(adopt.mock.calls).toEqual([[plan], [plan]])
    expect(docs.doc.value).not.toHaveProperty('plan')
    const back = await lib.remove(e.id)
    await back()
    expect(onShelf(e.id)).toEqual(plan)
  })
  it('follows when the shipment was saved before the search was over, or got a better one later', async () => {
    docs.doc.value = make('Bir')
    search()
    const e = await lib.save()
    expect(onShelf(e.id)).toBe(null)
    found(4)
    await settle()
    expect(onShelf(e.id).vehicles[0].groups[0].n[2]).toBe(4)
    search()
    const plan = found(5)
    // Left at once: nothing waits for the shelf.
    await lib.swap(make('İki'))
    expect(onShelf(e.id)).toEqual(plan)
    expect(list()).toEqual(['Bir: 1 items, 5 pieces'])
  })
  it('of a changed shipment goes to its draft, not to the saved version', async () => {
    docs.doc.value = make('Bir')
    const plan = found(5), e = await lib.save()
    docs.edit(d => ({ ...d, items: d.items.map(i => ({ ...i, qty: 9 })) }))
    const other = found(9)
    await settle()
    expect(onShelf(e.id)).toEqual(plan)
    const { draft } = await lib.swap(make('İki'))
    expect([onShelf(e.id), onShelf(draft!.id)]).toEqual([plan, other])
  })
  it('for other goods is not taken for theirs', async () => {
    docs.doc.value = make('Bir')
    found(5)
    docs.edit(d => ({ ...d, items: d.items.map(i => ({ ...i, qty: 9 })) }))
    expect(onShelf((await lib.save()).id)).toBe(null)
  })
  it('stays out where there is no room for it', async () => {
    docs.doc.value = make('Bir')
    room = JSON.stringify(docs.doc.value).length + 120
    found(5)
    const e = await lib.save()
    expect(onShelf(e.id)).toBe(null)
    expect(list()).toEqual(['Bir: 1 items, 5 pieces'])
  })
})

describe('copies and deleting', () => {
  it('duplicates a saved shipment', async () => {
    docs.doc.value = make('Bir')
    const e = await lib.save(), copy = await lib.duplicate(e.id, n => `${n} (kopya)`)
    expect(copy!.id).not.toBe(e.id)
    expect(list()).toHaveLength(2)
    await lib.openEntry(copy!.id)
    expect([docs.doc.value.name, docs.doc.value.id]).toEqual(['Bir (kopya)', copy!.id])
  })
  it('takes a deleted shipment back', async () => {
    docs.doc.value = make('Bir')
    const e = await lib.save(), back = await lib.remove(e.id)
    expect(list()).toEqual([])
    expect(await lib.refresh()).toEqual([])
    await back()
    expect(await lib.refresh()).toEqual([e])
    await lib.swap(docs.emptyDoc([]))
    await lib.openEntry(e.id)
    expect(docs.doc.value.items[0].name).toBe('Kutu')
  })
})

describe('files', () => {
  it('come back as they were, without the identity', async () => {
    const d = { ...demo.demo(), id: 'abc' }
    expect(await lib.fromFile(file(lib.toFile(d)))).toEqual({ ...d, id: undefined })
    expect(JSON.parse(lib.toFile(d, '1abcz'))).toMatchObject({ plan: '1abcz', doc: { name: d.name, fleet: [{ cost: d.fleet[0].cost }] } })
  })
  it('that are something else are refused', async () => {
    for (const x of ['', 'merhaba', '[]', '{}', '{"doc":5}', '{"loadplan":1,"doc":{"items":"x"}}', 'null']) expect(await lib.fromFile(file(x))).toBe(null)
    expect(await lib.fromFile(file('{"items":[],"pad":"' + 'x'.repeat(5e6) + '"}'))).toBe(null)
  })
  it('that were tampered with do no harm', async () => {
    const d = await lib.fromFile(file({ doc: { items: [{ name: { a: 1 }, qty: -5, size: ['x', 1e99], weight: null, stop: 99 }], stops: [{ name: 7 }], fleet: 'no', id: 'steal' } }))
    expect(d!.items[0]).toMatchObject({ name: '', qty: 0, size: [0, 100000, 0], weight: 0, stop: 0 })
    expect(d!.id).toBeUndefined()
  })
})
