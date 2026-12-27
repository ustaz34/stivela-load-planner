import * as THREE from 'three'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Vehicle } from '../src/model'
import type { Stage } from '../src/scene/stage'
import type { Securing, State } from '../src/ui/lashing/answer'
import samples from './lashing.json'

const element = () => ({ className: '', textContent: '', style: {}, classList: { toggle: () => false, contains: () => false }, append() {}, before() {}, remove() {} })
vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }))
vi.stubGlobal('document', { createElement: element, documentElement: { dataset: {} }, addEventListener() {} })
const { lang } = await import('../src/i18n')
const { aboard, filled, holds } = await import('../src/ui/lashing/answer')
const { ahead, deciding, firstOf, measures, pushed } = await import('../src/ui/lashing/verdict')
const { listed, long, span, tie, words } = await import('../src/ui/lashing/words')
const { webbing } = await import('../src/ui/lashing/onstage')
const { goal, sets, steps, together } = await import('../src/ui/lashing/together')
const { remedies } = await import('../src/ui/lashing/helps')
const { Straps } = await import('../src/scene/straps')

const of = (name: string) => samples.find(s => s.name === name)!.answer as unknown as Securing
afterAll(() => { lang.value = 'tr' })

describe('who holds the push that decides', () => {
  it('is worked out from masses, friction and the wall', () => {
    // 19.71 t brake with 0.8 g on wood and plywood (0.45), the front wall holds 50 kN.
    expect(pushed(of('trailer').states[0])).toEqual({ kind: 'slide', dir: 'front', leg: 'road', force: 15470, own: 8700, block: 5000, by: 'wall', straps: 1770 })
  })
  it('adds up in every sample, and the straps never get nothing to do', () => {
    for (const s of samples) for (const t of (s.answer as unknown as Securing).states) {
      const p = pushed(t)
      expect(!!p, `${s.name} ${t.after}: ${t.by}`).toBe(/^(front|side|rear|tilt)/.test(t.by))
      if (!p) continue
      expect(p.own + p.block + p.straps, s.name).toBe(p.force)
      expect(p.straps, s.name).toBeGreaterThan(0)
      expect(p.own, s.name).toBeGreaterThanOrEqual(0)
      expect(Math.max(...deciding(t).map(c => c.count)), s.name).toBe(deciding(t)[0].count)
    }
  })
  it('counts every section once, also when the upper tiers of one are judged too', () => {
    const t = of('trailer').states[0], side: State = { ...t, by: 'side' }, both = t.checks.filter(c => c.dir === 'side' && c.kind === 'slide')
    const kN = both.reduce((sum, c) => sum + (c.members[0].kg / 1000) * 9.81 * c.c, 0)
    expect(both).toHaveLength(2)
    expect(Math.abs(pushed(side)!.force - kN * 100)).toBeLessThan(15)
  })
})

describe('the trip and the ways to need fewer straps', () => {
  const s = of('trailer'), [start, after] = s.states
  it('tells when a later stop asks for more or cannot be held', () => {
    expect(ahead(s, 0)).toEqual({ fails: [], more: null })
    expect(ahead({ ...s, states: [after, start] }, 0).more).toBe(start)
    const bad = of('cartons').states[0]
    expect(holds(bad)).toBe(false)
    expect(ahead({ ...s, states: [after, bad, start] }, 0)).toEqual({ fails: [bad], more: start })
  })
  it('counts the straps around the front among those to take along', () => {
    // The same number over the top, and two more around the front after the stop.
    const around = { ...start, after: 1, loops: [{ n: 2 }] } as unknown as State
    expect(ahead({ ...s, states: [start, around] }, 0).more).toBe(around)
    expect(aboard(around)).toBe(start.count + 2)
    expect(ahead({ ...s, states: [around, start] }, 0).more).toBeNull()
  })
  it('shows the cheapest way that saves a third first, otherwise the one that saves most', () => {
    const order = (a: Securing) => measures(a).map(m => m.id)
    expect(order(s)).toEqual(['mats', 'ratchet', 'xl'])
    expect(order(of('container'))).toEqual(['mats', 'fillSide', 'ratchet'])
    expect(order(of('bar'))).toEqual(['xl', 'ratchet'])
    expect(order(of('cartons'))).toEqual([])
    const little = [{ id: 'fillSide', most: 9, bearable: true, value: 0 }, { id: 'ratchet', most: 8, bearable: true, value: 500 }, { id: 'xl', most: 10, bearable: true, value: 0 }] as Securing['advice']
    expect(order({ ...s, advice: little })).toEqual(['ratchet', 'fillSide'])
  })
  it('lets the 3D view show what is left only when that was loaded first', () => {
    expect(firstOf(start)).toBe(null)
    expect(firstOf({ ...after, groups: [0, 1, 2] })).toBe(3)
    expect(firstOf({ ...after, groups: [0, 2] })).toBe(null)
  })
})

