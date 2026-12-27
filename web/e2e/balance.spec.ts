import type { Page } from 'playwright/test'
import { LIBRARY } from '../src/data/vehicles'
import { expect, test } from './kit'

const numbers = (s: string) => [...s.replace(/\./g, '').matchAll(/\d+/g)].map(m => Number(m[0]))

/** Every row of the axle table: load, limit, empty weight and goods, in kg. */
const rows = async (page: Page) => Object.fromEntries((await page.locator('.balance-row').filter({ has: page.locator('.balance-bar') }).evaluateAll(all => all.map(r =>
  [r.querySelector('.balance-name')!.textContent!, r.querySelector('.balance-value')!.textContent!, r.querySelector('.balance-under')!.firstElementChild!.textContent!])))
  .map(([name, value, under]) => { const [load, limit] = numbers(value), [empty, goods] = numbers(under); return [name.trim(), { load, limit, empty, goods }] }))

test('the axle loads add up, at departure and after a stop', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.tab('Denge').click()
  await expect(page.locator('.balance-verdict h2')).toHaveText('Hiçbir dingil sınırı aşmıyor')
  await expect(page.locator('.balance .findings')).toContainText('Her duraktan sonra da öyle')
  const said = page.locator('.balance-legs p')
  const check = async () => {
    const [weight] = numbers((await said.innerText()).replace(/^\d+\. duraktan/, '')), r = await rows(page)
    const all = r['Toplam ağırlık'], ground = ['Ön dingil', 'Çeker dingil', 'Dorse dingilleri'].map(n => r[n])
    expect(all.goods).toBe(weight)
    expect(all.empty + all.goods).toBeCloseTo(all.load, -1)
    expect(Math.abs(ground.reduce((n, a) => n + a.load, 0) - all.load)).toBeLessThanOrEqual(2)
    for (const a of Object.values(r)) expect(a.load).toBeLessThanOrEqual(a.limit)
    return weight
  }
  const whole = await check()
  await page.getByRole('button', { name: '1. duraktan sonra' }).click()
  await expect(said).toContainText('1. duraktan (Nürnberg) sonra')
  expect(await check()).toBeLessThan(whole)
  // Moving the loading strip looks at the loading again, not at the trip.
  await page.getByRole('slider', { name: 'Yükleme sırası' }).press('End')
  await expect(page.getByRole('button', { name: 'Çıkışta', pressed: true })).toBeVisible()
  expect(await check()).toBe(whole)
  await program.fitsWidth()
})

test('a lower limit in the papers of the vehicle is obeyed and can be undone', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.tab('Denge').click()
  await page.locator('.balance-row', { hasText: 'Dorse dingilleri' }).click()
  const before = (await rows(page))['Dorse dingilleri'], limit = Math.floor(before.load / 100) * 100 - 500
  await page.getByLabel('Belgedeki sınır').fill(String(limit))
  await page.keyboard.press('Tab')
  // A new plan with less on these axles, or the same one and the mistake named in words.
  await expect.poll(async () => { const now = (await rows(page))['Dorse dingilleri']; return now.limit === limit && (now.load <= limit || (await page.locator('.balance-verdict').innerText()).includes('üstünde')) }).toBe(true)
  await page.getByRole('button', { name: 'Geri al' }).click()
  await expect.poll(async () => (await rows(page))['Dorse dingilleri'].limit).toBe(before.limit)
})

test('a load that goes wrong after the first stop is slid in the plan, and undo brings it back', async ({ program, page }) => {
  // Twelve moulds for the second stop at the front, twelve pallets for the first one behind them.
  // Once those are gone the moulds rest on the tractor.
  const goods = (id: string, stop: number, high: number) => ({ id, name: id, size: [1200, 800, high], weight: 1000, qty: 12, stop, turn: 'upright' })
  const block = (item: string, x: number, high: number) => ({ item, pos: [x, 40, 0], unit: [1200, 800, high], n: [4, 3, 1] })
  await page.addInitScript(doc => { if (!localStorage.getItem('loadplan.doc')) localStorage.setItem('loadplan.doc', doc) }, JSON.stringify({
    name: 'Kalıp', items: [goods('Kalıp', 1, 900), goods('Palet', 0, 1100)], stops: [{ name: 'Köln' }, { name: 'Hannover' }],
    fleet: [{ vehicle: LIBRARY.find(e => e.vehicle.id === 'semi-tente-136')!.vehicle, count: null, cost: 0 }],
    loaded: [{ vehicle: 'semi-tente-136', groups: [block('Kalıp', 800, 900), block('Palet', 7600, 1100)] }],
  }))
  await program.open()
  await program.planned()
  await program.tab('Denge').click()
  const title = page.locator('.balance-verdict h2'), said = page.locator('.balance .findings')
  await expect(title).toHaveText('Çıkışta uygun, 1. duraktan sonra değil')
  await expect(said).toContainText('her duraktan sonra da uygun kalır')
  const before = await program.blocks()
  await said.getByRole('button', { name: 'Planda kaydır' }).click()
  await expect(title).toHaveText('Hiçbir dingil sınırı aşmıyor')
  await expect(said).toContainText('Her duraktan sonra da öyle')
  // 12 t of moulds centred at 3,470 mm: 12,000 * (9,298 - 3,470) / 7,630 = 9,166 kg on the kingpin,
  // which can take 9,181 before the tractor weighs 18 t.
  await expect(said).toContainText('1. duraktan (Köln) sonra sınıra yalnız')
  await expect(said).toContainText('kalıyor (çekici toplamı)')
  const after = await program.blocks()
  expect(after).toHaveLength(before.length)
  expect(after).not.toEqual(before)
  await page.keyboard.press('Control+z')
  await expect(title).toHaveText('Çıkışta uygun, 1. duraktan sonra değil')
  await expect.poll(() => program.blocks()).toEqual(before)
})

