// Goods from a file or from the clipboard: first the list, then a look at what was read.
import { useEffect, useRef, useState } from 'preact/hooks'
import { open as sampleDoc, SAMPLES } from '../../data/demo'
import { Trouble, type Incoming, type TroubleCode } from '../../io/csv'
import { takeIn } from '../../io/intake'
import { fresh, isShipment, sampleOf, swap } from '../../io/library'
import { fileName, save } from '../../io/save'
import { makeXlsx, Tables, XLSX } from '../../io/tables'
import { doc, edit, undo, type Doc } from '../../state/doc'
import { chosen, chosenGroup, openDialog, toast } from '../../state/ui'
import '../../styles/table.css'
import { Icon } from '../icons'
import { Button, Sheet } from '../primitives'
import { Check, type Table, type Taken } from '../table/check'
import { opened } from '../table/opened'
import { words } from '../table/words'

const ACCEPT = `.xlsx,.xlsm,.xls,.xlsb,.ods,.csv,.tsv,.txt,.htm,.html,text/csv,${XLSX},application/vnd.ms-excel`

export default function Import({ text, html, file, onClose }: Incoming & { onClose: () => void }) {
  const w = words()
  const [table, setTable] = useState<Table | null>(null)
  const [busy, setBusy] = useState('')
  const [trouble, setTrouble] = useState<TroubleCode | null>(null)
  const worker = useRef<Tables | null>(null)

  const read = async (what: Incoming) => {
    if (what.file && isShipment(what.file.name)) { openDialog('files', { file: what.file }); return }
    // A worker of its own for every list: whatever the last one was still busy with is over.
    worker.current?.close()
    const tables = (worker.current = new Tables())
    setTable(null)
    setTrouble(null)
    setBusy(what.file?.name ?? w.pasted)
    const here = () => worker.current === tables
    try {
      const sheets = await tables.open(what)
      if (here()) setTable({ tables, title: what.file?.name.replace(/\.[^.]+$/, '') ?? '', sheets })
    } catch (e) {
      if (here()) setTrouble(e instanceof Trouble ? e.code : 'broken')
    }
    if (here()) setBusy('')
  }
  useEffect(() => { if (text || html || file) void read({ text, html, file }) }, [text, html, file])
  useEffect(() => () => { worker.current?.close(); worker.current = null }, [])

  // A list that takes the place of a sample is the beginning of a real shipment.
  const sample = sampleOf(doc.value, true), joined = sample ? fresh(doc.value) : doc.value

  const take = async ({ label, ...what }: Taken) => {
    const intake = { ...what, unnamed: w.unnamed, numbered: w.numbered }, name = [table!.title, label].filter(Boolean).join(', ').slice(0, 120)
    const start = (x: Doc) => (x.name || x.items.length ? x : { ...x, name })
    const pieces = what.goods.reduce((n, g) => n + g.qty, 0)
    if (sample) {
      const left = await swap(takeIn(start(joined), intake))
      opened(w.fresh(what.goods.length, pieces), left)
    } else {
      edit(x => takeIn(start(x), intake))
      chosen.value = chosenGroup.value = null
      toast(w.added(what.goods.length, pieces), { action: { label: w.undo, run: undo } })
    }
    onClose()
  }

  if (table) return <Check table={table} doc={joined} onTake={take} onClose={onClose} onBack={t => { setTable(null); setTrouble(t ?? null) }} />
  return (
    <Sheet title={w.title} width={820} onClose={onClose}>
      {trouble && <div class="findings-line error" role="alert"><Icon name="error" /><p>{w.trouble[trouble]}</p></div>}
      {busy ? <p class="table-wait" role="status">{w.reading(busy)}</p> : <Start read={read} />}
    </Sheet>
  )
}

function Start({ read }: { read: (what: Incoming) => void }) {
  const w = words()
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [over, setOver] = useState(false)
  return (
    <>
      <div class="table-start">
        <div class={over ? 'table-drop over' : 'table-drop'} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
          onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer?.files[0]; if (f) read({ file: f }) }}>
          <strong>{w.file}</strong>
          <span class="table-drag">{w.fileHint}</span>
          <Button look="main" icon="import" onClick={() => input.current!.click()}>{w.pick}</Button>
          <input ref={input} type="file" hidden accept={ACCEPT} onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) read({ file: f }) }} />
        </div>
        <div class="table-paste">
          <label class="field">
            <span class="label">{w.paste}</span>
            <textarea value={typed} placeholder={w.pasteHint} spellcheck={false} onInput={e => setTyped(e.currentTarget.value)}
              onPaste={e => { const c = e.clipboardData, t = c?.getData('text/plain') ?? ''; if (!typed && t.trim()) { e.preventDefault(); read({ text: t, html: c!.getData('text/html') }) } }} />
          </label>
          {typed.trim() && <Button look="main" onClick={() => read({ text: typed })}>{w.readIt}</Button>}
        </div>
      </div>
      <p class="hint">{w.note}</p>
      <Button icon="export" look="bare" class="table-sample" onClick={() => void sampleFile()}>{w.sample}</Button>
    </>
  )
}

/** A small list to fill in, with the headings the program knows best. */
export async function sampleFile() {
  const w = words(), r = w.roles, d = sampleDoc(SAMPLES[0])
  const columns = [{ title: r.name }, { title: w.qty, look: 'int' as const }, ...[r.length, r.width, r.height].map(t => ({ title: `${t} (cm)`, look: 'one' as const })), { title: `${w.weight} (kg)`, look: 'one' as const }, { title: r.stop }]
  // The stops in the order of unloading: that is how they are taken when the file comes back.
  const rows = [...d.items].sort((x, y) => x.stop - y.stop).map(i => [i.name, i.qty, ...i.size.map(v => v / 10), i.weight, d.stops[i.stop]?.name ?? ''])
  try {
    const name = fileName(w.sampleFile, 'xlsx')
    await save(name, await makeXlsx([{ name: w.sampleFile, columns, rows }], w.sampleFile), XLSX)
    toast(w.saved(name))
  } catch (e) {
    console.error(e)
    toast(w.notSaved, { tone: 'error' })
  }
}
