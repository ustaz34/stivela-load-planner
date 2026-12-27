// The load plan from the window to the file, as somebody at the gate gets it.
import { readFileSync } from 'node:fs'
import { expect, test } from './kit'

test('prints the shipment: preview, then a PDF of the same pages', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.command('Rapor al')
  const window = page.getByRole('dialog')
  await expect(window.locator('.rep-turn')).toContainText(/Sayfa 1 \/ \d+/, { timeout: 30_000 })
  const pages = +(await window.locator('.rep-turn').innerText()).match(/\/ (\d+)/)![1]
  await window.getByRole('textbox', { name: 'Sevkiyat no' }).fill('SVK-42')
  const saved = page.waitForEvent('download')
  await window.getByRole('button', { name: 'PDF indir' }).click()
  const file = await saved
  // Without a UTF-8 locale the browser calls every file with other letters "download".
  expect(file.suggestedFilename()).toMatch(/^download$|SVK-42.*\.pdf$/)
  await expect(window.page().locator('.toast, [role=status]').filter({ hasText: /SVK-42.*\.pdf kaydedildi/ }).first()).toBeVisible()
  const pdf = readFileSync(await file.path())
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(pages)
  await program.fitsWidth()
})

test('the straps are on paper without anybody asking for them, their formulas only on request', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.command('Rapor al')
  const window = page.getByRole('dialog'), turn = window.locator('.rep-turn'), part = (name: string | RegExp) => window.locator('.rep-parts').getByRole('checkbox', { name })
  await expect(part('Yük bağlama')).toBeChecked({ timeout: 30_000 })
  await expect(part(/formülleriyle/)).not.toBeChecked()
  const pages = async () => +(await turn.innerText()).match(/\/ (\d+)/)![1]
  await expect(turn).toContainText(/Sayfa 1 \/ \d+/, { timeout: 30_000 })
  const short = await pages()
  await part(/formülleriyle/).check()
  await expect.poll(pages).toBeGreaterThan(short)
})
