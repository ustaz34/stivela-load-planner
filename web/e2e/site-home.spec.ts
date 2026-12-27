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
