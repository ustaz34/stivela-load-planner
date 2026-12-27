// "TIR, dorse ve kamyon ölçüleri": trailers at once, trucks and vans below.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/tir-dorse-olculeri/'

test('the sizes stand on the first screen, trucks and vans below', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.getByRole('rowheader', { name: 'İç boy, m' })).toBeInViewport()
  await expect(page.getByRole('cell', { name: '13,610' }).first()).toBeInViewport()
  await expect(page.getByRole('region', { name: 'Kamyon ölçüleri tablosu' }).locator('tbody tr')).toHaveCount(7)
  await expect(page.getByRole('region', { name: 'Panelvan ölçüleri tablosu' }).locator('tbody tr')).toHaveCount(8)
  await expect(page.locator('.outline svg')).toHaveCount(6)
  await expect(page.locator('body')).toContainText('16,50')
  await program.fitsWidth()
})

test('a table with room to spare keeps every name on one line @desktop', async ({ page }) => {
  for (const at of [PAGE, '/konteyner-olculeri/']) {
    await page.goto(at)
    await page.waitForFunction(() => document.documentElement.dataset.ready)
    const names = await page.locator('table.figures tbody tr > :first-child').evaluateAll(all => all.map(e => {
      const r = document.createRange()
      r.selectNodeContents(e)
      return { name: e.textContent!.trim(), lines: new Set([...r.getClientRects()].map(q => Math.round(q.top / 6))).size }
    }))
    expect(names.length).toBeGreaterThan(10)
    expect(names.filter(n => n.lines > 1)).toEqual([])
  }
})