test('without every weight there is no all-clear', async ({ program, page }) => {
  await program.open()
  await program.planned()
  let list = await program.goods()
  await list.getByRole('button', { name: 'Kalem ekle' }).click()
  await page.getByLabel('Ad', { exact: true }).fill('Numune sandığı')
  for (const [field, value] of [['Uzunluk', '50'], ['Genişlik', '40'], ['Yükseklik', '30'], ['Adet', '2']]) await page.getByLabel(new RegExp('^' + field)).first().fill(value)
  await page.keyboard.press('Escape')
  await program.planned()
  await program.tab('Denge').click()
  const title = page.locator('.balance-verdict h2')
  await expect(title).toHaveText('Ağırlıklar eksik, sonuç kesin değil')
  await expect(page.locator('.balance .findings')).toContainText('Ağırlığı girilmemiş kalem var: Numune sandığı.')
  await expect(page.locator('.balance .findings .ok')).toHaveCount(0)
  list = await program.goods()
  const row = list.locator('.row-head', { hasText: 'Numune sandığı' })
  if (await row.getAttribute('aria-expanded') === 'false') await row.click()
  await page.getByLabel(/^Ağırlık/).first().fill('12')
  await page.keyboard.press('Escape')
  await program.planned()
  await program.tab('Denge').click()
  await expect(title).toHaveText('Hiçbir dingil sınırı aşmıyor')
})

test('the load distribution curve can be read with the arrow keys', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.tab('Denge').click()
  const read = page.locator('.balance-read'), chart = page.getByRole('slider', { name: /^Yük dağılımı eğrisi/ })
  await expect(read).toContainText('Şu anda')
  const text = await read.innerText()
  await chart.press('Home')
  await expect(read).toContainText('0,00 m: en çok')
  await expect(read).toContainText('Belirleyen: çekici toplamı.')
  await chart.press('PageUp')
  await expect(read).toContainText('1,00 m: en çok')
  await chart.press('Escape')
  await expect(read).toHaveText(text)
})

test('the sign in the drawing follows the loading and leaves with the tab', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await expect(page.locator('.balance-flat')).toHaveCount(0)
  await program.tab('Denge').click()
  const sign = page.locator('.balance-flat > g').first(), strip = page.getByRole('slider', { name: 'Yükleme sırası' })
  const whole = await sign.getAttribute('transform')
  await strip.press('Home')
  await expect(sign).not.toHaveAttribute('transform', whole!)
  await strip.press('End')
  await expect(sign).toHaveAttribute('transform', whole!)
  await program.tab('Özet').click()
  await expect(page.locator('.balance-flat')).toHaveCount(0)
})

test('the marks beside the axles follow the loading and leave with the tab @3d', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.tab('Denge').click()
  const marks = page.locator('.balance-mark')
  await expect(marks).toHaveCount(4)
  const kilos = async () => (await marks.evaluateAll(all => all.map(e => e.querySelector('b')?.textContent ?? ''))).filter(Boolean).map(t => numbers(t)[0])
  const whole = await kilos(), strip = page.getByRole('slider', { name: 'Yükleme sırası' }), r = await rows(page)
  expect(whole).toEqual(['Ön dingil', 'Çeker dingil', 'Dorse dingilleri'].map(n => r[n].load))
  await strip.press('Home')
  await expect.poll(async () => (await kilos()).reduce((a, b) => a + b, 0)).toBeLessThan(whole.reduce((a, b) => a + b, 0))
  await strip.press('End')
  await expect.poll(kilos).toEqual(whole)
  await program.tab('Özet').click()
  await expect(marks).toHaveCount(0)
})
