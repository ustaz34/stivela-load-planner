// Measurements of one vehicle, next to a drawing that follows every keystroke. The
// measurement being typed is marked in the drawing.
import { useEffect, useRef, useState } from 'preact/hooks'
import { cm } from '../../format'
import type { Axles, Body, Vehicle, VehicleKind } from '../../model'
import { layoutOf } from '../../scene/layout'
import { Button, NumberField, Select, Sheet, Text } from '../primitives'
import { Silhouette, type Mark } from './silhouette'
import { words } from './words'

type Semi = Extract<Axles, { type: 'semi' }>
type Rigid = Extract<Axles, { type: 'rigid' }>

const WALLS: Record<string, Omit<Body, 'mu'>> = {
  none: { front: 0, side: 0, rear: 0 },
  tiltL: { front: 0.4, side: 0, rear: 0.25 },
  boxL: { front: 0.4, side: 0.3, rear: 0.25 },
  xl: { front: 0.5, side: 0.4, rear: 0.3 },
  container: { front: 0.4, side: 0.6, rear: 0.4 },
}

/** Common values to start from; everything can be changed. */
const semi = (L: number): Semi => ({ type: 'semi', kingpin: Math.round(L * 0.1226), group: Math.round(L * 0.683), wheelbase: 3800, fifth: 770, tareSteer: 5320, tareDrive: 3500, tareGroup: 4830, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, tareKingpin: 1780, maxKingpin: 12000, maxGross: 40000, groupAxles: 3, driveAxles: 1 })
const rigid = (L: number): Rigid => ({ type: 'rigid', front: -500, rear: Math.round(L * 0.74), tareFront: 4055, tareRear: 3147, maxFront: 7500, maxRear: 11500, maxGross: 18000, frontAxles: 1, rearAxles: 1 })

