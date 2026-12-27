// The opening page of the site.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

test('the opening page plans a load on the spot', async ({ program, page }) => {
  await program.open('/')
  await expect(page.locator('.hero-live')).toContainText(/1\.060 parça, doluluk %\d/)
  await expect(page.getByRole('link', { name: 'Programı aç' }).first()).toHaveAttribute('href', /.+/)
  await program.fitsWidth()
})

test('a tablet held upright opens with the loaded vehicle, and comes back to it @desktop', async ({ program, page }) => {
  const story = page.locator('.story')
  for (const [width, height] of [[768, 1024], [744, 1133], [820, 1180], [800, 1280]]) {
    await page.setViewportSize({ width, height })
    await program.open('/')
    await expect(story, `${width} × ${height}`).toHaveAttribute('data-at', 'hero')
    await page.locator('[data-name="axle"]').evaluate(e => e.scrollIntoView({ block: 'center' }))
    await expect(story).not.toHaveAttribute('data-at', 'hero')
    await page.evaluate(() => scrollTo(0, 0))
    await expect(story, `${width} × ${height}, back`).toHaveAttribute('data-at', 'hero')
  }
})

test('zoomed far in, the drawing scrolls away with the page', async ({ program, page }) => {
  await page.setViewportSize({ width: 320, height: 256 })
  await program.open('/')
  const stage = page.locator('.story-stage')
  await expect(stage).toHaveCSS('position', 'relative')
  await page.locator('[data-name="list"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
  await expect(stage).not.toBeInViewport()
  await program.fitsWidth()
})

test('a sample report can be looked at', async ({ program, page, request }) => {
  for (const [path, name] of [['/', 'Örnek raporu görün (PDF)'], ['/en/', 'See a sample report (PDF)'], ['/de/', 'Beispielbericht ansehen (PDF)']] as const) {
    await program.open(path)
    const link = page.getByRole('main').getByRole('link', { name })
    const file = await request.get(new URL((await link.getAttribute('href'))!, page.url()).href)
    expect(file.headers()['content-type']).toBe('application/pdf')
    expect((await file.body()).length).toBeLessThan(1_000_000)
  }
})

test('the chapter about the list leads into the window for pasting one', async ({ program, page }) => {
  await program.open('/')
  await page.locator('[data-name="list"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
  const link = page.locator('[data-name="list"]').getByRole('link', { name: 'Kendi listenizi programa yapıştırın' })
  await expect(link).toHaveAttribute('href', './program/#liste')
})

for (const [lang, path, title] of [['EN', '/en/', /load plan/i], ['DE', '/de/', /Ladeplan|Ladung/i], ['TR', '/', /yük/i]] as const) {
  test(`the opening page reads well in ${lang}`, async ({ program, page }) => {
    await program.open(lang === 'TR' ? '/en/' : '/')
    await page.locator('header').getByRole('link', { name: lang, exact: true }).click()
    await expect(page).toHaveURL(`${SITE}${path}`)
    await page.waitForFunction(() => document.documentElement.dataset.ready)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
    if (program.phone) await page.setViewportSize({ width: 360, height: 740 })
    await program.fitsWidth()
  })
}

test('axles, straps and braking are shown with a load that straps hold', async ({ program, page }) => {
  await program.open('/')
  const hero = page.locator('.hero-live'), chapter = (name: string) => page.locator(`[data-name="${name}"]`)
  await expect(hero).toContainText('1.060 parça')
  // The search may still find a better place for a carton, so the seconds are left out.
  const line = async () => (await hero.innerText()).replace(/, [\d,]+ saniye\.$/, ''), said = await line(), tall = () => page.evaluate(() => document.documentElement.scrollHeight), before = await tall()
  await chapter('axle').evaluate(e => e.scrollIntoView({ block: 'center' }))
  await expect(chapter('axle')).toContainText('22.200 kg')
  await expect(chapter('axle').getByRole('heading', { level: 2 }).nth(1)).toHaveText('Hiçbir dingil sınırı aşmıyor')
  await expect(chapter('fit')).toContainText('1.060')
  await chapter('strap').evaluate(e => e.scrollIntoView({ block: 'center' }))
  await expect(chapter('strap').getByRole('heading', { level: 2 }).nth(1)).toContainText(/^\d+ kayış gerekli/)
  // What somebody may still be reading stays when the next chapter takes the stage.
  await expect(chapter('axle')).toContainText('Hiçbir dingil sınırı aşmıyor')
  expect(await tall()).toBe(before)
  await chapter('brake').evaluate(e => e.scrollIntoView({ block: 'center' }))
  await page.getByRole('button', { name: 'Frene bas' }).click()
  await expect(chapter('brake')).toContainText(/\d+ kayış yükü yerinde tuttu/, { timeout: 90_000 })
  const braked = await tall()
  // Back at the top the cartons are on board again, and the outcome has stayed.
  await page.evaluate(() => scrollTo(0, 0))
  await expect(page.locator('.story')).toHaveAttribute('data-at', 'hero')
  await expect(page.locator('.cells tbody tr')).toHaveCount(6)
  expect(await line()).toBe(said)
  expect(await tall()).toBe(braked)
})

test('on a phone the brake works while the next chapter already has the stage, and its outcome stays @phone', async ({ program, page }) => {
  await program.open('/')
  // Safari does not hold the page when something above the reader changes its height.
  await page.evaluate(() => { document.documentElement.style.overflowAnchor = 'none' })
  const story = page.locator('.story'), brake = page.locator('[data-name="brake"]'), go = page.getByRole('button', { name: 'Frene bas' }), kept = /\d+ kayış yükü yerinde tuttu.*24 parçanın/
  await brake.evaluate(e => e.scrollIntoView({ block: 'center' }))
  await expect(go).toBeVisible()
  await go.evaluate(e => scrollBy(0, e.getBoundingClientRect().top - innerHeight * 0.46))
  await expect(story).toHaveAttribute('data-at', 'carton')
  await go.click()
  await expect(story).toHaveAttribute('data-at', 'brake')
  await expect(brake).toContainText(kept, { timeout: 90_000 })
  const tall = () => brake.evaluate(e => e.getBoundingClientRect().height), before = await tall()
  await page.locator('[data-name="carton"]').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - innerHeight * 0.7))
  await expect(story).toHaveAttribute('data-at', 'carton')
  await expect(brake).toContainText(kept)
  expect(await tall()).toBe(before)
})

