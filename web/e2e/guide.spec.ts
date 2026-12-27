// The user guide opens at the chapter about what is on screen.
import { expect, test } from './kit'

test('the guide begins with the open panel and leads through its chapters', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.tab('Bağlama').click()
  if (program.phone) await program.menu('Kılavuz')
  else await page.keyboard.press('F1')
  const sheet = page.getByRole('dialog', { name: /kılavuzu$/ }), title = sheet.getByRole('heading', { level: 3 })
  await expect(title).toHaveText('Kaç kayış gerekir')
  await sheet.getByRole('button', { name: 'Sonraki' }).click()
  await expect(title).toHaveText('Koli ölçüsünü değiştirmek')
  if (program.phone) await sheet.getByRole('combobox', { name: 'Konular' }).selectOption('keys')
  else await sheet.getByRole('navigation', { name: 'Konular' }).getByRole('button', { name: 'Klavye' }).click()
  await expect(title).toHaveText('Klavye')
  await expect(sheet.getByRole('button', { name: 'Sonraki' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
})
