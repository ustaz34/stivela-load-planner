import { readFileSync } from 'node:fs'
import { expect, Program, test } from './kit'

test('a plan sent by link arrives as it was and stays so', async ({ program, page, browser }) => {
  await program.open()
  await program.planned()
  const sent = await program.blocks()
  await program.command('Paylaş')
  const field = page.getByRole('dialog').locator('input[readonly]')
  await expect(field).toHaveValue(/#y=/)
  const link = await field.inputValue()

  const other = await browser.newContext({ locale: 'tr-TR', viewport: { width: 1360, height: 820 } }), there = await other.newPage(), theirs = new Program(there, false)
  await there.goto(link)
  await expect(there.locator('.dock')).toContainText('Tenteli TIR 13,6 m')
  await there.getByRole('button', { name: /programında aç/ }).first().click()
  await theirs.planned()
  expect(await theirs.blocks()).toEqual(sent)
  // Nobody searches for another plan in the meantime.
  await there.waitForTimeout(3000)
  expect(await theirs.blocks()).toEqual(sent)
  await other.close()
})

test('a link from the site opens its plan in the program at once, in the language of the site @desktop', async ({ program, page, browser }) => {
  await program.open()
  await program.planned()
  const sent = await program.blocks()
  await program.command('Paylaş')
  const field = page.getByRole('dialog').locator('input[readonly]')
  await expect(field).toHaveValue(/#y=/)
  const link = (await field.inputValue()).replace('#y=', '#p=')

  // A visitor whose browser speaks German comes from a page in Turkish.
  const other = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 820 } }), there = await other.newPage(), theirs = new Program(there, false)
  await there.goto(link)
  await expect(there.locator('html')).toHaveAttribute('lang', 'tr')
  await expect(there.locator('.dock')).toHaveCount(0)
  await theirs.planned()
  expect(await theirs.blocks()).toEqual(sent)
  expect(new URL(there.url()).hash).toBe('')
  await other.close()
})

test('a shipment saved as a file opens again with its plan @desktop', async ({ program, page }) => {
  await program.open()
  await program.planned()
  const saved = await program.blocks()
  await program.command('Paylaş')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Dosyayı kaydet' }).click()])
  const path = await file.path()
  expect(JSON.parse(readFileSync(path, 'utf8')).plan).toBeTruthy()
  await page.keyboard.press('Escape')
  await program.menu('Dosyalar')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('dialog').getByRole('button', { name: 'Dosyadan aç' }).click()])
  await chooser.setFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(path) })
  await program.planned()
  expect(await program.blocks()).toEqual(saved)
})
