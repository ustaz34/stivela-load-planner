// Tests in a real browser, on the built pages:
//   npm run site && npm run e2e             everything
//   npm run e2e -- --project=phone          only the phone
//   npm run e2e -- --project=3d             the few that need the 3D view, slow without a GPU
// "npm run build" is enough for the program alone; e2e/site*.spec.ts need the site.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { existsSync } from 'node:fs'
import { defineConfig, devices } from 'playwright/test'
import { SITE } from './e2e/kit'

const PORT = Number(process.env.PORT ?? 4173)
// Drawing 3D in software takes most of the time and tells nothing about the rest.
const flat = { launchOptions: { args: ['--disable-gpu', '--disable-3d-apis'] } }

export default defineConfig({
  testDir: 'e2e',
  outputDir: '../target/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', contextOptions: { reducedMotion: 'reduce' }, screenshot: 'only-on-failure' },
  webServer: [
    { command: `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`, url: `http://127.0.0.1:${PORT}`, reuseExistingServer: true },
    ...(existsSync('dist-site/index.html') ? [{ command: `node ../deploy/open.mjs dist-site ${new URL(SITE).port}`, url: SITE, reuseExistingServer: true }] : []),
  ],
  projects: [
    { name: 'desktop', grepInvert: /@3d|@phone/, use: { viewport: { width: 1360, height: 820 }, ...flat } },
    { name: 'phone', grepInvert: /@3d|@desktop/, use: { ...devices['Pixel 7'], locale: 'tr-TR', ...flat } },
    { name: '3d', grep: /@3d/, timeout: 300_000, use: { viewport: { width: 1200, height: 760 }, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } } },
  ],
})
