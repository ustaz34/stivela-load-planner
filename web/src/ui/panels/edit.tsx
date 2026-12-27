// Moving blocks by hand: what can be done with the block in hand, what waits outside, and
// whether the vehicle is still in order.
import { useEffect, useRef } from 'preact/hooks'
import { ink } from '../../data/palette'
import { kg, metres, num, pct } from '../../format'
import { strings } from '../../i18n'
import { count } from '../../model'
import { backToAutomatic, canGrow, canTurn, editing, flying, held, liftOf, nudge, onlyThis, outside, placeAt, pushTo, putIn, raise, resize, startEditing, stopEditing, takeOut, trouble, turnHeld } from '../../state/edit'
import { active, planned } from '../../state/plan'
import { shown, stage } from '../../state/stage'
import { chosenGroup, dialog, toast } from '../../state/ui'
import { Icon } from '../icons'
import { say } from '../issues'
import { Button, Cell, NumberField } from '../primitives'
import '../../styles/edit.css'

const words = strings({
  tr: {
    title: 'Elle düzenleme', start: 'Elle düzenle', how: 'Bir bloğu tutup sürükleyin. Duvarlara ve komşu bloklara kendiliğinden hizalanır; Alt tuşu hizalamayı kapatır.', howTouch: 'Önce bloğa dokunun, sonra sürükleyin. Blok duvarlara ve komşularına kendiliğinden hizalanır.',
    howFlat: 'Bu cihazda 3B görünüm açılamadığı için blok sürüklenemez. Bloğu çizimden ya da oklu düğmelerle seçip ölçülerini yazın veya ok tuşlarını kullanın.',
    held: (n: string) => `${n} parçalık blok`, along: 'Boyuna', across: 'Enine', high: 'Kat', less: 'Bir azalt', more: 'Bir artır', fromFront: 'Ön duvardan', fromLeft: 'Sol duvardan', height: 'Tabandan, cm', higher: 'Üst düzeye kaldır', lower: 'Alt düzeye indir',
    turn: 'Döndür', out: 'Dışarı al', only: 'Ötekileri dışarı al', push: 'Daya', sides: { front: 'Öne', back: 'Kapıya', left: 'Sola', right: 'Sağa' },
    outside: 'Dışarıda bekleyen', none: 'Bütün yük araçta.', put: 'Koy', noPlace: (n: string) => `${n} için araçta uygun yer bulunamadı.`, tooHeavy: (n: string) => `${n} konmadı: aracın taşıma sınırı aşılır.`,
    block: (i: number, n: number) => `Blok ${i} / ${n}`, noBlock: (n: number) => `${n} blok`, prev: 'Önceki bloğu seç', next: 'Sonraki bloğu seç', keys: 'Ok tuşları 1 cm, Shift ile 10 cm kaydırır. PageUp ve PageDown kat değiştirir, R döndürür, Delete dışarı alır.', noTurn: 'Blok döndürülünce araca sığmıyor. Önce Boyuna ya da Enine sayısını azaltın.',
    faults: { outside: 'Blok aracın dışına taşıyor.', clash: 'Blok başka bir blokla çakışıyor.', blocked: 'Blok kullanılamayan bölüme giriyor.', floating: 'Bloğun altı yeterince dolu değil.' },
    state: 'Aracın durumu', fill: 'Doluluk', weight: 'Ağırlık', used: (s: string) => `${s} dolu`, limit: (s: string) => `sınır ${s}`, ok: 'Kurallara aykırı bir şey yok.', vehicle: (i: number) => `${i}. araç`,
    done: 'Bitti', doneRest: 'Bitti, kalanını program yerleştirsin', auto: 'Otomatik plana dön',
  },
  en: {
    title: 'Moving by hand', start: 'Move by hand', how: 'Take a block and drag it. It lines up with walls and neighbours by itself; hold Alt to switch that off.', howTouch: 'Touch a block first, then drag it. It lines up with walls and neighbours by itself.',
    howFlat: 'The 3D view could not be opened here, so blocks cannot be dragged. Pick a block in the drawing or with the arrow buttons, then type its distances or use the arrow keys.',
    held: n => `Block of ${n} pieces`, along: 'Lengthwise', across: 'Across', high: 'Layers', less: 'One less', more: 'One more', fromFront: 'From front wall', fromLeft: 'From left wall', height: 'Above floor, cm', higher: 'Lift to the next level', lower: 'Lower to the level below',
    turn: 'Turn', out: 'Take out', only: 'Take the others out', push: 'Push', sides: { front: 'to front', back: 'to doors', left: 'left', right: 'right' },
    outside: 'Waiting outside', none: 'Everything is on board.', put: 'Put in', noPlace: n => `No suitable place found for ${n}.`, tooHeavy: n => `${n} was not put in: the vehicle would be over its payload.`,
    block: (i, n) => `Block ${i} of ${n}`, noBlock: n => (n === 1 ? '1 block' : `${n} blocks`), prev: 'Select previous block', next: 'Select next block', keys: 'Arrow keys move by 1 cm, with Shift by 10 cm. PageUp and PageDown change the level, R turns, Delete takes out.', noTurn: 'Turned, the block would be larger than the vehicle. Make it shorter or narrower first.',
    faults: { outside: 'The block sticks out of the vehicle.', clash: 'The block overlaps another one.', blocked: 'The block reaches into room that cannot be used.', floating: 'Too little below the block to carry it.' },
    state: 'State of the vehicle', fill: 'Filled', weight: 'Weight', used: s => `${s} taken`, limit: s => `limit ${s}`, ok: 'Nothing against the rules.', vehicle: i => `Vehicle ${i}`,
    done: 'Done', doneRest: 'Done, let the planner place the rest', auto: 'Back to the automatic plan',
  },
  de: {
    title: 'Von Hand ordnen', start: 'Von Hand ordnen', how: 'Einen Block fassen und ziehen. Er richtet sich an Wänden und Nachbarn aus; mit der Alt-Taste nicht.', howTouch: 'Block antippen, dann ziehen. Er richtet sich an Wänden und Nachbarn aus.',
    howFlat: 'Die 3D-Ansicht ließ sich hier nicht öffnen, deshalb lassen sich Blöcke nicht ziehen. Block in der Zeichnung oder mit den Pfeilknöpfen wählen, dann die Abstände eintippen oder die Pfeiltasten benutzen.',
    held: n => `Block mit ${n} Stück`, along: 'Längs', across: 'Quer', high: 'Lagen', less: 'Eins weniger', more: 'Eins mehr', fromFront: 'Ab Stirnwand', fromLeft: 'Ab linker Wand', height: 'Über Boden, cm', higher: 'Auf die nächste Ebene heben', lower: 'Auf die Ebene darunter senken',
    turn: 'Drehen', out: 'Herausnehmen', only: 'Andere herausnehmen', push: 'Schieben', sides: { front: 'nach vorn', back: 'zur Tür', left: 'links', right: 'rechts' },
    outside: 'Wartet draußen', none: 'Alles ist geladen.', put: 'Einladen', noPlace: n => `Kein geeigneter Platz für ${n} gefunden.`, tooHeavy: n => `${n} nicht eingeladen: Die Zuladung würde überschritten.`,
    block: (i, n) => `Block ${i} von ${n}`, noBlock: n => (n === 1 ? '1 Block' : `${n} Blöcke`), prev: 'Vorigen Block wählen', next: 'Nächsten Block wählen', keys: 'Pfeiltasten verschieben um 1 cm, mit Umschalt um 10 cm. Bild auf/ab wechselt die Ebene, R dreht, Entf nimmt heraus.', noTurn: 'Gedreht wäre der Block größer als das Fahrzeug. Zuerst Längs oder Quer verringern.',
    faults: { outside: 'Der Block ragt aus dem Fahrzeug.', clash: 'Der Block überschneidet einen anderen.', blocked: 'Der Block ragt in gesperrten Raum.', floating: 'Unter dem Block ist zu wenig Auflage.' },
    state: 'Zustand des Fahrzeugs', fill: 'Füllgrad', weight: 'Gewicht', used: s => `${s} belegt`, limit: s => `Grenze ${s}`, ok: 'Keine Regel verletzt.', vehicle: i => `Fahrzeug ${i}`,
    done: 'Fertig', doneRest: 'Fertig, den Rest plant das Programm', auto: 'Zurück zum automatischen Plan',
  },
})