describe('voids that are said to be filled', () => {
  const t = of('trailer').states[0], gap = { ...t.front, why: 'gap' as const, gap: 2000 }, fine = { ...t.front, why: 'holds' as const }
  it('count unless they are too wide', () => {
    const o = { fillFront: true, fillSide: true, fillRear: true }
    expect(filled({ ...t, front: gap, rear: fine, sections: [{ ...t.sections[0], side: fine }, { ...t.sections[0], side: gap }] }, o)).toEqual({ counts: ['fillSide', 'fillRear'], vain: ['fillFront', 'fillSide'] })
    expect(filled({ ...t, front: gap }, { fillFront: false })).toEqual({ counts: [], vain: [] })
  })
})

describe('measures that hold together', () => {
  const tight = of('trailer'), loose = of('cartons'), step = (id: string, value = 0) => ({ id, value }) as import('../src/ui/lashing/together').Step
  const names = (all: { id: string }[]) => all.map(x => x.id).join(' ')

  it('are those that change something for this load and these choices', () => {
    expect(names(steps(tight, {}, 'semi'))).toBe('fillRear mats bar ratchet xl')
    expect(names(steps(tight, { mats: 'floor', stf: 500, fillRear: true }, 'semi'))).not.toMatch(/mats|ratchet/)
    expect(names(steps({ ...tight, rules: 'ctu' }, {}, 'container'))).not.toContain('xl')
    expect(names(steps(tight, { clean: false }, 'semi'))).toMatch(/^sweep/)
    // Straps around the front only help where the wall does not hold; here lies one already.
    expect(steps(of('machine'), { loops: 1 }, 'semi').filter(x => x.id === 'loops')).toEqual([step('loops', 2)])
    // What the goods at the doors need, rounded up to what a label can say.
    const bar = steps(loose, {}, 'semi').find(x => x.id === 'bar')!, most = Math.max(...loose.states.map(t => t.bar))
    expect(bar.value % 10).toBe(0)
    expect(bar.value).toBeGreaterThanOrEqual(most)
    expect(bar.value).toBeLessThan(most + 10)
  })
  it('come in every combination that makes sense, cheap ones first', () => {
    const of = [step('mats'), step('matsAll'), step('loops', 1), step('loops', 2), step('xl')]
    expect(sets(of, 2).map(names)).toEqual(['mats loops', 'mats loops', 'matsAll loops', 'mats xl', 'matsAll loops', 'matsAll xl', 'loops xl', 'loops xl'])
    expect(sets(of, 3).map(names)).toEqual(['mats loops xl', 'mats loops xl', 'matsAll loops xl', 'matsAll loops xl'])
    // Mats on dirt do nothing.
    expect(sets([step('sweep'), step('mats'), step('xl')], 2).map(names)).toEqual(['sweep mats', 'sweep xl'])
    expect(sets([step('mats')], 2)).toEqual([])
  })
  it('are looked for where one alone does not hold the load or leaves more straps than lashing points', () => {
    expect(goal(loose)).toBe(Infinity)
    expect(goal(tight)).toBe(0)
    const many = { ...tight, pairs: 4, most: 40, advice: tight.advice.map(a => ({ ...a, most: 30 })) }
    expect(goal(many)).toBe(20)
  })
  it('are the cheapest two, unless others save more than two straps, or three if it takes three', async () => {
    const good = (most: number): Securing => ({ ...tight, most }), asked: string[] = [], of = [step('fillRear'), step('mats'), step('ratchet', 500), step('xl')]
    const trip = async (s: Securing, all: Record<string, Securing>, until?: number) => (await together(of, s, async set => { asked.push(names(set)); return all[names(set)] ?? loose }, until)).trip
    expect(await trip(loose, { 'fillRear xl': good(6), 'mats ratchet': good(3), 'mats xl': good(3) })).toEqual({ steps: [of[1], of[2]], most: 3 })
    expect(asked).toHaveLength(4 + 6)
    expect(await trip(loose, { 'fillRear xl': good(5), 'mats ratchet': good(3) })).toEqual({ steps: [of[0], of[3]], most: 5 })
    expect(await trip(loose, { 'fillRear mats xl': good(0) })).toEqual({ steps: [of[0], of[1], of[3]], most: 0 })
    // Nothing at all, no time left.
    expect(await trip(loose, {})).toBe(null)
    expect(await trip(loose, { 'mats xl': good(1) }, -1)).toBe(null)
    // Where one measure would do but for the lashing points, two have to save a third more.
    const many = { ...tight, pairs: 4, most: 40, advice: tight.advice.map(a => ({ ...a, most: 30 })) }
    expect(await trip(many, { 'mats xl': good(20) })).toBe(null)
    expect(await trip(many, { 'mats xl': good(19) })).toEqual({ steps: [of[1], of[3]], most: 19 })
  })
  it('are looked for point by point where nothing holds the whole trip', async () => {
    const fails = loose.states[0], fine = (count: number): State => ({ ...tight.states[0], count }), at = (...states: State[]): Securing => ({ ...loose, states })
    const all: Record<string, Securing> = { mats: at(fine(9), fails, fails), xl: at(fine(5), fails, fails), 'mats xl': at(fine(1), fine(7), fails) }, mats = step('mats'), xl = step('xl')
    // The least trouble comes first: one measure and 5 straps rather than two and 1.
    expect(await together([mats, xl], at(fails, fails, fine(4)), async set => all[names(set)])).toEqual({ trip: null, legs: [{ steps: [xl], most: 5 }, { steps: [mats, xl], most: 7 }, null] })
  })
})

