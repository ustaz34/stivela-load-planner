// The carton advisor on the opening page: one plain carton, every size around it, and the
// trailer on the stage filled with whatever size is picked.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { ink } from '../data/palette'
import { tool } from '../engine/tools'
import { num, pct, size as sizeText } from '../format'
import type { Vec3 } from '../model'
import { askMap, cellsAlong, map, mapOpen, stopAdvice, trouble, type Capacity, type Carton, type Sweep } from '../state/advice'
import { doc } from '../state/doc'
import { vehicleType } from '../state/plan'
import { instead } from '../state/stage'
import { CartonMap } from '../ui/carton/map'
import '../styles/carton.css'
import { mostCartons } from './most-cartons'
import { words } from './words'

export const CARTON: Carton = { size: [600, 400, 400], weight: 12, turn: 'upright', topLoad: null, floorOnly: false }
const SWEEP: Sweep = { range: 60, step: 5, height: 0, volume: [-0.02, 0.05] }
const KRAFT = 0

export default function CartonChapter({ on, onLoad, onCall }: { on: boolean; /** The stage has a new load. */ onLoad: () => void; /** Moves the page until this chapter has the stage. */ onCall: () => void }) {
  const w = words().carton
  const vehicle = vehicleType.value!, rules = doc.value.rules
  const [now, setNow] = useState<Capacity | null>(null)
  const [pick, setPick] = useState<Vec3 | null>(null)
  const essence = useMemo(() => JSON.stringify(vehicle.inner), [vehicle])
  // The sentence speaks about the sizes of the map, so it waits for the whole map.
  const whole = !mapOpen.value && map.value.filter(Boolean).length === cellsAlong(SWEEP)
  const top = whole && now ? mostCartons(map.value, CARTON.size, now.count) : null
  const by = pick ?? top?.by ?? [0, 0, 0]
  const size = CARTON.size.map((v, k) => v + by[k]) as Vec3

  useEffect(() => {
    let gone = false
    tool<Capacity>('capacity', vehicle, rules, CARTON).then(c => { if (!gone) setNow(c) }, console.warn)
    askMap(vehicle, rules, CARTON, SWEEP)
    return () => { gone = true; stopAdvice() }
  }, [essence])
  useEffect(() => () => { instead.value = null }, [on])
  useEffect(() => {
    if (!on) return
    let gone = false
    tool<Capacity>('capacity', vehicle, rules, { ...CARTON, size }).then(c => {
      if (gone || !c.count) return
      instead.value = { items: [{ id: 'carton', name: '', size, weight: CARTON.weight, qty: c.count, turn: CARTON.turn, topLoad: null, floorOnly: false, stop: 0, kind: 'carton' }], groups: c.layout, colors: [ink(KRAFT)] }
      onLoad()
    }, console.warn)
    return () => { gone = true }
  }, [on, essence, size.join()])

  if (!now) return <p role="status">{w.waiting}</p>
  return (
    <>
      <p>{top ? w.text(num(now.count), sizeText(top.size), num(top.count), pct(top.count / now.count - 1, 1), pct(Math.abs(top.volume), 1), top.volume < 0)
        : whole ? w.none(num(now.count)) : trouble.value ? w.failed : w.waiting}</p>
      {/* Only when the finger is off again: the page must not move under a press. */}
      <div class="carton" onClick={on ? undefined : onCall}>
        <CartonMap plain rows={map.value} open={mapOpen.value} side={cellsAlong(SWEEP)} sweep={SWEEP} size={CARTON.size} now={now.count} pick={by} onPick={setPick} />
      </div>
      <p class="hint">{w.hint}</p>
    </>
  )
}
