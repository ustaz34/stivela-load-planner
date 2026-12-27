// The first visit: what is on the screen is a sample, and the tour shows the place.
import type { Page } from 'playwright/test'
import { expect, SITE, test } from './kit'

test.use({ newcomer: true })

const card = (page: Page) => page.locator('.tour-card')
const press = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true }).click()

test('a first visit is told that the load is a sample, a second one is not', async ({ program, page }) => {
  await program.open()
  await expect(card(page)).toContainText('Ekrandaki yük bir örnek')
  await expect(card(page)).toContainText('1.060 parçalık')
  await program.fitsWidth()
  await press(page, 'Örneğe bakayım')
  await expect(card(page)).toHaveCount(0)
  await program.planned()
  await page.reload()
  await program.planned()
  await expect(card(page)).toHaveCount(0)
})

test('the tour lights up one part after the other, and its card never covers it', async ({ program, page }) => {
  await program.open()
  await press(page, 'Programı gezdir')
  for (let i = 1; i <= 7; i++) {
    await expect(card(page)).toContainText(`${i} / 7`)
    await expect(page.locator('.tour-lit')).toBeVisible()
    // It glides from one place to the next.
    await expect.poll(async () => {
      const [a, b] = await Promise.all([page.locator('.tour-lit').boundingBox(), card(page).boundingBox()]), v = page.viewportSize()!
      const covered = Math.max(0, Math.min(a!.x + a!.width, b!.x + b!.width) - Math.max(a!.x, b!.x)) * Math.max(0, Math.min(a!.y + a!.height, b!.y + b!.height) - Math.max(a!.y, b!.y))
      return covered < 40 && b!.x >= 0 && b!.y >= 0 && b!.x + b!.width <= v.width && b!.y + b!.height <= v.height
    }, { message: `stop ${i}` }).toBe(true)
    await program.fitsWidth()
    await press(page, 'İleri')
  }
  await expect(card(page)).toContainText('Sıra sizde')
  await press(page, 'Hazır listem var')
  await expect(page.getByRole('dialog', { name: /Excel/ })).toBeVisible()
})

test('the keys lead through the tour and out of it, and the menu brings it back', async ({ program, page }) => {
  await program.open()
  await expect(card(page).getByRole('button', { name: 'Programı gezdir' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(card(page)).toContainText('1 / 7')
  await page.keyboard.press('ArrowRight')
  await expect(card(page)).toContainText('2 / 7')
  await page.keyboard.press('ArrowLeft')
  await expect(card(page)).toContainText('1 / 7')
  // Going back twice is pressing the same button twice.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await card(page).getByRole('button', { name: 'Geri' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(card(page)).toContainText('2 / 7')
  await page.keyboard.press('ArrowLeft')
  // The focus stays in the card, and the page behind it is out of reach.
  expect(await page.locator('.app').evaluate(e => (e as HTMLElement).inert)).toBe(true)
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('.tour-card'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Menü' })).toBeFocused()
  await program.menu('Programı gezdir')
  await expect(card(page)).toContainText('1 / 7')
  await press(page, 'Turu bitir')
  // The tab that was open is open again.
  await expect(program.tab('Özet')).toHaveAttribute('aria-selected', 'true')
})

test('starting empty opens the first row, and one step back brings the sample', async ({ program, page }) => {
  await program.open()
  await press(page, 'Elle yazacağım')
  await expect(page.getByText('Boş sevkiyat açıldı')).toBeVisible()
  await expect(page.locator('.left .row')).toHaveCount(1)
  await expect(program.field('Uzunluk')).toBeVisible()
  await expect(page.locator('.goods-sample')).toHaveCount(0)
  await page.locator('.toast').getByRole('button', { name: 'Geri al' }).click()
  await expect(page.locator('.left .row')).toHaveCount(6)
  await expect(page.locator('.goods-sample')).toContainText('Bu bir örnek yük.')
})

test('a hurried second press begins only one empty shipment', async ({ program, page }) => {
  await program.open()
  await press(page, 'Örneğe bakayım')
  await program.goods()
  // Twice before anything can have come of the first.
  await page.locator('.goods-sample button').evaluate((b: HTMLElement) => { b.click(); b.click() })
  await expect(page.locator('.left .row')).toHaveCount(1)
  await expect(page.locator('.toast')).toHaveCount(1)
  await page.locator('.toast').getByRole('button', { name: 'Geri al' }).click()
  await expect(page.locator('.left .row')).toHaveCount(6)
})

test.describe('on a lost line', () => {
  // The offline copy would step in for the part that does not come.
  test.use({ serviceWorkers: 'block' })
  // Without "program": the refused part leaves an error in the console, as it should.
  test('without a line the empty start says why it does not come @desktop', async ({ page }) => {
    await page.goto('./')
    await expect(card(page)).toBeVisible()
    await page.route(/\/library-.*\.js/, r => r.abort())
    await press(page, 'Elle yazacağım')
    await expect(page.locator('.toast.error')).toBeVisible()
    await expect(page.locator('.left .row')).toHaveCount(6)
  })
})

test('goods written over the sample are no sample any more, and a late welcome keeps silent @desktop', async ({ program, page }) => {
  await program.open()
  await press(page, 'Örneğe bakayım')
  await page.locator('.left .row-head').first().click()
  await program.field('Ad').fill('Seramik')
  await expect(page.locator('.goods-sample')).toHaveCount(0)
  await page.waitForTimeout(600)
  await page.evaluate(() => localStorage.removeItem('loadplan.tour'))
  await page.reload()
  await program.planned()
  await expect(card(page)).toHaveCount(0)
})

test('with goods of one’s own the tour ends without offering an empty start @desktop', async ({ program, page }) => {
  await program.open()
  await press(page, 'Elle yazacağım')
  await expect(page.locator('.left .row')).toHaveCount(1)
  await program.menu('Programı gezdir')
  // Nothing is loaded yet, so there is no loading order to show.
  await expect(card(page)).toContainText('1 / 6')
  for (let i = 0; i < 6; i++) await press(page, 'İleri')
  await expect(card(page)).toContainText('Hepsi bu kadar')
  await expect(card(page).getByRole('button')).toHaveCount(1)
})

test('a list pasted over the welcome is taken @desktop', async ({ program, page }) => {
  await program.open()
  await expect(card(page)).toBeVisible()
  await page.evaluate(() => {
    const d = new DataTransfer()
    d.setData('text/plain', 'Ürün\tBoy\tEn\tYükseklik\tKg\tAdet\nKutu\t60\t40\t40\t12\t20')
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))
  })
  await expect(card(page)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toContainText('Kutu')
})

test('who comes from the site to paste a list is not stopped by the welcome', async ({ program, page }) => {
  await program.open('./#liste')
  await expect(page.getByRole('dialog', { name: /Excel/ })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
})

test.describe('on the site', () => {
  test.use({ baseURL: SITE })
  test('the load of the opening page is nobody’s shipment and brings no welcome', async ({ program, page }) => {
    await program.open('/')
    await expect(page.locator('.hero-live')).toContainText('1.060')
    await expect(card(page)).toHaveCount(0)
  })
})