describe('words', () => {
  /** Every text of a language, functions called with something to put in. */
  const texts = (v: unknown, at: string): [string, string][] =>
    typeof v === 'string' ? [[at, v]]
    : typeof v === 'function' ? texts(v('7', '8', '9'), `${at}()`)
    : Object.entries(v as object).flatMap(([k, x]) => texts(x, `${at}.${k}`))
  /** Nothing is said here on purpose: the place for it is elsewhere. */
  const silent = /^\w\w\.(note\.(flat|crush|points|beside)\(\)|straps\.[23])$/
  for (const l of ['tr', 'en', 'de'] as const) it(`are complete and plain (${l})`, () => {
    lang.value = l
    const all = texts(words(), l)
    expect(all.length).toBeGreaterThan(200)
    expect(all.filter(([at, s]) => (!s.trim() && !silent.test(at)) || /undefined|NaN|object|!|  /.test(s))).toEqual([])
  })
  it('keep numbers with their units', () => {
    lang.value = 'tr'
    expect([long(400), long(2400), long(2130), long(318), long(25)]).toEqual(['40 cm', '2,4 m', '2,13 m', '32 cm', '2,5 cm'])
    expect(listed(['a', 'süpürülmüş zemin', 'xl'])).toBe('A, süpürülmüş zemin ve xl')
    expect(tie('51 yerine 8 kayış')).toBe('51 yerine 8\u00a0kayış')
    expect([span([0.45, 0.45], 2), span([0.3, 0.45], 2), span([88.6, 88.9], 0)]).toEqual(['0,45', '0,3–0,45', '89'])
    expect(tie('Ağırlıklar doğru mu?')).toBe('Ağırlıklar doğru\u00a0mu?')
    expect(tie('1.430 daN, EN 12195-1:2010, μ 0,3 ve 4 tona')).toBe('1.430\u00a0daN, EN\u00a012195-1:2010, μ\u00a00,3 ve 4 tona')
  })
})

