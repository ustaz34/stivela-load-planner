// The list of files that work without internet, made during the build.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
// @ts-expect-error: the types here are those of a browser, not of Node.
import { tmpdir } from 'node:os'
// @ts-expect-error: the types here are those of a browser, not of Node.
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { offline } from '../tools/offline'

it('keeps files in folders of the public directory, and the folders do not stop the build', () => {
  const still = mkdtempSync(join(tmpdir(), 'still-'))
  try {
    mkdirSync(join(still, 'empty'))
    mkdirSync(join(still, 'papers'))
    writeFileSync(join(still, 'icon.svg'), '<svg/>')
    writeFileSync(join(still, 'papers/terms.txt'), 'text')
    const out: Record<string, string> = {}
    const plugin = offline({ name: 'N', about: 'A', extension: '.n' }) as any
    plugin.configResolved({ publicDir: still, mode: 'production' })
    plugin.generateBundle.handler.call({ emitFile: (f: { fileName: string; source: string }) => { out[f.fileName] = f.source } }, {}, {
      'index.html': { type: 'asset', source: '<p>' }, 'assets/a.js': { type: 'chunk', code: '1' }, 'assets/a.js.map': { type: 'asset', source: '{}' }, 'assets/rapier-1.js': { type: 'chunk', code: '2' },
    })
    const lists = [...out['sw.js'].matchAll(/\[("[^\]]*")\]/g)].map(m => JSON.parse(m[0]))
    expect(lists).toContainEqual(['assets/a.js', 'icon.svg', 'index.html', 'manifest.json', 'papers/terms.txt'])
    expect(lists).toContainEqual(['assets/rapier-1.js'])
  } finally { rmSync(still, { recursive: true }) }
})
