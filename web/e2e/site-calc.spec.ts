// What all calculators of the site share: an answer never stands beside a question it does not
// belong to, and a result can be sent to somebody else.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

/** Holds the engine back like a slow phone line; the returned function lets it through. */
async function slowly(page: import('playwright/test').Page) {
  let go = () => {}
  const held = new Promise<void>(r => { go = r })
  await page.route('**/*.wasm', async route => { await held; await route.continue() })
  return go
}

const ready = (page: import('playwright/test').Page) => page.waitForFunction(() => document.documentElement.dataset.ready)

test('what was typed before the script of the page has come is kept and answered', async ({ program, page }) => {
  let go = () => {}
  const held = new Promise<void>(r => { go = r })
  await page.route('**/assets/sub-*.js', async route => { await held; await route.continue() })
  await page.goto('/konteynere-kac-koli-sigar/', { waitUntil: 'commit' })
  await program.field('Araç').selectOption({ label: '20’ konteyner' })
  await program.field('Boy').fill('80')
  await program.field('Ağırlık').fill('20')
  await program.field('En').focus()
  expect(await page.evaluate(() => document.documentElement.dataset.ready)).toBeUndefined()
  go()
  await ready(page)
  await expect(program.field('Boy')).toHaveValue('80')
  await expect(program.field('Ağırlık')).toHaveValue('20')
  await expect(program.field('En')).toBeFocused()
  const answer = page.locator('.tool-out .tool-answer')
  await expect(answer).toContainText('Araç: 20’ konteyner.')
  const text = await answer.innerText()
  // The same question asked by hand has the same answer.
  await page.unroute('**/assets/sub-*.js')
  await page.goto('/konteynere-kac-palet-sigar/')
  await page.goto('/konteynere-kac-koli-sigar/')
  await ready(page)
  await program.field('Araç').selectOption({ label: '20’ konteyner' })
  await program.field('Boy').fill('80')
  await program.field('Ağırlık').fill('20')
  await expect(answer).toHaveText(text)
})

test('while the engine is still on its way the answer keeps its own vehicle and figures', async ({ program, page }) => {
  const go = await slowly(page)
  await page.goto('/konteynere-kac-koli-sigar/')
  await ready(page)
  await program.field('Araç').selectOption({ label: '20’ konteyner' })
  await program.field('Boy').fill('100')
  const out = page.locator('.tool-out')
  await expect(out.locator('.tool-wait')).toHaveText('Hesaplanıyor…')
  await expect(out.locator('.tool-answer')).toHaveText('550 koli sığar. Araç: 40’ konteyner.')
  await expect(page.locator('.figures .on')).toContainText('40’ konteyner')
  go()
  await expect(out.locator('.tool-answer')).toContainText('Araç: 20’ konteyner.')
  await expect(out.locator('.tool-wait')).toHaveCount(0)
  await expect(page.locator('.figures .on')).toContainText('20’ konteyner')
})

test('the same on the page of pallets', async ({ program, page }) => {
  const go = await slowly(page)
  await page.goto('/tira-kac-palet-sigar/')
  await ready(page)
  const first = await page.locator('.tool-answer').textContent()
  await program.field('Araç').selectOption('van-transit-jumbo-yt-rwd')
  await expect(page.locator('.tool-wait')).toBeVisible()
  await expect(page.locator('.tool-answer')).toHaveText(first!)
  go()
  await expect(page.locator('.tool-answer')).toContainText('Transit Jumbo')
})

test('a result is copied with a link that opens the same calculation @desktop', async ({ program, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/konteynere-kac-koli-sigar/')
  await ready(page)
  await program.field('Yükseklik').fill('39,5')
  await expect(page.locator('.tool-answer b')).toHaveText('660 koli')
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect(page.locator('.toast')).toContainText('kopyalandı')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('40’ konteyner: 660 koli sığar.')
  expect(text).toContain('60 × 40 × 39,5 cm')
  const link = text.split('\n').at(-1)!
  expect(link).toContain('/konteynere-kac-koli-sigar/#h=')

  await page.goto('about:blank')
  await page.goto(link)
  await ready(page)
  await expect(program.field('Yükseklik')).toHaveValue('39,5')
  await expect(page.locator('.tool-answer b')).toHaveText('660 koli')

  // Another link in the same window, and one that no field would allow.
  const other = (q: object) => `#h=${Buffer.from(JSON.stringify(q)).toString('base64url')}`
  const q = { size: [600, 400, 400], weight: 12, turn: 'upright', vehicle: 'cnt-20dc' }
  await page.evaluate(h => { location.hash = h }, other(q))
  await expect(page.locator('.tool-answer')).toHaveText('265 koli sığar. Araç: 20’ konteyner.')
  await page.evaluate(h => { location.hash = h }, other({ ...q, size: [600, 400, -5] }))
  await expect(page.locator('.tool-answer')).toHaveText('265 koli sığar. Araç: 20’ konteyner.')
})
