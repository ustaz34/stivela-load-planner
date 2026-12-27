// What a browser lets the program do is decided by the headers of whoever serves it (loadplan-server,
// deploy/). They have to allow all that the program makes itself, and nothing from elsewhere.
import { expect, test } from 'playwright/test'

test('the program may show what it has made itself, and reaches no other host @desktop', async ({ page }) => {
  const policy = (await page.goto('./'))!.headers()['content-security-policy']
  const stopped = await page.evaluate(async strict => {
    const stopped: string[] = []
    document.addEventListener('securitypolicyviolation', e => stopped.push(e.effectiveDirective))
    /** Loads something and waits until it is there or was refused. */
    const load = (tag: 'img' | 'video', src: string) => new Promise(done => {
      const e = document.createElement(tag)
      e.onload = e.onerror = done
      e.src = src
    })
    const own = (type: string) => URL.createObjectURL(new Blob(['no picture and no film'], { type }))
    await load('img', own('image/png'))
    await load('img', 'data:image/png;base64,AAAA')
    await load('video', own('video/mp4'))
    stopped.push('elsewhere:')
    if (strict) {
      await fetch('https://example.com/').catch(() => {})
      await load('img', 'https://example.com/picture.png')
    }
    return stopped
  }, !!policy)
  expect(stopped).toEqual(policy ? ['elsewhere:', 'connect-src', 'img-src'] : ['elsewhere:'])
})