/** Offers to start moving blocks by hand. */
export function EditButton() {
  return <Button icon="hand" onClick={startEditing}>{words().start}</Button>
}

export default function EditPanel() {
  const w = words()
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!held.value || dialog.value || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('input, select, textarea, [role=application], [role=slider]')) return
      const by = e.shiftKey ? 100 : 10
      const run = ({
        ArrowLeft: () => nudge(0, -by), ArrowRight: () => nudge(0, by), ArrowUp: () => nudge(1, by), ArrowDown: () => nudge(1, -by), PageUp: () => raise(1), PageDown: () => raise(-1),
        Delete: takeOut, Backspace: takeOut, r: turnHeld, R: turnHeld, Escape: () => { chosenGroup.value = null },
      } as Record<string, () => void>)[e.key]
      if (run) { e.preventDefault(); run() }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  if (!editing.value) return <div class="edit"><EditButton /></div>
  const p = planned.value, waiting = outside.value
  return (
    <div class="edit">
      <h2>{w.title}</h2>
      {p && p.plan.vehicles.length > 1 && (
        <div class="seg" role="group">{p.plan.vehicles.map((_, i) => <button type="button" key={i} aria-pressed={active.value === i} onClick={() => { active.value = i; chosenGroup.value = null }}>{w.vehicle(i + 1)}</button>)}</div>
      )}
      <Which />
      <Held />
      <section class="edit-out">
        <h3>{w.outside}</h3>
        {!waiting.length && <p class="hint">{w.none}</p>}
        <ul>
          {waiting.map(o => {
            const it = p!.load.items[o.item]
            return (
              <li key={it.id}>
                <i style={{ background: ink(it.color) }} /><span>{it.name}</span><b class="n">{num(o.qty)}</b>
                <Button small icon="into" onClick={() => { const r = putIn(o.item); if (r !== 'in') toast(r === 'heavy' ? w.tooHeavy(it.name) : w.noPlace(it.name)) }}>{w.put}</Button>
              </li>
            )
          })}
        </ul>
      </section>
      <State />
      <footer class="edit-foot">
        <Button look="main" onClick={stopEditing}>{waiting.length ? w.doneRest : w.done}</Button>
        <Button look="bare" onClick={backToAutomatic}>{w.auto}</Button>
      </footer>
    </div>
  )
}

