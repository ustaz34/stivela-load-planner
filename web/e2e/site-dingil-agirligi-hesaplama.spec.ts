// "Dingil ağırlığı hesaplama" as a visitor uses it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/dingil-agirligi-hesaplama/'
const open = async (page: import('playwright/test').Page) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
}

test('the answer stands in the page, before any script @desktop', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(SITE + PAGE)
  await expect(page.locator('.tool-answer b')).toHaveText('2.370 kg fazla')
  await expect(page.locator('tr[data-by="drive"]')).toContainText('13.870')
  await context.close()
})

test('a load moves with the arrow keys and the axles follow', async ({ program, page }) => {
  await open(page)
  const first = page.getByRole('slider', { name: /^1\. yük/ }), drive = page.locator('tr[data-by="drive"]')
  await first.focus()
  await page.keyboard.press('ArrowRight')
  await expect(first).toHaveAttribute('aria-valuenow', '5')
  await expect(drive).not.toContainText('13.870')
  for (let i = 0; i < 5; i++) await page.keyboard.press('PageUp')
  await expect(first).toHaveAttribute('aria-valuenow', '255')
  await expect(page.locator('.tool-answer')).toContainText('Sınırlar içinde')
  await expect(page.locator('.dingil-table tr.bad')).toHaveCount(0)
  // Too far back, the drive axle carries less than a quarter of the whole: too little, not too much.
  await page.getByRole('button', { name: '1. yükü sil' }).click()
  await page.getByRole('slider').focus()
  await page.keyboard.press('End')
  await expect(page.locator('.tool-answer')).toContainText('kg eksik')
  await expect(page.locator('.tool-answer')).not.toContainText('fazla')
  await program.fitsWidth()
})

test('a load can be dragged along the vehicle', async ({ page }) => {
  await open(page)
  const first = page.getByRole('slider', { name: /^1\. yük/ })
  await first.scrollIntoViewIfNeeded()
  const box = (await first.boundingBox())!, wide = (await page.locator('.dingil-draw svg').boundingBox())!.width
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + wide * 0.2, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  const at = Number(await first.getAttribute('aria-valuenow'))
  expect(at).toBeGreaterThan(250)
  expect(at).toBeLessThan(400)
})

test('vehicles, spread loads, empty weights and a load that sticks out', async ({ program, page }) => {
  await open(page)
  // The load by the doors moves forward with the shorter body.
  await program.field('Araç').selectOption({ label: 'Kamyon 18 t, 7,3 m kasa' })
  await expect(program.field('Ön duvardan').nth(1)).toHaveValue('328')
  await program.field('Ön duvardan').nth(1).fill('600')
  await expect(page.locator('.tool-answer')).toContainText('dışına taşıyor')
  await page.getByRole('button', { name: '2. yükü sil' }).click()
  await program.field('Ağırlık').fill('6000')
  await program.field('Boy').fill('200')
  await program.field('Ön duvardan').fill('200')
  await expect(page.locator('tr[data-by="gross"]')).toContainText('13.202')
  await page.getByLabel('Tabana yayılı yük').check()
  await expect(program.field('Boy')).toHaveValue('728')
  await program.field('Arka dingil').fill('4000')
  await expect(page.locator('tr[data-by="gross"]')).toContainText('14.055')
  await program.field('Araç').selectOption({ label: 'Mercedes Sprinter uzun, yüksek tavan' })
  await expect(page.locator('.tool-answer')).toContainText(/fazla|aşılıyor/)
  await expect(page.locator('.dingil-table')).toHaveCount(0)
  await program.fitsWidth()
})

test('the program opens with the same loads and axle loads', async ({ program, page }) => {
  await open(page)
  await expect(page.locator('.dingil-move')).toContainText(/Yalnız 1\. yükü \(15\.000\skg\) 213\scm kapıya doğru almak yeter/)
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Denge').click()
  await expect(program.panel).toContainText('13.870')
  // The way the page names is the program's own.
  await expect(program.panel).toContainText(/2,13\sm kapıya doğru alın/)
})

test('the load on the king pin is said both ways', async ({ page }) => {
  await open(page)
  await expect(page.locator('.tool-out')).toContainText('Yükten king pin’e 13.009 kg biner, boş dorseyle birlikte 14.789 kg.')
})

