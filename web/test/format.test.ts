import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

beforeAll(() => {
  vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
})

describe('written numbers', async () => {
  const { cubic, num } = await import('../src/format')
  const { lang } = await import('../src/i18n')
  beforeEach(() => { lang.value = 'tr' })
  it('writes a sum the same way however it was added up', () => {
    // 1,080 cartons of five sizes, once goods by goods and once in cubic millimetres.
    const goods = [[240, 0.108], [180, 0.12325], [300, 0.0791], [220, 0.0533], [140, 0.0944]]
    for (const all of [97.74999999999999, 97.75, 97.75000000000001]) expect(cubic(all)).toBe('97,8 m³')
    expect(num(goods.reduce((a, [n, v]) => a + n * v, 0), 3)).toBe(num(goods.reduce((a, [n, v]) => a + n * Math.round(v * 1e9), 0) / 1e9, 3))
  })
  it.each([[-0, 0, '0'], [1234567.891, 2, '1.234.567,89'], [0.1 + 0.2, 1, '0,3'], [2.5, 0, '3'], [1e-9, 2, '0']])('%d with %d decimals', (v, digits, text) => expect(num(v, digits)).toBe(text))
})

describe('typed numbers', async () => {
  const { read } = await import('../src/format')
  const { lang } = await import('../src/i18n')
  beforeEach(() => { lang.value = 'tr' })
  it.each([
    ['12,5', 12.5], ['12.5', 12.5], ['1.250,75', 1250.75], ['1,250.75', 1250.75], ['1.250.000', 1250000], ['1 250', 1250], ['-3', -3], ['+4,0', 4], ['.5', 0.5],
  ])('%s', (text, value) => expect(read(text)).toBe(value))
  it('knows thousands in whole numbers', () => {
    expect(read('1.250', true)).toBe(1250)
    expect(read('1,250', true)).toBe(1250)
    expect(read('12.5', true)).toBe(12.5)
    expect(read('0.750', true)).toBe(0.75)
  })
  it.each([
    ['1.250', 1250, 1.25], ['1,250', 1.25, 1250], ['1.250,5', 1250.5, 1250.5], ['1,250.5', 1250.5, 1250.5], ['0.750', 0.75, 0.75], ['0,750', 0.75, 0.75], ['12.5', 12.5, 12.5], ['1250', 1250, 1250],
  ])('%s is read the way the language writes it', (text, turkish, english) => {
    for (const [l, want] of [['tr', turkish], ['de', turkish], ['en', english]] as const) { lang.value = l; expect([l, read(text)]).toEqual([l, want]) }
  })
  it('converts units of the field’s measure', () => {
    expect(read('600 mm', false, 'cm')).toBe(60)
    expect(read('0,4 m', false, 'cm')).toBe(40)
    expect(read('60cm', false, 'cm')).toBe(60)
    expect(read('2 cm', true, 'mm')).toBe(20)
    expect(read('1,2 t', false, 'kg')).toBe(1200)
    expect(read('1.250 gr', false, 'kg')).toBe(1.25)
    expect(read('1.250,00 kg', false, 'kg')).toBe(1250)
    expect(read('0,8 g', false, 'g')).toBe(0.8)
    expect(read('12 m³', false, 'm³')).toBe(12)
  })
  it.each([['12 kg', 'cm'], ['12 cm', 'kg'], ['5 kg', 'g'], ['600 mm', ''], ['mm', 'cm'], ['12 parsec', 'cm']])('rejects %j in a field in %j', (text, unit) => expect(read(text, false, unit)).toBeNaN())
  it.each(['', 'abc', '12a', '1,2,3.4.5', '--1'])('rejects %j', text => expect(read(text)).toBeNaN())
})

describe('documents from outside', async () => {
  const { revive } = await import('../src/state/doc')
  it('rejects what is not a document', () => {
    for (const x of [null, 1, 'x', {}, { items: 3 }]) expect(revive(x)).toBeNull()
  })
  it('bounds every value', () => {
    const d = revive({ items: [{ name: 'x'.repeat(5000), size: [1e99, -5, 'a'], weight: NaN, qty: -4, stop: 99, kind: 'bomb', turn: 1, topLoad: -1 }], stops: [{ name: 'A' }], fleet: [{ vehicle: { inner: [13600, 2480, 2700] } }, {}], rules: { gap: 1e9 } })!
    expect(d.items[0]).toMatchObject({ size: [100000, 0, 0], weight: 0, qty: 0, stop: 0, kind: 'carton', turn: 'upright', topLoad: null })
    expect(d.items[0].name).toHaveLength(120)
    expect(d.fleet).toHaveLength(1)
    expect(d.rules.gap).toBe(200)
  })
})
