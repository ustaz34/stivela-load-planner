// The link that opens a calculation again: what it carries, and what a foreign one may do.
import { expect, test } from 'vitest'
import { addressOf, sentIn } from '../src/site/calc/share'
import { FIRST, read, type Question } from '../src/site/pages/koli-konteyner/count'

const HERE = 'https://ornek.test/konteynere-kac-koli-sigar/'
const hashOf = (q: unknown) => addressOf(q, HERE).slice(HERE.length)

test('a question comes back out of its address', () => {
  const q: Question = { size: [585, 410, 395], weight: 12.5, turn: 'any', vehicle: 'semi-tente-136' }
  const to = addressOf(q, `${HERE}?k=r1#h=eski`)
  expect(to.startsWith(`${HERE}#h=`)).toBe(true)
  // Nothing in it that a messenger would cut the link at.
  expect(to).toMatch(/^[\w:/.#=-]+$/)
  expect(sentIn(hashOf(q), read)).toEqual(q)
  expect(sentIn(hashOf({ ...q, more: 'Türkçe ğüşı' }), r => r.more as string)).toBe('Türkçe ğüşı')
})

test('a link that no field would allow is not taken over', () => {
  const wrong: unknown[] = [
    null, 5, [], {}, { ...FIRST, size: [600, 400] }, { ...FIRST, size: [0, 400, 400] }, { ...FIRST, size: [600, 400, 1e9] },
    { ...FIRST, size: ['600', 400, 400] }, { ...FIRST, weight: null }, { ...FIRST, weight: -1 }, { ...FIRST, turn: 'yan' }, { ...FIRST, vehicle: 'yok' }, { ...FIRST, vehicle: '__proto__' },
  ]
  for (const q of wrong) expect(sentIn(hashOf(q), read), JSON.stringify(q)).toBeNull()
  for (const hash of ['', '#', '#price', '#h=', '#h=%%%', '#h=e30', `#h=${'A'.repeat(9000)}`]) expect(sentIn(hash, read), hash.slice(0, 20)).toBeNull()
  // The engine takes whole millimetres only.
  expect(sentIn(hashOf({ ...FIRST, size: [600.4, 400.6, 400] }), read)!.size).toEqual([600, 401, 400])
  // What a link brings besides the fields stays outside.
  expect(sentIn(hashOf({ ...FIRST, html: '<b>' }), read)).toEqual(FIRST)
})