describe('straps on the stage', () => {
  const t = of('trailer').states[0], inner = [13600, 2480, 2700], tilt = { kind: 'semi', look: 'tilt', inner } as Vehicle, box = { kind: 'container', inner } as Vehicle
  const stage = () => ({
    canvas: { ...element(), clientWidth: 800, clientHeight: 600 }, camera: new THREE.PerspectiveCamera(), extras: new THREE.Group(), tickers: new Set(),
    world: (p: [number, number, number]) => new THREE.Vector3(...p), pin: () => () => {}, touch() {}, invalidate() {},
  }) as unknown as Stage

  it('run from rail to rail, in metres', () => {
    const { straps } = webbing(t, tilt)
    expect(straps).toHaveLength(t.count)
    expect(straps[0]).toEqual({ part: 0, knots: [[0.3, -0.03, -0.08], [0.3, 0.04, 2.1], [0.3, 2.44, 2.1], [0.3, 2.51, -0.08]] })
    // Between fixed walls they start at the edge of the floor, but never in goods at the wall.
    expect(webbing(t, box).straps[0].knots[0]).toEqual([0.3, 0.008, 0.004])
    const tight = { ...t, straps: t.straps.map(k => ({ ...k, path: k.path.map(([, z], i) => [i < 2 ? 0 : 2480, z] as [number, number]) })) }
    expect(webbing(tight, box).straps[0].knots.map(k => k[1])).toEqual([-0.012, 0, 2.48, 2.492])
  })
  it('go around the front where they are asked to', () => {
    const { loops } = webbing(of('machine').states[0], tilt)
    expect(loops).toHaveLength(1)
    expect(loops[0].map(k => k[0])).toEqual([4.8, 3, 3, 4.8])
  })
  it('lie around the goods and never in them, 50 mm wide, and those of one section stand out', () => {
    const st = stage(), s = new Straps(st)
    s.set({ ...webbing(t, tilt), colour: '#e8480c', part: null })
    const [band, seam, gear] = (st.extras.children[0] as THREE.Group).children as [THREE.Mesh, THREE.Mesh, THREE.InstancedMesh], g = band.geometry, p = g.getAttribute('position')
    expect(gear.count).toBe(t.count)
    const first = t.straps[0], [, [left, top], [right]] = first.path.map(k => k.map(v => v / 1000)), each = p.count / t.count
    for (const [mesh, wide] of [[band, 0.05], [seam, 0.09]] as const) {
      const q = mesh.geometry.getAttribute('position')
      let low = Infinity, high = -Infinity, inside = 0
      for (let i = 0; i < each; i++) {
        const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)]
        low = Math.min(low, x)
        high = Math.max(high, x)
        if (y > left + 1e-3 && y < right - 1e-3 && z < top - 1e-3) inside++
      }
      expect(high - low).toBeCloseTo(wide, 5)
      expect(inside, 'corners of the webbing inside the goods').toBe(0)
    }
    expect(g.groups).toEqual([{ start: 0, count: p.count, materialIndex: 0 }])

    s.mark(1, '#e8480c')
    const inFirst = t.straps.filter(k => k.section === 0).length
    expect(g.groups).toEqual([{ start: 0, count: inFirst * each, materialIndex: 1 }, { start: inFirst * each, count: (t.count - inFirst) * each, materialIndex: 0 }])
    s.dispose()
    expect(st.extras.children).toHaveLength(0)
    expect(st.tickers.size).toBe(0)
  })
})

describe('what straps cannot be asked to do', () => {
  it('counts a lashing point for every strap over the top', async () => {
    const { lashable } = await import('../src/ui/lashing/answer')
    const t = of('trailer').states[0]
    expect(lashable(t, t.count)).toBe(true)
    expect(lashable(t, t.count - 1)).toBe(false)
    expect(ahead({ ...of('trailer'), pairs: 1 }, 0).fails.length).toBeGreaterThan(0)
  })
  it('names the walls the numbers lean on', async () => {
    const { leansOn } = await import('../src/ui/lashing/answer')
    expect(leansOn(of('trailer').states)).toContain('front')
    expect(leansOn([{ checks: [{ dir: 'front', by: 'none', wall: 0 }] }])).toEqual([])
  })
})

