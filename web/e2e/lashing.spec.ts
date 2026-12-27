import type { Page } from 'playwright/test'
import { expect, test, type Program } from './kit'

const whole = (s: string) => Number(s.replace(/\D/g, ''))
/** The number of straps in the headline. */
const count = async (page: Page) => whole((await page.locator('.lashing-verdict h2').innerText()).split('kayış')[0])
/** Straps in the drawing from above, those that stand back included. */
const drawn = (page: Page) => page.locator('.lashing-flat').filter({ has: page.locator('text') }).locator('path')

/** Pallets for three towns on a trailer with curtains: goods that straps can hold, with no
 *  more of them than the vehicle has pairs of lashing points. */
const pallet = (name: string, height: number, weight: number, qty: number, stop: number) => ({ name, size: [1200, 800, height], weight, qty, stop, kind: 'pallet' })
const fleet = [{ count: 1, cost: 0, vehicle: { id: 't', name: 'Tenteli TIR', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], payload: 24500, tare: 6700, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 } } }]
const PALLETS = {
  name: 'Paletler', stops: [{ name: 'İzmir' }, { name: 'Manisa' }, { name: 'Bursa' }], fleet,
  items: [pallet('Deterjan', 2100, 660, 18, 2), pallet('Kağıt havlu', 1500, 420, 9, 1), pallet('Zeytinyağı', 1300, 500, 6, 0)],
}
/** Cartons that bear hardly anything. */
const CARTONS = { name: 'Koliler', stops: [], fleet, items: [{ name: 'Cips', size: [600, 400, 400], weight: 6, qty: 720, topLoad: 30, kind: 'carton' }] }

const open = async (program: Program, doc: object = PALLETS, pieces = '33 parça', says: string | RegExp = /^\d+ kayış gerekli/) => {
  const { page } = program
  await program.open()
  await program.menu('Dosyalar')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('dialog').getByRole('button', { name: 'Dosyadan aç' }).click()])
  await chooser.setFiles({ name: 'paletler.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) })
  await expect(page.locator('.sequence')).toContainText(pieces)
  await program.planned()
  await program.tab('Bağlama').click()
  await expect(page.locator('.lashing-verdict h2')).toHaveText(says)
}

test('the number of straps comes first, with who holds the push, and every strap is drawn', async ({ program, page }) => {
  await open(program)
  const n = await count(page), [force] = (await page.locator('.lashing-verdict > p:not(.findings-line)').innerText()).match(/[\d.]+(?=\sdaN)/)!
  const parts = (await page.locator('.lashing-push b').allInnerTexts()).map(whole)
  expect(parts.reduce((a, b) => a + b, 0)).toBe(whole(force))
  await expect(drawn(page)).toHaveCount(n)
  await expect(page.locator('.lashing-foot')).toContainText(/EN\s12195-1:2010/)
  await expect(page.locator('.lashing-foot')).toContainText('hesap yardımıdır')
  // The panel scrolls by itself; the page around it stays where it is.
  await program.fitsWidth()
  expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)).toBeLessThanOrEqual(0)

  // On another tab the drawing shows the goods alone.
  await program.tab('Özet').click()
  await expect(page.locator('.lashing-flat')).toHaveCount(0)
})

test('the way to fewer straps keeps its promise and can be undone', async ({ program, page }) => {
  await open(program)
  const before = await count(page), offer = page.locator('.lashing-verdict li', { hasText: 'Böyle hesapla' })
  const [, then] = (await offer.first().innerText()).match(/yerine (\d+)\skayış/)!
  await offer.getByRole('button', { name: 'Böyle hesapla' }).first().click()
  await expect.poll(() => count(page)).toBe(Number(then))
  await expect(drawn(page)).toHaveCount(Number(then))
  await page.getByTitle('Geri al').click()
  await expect.poll(() => count(page)).toBe(before)
})