test('on paper the opening page is text, black on white in either theme @desktop', async ({ program, page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await program.open('/')
  await page.emulateMedia({ colorScheme: 'dark', media: 'print' })
  for (const played of ['.top', '.foot', '.story-stage', '.hero-do', '.leaf-panel', '.phone-set']) await expect(page.locator(played).first(), played).toBeHidden()
  await expect(page.locator('.cells tbody tr')).toHaveCount(6)
  for (const said of ['.hero-text h1', '.leaf h2', '.source h2', '.questions dt']) {
    await expect(page.locator(said).first(), said).toBeVisible()
    await expect(page.locator(said).first(), said).toHaveCSS('color', 'rgb(0, 0, 0)')
  }
})

test('the phone on the opening page speaks the language of the page', async ({ program, page }) => {
  await program.open('/de/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await page.locator('[data-name="dock"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
  await expect(page.locator('.phone .dock')).toHaveAttribute('lang', /^de/)
})

test('the carton chapter ends with its example', async ({ program, page }) => {
  await program.open('/')
  await page.locator('[data-name="carton"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
  await expect(page.locator('.leaf-carton > p').first()).toContainText(/adet sığar: %[\d,]+ fazla/, { timeout: 60_000 })
})

test('the opening page fits the narrowest phone', async ({ program, page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await program.open('/')
  await page.locator('[data-name="dock"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
  await expect(page.locator('.phone .dock-bar')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('the vehicle of the opening stays in the picture once its canvas has been measured @3d', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await expect(page.locator('.hero-live')).toContainText('%', { timeout: 120_000 })
  // White cab and frame against the blue ground: an aim gone wrong leaves nothing but blue.
  const light = async () => {
    const png = (await page.screenshot({ clip: { x: 560, y: 80, width: 600, height: 600 }, timeout: 60_000 })).toString('base64')
    return page.evaluate(async src => {
      const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d')!; g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) if (d[i] > 150) n++
      return n / (d.length / 4)
    }, png)
  }
  await page.waitForTimeout(6000)
  await expect.poll(light, { timeout: 90_000 }).toBeGreaterThan(0.05)
})