describe('the sentence on points that are too few', () => {
  it('runs on as one sentence after "yetmiyorsa", and speaks of rings only where there are rings', () => {
    lang.value = 'tr'
    const w = words()
    for (const text of [w.tooMany('20', '16', false), w.tooManyBeside('10', '6', false)]) expect(text).toContain('buna yetmiyorsa daha güçlü cırcır kullanın')
    for (const text of [w.tooMany('45', '41', true), w.tooManyBeside('10', '4', true)]) {
      expect(text).toContain('(metrede 3). Daha güçlü cırcır kullanın')
      expect(text).not.toContain('nokta')
    }
  })
})

describe('what the report says would hold a load that straps alone do not', () => {
  const name = (t: State) => (t.after ? `Durak ${t.after}` : 'Çıkış'), step = (id: string, value = 0) => ({ id, value }) as import('../src/ui/lashing/together').Step
  it('is nothing where they do, and the one measure that is enough where there is one', () => {
    expect(remedies(of('trailer'), null, name)).toEqual([])
    expect(remedies(of('dirty'), null, name)).toEqual(['Zemin süpürülür, buz ve kar temizlenirse 6 kayış yeter.'])
    expect(remedies(of('van'), null, name)).toEqual(['Kaydırmaz mat serilirse 2 kayış yeter.'])
  })
  it('is a brace of the strength the goods at the doors need, or several measures together', () => {
    const loose = of('cartons'), xl = { steps: [step('mats'), step('xl')], most: 4 }
    expect(remedies(loose, null, name)).toEqual([`Kapı tarafındaki mallar için ${loose.states[0].bar.toLocaleString('tr')} daN tutan ahşap dayama, ağ ya da yük barı gerekir.`])
    expect(remedies(loose, { trip: xl, legs: [xl] }, name)).toEqual(['Kaydırmaz mat ve EN 12642 XL belgeli gövde birlikte: 4 kayış yeter.'])
    // More straps than there are points beside the load are no help.
    expect(remedies(loose, { trip: { ...xl, most: loose.pairs + 1 }, legs: [null] }, name)[0]).toMatch(/^Kapı tarafındaki/)
  })
  it('goes along the trip, with the strongest brace that is needed on it', () => {
    const t = of('cartons').states[0], s: Securing = { ...of('cartons'), states: [t, { ...t, after: 1, bar: 2600 }, { ...t, after: 2, bar: 900 }] }
    expect(remedies(s, { trip: null, legs: [null, { steps: [step('xl')], most: 0 }, null] }, name)).toEqual([
      `Çıkış, Durak 2: Kapı tarafındaki mallar için ${t.bar.toLocaleString('tr')} daN tutan ahşap dayama, ağ ya da yük barı gerekir.`, 'Durak 1: EN 12642 XL belgeli gövdeyle kayış gerekmez.',
    ])
    expect(remedies(s, null, name)).toEqual(['Çıkış, Durak 1, Durak 2: Kapı tarafındaki mallar için 2.600 daN tutan ahşap dayama, ağ ya da yük barı gerekir.'])
  })
  it('names everything that stands alone, however much it is, and what is alike once', () => {
    const { states: [t], ...rest } = of('machine'), [c] = t.cross
    // Ten machines, two of them alike; one is taken down at every stop.
    const cross = [3000, 3000, 2900, 2800, 2700, 2600, 2500, 2400, 2300, 2200].map((kg, section) => ({ ...c, section, kg })), short = { ...t, bar: 0, checks: t.checks.map(k => ({ ...k, wall: 0, count: 99, members: k.members.map(m => ({ ...m, need: 99, grip: 0 })) })) }
    const all = remedies({ ...rest, states: cross.map((_, i) => ({ ...short, after: i, cross: cross.slice(i) })) }, null, name)
    expect(all).toHaveLength(9)
    expect(all[0]).toMatch(/^Çıkış, Durak 1: Tek başına duran 3\.000 kg mal için/)
    expect(all.at(-1)).toMatch(/^Çıkış, Durak 1, Durak 2, .*Durak 9: Tek başına duran 2\.200 kg mal için/)
  })
})
