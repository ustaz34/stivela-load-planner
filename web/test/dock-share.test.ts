import { afterEach, describe, expect, it } from 'vitest'
import mixedFile from '../dev/dock.json'
import twoFile from '../dev/fixture.json'
import { TONGUES } from '../src/data/dock-words'
import { asBuilt, underLaw } from '../src/data/legal'
import { lang, LANGS, type Lang } from '../src/i18n'
import { MARK, onlyVehicle, unpack, type Parcel } from '../src/io/link'
import { count, type Plan } from '../src/model'
import { doc, load as goods, revive, type GoodsLoad } from '../src/state/doc'
import { planned, pulse } from '../src/state/plan'
import { aim, seen, toViewer } from '../src/ui/dock/aim'
import { base, codeOf, fromFile, hasLoad, here, isLocal, linkOf, onScreen, toFile } from '../src/ui/dock/here'
import { begin, move, note } from '../src/ui/dock/job'
import { message } from '../src/ui/dock/message'
import { remarks, reportText, tally } from '../src/ui/dock/report'
import { talk } from '../src/ui/dock/say'

function parcelOf(file: { doc: unknown; plan: unknown }): Parcel {
  const d = revive(file.doc)!
  const load: GoodsLoad = { name: d.name, items: d.items, stops: d.stops, fleet: d.fleet, rules: d.rules }
  const plan = file.plan as Plan
  return { load, plan, nos: plan.vehicles.map((_, i) => i + 1), papers: d.papers, legal: d.legal, securing: {}, lang: 'tr' }
}
const mixed = parcelOf(mixedFile), two = parcelOf(twoFile)
const at = (href: string) => new URL(href) as unknown as Location
const blob = (s: string) => new Blob([s])

describe('the address of a plan', () => {
  it('is the address of the page, without its question mark', () => {
    expect(base(at('https://ornek.example/loadplan/?a=1#x'))).toBe('https://ornek.example/loadplan/')
    expect(base(at('http://192.168.1.20:8080/'))).toBe('http://192.168.1.20:8080/')
  })
  it('does not exist inside another page or on a disk', () => {
    expect(base(at('https://ornek.example/loadplan/'), true)).toBeNull()
    expect(base({ origin: 'null', protocol: 'https:', pathname: '/' })).toBeNull()
    expect(base(at('file:///C:/loadplan/index.html'))).toBeNull()
  })
  it('is known to work on this computer only', () => {
    for (const a of ['http://localhost:5199/', 'http://loadplan.localhost/', 'http://127.0.0.1/', 'http://[::1]:80/']) expect(isLocal(a), a).toBe(true)
    for (const a of ['https://ornek.example/', 'http://192.168.1.20/', 'https://localhost.ornek.example/', 'https://127.example/']) expect(isLocal(a), a).toBe(false)
  })
})

describe('a code for one vehicle', () => {
  it.each([0, 1])('opens the plan of that vehicle: %i', i => {
    const { link, code } = codeOf('https://ornek.example/', two, i)
    expect(code!.version).toBeLessThanOrEqual(25)
    const p = unpack(link!.split(MARK)[1])
    expect(p.nos).toEqual([i + 1])
    expect(p.plan.vehicles).toHaveLength(1)
    expect(p.plan.vehicles[0].groups.map(count)).toEqual(two.plan.vehicles[i].groups.map(count))
  })
  it('is left out when it would be too fine to read', () => {
    // Names that repeat nothing, so that packing cannot help.
    let s = 7
    const noise = () => Array.from({ length: 60 }, () => String.fromCharCode(97 + ((s = (s * 48271) % 2147483647) % 26))).join('')
    const p = { ...mixed, load: { ...mixed.load, items: mixed.load.items.map(i => ({ ...i, name: noise() + noise() })) } }
    const { link, code } = codeOf('https://ornek.example/', p, 0)
    expect(code).toBeNull()
    expect(unpack(link!.split(MARK)[1]).load.items[0].name).toBe(onlyVehicle(p, 0).load.items[0].name)
  })
})

describe('a very large plan', () => {
  const times = (n: number): Parcel => ({ ...mixed, nos: Array.from({ length: n }, (_, i) => i + 1), plan: { vehicles: Array.from({ length: n }, () => mixed.plan.vehicles[0]), left: [] } })
  it('of 120 vehicles still travels in one link', () => {
    const q = unpack(linkOf('https://ornek.example/', times(120))!.split(MARK)[1])
    expect(q.nos).toHaveLength(120)
    expect(q.plan.vehicles[119].groups).toEqual(mixed.plan.vehicles[0].groups)
  })
  it('beyond the bounds of the reader gets links for its vehicles only', async () => {
    const p = times(450)
    expect(linkOf('https://ornek.example/', p)).toBeNull()
    expect(codeOf('https://ornek.example/', p, 449).code).not.toBeNull()
    expect(await fromFile(blob(toFile(p)))).toBeNull()
    expect(revive(JSON.parse(toFile(p)).doc)!.items).toHaveLength(mixed.load.items.length)
  })
})

