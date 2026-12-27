import { expect, test } from './kit'

test('loose goods go on pallets, into the plan and back again', async ({ program, page }) => {
  await program.open()
  await program.planned()
  let list = await program.goods()
  await list.getByRole('button', { name: 'Kolileri palete diz' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('status')).toContainText(/\d+ palet/)
  await expect(sheet).not.toContainText('palete sığmıyor')
  const cards = sheet.locator('.pallets-list > li')
  expect(await cards.count()).toBeGreaterThan(5)
  await program.fitsWidth()

  // Every shirt is on some pallet: pieces per pallet times pallets of the kind.
  const shirts = await cards.evaluateAll(all => all.reduce((sum, li) => {
    const n = (s: string | null | undefined) => Number((s ?? '0').replace(/\D/g, ''))
    const row = [...li.querySelectorAll('span')].find(s => s.textContent!.includes('Tişört'))
    return sum + n(li.querySelector('strong')!.textContent) * n(row?.textContent?.split('×')[0])
  }, 0))
  expect(shirts).toBe(270)

  // Lower pallets, more of them.
  const total = async () => Number((await sheet.getByRole('status').innerText()).match(/([\d.]+) palet /)?.[1].replace('.', ''))
  const high = await total()
  await sheet.getByLabel(/^En yüksek boy/).fill('90')
  await expect.poll(total).toBeGreaterThan(high)
  await sheet.getByLabel(/^En yüksek boy/).fill('180')
  await expect.poll(total).toBe(high)

  await sheet.getByRole('button', { name: 'Paletleri listeye yaz' }).click()
  await expect(sheet).toHaveCount(0)
  await program.planned()
  await expect(program.panel).toContainText('Sorun bulunmadı')
  list = await program.goods()
  await expect(list.locator('.rows > li').first()).toContainText('Palet 1')

  // One pallet is taken apart, then all of it undone.
  await list.locator('.row-head').first().click()
  await expect(list.locator('.row-built .pile')).toBeVisible()
  await list.getByRole('button', { name: 'Paleti boz' }).click()
  await expect(list.locator('.rows > li').first()).toContainText('60 × 40 × 30 cm')
  await page.getByRole('button', { name: 'Geri al' }).first().click()
  await page.getByRole('button', { name: 'Geri al' }).first().click()
  await expect(list).toContainText('1.060 parça')
})

test('the warehouse sees how the pallets are stacked before the loading begins', async ({ program, page }) => {
  await program.open()
  await program.planned()
  const list = await program.goods()
  await list.getByRole('button', { name: 'Kolileri palete diz' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Paletleri listeye yaz' }).click()
  await program.planned()
  await program.command('Depo modu')
  await page.getByRole('button', { name: 'Türkçe' }).click()
  const way = page.getByRole('button', { name: /^Paletleri hazırlayın/ })
  await expect(way).toContainText('0 / 34')
  await way.click()
  const kinds = page.locator('.dock-stacks .dock-body > ol > li')
  const first = Number(await kinds.first().locator('output').innerText())
  await kinds.first().getByRole('button').click()
  await expect(kinds.first().locator('.dock-build')).toHaveCount(0)
  await program.fitsWidth()
  // Escape leads back to the first screen, not out of the dock.
  await page.keyboard.press('Escape')
  await expect(way).toContainText(`${first} / 34`)
  await page.getByText('Kasa temiz ve kuru').click()
  await page.getByText('Taban, duvarlar ve kapılar sağlam').click()
  await page.getByRole('button', { name: 'Yüklemeye başla' }).click()
  await expect(page.locator('.dock-on')).toBeVisible()
  await expect(page.locator('.dock-info')).toContainText('palet')
})
