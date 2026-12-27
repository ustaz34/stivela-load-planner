// Which vehicles the shipment may use: the library, own vehicles, and their measurements.
import { useEffect, useRef, useState } from 'preact/hooks'
import { fromLibrary, LIBRARY, type LibraryEntry } from '../../data/vehicles'
import { cubic, kg, metres } from '../../format'
import { lang } from '../../i18n'
import type { Vehicle, VehicleKind } from '../../model'
import { doc, edit, newId } from '../../state/doc'
import { toast } from '../../state/ui'
import { dropVehicle, ownVehicles, saveVehicle } from '../../state/vehicles'
import '../../styles/vehicles.css'
import { Button, Sheet } from '../primitives'
import { VehicleForm } from '../vehicles/form'
import { LONGEST, Silhouette } from '../vehicles/silhouette'
import { words } from '../vehicles/words'

const KINDS: VehicleKind[] = ['semi', 'container', 'rigid', 'van']

interface Editing { vehicle: Vehicle; /** Place in the fleet that is being changed. */ at: number | null }

export default function Vehicles({ onClose }: { onClose: () => void }) {
  const w = words()
  const [editing, setEditing] = useState<Editing | null>(null)
  if (editing) return <VehicleForm start={editing.vehicle} onBack={() => setEditing(null)} onClose={onClose} onSave={v => {
    saveVehicle(v)
    const at = editing.at
    edit(d => ({ ...d, fleet: at === null ? [{ vehicle: v, count: null, cost: d.fleet[0]?.cost ?? 0 }] : d.fleet.map((f, i) => (i === at ? { ...f, vehicle: v } : f)) }))
    setEditing(null)
  }} />
  const fleet = doc.value.fleet
  const uses = (id: string) => fleet.some(f => f.vehicle.id === id)
  const use = (v: Vehicle) => { edit(d => ({ ...d, fleet: [{ vehicle: v, count: null, cost: d.fleet[0]?.cost ?? 0 }] })); onClose() }
  const add = (v: Vehicle) => edit(d => ({ ...d, fleet: [...d.fleet, { vehicle: v, count: null, cost: d.fleet[0]?.cost ?? 0 }] }))
  /** A changed library vehicle becomes one of the user's own. */
  const change = (v: Vehicle, at: number | null) => setEditing({ at, vehicle: LIBRARY.some(e => e.vehicle.id === v.id) ? { ...v, id: newId() } : v })
  const row = (v: Vehicle, o: { entry?: LibraryEntry; own?: boolean } = {}) => (
    <li key={v.id} class={uses(v.id) ? 'on' : ''}>
      <Row v={v} note={o.entry?.assumed && w.assumed} />
      <div class="veh-act">
        {o.own && <Button icon="trash" look="bare" small label={`${w.drop}: ${v.name}`} onClick={() => { dropVehicle(v.id); toast(w.dropped(v.name), { action: { label: w.undo, run: () => saveVehicle(v) } }) }} />}
        <Button icon="edit" look="bare" small label={`${w.edit}: ${v.name}`} onClick={() => change(v, null)} />
        {uses(v.id)
          ? <span class="veh-used">{w.inUse}</span>
          : <><Button icon="plus" small label={`${w.also}: ${v.name}`} onClick={() => add(v)} /><Button small onClick={() => use(v)}>{w.use}</Button></>}
      </div>
    </li>
  )
  return (
    <Sheet title={w.title} width={820} onClose={onClose} footer={<><Button icon="edit" class="veh-define" onClick={() => setEditing({ at: null, vehicle: { ...fromLibrary(LIBRARY[0], lang.value), ...(fleet[0]?.vehicle ?? {}), id: newId(), name: w.form.own } })}>{w.define}</Button><Button look="main" onClick={onClose}>{w.done}</Button></>}>
      <section class="veh">
        <h3>{w.used}</h3>
        <ul>
          {fleet.map((f, i) => (
            <li key={f.vehicle.id + i} class="on">
              <Row v={f.vehicle} />
              <div class="veh-act">
                <Button icon="edit" look="bare" small label={`${w.edit}: ${f.vehicle.name}`} onClick={() => change(f.vehicle, i)} />
                {fleet.length > 1 && <Button icon="close" small label={`${w.remove}: ${f.vehicle.name}`} onClick={() => edit(d => ({ ...d, fleet: d.fleet.filter((_, k) => k !== i) }))} />}
              </div>
            </li>
          ))}
        </ul>
        <p class="hint">{fleet.length > 1 ? w.usedMany : w.usedOne}</p>
      </section>
      {ownVehicles.value.length > 0 && <section class="veh"><h3>{w.groups.own}</h3><ul>{ownVehicles.value.map(v => row(v, { own: true }))}</ul></section>}
      {KINDS.map(k => (
        <section class="veh" key={k}>
          <h3>{w.groups[k]}</h3>
          <ul>{LIBRARY.filter(e => e.vehicle.kind === k).map(e => row(fromLibrary(e, lang.value), { entry: e }))}</ul>
        </section>
      ))}
      <p class="hint">{w.source}</p>
    </Sheet>
  )
}

function Row({ v, note }: { v: Vehicle; note?: string | false }) {
  const w = words()
  const box = useRef<HTMLDivElement>(null)
  const [px, setPx] = useState(0)
  useEffect(() => { setPx(box.current!.clientWidth) }, [])
  return (
    <>
      <div class="veh-pic" ref={box}>{px > 0 && <Silhouette v={v} k={px / LONGEST} />}</div>
      <div class="veh-text">
        <strong>{v.name}</strong>
        <span class="n">{metres(v.inner[0])} × {metres(v.inner[1])} × {metres(v.inner[2])}, {cubic((v.inner[0] * v.inner[1] * v.inner[2]) / 1e9)}, {kg(v.payload)}</span>
        {v.door && (v.door[1] < v.inner[2] || v.door[0] < v.inner[1]) && <span class="n quiet">{w.door(metres(v.door[0]), metres(v.door[1]))}</span>}
        {note && <span class="veh-note">{note}</span>}
      </div>
    </>
  )
}
