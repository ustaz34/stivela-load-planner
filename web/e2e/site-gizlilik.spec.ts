// The privacy page as a visitor finds it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

test('the opening page leads to the privacy page, and nothing is asked of another host', async ({ program, page }) => {
  const elsewhere: string[] = []
  page.on('request', r => { if (!r.url().startsWith(SITE) && !r.url().startsWith('blob:')) elsewhere.push(r.url()) })
  await program.open('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Gizlilik', exact: true }).click()
  await expect(page).toHaveURL(`${SITE}/gizlilik/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gizlilik')
  await program.fitsWidth()
  expect(elsewhere).toEqual([])
})