/** Which block is in hand. The way to choose one without pointing at the picture. */
function Which() {
  const w = words()
  const n = shown.value?.plan.groups.length ?? 0, k = held.value?.index
  const go = (by: 1 | -1) => { chosenGroup.value = k === undefined ? (by > 0 ? 0 : n - 1) : (k + by + n) % n }
  if (!n) return null
  return (
    <div class="edit-which">
      <Button icon="back" look="bare" label={w.prev} onClick={() => go(-1)} />
      <span class="n" role="status">{k === undefined ? w.noBlock(n) : w.block(k + 1, n)}</span>
      <Button icon="next" look="bare" label={w.next} onClick={() => go(1)} />
    </div>
  )
}

/** A distance that moves the block when it has been typed to the end, not digit by digit. */
function Distance({ label, value, onDone }: { label: string; value: number; onDone: (cm: number) => void }) {
  const typed = useRef<number | null>(null)
  const done = () => { const v = typed.current; typed.current = null; if (v !== null) onDone(v) }
  return (
    <div class="edit-at" onFocusOut={done}>
      <NumberField label={label} unit="cm" digits={1} value={value} onChange={v => { typed.current = v }} />
    </div>
  )
}

function Held() {
  const w = words()
  const h = held.value, fly = flying.value
  // Without the 3D view there is nothing to drag (edit/drag.ts listens to it alone).
  if (!h) return <p class="hint">{!stage.value ? w.howFlat : matchMedia('(pointer: coarse)').matches ? w.howTouch : w.how}</p>
  const g = h.group
  const pos = fly?.pos ?? g.pos, wrong = fly ? fly.fault : trouble.value
  const axes = [[0, w.along], [1, w.across], [2, w.high]] as const
  const place = (k: 0 | 1) => (v: number) => placeAt(k, v * 10)
  const turns = canTurn()
  return (
    <section class="edit-held">
      <h3><i style={{ background: ink(h.item.color) }} />{h.item.name} <span>{w.held(num(count(g)))}</span></h3>
      <div class="form" style={{ '--cols': 3 }}>
        {axes.map(([k, name]) => (
          <div class="cell edit-step" key={k}>
            <div class="label">{name}</div>
            <div>
              <button type="button" aria-label={`${name}: ${w.less}`} disabled={g.n[k] === 1} onClick={() => resize(k, -1)}><Icon name="minus" size={16} /></button>
              <b class="n">{num(g.n[k])}</b>
              <button type="button" aria-label={`${name}: ${w.more}`} disabled={!canGrow(k)} onClick={() => resize(k, 1)}><Icon name="plus" size={16} /></button>
            </div>
          </div>
        ))}
        <Distance key={`x${h.index}`} label={w.fromFront} value={pos[0] / 10} onDone={place(0)} />
        <Distance key={`y${h.index}`} label={w.fromLeft} value={pos[1] / 10} onDone={place(1)} />
        <div class="cell edit-step">
          <div class="label">{w.height}</div>
          <div>
            <button type="button" aria-label={w.lower} title={w.lower} disabled={liftOf(-1) === null} onClick={() => raise(-1)}><Icon name="down" size={16} /></button>
            <b class="n">{num(pos[2] / 10)}</b>
            <button type="button" aria-label={w.higher} title={w.higher} disabled={liftOf(1) === null} onClick={() => raise(1)}><Icon name="up" size={16} /></button>
          </div>
        </div>
      </div>
      {wrong && <p class="findings-line error"><Icon name="error" /><span>{w.faults[wrong]}</span></p>}
      <div class="edit-push" role="group" aria-label={w.push}>
        <span>{w.push}</span>
        <Button small onClick={() => pushTo(0, -1)}>{w.sides.front}</Button>
        <Button small onClick={() => pushTo(0, 1)}>{w.sides.back}</Button>
        <Button small onClick={() => pushTo(1, -1)}>{w.sides.left}</Button>
        <Button small onClick={() => pushTo(1, 1)}>{w.sides.right}</Button>
      </div>
      <div class="edit-do">
        <Button small icon="turn" disabled={!turns} onClick={turnHeld}>{w.turn}</Button>
        <Button small icon="out" onClick={takeOut}>{w.out}</Button>
        <Button small onClick={onlyThis}>{w.only}</Button>
      </div>
      {!turns && h.item.turn !== 'fixed' && <p class="hint">{w.noTurn}</p>}
      <p class="hint edit-keys">{w.keys}</p>
    </section>
  )
}

function State() {
  const w = words()
  const s = shown.value
  if (!s) return null
  const st = s.plan.stats
  const issues = st.issues.filter(i => i.severity !== 'note')
  return (
    <section class="findings">
      <h3>{w.state}</h3>
      <div class="form edit-figures">
        <Cell label={w.fill} more={w.used(metres(st.length))}>{pct(st.fill, 1)}</Cell>
        <Cell label={w.weight} more={w.limit(kg(s.type.payload))} tone={st.weight > s.type.payload ? 'bad' : undefined}>{num(st.weight)} <small>kg</small></Cell>
      </div>
      <ul>
        {!issues.length && <li class="ok"><Icon name="check" /><span>{w.ok}</span></li>}
        {issues.map((i, k) => (
          <li key={k} class={i.severity}><Icon name={i.severity === 'error' ? 'error' : 'warning'} />
            {i.groups.length ? <button type="button" onClick={() => { chosenGroup.value = i.groups[0] }}>{say(i, s.type, st)}</button> : <span>{say(i, s.type, st)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
