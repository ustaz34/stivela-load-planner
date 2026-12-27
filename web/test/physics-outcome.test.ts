import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Lashed, Means, Remedy } from '../src/physics/lashed'
import type { Run, Test } from '../src/physics/run'

vi.mock('../src/engine/client', () => ({ Engine: class { plan() {} stop() {} } }))
vi.mock('../src/engine/tools', () => ({ tool: () => Promise.reject(new Error('no engine')) }))
vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 8 })
vi.stubGlobal('window', globalThis)
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }))
vi.stubGlobal('document', { documentElement: { dataset: {} }, addEventListener() {} })
const { lang } = await import('../src/i18n')
const { nameIn, remarks, terms, verdict } = await import('../src/ui/brake/outcome')
const { words } = await import('../src/ui/brake/words')
afterAll(() => { lang.value = 'tr' })

const SIDES = ['front', 'left', 'right', 'rear']
/** `moved` of ten pieces went; null while they are computed. */
const run = (moved: number | null, more: Partial<Run['setup']> = {}, of = 10) => ({
  setup: { bodies: Array.from({ length: of }, () => ({ n: 1, kind: 'pallet' })), profiles: [], panels: SIDES.map(side => ({ side, force: 30_000, half: [1, 0.45] })), ...more }, pieces: { body: new Int32Array(of) },
  found: moved === null ? null : { way: Float32Array.from({ length: of }, (_, i) => (i < moved ? 1 : 0.02)), walls: { front: 0, left: 0, right: 0, rear: 0 }, before: 0 },
}) as unknown as Run
const lashed = (o: Partial<Lashed> = {}) => ({ count: 6, holds: true, pairs: 16, bear: null, ...o }) as Lashed
const remedy = (means: Means[], count: number): Remedy => ({ means, choices: {}, lashed: lashed({ count }) })
const test = (loose: Run, tied: Run | null, o: Partial<Test> & { straps?: number; acc?: number; move?: string } = {}) =>
  ({ options: { move: o.move ?? 'brake', acc: o.acc ?? 0.8, straps: o.straps ?? 6 }, lashed: lashed(), loose, tied, held: null, remedies: null, remedy: 0, ...o }) as unknown as Test
/** Without spaces that do not break. */
const plain = (s: string[]) => s.map(q => q.replace(/\u00a0/g, ' '))
const says = (t: Test) => [plain(verdict(t)), plain(remarks(t))]
const FEW = 'Hesap 26 kayış istiyor, bu araçta ise en az 16 çift bağlama noktası beklenir.', COUNTS = 'Geçerli olan hesaptır.'
const [BLOCK, ROLLS] = [words().block, words().rolls]

