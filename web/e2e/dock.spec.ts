import type { Page } from 'playwright/test'
import { expect, test } from './kit'

/** The link of the plan on screen, as the share dialog gives it. */
async function linkOf(page: Page) {
  const field = page.getByRole('dialog').locator('input[readonly]').first()
  await expect(field).toHaveValue(/#y=/)
  const link = await field.inputValue()
  await page.keyboard.press('Escape')
  return link
}
const block = (page: Page) => page.locator('.dock-count strong').first()
/** Longer than the time in which the dock takes a second tap for the first one. */
const look = (page: Page) => page.waitForTimeout(700)

test('a second tap of a glove neither loads a block nor deletes a record, and Escape closes the sheet first', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.command('Paylaş')
  await page.goto(await linkOf(page))
  await page.locator('.dock-hands .main').dblclick()
  await expect(block(page)).toContainText('Blok 1 /')

  await look(page)
  await page.getByRole('button', { name: 'Eksik' }).click()
  await expect(page.locator('.dock-sheet')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.dock-sheet')).toHaveCount(0)
  await expect(page.locator('.dock-step')).toBeVisible()

  await page.getByRole('button', { name: 'Duraklat' }).click()
  await look(page)
  await page.locator('.dock-paused .main').dblclick()
  await expect(block(page)).toContainText('Blok 1 /')

  // "Start over" turns into the confirmation under the same finger.
  await look(page)
  await page.locator('.dock-hands .main').click()
  await expect(block(page)).toContainText('Blok 2 /')
  await page.reload()
  await page.getByRole('button', { name: 'Baştan başla' }).dblclick()
  await expect(page.locator('.dock-start')).toBeVisible()
  await expect(page.locator('.dock-tap.danger')).toBeVisible()
})

test('opening a shared plan in the program keeps the shipment that was there', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.command('Paylaş')
  const link = await linkOf(page)
  // Something of one's own on the table: the sample under another name is worth keeping.
  await program.menu('Dosyalar')
  await page.getByRole('dialog').getByLabel('Sevkiyat adı').fill('Kendi işim')
  await page.keyboard.press('Escape')
  await page.goto(link)
  await page.getByRole('button', { name: /programında aç/ }).click()
  await expect(page.getByText('Bağlantıdaki plan açıldı')).toBeVisible()
  await program.menu('Dosyalar')
  await expect(page.getByRole('dialog')).toContainText('Kendi işim')
})

// A loader who presses the large button has seen where the block goes and how to treat it.
for (const [width, height] of [[390, 664], [360, 640], [844, 390]]) {
  test(`at ${width} by ${height} every block says its place and its marks without scrolling`, async ({ program, page }) => {
    await program.open()
    await program.planned()
    await program.command('Paylaş')
    const link = await linkOf(page)
    await page.setViewportSize({ width, height })
    await page.goto(link)
    await page.locator('.dock-hands .main').click()
    for (let i = 1; await look(page), await page.locator('.dock-step').count(); i++) {
      const cut = await page.locator('.dock-info').evaluate(box => {
        const { top, bottom } = box.getBoundingClientRect()
        return [...box.querySelectorAll('.dock-goods, .dock-place li, .dock-marks li')].filter(e => e.getBoundingClientRect().top < top - 1 || e.getBoundingClientRect().bottom > bottom + 1).map(e => e.textContent)
      })
      expect(cut, `block ${i}`).toEqual([])
      await page.locator('.dock-hands .main').click()
    }
  })
}

test('on a low screen the warning of a gap is seen, and the summary is saved from under the thumb', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.command('Paylaş')
  const link = await linkOf(page)
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto(link)
  await page.locator('.dock-hands .main').click()
  await look(page)
  await page.getByRole('button', { name: 'Eksik' }).click()
  await page.getByRole('button', { name: 'Hasarlı' }).click()
  await expect(page.locator('.dock-sheet .dock-short')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await page.locator('.dock-bar').getByRole('button', { name: 'Yükleme sırası' }).click()
  await look(page)
  await page.getByRole('button', { name: 'Yüklemeyi bitir' }).click()
  await expect(page.locator('.dock-hands').getByRole('button', { name: 'Özeti kaydet' })).toBeInViewport({ ratio: 1 })
})

test('after one vehicle the next one is one button away', async ({ program, page }) => {
  await program.open()
  const goods = await program.goods()
  await goods.getByRole('button', { name: /^Tişört/ }).click()
  await goods.getByLabel('Adet').fill('900')
  await program.planned()
  await program.command('Paylaş')
  await page.goto(await linkOf(page))
  await page.locator('.dock-hands .main').click()
  await look(page)
  await page.locator('.dock-bar').getByRole('button', { name: 'Yükleme sırası' }).click()
  await look(page)
  await page.getByRole('button', { name: 'Yüklemeyi bitir' }).click()
  await look(page)
  await page.getByRole('button', { name: '2. araç' }).click()
  await look(page)
  await expect(page.getByRole('button', { name: /^2\. araç/ })).toHaveAttribute('aria-pressed', 'true')
})

test('closing the dock gives the focus back to the button that opened it', async ({ program, page }) => {
  await program.open()
  await program.planned()
  test.skip(program.phone, 'on a phone the dock is opened from the menu')
  const opener = page.locator('header').getByRole('button', { name: 'Depo modu' })
  await opener.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.dock-start')).toBeVisible()
  // The dock is painted a moment before it listens; it has taken the focus when it does.
  await expect(page.locator('.dock')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
})
