// @ts-expect-error: the types here are those of a browser, not of Node.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
// @ts-expect-error: as above.
import { spawnSync } from 'node:child_process'
import { strFromU8, unzipSync } from 'fflate'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { combine, gather, promise, understand, unfold } from '../src/io/detect'
import { openBook, sheetNames, writeXlsx, type OutSheet } from '../src/io/xlsx'
import { tidy } from '../src/io/csv'
import type { Plan } from '../src/model'
import type { Doc } from '../src/state/doc'

vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
let docs: typeof import('../src/state/doc'), demo: typeof import('../src/data/demo'), io: typeof import('../src/io/intake'), book: typeof import('../src/io/workbook'), lang: typeof import('../src/i18n')['lang']
beforeAll(async () => { [docs, demo, io, book, { lang }] = await Promise.all([import('../src/state/doc'), import('../src/data/demo'), import('../src/io/intake'), import('../src/io/workbook'), import('../src/i18n')]) })

const NOW = new Date('2026-12-23T09:30:00Z')
const parts = (data: Uint8Array) => Object.fromEntries(Object.entries(unzipSync(data)).map(([k, v]) => [k, strFromU8(v)]))
const LANGS = ['tr', 'en', 'de'] as const

describe('the writer', () => {
  it('gives every sheet a name that Excel takes', () => {
    const long = 'Nürnberg ve Hamburg için hazırlanan sevkiyatın yük listesi'
    const names = sheetNames(['Yük: a/b [1]?', 'yük  a b 1', '', "'Köln'", long, long, '\u0007*'])
    expect(names).toEqual(['Yük a b 1', 'yük a b 1 (2)', '3', 'Köln', 'Nürnberg ve Hamburg için hazırl', 'Nürnberg ve Hamburg için ha (2)', '7'])
    for (const n of names) expect(n.length).toBeLessThanOrEqual(31)
  })

  const texts = ['=1+1', '+49 911', '-5', '@SUM(A1)', ' öne ve sona boşluk ', 'iki\nsatır', '<b>"kalın" & \'tek\'</b>', '_x0041_', '📦 koli', '１２', '12345', 'a\u0000b\u000bc', 'x'.repeat(5000)]
  const sheet: OutSheet = { name: 'Metin', columns: [{ title: 'Ad' }, { title: 'Değer', look: 'three', sum: true }], rows: texts.map((t, i) => [t, i / 8]), total: 'Toplam', notes: ['Not'] }

  it('keeps every text a text and every number a number', () => {
    const data = writeXlsx([sheet], 'Başlık & <deneme>', NOW), xml = parts(data), [g] = openBook(data)
    expect(g.rows.slice(1, -2).map(r => r[1])).toEqual(texts.map((_, i) => i / 8))
    expect(g.rows.slice(1, -2).map(r => r[0])).toEqual(texts.map(t => tidy(t.replace(/[\u0000\u000b]/g, ''))))
    expect(g.rows[g.rows.length - 2].slice(0, 2)).toEqual(['Toplam', 78 / 8])
    // The only formula is the sum.
    expect(xml['xl/worksheets/sheet1.xml'].match(/<f>[^<]*<\/f>/g)).toEqual([`<f>SUM(B2:B${texts.length + 1})</f>`])
    expect(xml['xl/sharedStrings.xml']).toContain('<t xml:space="preserve"> öne ve sona boşluk </t>')
    for (const t of ['_x005F_x0041_', '<t>iki\nsatır</t>', `<t>${'x'.repeat(5000)}</t>`, '<t>abc</t>']) expect(xml['xl/sharedStrings.xml']).toContain(t)
    expect(xml['docProps/core.xml']).toContain('<dc:title>Başlık &amp; &lt;deneme&gt;</dc:title>')
  })
  it('leaves a cell empty where there is no number', () => {
    const [g] = openBook(writeXlsx([{ name: 'a', columns: [{ title: 'A', look: 'int' }, { title: 'B' }], rows: [[NaN, 'x'], [Infinity, null], [null, 'y']] }], '', NOW))
    expect(g.rows).toEqual([['A', 'B'], [null, 'x'], [null, 'y']])
  })
  it('writes the parts of a sheet in the order the format asks for', () => {
    const xml = parts(writeXlsx([sheet, { ...sheet, name: 'İkinci', notes: [] }], 'Başlık', NOW))
    for (const n of [1, 2]) {
      const tags = [...xml[`xl/worksheets/sheet${n}.xml`].matchAll(/<(sheetPr|dimension|sheetViews|sheetFormatPr|cols|sheetData|autoFilter|mergeCells|pageMargins|pageSetup|headerFooter)[ >]/g)].map(m => m[1])
      expect(tags).toEqual(['sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'autoFilter', ...(n === 1 ? ['mergeCells'] : []), 'pageMargins', 'pageSetup', 'headerFooter'])
    }
    const styles = Number(/<cellXfs count="(\d+)"/.exec(xml['xl/styles.xml'])![1])
    expect((/<cellXfs.*<\/cellXfs>/.exec(xml['xl/styles.xml'])![0].match(/<xf /g) ?? []).length).toBe(styles)
    for (const m of xml['xl/worksheets/sheet1.xml'].matchAll(/ s="(\d+)"/g)) expect(Number(m[1])).toBeLessThan(styles)
    expect(xml['xl/sharedStrings.xml']).toContain(`uniqueCount="${xml['xl/sharedStrings.xml'].match(/<si>/g)!.length}"`)
    for (const m of xml['[Content_Types].xml'].matchAll(/PartName="\/([^"]+)"/g)) expect(Object.keys(xml)).toContain(m[1])
  })
})

/** A shipment that tries every column of the goods sheet. */
function awkward(): Doc {
  const d = docs.emptyDoc([]), stops = [{ name: 'Köln' }, { name: 'İzmir / Aliağa' }]
  const add = (part: Parameters<typeof docs.newGoods>[1]) => d.items.push(docs.newGoods(d.items, { size: [600, 400, 300], weight: 12, qty: 10, ...part }))
  add({ name: '=SUM(A1)', kind: 'drum', turn: 'fixed', topLoad: 0 })
  add({ name: 'Çelik flanş "DN 100" & civata <M16>', kind: 'crate', turn: 'any', size: [1205, 803, 655], weight: 412.625, qty: 3, topLoad: 350.5, floorOnly: true, stop: 1 })
  add({ name: 'Büyük çuval', kind: 'pallet', turn: 'upright', size: [13000, 2400, 95], weight: 1250, qty: 1, stop: 1 })
  add({ name: 'Küçük kutu', size: [55, 42, 18], weight: 0.035, qty: 12000, turn: 'any' })
  add({ name: 'x'.repeat(120), qty: 1 })
  return { ...d, name: 'Zor', stops }
}
/** The sheet lists the goods in the order of unloading. */
const unloading = (items: Doc['items']) => [...items].sort((a, b) => a.stop - b.stop)
const essence = (d: Doc) => unloading(d.items).map(({ name, size, weight, qty, kind, turn, topLoad, floorOnly, stop }) => ({ name, size, weight, qty, kind, turn, topLoad, floorOnly, stop: d.stops[stop]?.name ?? '' }))

describe('the goods sheet', () => {
  it('can be read in again, in every language', () => {
    for (const l of LANGS) {
      lang.value = l
      for (const d of [...demo.SAMPLES.map(s => demo.open(s, l)), awkward()]) {
        const { sheets, title } = book.workbook(d, null, { goods: true, vehicles: true, order: true }, NOW)
        expect(sheets).toHaveLength(1)
        const [g] = openBook(writeXlsx(sheets, title, NOW)), harvest = gather(g, understand(g))
        expect(harvest.rows.flatMap(r => (r.state === 'bad' ? r.notes : []))).toEqual([])
        const back = io.takeIn(docs.emptyDoc([]), { goods: combine(harvest.rows.flatMap(r => r.good ?? [])), replace: true, turn: 'upright', stop: 0, unnamed: String, numbered: String })
        expect(essence(back)).toEqual(essence(d))
        expect(back.stops.map(s => s.name)).toEqual(d.stops.map(s => s.name))
      }
    }
  })
  it('keeps an order of delivery that is not the order of the list', () => {
    lang.value = 'tr'
    const d = awkward()
    // Köln, the first item's stop, is delivered to last.
    const turned: Doc = { ...d, stops: [...d.stops].reverse(), items: d.items.map(i => ({ ...i, stop: 1 - i.stop })) }
    const { sheets } = book.workbook(turned, null, { goods: true, vehicles: false, order: false }, NOW)
    const [g] = openBook(writeXlsx(sheets, '', NOW))
    const back = io.takeIn(docs.emptyDoc([]), { goods: gather(g, understand(g)).rows.flatMap(r => r.good ?? []), replace: true, turn: 'upright', stop: 0, unnamed: String, numbered: String })
    expect(back.stops.map(s => s.name)).toEqual(['İzmir / Aliağa', 'Köln'])
  })
  it('has a second sheet for what stands on finished pallets', () => {
    lang.value = 'tr'
    const d = awkward(), [a, b] = [docs.newGoods([], { name: 'Tişört', size: [600, 400, 300], weight: 10, qty: 12 }), docs.newGoods([], { name: 'Kot', size: [600, 400, 300], weight: 12.5, qty: 4 })]
    const built = { pallet: { name: 'EPAL 1', size: [1200, 800, 144] as [number, number, number], weight: 25 }, deck: [0, 0] as [number, number], goods: [a, b], groups: [] }
    d.items.push(docs.newGoods(d.items, { name: 'Palet 1', kind: 'pallet', size: [1200, 800, 1344], weight: 195, qty: 7, stop: 1, built }))
    const sheets = book.workbook(d, null, { goods: true, vehicles: false, order: false }, NOW).sheets
    expect(sheets.map(s => s.name)).toEqual(['Yük listesi', 'Paletler'])
    expect(sheets[1].rows).toEqual([['Palet 1', 7, 195, 'Tişört', 12, 84, 60, 40, 30, 10, 'İzmir / Aliağa'], ['Palet 1', null, null, 'Kot', 4, 28, 60, 40, 30, 12.5, 'İzmir / Aliağa']])
    // The list itself still reads in as before.
    const [g] = openBook(writeXlsx(sheets, '', NOW)), last = gather(g, understand(g)).rows.flatMap(r => r.good ?? []).pop()
    expect(last).toMatchObject({ name: 'Palet 1', qty: 7, kind: 'pallet' })
  })
  it('leaves out empty rows and marks what is missing by an empty cell', () => {
    lang.value = 'en'
    const d = docs.emptyDoc([])
    d.items.push(docs.newGoods([], {}), docs.newGoods([], { name: 'Box' }), docs.newGoods([], { size: [100, 100, 100], qty: 2 }))
    const [s] = book.workbook(d, null, { goods: true, vehicles: false, order: false }, NOW).sheets
    expect(s.rows.map(r => r.slice(0, 8))).toEqual([['Box', null, null, null, null, null, null, null], ['Unnamed item', 2, 10, 10, 10, null, null, 0.002]])
    expect(s.columns.map(c => c.title)).not.toContain('Stop')
  })
})

/** The plan a colleague's engine made for the first sample (dev/fixture.json). */
function real(change: (d: Doc, plan: Plan) => void = () => {}) {
  const f = JSON.parse(readFileSync(new URL('../dev/fixture.json', import.meta.url), 'utf8')), d = docs.revive(f.doc)!, plan: Plan = structuredClone(f.plan)
  change(d, plan)
  const load = { name: d.name, items: d.items, stops: d.stops, fleet: d.fleet, rules: d.rules }
  return { d, p: { load, plan } }
}
const ALL = { goods: true, vehicles: true, order: true }
const column = (s: OutSheet, title: string) => { const k = s.columns.findIndex(c => c.title === title); expect(k, title).toBeGreaterThanOrEqual(0); return s.rows.map(r => r[k]) }

describe('the plan as sheets', () => {
  it('tells every block where it goes', () => {
    lang.value = 'tr'
    const { d, p } = real(d => { d.rules = { ...d.rules, gap: 5 } }), { sheets, title } = book.workbook(d, p, ALL, NOW)
    expect(title).toBe(`Yükleme planı: ${d.name}`)
    expect(sheets.map(s => s.name)).toEqual(['Yük listesi', 'Araçlar', 'Dingil yükleri', '1. araç', '2. araç'])
    p.plan.vehicles.forEach((v, i) => {
      const s = sheets[3 + i], sum = (t: string) => (column(s, t) as number[]).reduce((a, b) => a + b, 0)
      expect(column(s, 'Blok')).toEqual(v.groups.map((_, k) => k + 1))
      expect(sum('Parça')).toBe(v.stats.pieces)
      expect(sum('Ağırlık (kg)')).toBeCloseTo(v.stats.weight, 6)
      expect(column(s, 'Ön duvardan (cm)')).toEqual(v.groups.map(g => g.pos[0] / 10))
      expect(column(s, 'Sol duvardan (cm)')).toEqual(v.groups.map(g => g.pos[1] / 10))
      expect(column(s, 'Tabandan (cm)')).toEqual(v.groups.map(g => g.pos[2] / 10))
      // Pieces without the space the rules keep around them.
      expect(column(s, 'Parça boyu (cm)')).toEqual(v.groups.map(g => (g.unit[0] - 5) / 10))
      expect(column(s, 'Parça yüksekliği (cm)')).toEqual(v.groups.map(g => g.unit[2] / 10))
      expect(s.head).toContain(`${i + 1}. araç: Tenteli TIR 13,60 m, ${v.stats.pieces} parça`)
    })
    expect(column(sheets[3], 'Diziliş').slice(0, 2)).toEqual(['7 yan yana, 4 kat, 10 sıra', '4 yan yana, 2 kat, 11 sıra'])
    expect(column(sheets[3], 'Durak')[0]).toBe('Hannover')
  })
  it('sums the vehicles up and marks what is over a limit', () => {
    lang.value = 'en'
    const { d, p } = real((_, plan) => { const a = plan.vehicles[1].stats; a.axles[1].load = a.axles[1].max + 640; a.issues = [{ code: 'support', severity: 'warning', groups: [2, 4], value: 0.6, limit: 0.75 }] })
    const [vehicles, axles] = book.workbook(d, p, { goods: false, vehicles: true, order: false }, NOW).sheets
    expect([vehicles.name, axles.name]).toEqual(['Vehicles', 'Axle loads'])
    expect(column(vehicles, 'Filled')).toEqual(p.plan.vehicles.map(v => v.stats.fill))
    expect(column(vehicles, 'Free length (m)')).toEqual([0, 10.4])
    expect(column(vehicles, 'Drive axle (kg)')).toEqual([6929, { v: 12140, bad: true }])
    expect(column(vehicles, 'Limits and findings')).toEqual(['Weight and axle loads are within the limits', { v: 'A piece rests on only 60% of its base, at least 75% is needed (block 3, 5); Drive axle 12,140 kg, limit 11,500 kg', bad: true }])
    expect(column(axles, 'Limit (kg)')).toEqual(p.plan.vehicles.flatMap(v => v.stats.axles.map(a => a.max)))
    expect(vehicles.notes!.join(' ')).toMatch(/does not replace the checks/)
  })
  it('says so when the driven axle carries less than its share', () => {
    lang.value = 'de'
    const { d, p } = real((d, plan) => { const a = d.fleet[0].vehicle.axles; if (a.type === 'semi') a.leastDrive = 0.25; plan.vehicles[0].stats.axles[1].load = 5000 })
    expect(column(book.workbook(d, p, ALL, NOW).sheets[1], 'Grenzen und Befunde')[0]).toBe('Antriebsachse zu leicht: 5.000 kg, mindestens 6.485 kg')
  })
  it('does not call the limits kept while a weight is missing', () => {
    lang.value = 'en'
    const { d, p } = real(d => { d.items[0].weight = 0 })
    const cell = column(book.workbook(d, p, ALL, NOW).sheets[1], 'Limits and findings')[0]
    expect(cell).toMatchObject({ bad: true, v: expect.stringContaining('Goods without a weight:') })
  })
  it('leaves a weight that nobody gave empty instead of calling it zero', () => {
    lang.value = 'tr'
    const { d, p } = real((d, plan) => { for (const i of d.items) i.weight = 0; for (const v of plan.vehicles) v.stats.weight = 0 })
    const { sheets } = book.workbook(d, p, ALL, NOW), [, fleet] = sheets, first = sheets.find(s => s.head)!
    expect(column(fleet, 'Yük (kg)')).toEqual(p.plan.vehicles.map(() => null))
    expect(new Set(column(first, 'Ağırlık (kg)'))).toEqual(new Set([null]))
    expect(first.head).toMatch(/ağırlık girilmemiş$/)
  })
  it('claims no axle loads for a vehicle without axles', () => {
    lang.value = 'tr'
    const { d, p } = real((d, plan) => { d.fleet[0].vehicle.axles = { type: 'none' }; for (const v of plan.vehicles) v.stats.axles = [] })
    const { sheets } = book.workbook(d, p, ALL, NOW)
    expect(sheets.map(s => s.name)).toEqual(['Yük listesi', 'Araçlar', '1. araç', '2. araç'])
    expect(column(sheets[1], 'Sınırlar ve bulgular')[0]).toBe('Ağırlık taşıma sınırını aşmıyor')
    expect(sheets[1].columns.map(c => c.title).join()).not.toMatch(/dingil/i)
  })
  it('does not say that there is no room for what was only taken out by hand', () => {
    lang.value = 'tr'
    const { d, p } = real((_, plan) => { plan.left = [{ item: 1, qty: 12, reason: 'noRoom' }] }), why = (byHand: boolean) => column(book.workbook(d, p, ALL, NOW, byHand).sheets[0], 'Neden')[unloading(d.items).indexOf(d.items[1])]
    expect([why(false), why(true)]).toEqual(['araçlarda yer kalmadı', 'elle düzenleniyor, henüz araca konmadı'])
  })
  it('names the goods that were left out', () => {
    lang.value = 'tr'
    const { d, p } = real((_, plan) => { plan.left = [{ item: 1, qty: 12, reason: 'noRoom' }, { item: 1, qty: 1, reason: 'tooHeavy' }] })
    const [s] = book.workbook(d, p, ALL, NOW).sheets
    const listed = unloading(d.items), out = listed.indexOf(d.items[1])
    expect(column(s, 'Yüklenen')).toEqual(listed.map((i, k) => i.qty - (k === out ? 13 : 0)))
    expect(column(s, 'Dışarıda kalan')).toEqual(listed.map((_, k) => (k === out ? { v: 13, bad: true } : null)))
    expect(column(s, 'Neden')[out]).toMatch(/yer kalmadı.*, .*taşıma sınırını aşıyor/)
    // It still reads back with the ordered quantity.
    const [g] = openBook(writeXlsx([s], '', NOW))
    expect(gather(g, understand(g)).rows.flatMap(r => r.good?.qty ?? [])).toEqual(listed.map(i => i.qty))
  })
  it('puts very many vehicles on one sheet', () => {
    lang.value = 'en'
    const many = (n: number) => { const { d, p } = real((_, plan) => { plan.vehicles = Array.from({ length: n }, () => plan.vehicles[1]) }); return book.workbook(d, p, { goods: false, vehicles: false, order: true }, NOW).sheets }
    expect(many(book.SPLIT)).toHaveLength(book.SPLIT)
    const [s, ...more] = many(book.SPLIT + 1)
    expect([s.name, more.length, s.rows.length, s.rows.at(-1)!.slice(0, 2)]).toEqual(['Loading order', 0, 11 * (book.SPLIT + 1), [book.SPLIT + 1, 11]])
    expect(many(1)[0].name).toBe('Loading order')
  })
  it('offers the goods first when the whole workbook is read in again', () => {
    for (const l of LANGS) {
      lang.value = l
      const { d, p } = real(), { sheets, title } = book.workbook(d, p, ALL, NOW), grids = openBook(writeXlsx(sheets, title, NOW)), hopes = grids.map(promise)
      expect(Math.max(...hopes)).toBe(hopes[0])
      expect(hopes.filter(h => h === hopes[0])).toHaveLength(1)
    }
  })
})

describe('openpyxl', () => {
  /** The reader tells shares as text with their sign. */
  const share = (v: unknown) => (typeof v === 'string' && /^[\d.]+%$/.test(v) ? Math.round(parseFloat(v) * 1e4) / 1e6 : v)
  const there = spawnSync('python3', ['-I', '-c', 'import openpyxl'], { timeout: 20000 }).status === 0
  it.skipIf(!there)('opens the workbook and finds the same cells', () => {
    lang.value = 'de'
    const { d, p } = real(), { sheets, title } = book.workbook(d, p, ALL, NOW), data = writeXlsx(sheets, title, NOW)
    const dir = mkdtempSync('/tmp/table-write-'), file = `${dir}/book.xlsx`
    try {
      writeFileSync(file, data)
      const code = 'import sys, json, openpyxl\nb = openpyxl.load_workbook(sys.argv[1], data_only=True)\nprint(json.dumps([[s.title, s.freeze_panes, [[c.value for c in r] for r in s.iter_rows()]] for s in b]))'
      const run = spawnSync('python3', ['-I', '-W', 'error', '-c', code, file], { encoding: 'utf8', timeout: 30000 })
      expect(run.stderr).toBe('')
      const read = JSON.parse(run.stdout) as [string, string, unknown[][]][], own = openBook(data)
      expect(read.map(r => r[0])).toEqual(sheets.map(s => s.name))
      read.forEach(([, frozen, rows], i) => {
        expect(frozen).toBe('A2')
        const cells = rows.filter(r => r.some(v => v !== null)), wide = Math.max(...own[i].rows.map(r => r.length))
        expect(cells.map(r => r.slice(0, wide))).toEqual(unfold(own[i]).map(r => Array.from({ length: wide }, (_, c) => share(r[c] ?? null))))
      })
    } finally { rmSync(dir, { recursive: true }) }
  })
})