describe('the outcome in words', () => {
  it('says how many went without straps while the rest is computed', () => {
    expect(verdict(test(run(null), run(null)))).toEqual(['Hesaplanıyor'])
    expect(verdict(test(run(4), run(null)))).toEqual(['Kayışsız 10 parçanın 4 tanesi yerinden oynadı.'])
    expect(verdict(test(run(10), null))).toEqual(['Kayışsız 10 parçanın tümü yerinden oynadı.'])
    expect(verdict(test(run(1, {}, 1), null))).toEqual(['Kayışsız tek parça yerinden oynadı.'])
  })

  it('gives the straps their due when the calculation asks for no more of them', () => {
    expect(says(test(run(10), run(0)))).toEqual([['6 kayış yükü yerinde tuttu.', 'Kayışsız 10 parçanın tümü yerinden oynadı.'], []])
  })

  it('never calls straps enough that are not enough by the calculation', () => {
    // Too few lashing points.
    expect(says(test(run(10), run(0), { straps: 16, lashed: lashed({ count: 26 }) }))).toEqual([['Testte 16 kayış yetti, hesaba göre yetmiyor.', 'Kayışsız 10 parçanın tümü yerinden oynadı.'], [FEW, COUNTS]])
    // Enough of them in the vehicle, but not beside the goods; beside a side frame it is the frame that is full.
    const near = (count: number, need: number, frame: boolean) => says(test(run(10), run(0), { straps: 7, lashed: lashed({ count, beside: { need, have: 7, frame } }) }))
    expect(near(12, 12, false)).toEqual([['Testte 7 kayış yetti, hesaba göre yetmiyor.', 'Kayışsız 10 parçanın tümü yerinden oynadı.'], ['Hesap yükün üzerinden 12 kayış geçiriyor, yanına ise en çok 7 çift bağlama noktası düşüyor.', COUNTS]])
    expect(near(14, 9, true)[1]).toEqual(['Hesap yükün bir bölümünün üzerinden 9 kayış geçiriyor, yanına ise en çok 7 kayış takılabiliyor.', COUNTS])
    // Fewer than the calculation wants, by the user's own choice.
    expect(says(test(run(10), run(0), { straps: 3 }))).toEqual([['Testte 3 kayış yetti, hesaba göre yetmiyor.', 'Kayışsız 10 parçanın tümü yerinden oynadı.'], ['Hesap bu yük için 6 kayış istiyor.', COUNTS]])
  })

  it('says why straps are not enough, and what holds instead', () => {
    const t = (o: Partial<Lashed>, held: Run | null, remedies: Remedy[] | null) => test(run(10), run(9), { straps: 7, lashed: lashed({ count: 60, ...o }), held, remedies })
    expect(says(t({ holds: false, bear: 7 }, run(0), [remedy(['fillRear', 'xl'], 4)]))).toEqual([['7 kayışla da 9 parça yerinden oynadı.', 'XL gövde, arka boşluğa dolgu ve 4 kayış yükü yerinde tuttu.'], ['Hesap 60 kayış istiyor, mallar ise ancak 7 kayışın baskısını taşır.']])
    expect(remarks(t({ bear: 0 }, null, null))).toEqual(['Hesap 60 kayış istiyor, malların üstüne ise yük konamıyor.'])
    expect(remarks(t({ holds: false }, null, null))).toEqual(['Hesaba göre üstten geçen kayışlar, sayıları ne olursa olsun bu yükü tutmuyor.'])
    // Nothing the program knows of helps.
    expect(remarks(t({ holds: false }, null, [])).at(-1)).toBe(words().nothingHolds)
  })

  it('explains goods that go although the calculation holds them', () => {
    expect(remarks(test(run(10), run(3)))).toEqual([BLOCK])
    const t = test(run(10), run(9), { straps: 16, lashed: lashed({ count: 26 }), held: run(2), remedies: [remedy(['mats'], 11)] })
    expect(plain(verdict(t))).toEqual(['16 kayışla da 9 parça yerinden oynadı.'])
    expect(plain(remarks(t))).toEqual([FEW, BLOCK])
    // Not where fewer straps or a harder manoeuvre are reason enough.
    expect(remarks(test(run(10), run(3), { straps: 3 }))).not.toContain(BLOCK)
    expect(plain(remarks(test(run(10), run(3), { acc: 1 })))).toEqual(['Karayolu hesabı bu yönde 0,8 g ile yapılır; bu deneme ondan sert.'])
  })

  it('speaks of drums only when upright drums went', () => {
    const goods = (round?: 0 | 2) => ({ bodies: Array.from({ length: 10 }, (_, i) => ({ n: 1, kind: 'drum', ...(i < 5 ? { round } : {}) })) }) as unknown as Partial<Run['setup']>
    expect(remarks(test(run(10), run(3, goods(2))))).toEqual([BLOCK, ROLLS])
    expect(remarks(test(run(10), run(3, goods(0))))).toEqual([BLOCK])
  })

  it('names the wall that held a load at rest', () => {
    const lean = run(0), t = (move: string) => test(lean, run(0), { move })
    expect(plain(verdict(t('brake')))).toEqual(['Yük yerinde kaldı.', 'Hiçbir parça 20 cm’den çok kaymadı.'])
    lean.found!.walls = { front: 0.03, left: 0.01, right: 0, rear: 0 }
    expect(verdict(t('brake'))).toEqual(['Yük yerinde kaldı.', 'Ön duvar yükü tuttu.'])
    // A bend to the right pushes to the left.
    expect(verdict(t('right'))).toEqual(['Yük yerinde kaldı.', 'Sol yan yükü tuttu.'])
  })

  it('does not say that a curtain held a load', () => {
    const curtains = run(0, { panels: SIDES.map(side => ({ side, force: 40, half: [1, 0.45] })) as Run['setup']['panels'] })
    curtains.found!.walls = { front: 0, left: 0.03, right: 0, rear: 0 }
    expect(plain(verdict(test(curtains, null, { move: 'right' })))).toEqual(['Yük yerinde kaldı.', 'Hiçbir parça 20 cm’den çok kaymadı.'])
  })

  it('says that only the strapped load moved, when that is what happened', () => {
    expect(plain(verdict(test(run(0), run(3), { straps: 2 })))).toEqual(['Kayışsız hiçbir parça yerinden oynamadı, 2 kayışla 3 parça oynadı.'])
  })

  it('names what the calculation asks for when the test runs without any strap', () => {
    expect(plain(remarks(test(run(10), null, { straps: 0 })))).toEqual(['Hesap bu yük için 6 kayış istiyor.'])
    // Not while the run with straps is still computed.
    expect(remarks(test(run(10), run(null), { straps: 3 }))).toEqual([])
  })

  it('counts one in the singular', () => {
    const t = test(run(10), run(1), { straps: 1, lashed: lashed({ count: 1 }) })
    lang.value = 'en'
    expect(plain([verdict(t)[0], words().asks('1'), words().early('1')])).toEqual(['Even with 1 strap, 1 piece shifted.', 'The calculation asks for 1 strap for this load.', '1 piece shifted before the manoeuvre began: this stack does not stand even in a parked vehicle.'])
    lang.value = 'de'
    expect(plain([verdict(t)[0], words().asks('1')])).toEqual(['Auch mit 1 Gurt verrutschte 1 Stück.', 'Die Berechnung verlangt für diese Ladung 1 Gurt.'])
    lang.value = 'tr'
  })

  it('tells what goes with a remedy: certificate and edge profiles', () => {
    const t = test(run(10), run(9, { profiles: [0.05, 0.05] }), { held: run(0, { profiles: [1.2, 0.05] }), remedies: [remedy(['xl'], 0), remedy(['mats'], 11)] })
    expect(plain([nameIn(t, 'held'), terms(t, 'held')])).toEqual(['XL gövde', 'Hesaba göre tutar. Aracın EN 12642 XL belgesi olmalı. Kayışların altında en az 120 cm uzunluğunda kenar profili var.'])
    expect(plain([nameIn({ ...t, remedy: 1 }, 'held'), terms(t, 'tied'), nameIn(t, 'tied'), terms(t, 'loose')])).toEqual(['Kaydırmaz mat ve 11 kayış', '', '6 kayışla', ''])
  })

  it('reads well with one and with many in every language', () => {
    const t = (n: number) => test(run(10), run(0), { straps: n, lashed: lashed({ count: n }) })
    lang.value = 'en'
    expect([verdict(t(1))[0], verdict(t(2))[0], verdict(test(run(1, {}, 1), null))[0]].map(s => plain([s])[0])).toEqual(['1 strap kept the load in place.', '2 straps kept the load in place.', 'Without straps the only piece shifted.'])
    lang.value = 'de'
    expect([verdict(t(1))[0], verdict(t(2))[0], verdict(test(run(1, {}, 1), null))[0]].map(s => plain([s])[0])).toEqual(['1 Gurt hielt die Ladung an ihrem Platz.', '2 Gurte hielten die Ladung an ihrem Platz.', 'Ohne Gurte ist das einzige Stück verrutscht.'])
    lang.value = 'tr'
  })
})
