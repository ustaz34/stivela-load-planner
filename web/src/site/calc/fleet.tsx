// Vehicles a visitor can choose from: those of the program's library, by their ids.
import { underLaw } from '../../data/legal'
import { LEGAL } from '../../data/rules'
import { fromLibrary, LIBRARY } from '../../data/vehicles'
import { lang, strings } from '../../i18n'
import type { Vehicle } from '../../model'

const words = strings({
  tr: { groups: { container: 'Konteyner', semi: 'TIR', rigid: 'Kamyon', van: 'Panelvan' } },
  en: { groups: { container: 'Container', semi: 'Semi-trailer', rigid: 'Truck', van: 'Van' } },
  de: { groups: { container: 'Container', semi: 'Sattelauflieger', rigid: 'Lkw', van: 'Transporter' } },
})

/** As it stands in the library. */
export function listed(id: string): Vehicle {
  const e = LIBRARY.find(e => e.vehicle.id === id)
  if (!e) throw new Error(`no vehicle "${id}"`)
  return fromLibrary(e, lang.value)
}
/** With the weight limits of the road, as the program plans it. Ask the engine with this one. */
export const vehicle = (id: string): Vehicle => underLaw(listed(id), LEGAL)

/** A list to choose from, in groups of one kind each, in the order of `ids`. */
export function PickVehicle({ label, value, ids, onChange, wide }: { label: string; value: string; ids: readonly string[]; onChange: (id: string) => void; wide?: boolean }) {
  const all = ids.map(vehicle), kinds = [...new Set(all.map(v => v.kind))]
  return (
    <label class={`field${wide ? ' wide' : ''}`}>
      <span class="label">{label}</span>
      <select value={value} onChange={e => onChange(e.currentTarget.value)}>
        {kinds.map(k => (
          <optgroup key={k} label={words().groups[k]}>
            {all.filter(v => v.kind === k).map(v => <option key={v.id} value={v.id} selected={v.id === value}>{v.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}
