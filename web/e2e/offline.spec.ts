import { expect, test } from './kit'

test('without internet the program opens, plans and prints @desktop', async ({ program, page, context }) => {
  await program.open()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.planned()
  await expect(program.panel).toContainText('1.060')
  // Parts of the program that were not opened while there was internet.
  await program.tab('Denge').click()
  await expect(program.panel).toContainText('Dingil yükleri')
  await page.getByRole('button', { name: 'Rapor al' }).click()
  await expect(page.getByRole('dialog')).toContainText('Yükleme planını yazdır')
})

test('once its tab was opened, the braking test runs without internet @desktop', async ({ program, page, context }) => {
  await program.open()
  await program.planned()
  await program.tab('Fren').click()
  // The engine of the test is kept by the time somebody pulls the plug.
  const kept = () => page.evaluate(async () => {
    const files = await Promise.all((await caches.keys()).map(async n => (await (await caches.open(n)).keys()).map(r => r.url)))
    return files.flat().filter(u => u.includes('rapier')).length
  })
  // Its two files: the script and the engine itself.
  await expect.poll(kept, { timeout: 30_000 }).toBe(2)
  await context.setOffline(true)
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.planned()
  await program.tab('Fren').click()
  await page.getByRole('button', { name: 'Testi başlat' }).click()
  // The engine is there: the runs get under way, or one is already told.
  await expect.poll(() => page.locator('#panel [role=progressbar], #panel .brake-verdict').first().getAttribute('aria-valuenow'), { timeout: 60_000 }).not.toBe('0')
})

test('whoever saves data fetches the braking test only when it is run @desktop', async ({ program, page, context }) => {
  await context.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: { saveData: true } }) })
  const asked: string[] = []
  context.on('request', r => { if (r.url().includes('rapier')) asked.push(r.url()) })
  await program.open()
  await program.planned()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await program.tab('Fren').click()
  await expect(page.getByRole('button', { name: 'Testi başlat' })).toBeVisible()
  await page.waitForTimeout(1500)
  expect(asked).toEqual([])
})