test('a result is copied with a link that opens the same calculation @desktop', async ({ program, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await program.field('Araç').selectOption({ label: 'Kamyon 18 t, 7,3 m kasa' })
  await program.field('Ağırlık').first().fill('5000')
  await program.field('Arka dingil').fill('4000')
  await expect(page.locator('.tool')).toHaveAttribute('aria-busy', 'false')
  const rear = (await page.locator('tr[data-by="rear"] td').first().textContent())!
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect(page.locator('.toast')).toContainText('kopyalandı')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  for (const part of ['Kamyon 18 t', '1. yük: 5.000 kg', `Arka dingil: ${rear} kg, sınır`]) expect(text).toContain(part)

  await page.goto('about:blank')
  await page.goto(text.split('\n').at(-1)!)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(program.field('Araç')).toHaveValue('rigid-2ax-18t')
  await expect(program.field('Ağırlık').first()).toHaveValue('5.000')
  await expect(program.field('Arka dingil')).toHaveValue('4.000')
  await expect(page.locator('tr[data-by="rear"] td').first()).toHaveText(rear)
})

const hashOf = (q: unknown) => `#h=${btoa(JSON.stringify(q))}`

test('a short load is dragged by its picture, not the one beside it @desktop', async ({ page }) => {
  const one = { weight: 3000, length: 1200, at: 2000, spread: false }
  await page.goto(PAGE + hashOf({ vehicle: 'semi-tente-136', own: {}, loads: [one, { ...one, at: 3200 }] }))
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const first = page.getByRole('slider', { name: /^1\. yük/ }), second = page.getByRole('slider', { name: /^2\. yük/ })
  await first.scrollIntoViewIfNeeded()
  const box = (await first.locator('rect:not(.dingil-grab)').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(second).toHaveAttribute('aria-valuenow', '320')
  await expect(first).not.toHaveAttribute('aria-valuenow', '200')
})

test('added loads lie on free floor, so the plan can still be opened', async ({ program, page }) => {
  await open(page)
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Yük ekle' }).click()
  await expect(program.field('Ön duvardan')).toHaveCount(5)
  await expect(page.getByRole('button', { name: 'Bu planı programda aç' })).toBeVisible()
})

test('the drawing stays where the finger is, however the sentences above it change', async ({ page }) => {
  await open(page)
  const svg = page.locator('.dingil-draw svg'), load = page.getByRole('slider', { name: /^1\. yük/ })
  await load.evaluate(e => e.closest('figure')!.scrollIntoView({ block: 'center' }))
  const top = async () => (await svg.boundingBox())!.y, before = await top()
  await load.focus()
  // From too much on one axle to within the limits: the answer above gets shorter.
  for (let i = 0; i < 5; i++) await page.keyboard.press('PageUp')
  await expect(page.locator('.tool-answer')).toContainText('Sınırlar içinde')
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(3)
})

test('a load pushed to the doors stays inside a hold of odd length', async ({ page }) => {
  // 1.202,5 cm inside: 802,5 cm before a load of 400 cm, and not a whole 803.
  await page.goto(PAGE + hashOf({ vehicle: 'cnt-40dc', own: {}, loads: [{ weight: 5000, length: 4000, at: 0, spread: false }] }))
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const load = page.getByRole('slider')
  // The container's answer has to be there before its length counts.
  await expect(page.locator('.dingil-table')).toContainText('Şasi dingilleri')
  await load.focus()
  await page.keyboard.press('End')
  await expect(load).toHaveAttribute('aria-valuenow', '802.5')
  await expect(page.locator('.tool-answer')).not.toContainText('dışına taşıyor')
})

test('the program button waits for the vehicle of a link', async ({ page }) => {
  let go = () => {}
  const held = new Promise<void>(r => { go = r })
  await page.route('**/*.wasm', async route => { await held; await route.continue() })
  await page.goto(PAGE + hashOf({ vehicle: 'rigid-2ax-18t', own: {}, loads: [{ weight: 5000, length: 2000, at: 3000, spread: false }] }))
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.getByRole('button', { name: 'Bu planı programda aç' })).toBeDisabled()
  go()
  await expect(page.getByRole('button', { name: 'Bu planı programda aç' })).toBeEnabled()
})
