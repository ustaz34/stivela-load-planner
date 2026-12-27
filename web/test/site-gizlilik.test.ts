// The privacy page promises that nothing is sent and nobody is counted. These tests look
// whether the code of program and site keeps to it.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readdirSync, readFileSync } from 'node:fs'
import { h } from 'preact'
import { renderToString } from 'preact-render-to-string'
import { expect, it } from 'vitest'
import page from '../src/site/pages/gizlilik/page'

const text = renderToString(h(page.tr.Body, {})).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const code = (readdirSync('src', { recursive: true }) as string[]).filter(f => /\.tsx?$/.test(f)).map(f => [f, readFileSync(`src/${f}`, 'utf8') as string] as const)

it('says that nothing leaves the device', () => {
  expect(text).toContain('hiçbir sunucuya gönderilmez')
  expect(text).toContain('Çerez kullanılmaz')
})

it('is kept: no cookie, no beacon, no request that carries something away', () => {
  for (const [file, s] of code) expect(s, file).not.toMatch(/document\.cookie|sendBeacon|XMLHttpRequest|new WebSocket|method: *'(POST|PUT)'/)
})
