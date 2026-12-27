import { effect } from '@preact/signals'
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
vi.stubGlobal('window', globalThis)
const { doc, edit, emptyDoc, load, undo } = await import('../src/state/doc')

describe('filling in the papers', () => {
  it('leaves the load as it is, so nothing is planned or drawn again', () => {
    doc.value = emptyDoc([])
    let seen = 0
    const stop = effect(() => { load.value; seen++ })
    const before = load.value
    for (const v of ['3', '34', '34 A']) edit(d => ({ ...d, papers: { ...d.papers, plate: v } }), 'papers.plate')
    edit(d => ({ ...d, securing: { stf: 300 } }))
    expect(load.value).toBe(before)
    expect(seen).toBe(1)
    edit(d => ({ ...d, name: 'Köln' }))
    expect(load.value.name).toBe('Köln')
    edit(d => ({ ...d, legal: 'TR' as const, stops: [{ name: 'A' }] }))
    expect(load.value.stops).toHaveLength(1)
    expect(seen).toBe(3)
    undo()
    expect(load.value.stops).toHaveLength(0)
    stop()
  })
})