test('a section of the table opens and its straps stand out', async ({ program, page }) => {
  await open(program)
  const n = await count(page), row = page.locator('.lashing-places tbody tr').first(), own = whole(await row.locator('td').last().innerText())
  await row.getByRole('button').click()
  await expect(row.getByRole('button')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.lashing-detail li')).toHaveCount(own)
  await expect(drawn(page).and(page.locator('.off'))).toHaveCount(n - own)
  await row.getByRole('button').click()
  await expect(page.locator('.lashing-detail')).toHaveCount(0)
})

test('after every stop the straps are worked out for what is left', async ({ program, page }) => {
  await open(program)
  const rows = page.locator('.lashing-stops tbody tr'), last = rows.last(), want = whole(await last.locator('td').last().innerText())
  expect(whole(await rows.first().locator('td').last().innerText())).toBe(await count(page))
  const goods = await page.locator('.drawing-block').count()
  await last.getByRole('button').click()
  await expect.poll(() => count(page)).toBe(want)
  await expect(drawn(page)).toHaveCount(want)
  // The stage shows what is left with its straps, and the whole load again on the way out.
  expect(await page.locator('.drawing-block').count()).toBeLessThan(goods)
  await program.tab('Özet').click()
  await expect(page.locator('.drawing-block')).toHaveCount(goods)
})

test('fewer straps than needed are judged as an inspector would', async ({ program, page }) => {
  await open(program)
  const n = await count(page), said = page.locator('.lashing-hand [role=status]'), hand = page.getByLabel('Eldeki kayış')
  await hand.fill('0')
  await expect(said).toContainText('tehlikeli kusur')
  await hand.fill(String(n))
  await expect(said).toHaveText('Yeterli.')
  await hand.fill('')
  await expect(said).toContainText('Daha az kayış varsa')
})

test('the calculation opens at the condition that decides the number', async ({ program, page }) => {
  await open(program)
  await page.locator('.lashing-full > summary').click()
  const first = page.locator('.lashing-block[open]')
  await expect(first).toHaveCount(1)
  await expect(first).toContainText('Sayıyı bu belirliyor')
  await expect(first.locator('cite')).toContainText(/EN\s12195-1/)
  await program.fitsWidth()
})

test('choices belong to the shipment and outlive a reload; the report prints the calculation without being asked', async ({ program, page }) => {
  await open(program)
  await expect(page.locator('.lashing-foot')).toContainText('raporuna da basılır')
  await page.getByLabel('Kaydırmaz mat').selectOption('floor')
  await expect(page.locator('.lashing-verdict')).not.toContainText('mat serilirse')
  const n = await count(page)
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Bağlama').click()
  await expect(page.getByLabel('Kaydırmaz mat')).toHaveValue('floor')
  await expect.poll(() => count(page)).toBe(n)
})

test('more straps than points beside the load are no plan, and the reason is said', async ({ program, page }) => {
  // Nine crates of 350 kg stand on 1.8 m: more straps than the points beside them take.
  await open(program, { ...CRATES, items: [{ ...CRATES.items[0], weight: 350 }] }, '9 parça', 'Bu hâliyle üstten bağlanamaz')
  await expect(page.locator('.lashing-verdict')).toContainText(/yanına ise en çok \d\s+çift bağlama noktası düşer/)
  await expect(page.locator('.lashing-flat path')).toHaveCount(0)
  await program.fitsWidth()
})

test('goods that straps cannot hold are said to be so, with what would hold them', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.tab('Bağlama').click()
  // The sample: loose cartons, which no strap may press as hard as it would have to.
  await expect(page.locator('.lashing-verdict h2')).toHaveText('Üstten kayış yetmiyor')
  await expect(page.locator('.lashing-verdict li.error').first()).toContainText('kayışın baskısını taşır')
  await expect(page.locator('.lashing-flat path')).toHaveCount(0)
})

test('two measures together hold what none holds alone', async ({ program, page }) => {
  await open(program, CARTONS, '720 parça', 'Üstten kayış yetmiyor')
  const offer = page.locator('.lashing-verdict li', { hasText: 'birlikte:' })
  await expect(offer).toContainText(/daN tutan dayama ya da ağ ve EN\s12642 XL belgeli gövde birlikte: kayış gerekmez/)
  await offer.getByRole('button', { name: 'Böyle hesapla' }).click()
  await expect(page.locator('.lashing-verdict h2')).toHaveText('Kayış gerekmiyor')
  await expect(page.locator('.lashing-verdict li.ok')).toBeVisible()
})

test('straps lie in the 3D view while the tab is open @3d', async ({ program, page }) => {
  await open(program)
  await expect(page.locator('.lashing-mark').first()).toBeAttached()
  // The stage takes over the last better plan up to a second later.
  await expect(async () => expect(await page.locator('.lashing-mark').count()).toBe(await count(page))).toPass()
  await program.tab('Özet').click()
  await expect(page.locator('.lashing-marks')).toHaveCount(0)
})

/** Tall crates, light enough for the points beside them: the front wall more than halves the number of straps. */
const CRATES = { name: 'Kasalar', stops: [], fleet, items: [{ name: 'Kasa', size: [800, 600, 2300], weight: 80, qty: 9, kind: 'crate' }] }

test('the counted front wall is said next to the number and dropped with one press', async ({ program, page }) => {
  await open(program, CRATES, '9 parça')
  const before = await count(page), said = page.locator('.lashing-wall')
  await expect(said).toContainText('Ön duvar sayıldı')
  await expect(said).toContainText(/Belgesiz \d+\skayış/)
  const without = whole((await said.innerText()).match(/Belgesiz (\d+)\skayış/)![1])
  await said.getByRole('button', { name: 'Belge yok: duvarları sayma' }).click()
  await expect.poll(() => count(page)).toBe(without)
  await expect(said).toHaveCount(0)
  expect(without).toBeGreaterThan(before)
  await program.fitsWidth()
})

test('more straps than the vehicle has points for are not offered as a way', async ({ program, page }) => {
  // Plastic pallets on plywood slide: far more straps than the sixteen pairs of points.
  await open(program, { name: 'Plastik', stops: [], fleet, securing: { pair: 'plastic_pallet__plywood' }, items: [pallet('Palet', 1500, 800, 24, 0)] }, '24 parça', /bağlanamaz/)
  await expect(page.locator('.lashing-verdict > p', { hasText: 'Hesapça' })).toContainText(/\d+\skayış gerekir/)
  await expect(page.locator('.lashing-flat path')).toHaveCount(0)
})