export function VehicleForm({ start, onSave, onBack, onClose }: { start: Vehicle; onSave: (v: Vehicle) => void; onBack: () => void; onClose: () => void }) {
  const w = words(), t = w.form
  const [v, setV] = useState(start)
  const [focus, setFocus] = useState('')
  const [tried, setTried] = useState(false)
  const set = (part: Partial<Vehicle>) => setV(o => ({ ...o, ...part }))
  const inner = (i: number, x: number | null) => set({ inner: v.inner.map((o, k) => (k === i ? Math.round((x ?? 0) * 10) : o)) as Vehicle['inner'] })
  const door = (i: number, x: number | null) => {
    const d: [number, number] = [v.door?.[0] ?? v.inner[1], v.door?.[1] ?? v.inner[2]]
    d[i] = x === null ? v.inner[i + 1] : Math.round(x * 10)
    set({ door: d[0] >= v.inner[1] && d[1] >= v.inner[2] ? null : d })
  }
  const a = v.axles
  const semiSet = (part: Partial<Semi>) => set({ axles: { ...(a as Semi), ...part } })
  const rigidSet = (part: Partial<Rigid>) => set({ axles: { ...(a as Rigid), ...part } })
  const wrong = v.inner.some(n => n < 100) ? t.wrongInner
    : a.type === 'semi' && (a.group <= a.kingpin + 500 || a.wheelbase < 1000) ? t.wrongAxles
      : a.type === 'rigid' && a.rear <= a.front + 500 ? t.wrongRigid : ''
  const walls = Object.keys(WALLS).find(k => WALLS[k].front === v.body.front && WALLS[k].side === v.body.side && WALLS[k].rear === v.body.rear) ?? 'other'
  const wallOptions = [...Object.keys(WALLS), ...(walls === 'other' ? ['other'] : [])].map(k => [k, t.wall[k as keyof typeof t.wall]] as const)
  const kindChange = (kind: VehicleKind) => set({
    kind, look: kind === 'semi' || kind === 'rigid' ? v.look ?? 'tilt' : undefined,
    axles: kind === 'rigid' || kind === 'van' ? (a.type === 'rigid' ? a : { type: 'none' }) : a.type === 'semi' ? a : { type: 'none' },
  })
  /** Marks the measurement in the drawing while its field has the focus. */
  const at = (name: string) => ({ onFocusIn: () => setFocus(name) })
  const n = (label: string, value: number, change: (x: number) => void, unit = 'kg', min = 0) => <NumberField label={label} unit={unit} value={value} min={min} max={200000} onChange={x => change(x ?? 0)} />
  const c = (label: string, value: number, change: (x: number) => void, min = 0) => <NumberField label={label} unit="cm" digits={1} value={value / 10} min={min} max={10000} onChange={x => change(Math.round((x ?? 0) * 10))} />
  return (
    <Sheet title={t.title} width={720} onClose={onClose} footer={<>
      {tried && wrong && <p class="veh-wrong" role="alert">{wrong}</p>}
      <Button onClick={onBack}>{w.back}</Button>
      <Button look="main" onClick={() => { setTried(true); if (!wrong) onSave({ ...v, name: v.name.trim() || t.own }) }}>{w.save}</Button>
    </>}>
      <Drawing v={v} focus={focus} />
      <div class="form" style={{ '--cols': 2 }}>
        <Text wide label={t.name} value={v.name} onInput={name => set({ name })} />
        <Select label={t.kind} value={v.kind} options={(['semi', 'container', 'rigid', 'van'] as const).map(k => [k, t.kinds[k]] as const)} onChange={kindChange} />
        {v.kind === 'semi' || v.kind === 'rigid'
          ? <Select label={t.look} value={v.look ?? 'tilt'} options={(['tilt', 'box', 'reefer'] as const).map(k => [k, t.looks[k]] as const)} onChange={look => set({ look })} />
          : <Select label={t.walls} value={walls} options={wallOptions} onChange={k => WALLS[k] && set({ body: { ...v.body, ...WALLS[k] } })} />}
        {(v.kind === 'semi' || v.kind === 'rigid') && <Select wide label={t.walls} value={walls} options={wallOptions} onChange={k => WALLS[k] && set({ body: { ...v.body, ...WALLS[k] } })} />}
      </div>
      <fieldset class="veh-set">
        <legend>{t.inner}</legend>
        <div class="form" style={{ '--cols': 3 }}>
          <div {...at('length')}>{c(t.length, v.inner[0], x => inner(0, x / 10), 10)}</div>
          <div {...at('width')}>{c(t.width, v.inner[1], x => inner(1, x / 10), 10)}</div>
          <div {...at('height')}>{c(t.height, v.inner[2], x => inner(2, x / 10), 10)}</div>
          <div><NumberField label={t.doorW} unit="cm" digits={1} optional placeholder={t.open} min={10} max={v.inner[1] / 10} value={v.door ? v.door[0] / 10 : null} onChange={x => door(0, x)} /></div>
          <div><NumberField label={t.doorH} unit="cm" digits={1} optional placeholder={t.open} min={10} max={v.inner[2] / 10} value={v.door ? v.door[1] / 10 : null} onChange={x => door(1, x)} /></div>
          <div>{n(t.payload, v.payload, payload => set({ payload }), 'kg', 1)}</div>
        </div>
      </fieldset>
      <fieldset class="veh-set">
        <legend>{t.axles}</legend>
        <div class="form">
          <Select wide label={t.axles} value={a.type} options={([['none', t.axle.none], v.kind === 'rigid' || v.kind === 'van' ? ['rigid', t.axle.rigid] : ['semi', t.axle.semi]] as const)}
            onChange={type => set({ axles: type === 'semi' ? semi(v.inner[0]) : type === 'rigid' ? rigid(v.inner[0]) : { type: 'none' } })} />
        </div>
        {a.type === 'semi' && <>
          <p class="hint">{t.axleHint}</p>
          <div class="form" style={{ '--cols': 3 }}>
            <div {...at('kingpin')}>{c(t.kingpin, a.kingpin, kingpin => semiSet({ kingpin }), -1000)}</div>
            <div {...at('group')}>{c(t.group, a.group, group => semiSet({ group }))}</div>
            <div>{n(t.groupAxles, a.groupAxles ?? 3, x => semiSet({ groupAxles: Math.min(4, Math.max(1, x)) }), '', 1)}</div>
            <div {...at('wheelbase')}>{c(t.wheelbase, a.wheelbase, wheelbase => semiSet({ wheelbase }))}</div>
            <div {...at('fifth')}>{c(t.fifth, a.fifth, fifth => semiSet({ fifth }), -200)}</div>
            <div>{n(t.driveAxles, a.driveAxles ?? 1, x => semiSet({ driveAxles: Math.min(3, Math.max(1, x)) }), '', 1)}</div>
          </div>
          <Weights rows={[
            [t.steer, a.tareSteer, x => semiSet({ tareSteer: x }), a.maxSteer, x => semiSet({ maxSteer: x })],
            [t.drive, a.tareDrive, x => semiSet({ tareDrive: x }), a.maxDrive, x => semiSet({ maxDrive: x })],
            [t.trailer, a.tareGroup, x => semiSet({ tareGroup: x }), a.maxGroup, x => semiSet({ maxGroup: x })],
          ]} />
          <div class="form">
            {n(t.gross, a.maxGross, maxGross => semiSet({ maxGross }))}
            <NumberField label={t.pin} unit="kg" optional placeholder={t.noLimit} value={a.maxKingpin ?? null} max={50000} onChange={maxKingpin => semiSet({ maxKingpin })} />
          </div>
        </>}
        {a.type === 'rigid' && <>
          <p class="hint">{t.axleHint}</p>
          <div class="form">
            <div {...at('front')}>{c(t.front, a.front, front => rigidSet({ front }), -1000)}</div>
            <div {...at('rear')}>{c(t.rear, a.rear, rear => rigidSet({ rear }))}</div>
            <div>{n(t.frontAxles, a.frontAxles ?? 1, x => rigidSet({ frontAxles: Math.min(2, Math.max(1, x)) }), '', 1)}</div>
            <div>{n(t.rearAxles, a.rearAxles ?? 1, x => rigidSet({ rearAxles: Math.min(3, Math.max(1, x)) }), '', 1)}</div>
          </div>
          <Weights rows={[
            [t.frontAxle, a.tareFront, x => rigidSet({ tareFront: x }), a.maxFront, x => rigidSet({ maxFront: x })],
            [t.rearAxle, a.tareRear, x => rigidSet({ tareRear: x }), a.maxRear, x => rigidSet({ maxRear: x })],
          ]} />
          <div class="form">{n(t.gross, a.maxGross, maxGross => rigidSet({ maxGross }))}</div>
        </>}
      </fieldset>
      <fieldset class="veh-set">
        <legend>{t.blocked}</legend>
        <p class="hint">{t.blockedHint}</p>
        {v.blocked.map((b, i) => {
          const put = (k: number) => (x: number) => set({ blocked: v.blocked.map((o, j) => (j === i ? (o.map((q, m) => (m === k ? x : q)) as typeof o) : o)) })
          return (
            <div class="veh-block" key={i}>
              <div class="form" style={{ '--cols': 3 }}>
                {[t.x, t.y, t.z, t.length, t.width, t.height].map((l, k) => <div key={k}>{c(l, b[k], put(k))}</div>)}
              </div>
              <Button icon="trash" look="bare" small label={w.drop} onClick={() => set({ blocked: v.blocked.filter((_, j) => j !== i) })} />
            </div>
          )
        })}
        <Button icon="plus" small onClick={() => set({ blocked: [...v.blocked, [0, 0, 0, 500, Math.min(500, v.inner[1]), 300]] })}>{t.addBlocked}</Button>
      </fieldset>
    </Sheet>
  )
}