describe('a plan in a file', () => {
  it('comes back whole, and the goods list opens in the program', async () => {
    const text = toFile(two), p = (await fromFile(blob(text)))!
    expect(p.plan.vehicles.map(v => v.groups)).toEqual(two.plan.vehicles.map(v => v.groups))
    const d = revive(JSON.parse(text).doc)!
    expect(d.items.map(i => [i.name, i.size, i.qty])).toEqual(two.load.items.map(i => [i.name, i.size, i.qty]))
  })
  it('keeps the cost of the trip to itself', () => {
    const dear = { ...two, load: { ...two.load, fleet: two.load.fleet.map(f => ({ ...f, cost: 98765 })) } }
    expect(toFile(dear)).not.toContain('98765')
  })
  it('is refused when it holds something else', async () => {
    const plan = JSON.parse(toFile(two)).plan as string
    for (const s of ['', 'no', '[]', 'null', '7', '{"plan":5}', '{"plan":""}', '{"doc":{}}', JSON.stringify({ plan: plan.slice(0, -9) }), JSON.stringify({ plan: 'x'.repeat(4e6) })]) expect(await fromFile(blob(s)), s.slice(0, 40)).toBeNull()
    expect(await fromFile(blob(JSON.stringify({ plan }) + ' '.repeat(5e6)))).toBeNull()
  })
  it('is refused when nothing in it can be loaded', async () => {
    const empty: Parcel = { ...two, plan: { vehicles: [], left: two.load.items.map((_, item) => ({ item, qty: 1, reason: 'noRoom' as const })) } }
    expect(hasLoad(empty)).toBe(false)
    expect(await fromFile(blob(toFile(empty)))).toBeNull()
  })
})

describe('the plan on screen', () => {
  afterEach(() => { doc.value = revive(twoFile.doc)!; planned.value = null; pulse.value = { ...pulse.value, running: false } })
  it('counts only when it was made for the goods as they are now', () => {
    doc.value = revive(mixedFile.doc)!
    expect(onScreen()).toEqual({ plan: null, busy: false })
    const mine = { load: goods.value, plan: mixed.plan }
    planned.value = mine
    expect(onScreen()).toEqual({ plan: mine, busy: false })
    pulse.value = { ...pulse.value, running: true }
    expect(onScreen()).toEqual({ plan: mine, busy: true })
    pulse.value = { ...pulse.value, running: false }
    // Another shipment is opened; the planner has not answered yet.
    doc.value = revive(twoFile.doc)!
    expect(onScreen()).toEqual({ plan: null, busy: true })
  })
  it('travels with the vehicle as it was entered, not with the limits of the law', () => {
    const d = revive(mixedFile.doc)!
    doc.value = d
    const raw = { ...d.fleet[0].vehicle, payload: 99_000 }, legal = underLaw(raw, 'TR')
    const p = here({ load: { ...mixed.load, fleet: [{ ...mixed.load.fleet[0], vehicle: legal }] }, plan: mixed.plan })
    expect(p.load.fleet[0].vehicle).toEqual(asBuilt(legal))
    expect(p.load.fleet[0].vehicle.payload).toBe(99_000)
    expect(p.papers).toEqual(d.papers)
    expect(p.nos).toEqual([1])
  })
})

