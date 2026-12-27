// The program about itself: reached with the keyboard alone, and the licences of all its parts.
import { LICENCE, SOURCE } from '../src/brand'
import { expect, test } from './kit'

test('the dialog about the program is read and left with the keyboard alone @desktop', async ({ program, page }) => {
  await program.open()
  const menu = page.getByRole('button', { name: 'Menü' }), dialog = page.getByRole('dialog')
  await menu.press('Enter')
  await page.locator('.menu-list').getByRole('button', { name: 'hakkında' }).press('Enter')
  await expect(dialog).toContainText('Sürüm')
  await expect(dialog.getByRole('link', { name: LICENCE.name })).toHaveAttribute('href', LICENCE.text)
  await expect(dialog.getByRole('link', { name: SOURCE.replace('https://', '') })).toHaveAttribute('href', SOURCE)
  await expect.poll(() => dialog.evaluate(d => d.contains(document.activeElement))).toBe(true)
  // Tab goes round inside, and past everything that opens.
  const stops: string[] = []
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => document.activeElement!.tagName))
  }
  expect(stops).toEqual(['BUTTON', 'A', 'A', 'SUMMARY', 'BUTTON', 'A'])
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(dialog.locator('li').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(menu).toBeFocused()
})

test('every part inside the program shows its licence', async ({ program, page }) => {
  await program.open()
  await program.menu('hakkında')
  await page.getByText('Açık kaynak parçaları').click()
  const parts = page.locator('.about-parts li')
  await expect(parts.filter({ hasText: 'preact' }).first()).toBeVisible()
  await parts.filter({ hasText: 'three' }).first().locator('summary').click()
  await expect(parts.locator('details[open] pre')).toContainText('Permission is hereby granted')
  await program.fitsWidth()
})
