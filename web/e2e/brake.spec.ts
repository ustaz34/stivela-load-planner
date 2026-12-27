import { expect, test, type Program } from './kit'

const pallets = (weight: number, qty: number) => ({
  name: 'Paletler', stops: [], items: [{ name: 'Deterjan', size: [1200, 800, 1500], weight, qty, kind: 'pallet' }],
  fleet: [{ count: 1, cost: 0, vehicle: { id: 't', name: 'Tenteli TIR', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], payload: 24500, tare: 6700, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 } } }],
})

/** Opens a shipment and starts the test with what the program suggests. */
const brake = async (program: Program, doc: ReturnType<typeof pallets> & { securing?: object }) => {
  const { page } = program
  await program.open()
  await program.menu('Dosyalar')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('dialog').getByRole('button', { name: 'Dosyadan aç' }).click()])
  await chooser.setFiles({ name: 'paletler.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) })
  await expect(page.locator('.sequence')).toContainText(`${doc.items[0].qty} parça`)
  await program.planned()
  await program.tab('Fren').click()
}
const start = (program: Program) => program.panel.getByRole('button', { name: 'Testi başlat' })
/** Pieces that shifted in every run, once all of them are computed. */
const shifted = async ({ page }: Program, runs: number) => {
  await expect(page.locator('.brake-runs b')).toHaveCount(runs, { timeout: 60_000 })
  return (await page.locator('.brake-runs b').allInnerTexts()).map(Number)
}

test('straps that find no lashing point: the test shows what holds instead and hands it to the calculation', async ({ program, page }) => {
  await brake(program, pallets(400, 33))
  await expect(program.panel).toContainText(/Hesap \d+ kayış istiyor, bu araçta ise en az 16 çift bağlama noktası beklenir\. Test 16 kayışla yapılır\. Hesaba göre yükü tutan çözüm de denenir:/)
  await start(program).click()
  expect(await shifted(program, 3)).toEqual([33, 0, 0])
  await expect(page.locator('.brake-verdict')).toHaveText(/^Testte 16 kayış yetti, hesaba göre yetmiyor\. Kayışsız 33 parçanın tümü yerinden oynadı\.$/)
  await expect(page.locator('.brake-why')).toContainText('Geçerli olan hesaptır.')
  await program.fitsWidth()

  // One tap puts a run on the stage; the slider goes through the time of all of them.
  const held = page.locator('.brake-runs button').last(), line = page.getByRole('slider', { name: 'Testin zamanı' })
  await held.click()
  await expect(held).toHaveAttribute('aria-pressed', 'true')
  await line.focus()
  await page.keyboard.press('End')
  await expect(line).toHaveAttribute('aria-valuenow', (await line.getAttribute('aria-valuemax'))!)
  await expect(page.locator('.brake-counts tbody tr').first().locator('td')).toHaveText(['33', '0', '0'])

  const [, straps] = (await held.innerText()).match(/(\d+)\s*kayış/)!
  await page.getByRole('button', { name: 'Bağlama hesabına aktar' }).click()
  await expect(page.locator('.lashing-verdict h2')).toHaveText(new RegExp(`^${straps} kayış gerekli`))
  await page.getByTitle('Geri al').click()
  await expect(page.locator('.lashing-verdict h2')).not.toHaveText(new RegExp(`^${straps} kayış`))
})

test('too few lashing points beside a short load are too few for the test as well', async ({ program }) => {
  await brake(program, { ...pallets(1000, 12), securing: { walls: 'none', mats: 'floor' } })
  await expect(program.panel).toContainText(/Hesap yükün üzerinden (\d+) kayış geçiriyor, yanına ise en çok 7 çift bağlama noktası düşüyor\. Test 7 kayışla yapılır\. Hesaba göre yükü tutan çözüm de denenir:/)
  await expect(program.panel).not.toContainText('Kayış sayısı ve yerleri Bağlama sekmesindeki hesaptan geliyor')
  // The lashing tab says the same of the same load.
  await program.tab('Bağlama').click()
  await expect(program.panel).toContainText(/Hesapça yükün üzerinden\s\d+\skayış geçmeli, yanına ise en çok\s7\sçift\sbağlama\snoktası düşer/)
})

test('a wall holds a few pallets when braking, only straps hold them in a bend, and the way back is clean', async ({ program, page }) => {
  await brake(program, pallets(300, 4))
  await start(program).click()
  expect(await shifted(program, 2)).toEqual([0, 0])
  await expect(page.locator('.brake-verdict')).toHaveText(/^Yük yerinde kaldı\. Ön duvar yükü tuttu\.$/)
  await page.locator('.brake-others').getByRole('button', { name: 'Sağ viraj' }).click()
  await expect(page.locator('.brake-top')).toContainText('Sağ viraj')
  expect(await shifted(program, 2)).toEqual([4, 0])
  await expect(page.locator('.brake-verdict')).toHaveText(/^\d+ kayış yükü yerinde tuttu\. Kayışsız 4 parçanın tümü yerinden oynadı\.$/)

  await page.getByRole('button', { name: 'Plana dön' }).click()
  await start(program).click()
  await page.getByRole('button', { name: /Vazgeç|Plana dön/ }).click()
  await expect(start(program)).toBeVisible()
})

test('of goods without a weight the test vouches for nothing', async ({ program, page }) => {
  await brake(program, pallets(0, 4))
  await expect(program.panel).toContainText('Ağırlığı girilmemiş kalem var: gerçekte daha çok kayış gerekebilir.')
  await expect(program.panel).not.toContainText('kayış gerekmiyor')
  await start(program).click()
  await expect(page.locator('.brake-verdict')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.brake .findings-line').first()).toContainText('Test o parçaları neredeyse ağırlıksız sayar; sonucuna güvenmeyin.')
  await program.fitsWidth()
})
