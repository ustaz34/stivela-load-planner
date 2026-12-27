// The ways that lead on from the opening page.
import { LICENCE, SOURCE } from '../src/brand'
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

test('the source and its terms are one press away', async ({ program, page }) => {
  await program.open('/')
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'Kaynak kodu' }).first()).toHaveAttribute('href', SOURCE)
  await expect(main.getByRole('link', { name: LICENCE.name })).toHaveAttribute('href', LICENCE.text)
  await expect(page.locator('#source')).toContainText('izin gerekir')
  await program.fitsWidth()
})

test('the calculators are a way in', async ({ program, page }) => {
  await program.open('/')
  await page.locator('#tools').getByRole('link', { name: /Konteyner ölçüleri/ }).click()
  await expect(page).toHaveURL(`${SITE}/konteyner-olculeri/`)
})

test.describe('a browser set to another language', () => {
  test.use({ locale: 'en-US' })
  test('is told once, without being sent away, and can close it for good', async ({ program, page }) => {
    await program.open('/')
    await expect(page).toHaveURL(`${SITE}/`)
    const line = page.locator('.elsewhere')
    await expect(line.getByRole('link', { name: 'This page is also available in English' })).toHaveAttribute('href', `${SITE}/en/`)
    await program.fitsWidth()
    await line.getByRole('button', { name: 'Close' }).click()
    await expect(line).toHaveCount(0)
    await program.open('/')
    await expect(line).toHaveCount(0)
  })
  test('sees nothing on the page in its own language', async ({ program, page }) => {
    await program.open('/en/')
    await expect(page.locator('.elsewhere')).toHaveCount(0)
  })
})

test('the picture for chats is there, 1200 × 630 and small @desktop', async ({ request }) => {
  for (const name of ['preview.png', 'preview-en.png', 'preview-de.png']) {
    const png = await (await request.get(`/${name}`)).body()
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([1200, 630])
    expect(png.length, name).toBeLessThan(200_000)
  }
})

test('the film is one press away, and nothing of it is fetched before', async ({ program, page }) => {
  const fetched: string[] = []
  page.on('request', r => { if (/film\/.*\.mp4/.test(r.url())) fetched.push(new URL(r.url()).pathname) })
  await program.open('/')
  const film = page.locator('#film video')
  await expect(film).toHaveAttribute('preload', 'none')
  expect(fetched).toEqual([])
  await page.getByRole('main').getByRole('link', { name: 'Filmi izle' }).click()
  await expect(film).toBeInViewport()
  await expect(film).toHaveAttribute('poster', './film/tr.jpg')
  // The smaller one is for phones. This browser may not be able to play it; it has to ask for it.
  await expect.poll(() => fetched).toContain(program.phone ? '/film/tr-720.mp4' : '/film/tr.mp4')
  await program.fitsWidth()
})

test('"How it works" leads to the first chapter, below the bar and the drawing', async ({ program, page }) => {
  await program.open('/')
  if (program.phone) await page.locator('.top-menu summary').click()
  await page.locator('header').getByRole('link', { name: 'Nasıl çalışır' }).locator('visible=true').click()
  await expect(page.getByRole('heading', { name: 'Listeyi Excel’den alın' })).toBeInViewport()
  await expect(page.locator('.story')).toHaveAttribute('data-at', 'list')
})

test('an address that names a place opens there', async ({ program, page }) => {
  for (const spot of ['film', 'ask']) {
    await page.goto('about:blank')
    await program.open(`/en/#${spot}`)
    await expect(page.locator(`#${spot} h2`)).toBeInViewport()
  }
})
