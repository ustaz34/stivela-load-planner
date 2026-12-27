// The loading video: made where there is a 3D view, and a plain reason where there is none.
import { expect, test } from './kit'

test('without a 3D view the loading video says why there is none', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await program.menu('Yükleme videosu')
  const sheet = page.getByRole('dialog', { name: 'Yükleme videosu' })
  await expect(sheet.getByRole('alert')).toContainText('3B görünüm açılamadığı için')
  await expect(sheet.getByRole('button', { name: 'Videoyu hazırla' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
})

test('the loading video grows on screen and can be called off @3d', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await page.getByRole('region', { name: 'Yükleme sırası' }).getByRole('button', { name: 'Yükleme videosu' }).click()
  const sheet = page.getByRole('dialog', { name: 'Yükleme videosu' }), picture = sheet.getByRole('img', { name: 'Videodan bir görüntü' })
  await sheet.getByRole('button', { name: 'Dikey' }).click()
  // Not an empty picture: the card with the goods at the bottom is white, the ground is blue.
  await expect.poll(() => picture.evaluate((c: HTMLCanvasElement) => [c.width, c.height, ...c.getContext('2d')!.getImageData(360, 1050, 1, 1).data.slice(0, 3)]), { timeout: 60_000 }).toEqual([720, 1280, 255, 255, 255])
  await sheet.getByRole('button', { name: 'Videoyu hazırla' }).click()
  await expect(sheet.getByRole('button', { name: 'Dikey' })).toBeDisabled()
  await expect.poll(() => sheet.getByRole('progressbar').evaluate((p: HTMLProgressElement) => p.value), { timeout: 200_000 }).toBeGreaterThan(0.01)
  await sheet.getByRole('button', { name: 'Vazgeç' }).click()
  await expect(sheet.getByRole('button', { name: 'Videoyu hazırla' })).toBeEnabled()
  await expect(sheet.getByRole('alert')).toHaveCount(0)
})