/** Empty weight and limit of every axle side by side. */
function Weights({ rows }: { rows: [string, number, (x: number) => void, number, (x: number) => void][] }) {
  const t = words().form
  return (
    <div class="form veh-weights">
      {rows.map(([name, tare, setTare, max, setMax]) => (
        <div class="veh-axle" key={name}>
          <strong>{name}</strong>
          <NumberField label={t.empty} unit="kg" value={tare} max={50000} onChange={x => setTare(x ?? 0)} />
          <NumberField label={t.limit} unit="kg" value={max} min={1} max={90000} onChange={x => setMax(x ?? 0)} />
        </div>
      ))}
    </div>
  )
}

function Drawing({ v, focus }: { v: Vehicle; focus: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [px, setPx] = useState(0)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setPx(e.contentRect.width))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  if (v.inner.some(n => n < 100)) return <div class="veh-drawing" ref={box} />
  const lay = layoutOf(v), a = v.axles, [L, , H] = lay.hold
  const span = lay.tail - lay.nose + 2.1
  const k = Math.min(px / span, 90)
  const road = -lay.bed, low = 34 / Math.max(k, 1)
  const marks: Mark[] = [
    { from: 0, to: L, at: H + 14 / Math.max(k, 1), text: `${cm(v.inner[0])}`, on: focus === 'length' },
    { from: 0, to: H, at: lay.tail + 0.25, upright: true, text: `${cm(v.inner[2])}`, on: focus === 'height' },
  ]
  if (a.type === 'semi') {
    const pin = a.kingpin / 1000, drive = pin + a.fifth / 1000
    if (focus === 'fifth') marks.push({ from: pin, to: drive, at: road - low * 0.8, text: cm(a.fifth), on: true })
    else if (focus === 'wheelbase') marks.push({ from: drive - a.wheelbase / 1000, to: drive, at: road - low * 0.8, text: cm(a.wheelbase), on: true })
    else if (focus === 'group') marks.push({ from: 0, to: a.group / 1000, at: road - low * 0.8, text: cm(a.group), on: true })
    else marks.push({ from: Math.min(0, pin), to: Math.max(0, pin), at: road - low * 0.8, text: cm(a.kingpin), on: focus === 'kingpin' }, { from: Math.max(0, pin), to: a.group / 1000, at: road - low * 0.8, text: cm(a.group - Math.max(0, a.kingpin)) })
  }
  if (a.type === 'rigid') {
    if (focus === 'front') marks.push({ from: a.front / 1000, to: 0, at: road - low * 0.8, text: cm(a.front), on: true })
    else marks.push({ from: 0, to: a.rear / 1000, at: road - low * 0.8, text: cm(a.rear), on: focus === 'rear' })
  }
  return <div class="veh-drawing" ref={box}>{px > 0 && <Silhouette v={v} k={k} marks={marks} below={a.type === 'none' ? 0 : low} label={v.name} />}</div>
}