describe('the text for a messenger', () => {
  const before = lang.value
  afterEach(() => { lang.value = before })
  it.each(Object.keys(LANGS) as Lang[])('names every vehicle, its goods and the link in %s', l => {
    lang.value = l
    const link = linkOf('https://ornek.example/', two)!, text = message(two, link)
    expect(text).not.toMatch(/undefined|NaN|#(?!y=)/)
    expect(text.endsWith(link)).toBe(true)
    expect(text.split('\n').filter(r => r.startsWith('- '))).toHaveLength(two.plan.vehicles.reduce((n, v) => n + new Set(v.groups.map(g => g.item)).size, 0))
    expect(message(mixed)).toContain(mixed.papers.plate)
    expect(message(mixed)).not.toContain('https:')
  })
  it('stays short with hundreds of goods and vehicles', () => {
    const item = two.load.items[0], group = { ...two.plan.vehicles[0].groups[0], item: 0 }
    const items = Array.from({ length: 400 }, (_, i) => ({ ...item, name: `Mal ${i}` }))
    const many = { ...two, load: { ...two.load, items }, nos: Array.from({ length: 60 }, (_, i) => i + 1), plan: { left: items.map((_, i) => ({ item: i, qty: 2, reason: 'noRoom' as const })), vehicles: Array.from({ length: 60 }, () => ({ ...two.plan.vehicles[0], groups: items.map((_, i) => ({ ...group, item: i })) })) } }
    lang.value = 'tr'
    const text = message(many)
    expect(text).toContain('ve 375 kalem daha')
    expect(text).toContain('ve 50 araç daha')
    expect(text.length).toBeLessThan(20_000)
  })
})

describe('the summary for the office', () => {
  const own = onlyVehicle(mixed, 0), blocks = own.plan.vehicles[0].groups
  const started = begin(mixed, 0, { who: 'Mehmet', plate: '34 ABC 123', checks: [true, true, false] }, 1_000_000)
  it('counts what is missing', () => {
    const done = note(move(started, blocks.length, 1_000_000 + 95 * 60000), 0, { n: 3, why: 'damaged', note: 'ıslak\n koliler' })
    const row = tally(done, own).find(r => r.item === own.load.items[blocks[0].item])!
    expect(row.planned - row.done).toBe(3)
    expect(tally(done, own).filter(r => r.done < r.planned)).toHaveLength(1)
    const t = talk('tr')
    expect(remarks(done, own, t)).toEqual([`Blok 1, ${row.item.name}: ${t.put(t.w.short, t.count(row.item.kind, 3))} (${t.w.damaged}). ıslak koliler`])
  })
  it('names goods without a name by their size', () => {
    const bare = { ...own, load: { ...own.load, items: own.load.items.map(i => ({ ...i, name: '', size: [600, 400, 305] as [number, number, number] })) } }
    const text = reportText(note(move(started, 1), 0, { n: 1, why: null, note: '' }), bare, talk('tr'))
    expect(text).toContain('Blok 1, 60 × 40 × 30,5 cm: 1 koli eksik')
    expect(text).not.toMatch(/: : |, \n|, :/)
    lang.value = 'en'
    expect(message(bare)).toMatch(/- \d+ cartons 60 × 40 × 30\.5 cm\n/)
    lang.value = 'tr'
  })
  it('does not count blocks that were never reached', () => {
    const half = move(started, 1, 1_000_000)
    expect(tally(half, own).reduce((s, r) => s + r.done, 0)).toBe(count(blocks[0]))
    expect(tally(half, own).reduce((s, r) => s + r.planned, 0)).toBe(blocks.reduce((s, g) => s + count(g), 0))
  })
  it.each(TONGUES)('is complete in %s', t => {
    const text = reportText(note(move(started, blocks.length), 2, { n: 1, why: 'notFound', note: '' }), own, talk(t))
    expect(text).not.toMatch(/undefined|NaN|#|\|/)
    for (const s of ['Mehmet', '34 ABC 123', mixed.load.name]) expect(text).toContain(s)
  })
})

describe('the view of a block', () => {
  it('is free when nothing is loaded yet, and hidden behind a wall of goods', () => {
    const wall = (x: number) => ({ item: 0, pos: [x, 0, 0], unit: [500, 2400, 2400], n: [1, 1, 1] }) as Plan['vehicles'][0]['groups'][0]
    const small = { item: 0, pos: [1000, 1000, 0], unit: [400, 400, 400], n: [1, 1, 1] } as ReturnType<typeof wall>
    expect(seen([small, wall(1500)], 0, toViewer(90, 10))).toBe(1)
    expect(seen([wall(1500), small], 1, toViewer(90, 10))).toBeLessThan(0.2)
    expect(seen([wall(0), small], 1, toViewer(90, 10))).toBe(1)
  })
  it('shows at least a third of every block of a real load', () => {
    for (const p of [mixed, two]) for (const v of p.plan.vehicles) {
      let before: ReturnType<typeof aim> | undefined
      v.groups.forEach((_, k) => {
        before = aim(v.groups, k, p.load.fleet[v.fleet].vehicle.inner, before)
        expect(before.seen, `block ${k + 1}`).toBeGreaterThan(1 / 3)
      })
    }
  })
})

describe('progress', () => {
  it('says 100 % only when nothing is left', () => {
    const t = talk('en')
    expect([t.share(664, 667), t.share(667, 667), t.share(0, 667), t.share(29, 100), t.share(0, 0)]).toEqual(['99%', '100%', '0%', '29%', '0%'])
  })
  it('keeps the part before the whole in every script', () => {
    expect(talk('tr').of(13, 46)).toBe('13 / 46')
    expect(talk('ar').of(13, 46)).toBe('\u206613 / 46\u2069')
  })
})
