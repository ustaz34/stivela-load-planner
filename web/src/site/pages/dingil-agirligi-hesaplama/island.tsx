// What each axle carries with up to five loads in the vehicle, which limit is missed by how
// much, and how far the load has to move.
import { useRef } from 'preact/hooks'
import { kg, num, pct } from '../../../format'
import { Button, NumberField, Tick } from '../../../ui/primitives'
import { useAnswer } from '../../calc/ask'
import { listed, PickVehicle } from '../../calc/fleet'
import { Share, useQuestion } from '../../calc/share'
import { tie } from '../../calc/tie'
import { Out, Tool } from '../../calc/tool'
import { SPARE, type Row } from '../../../ui/balance/statics'
import { apart, base, evaluate, freeFloor, lawful, MOST_LOADS, read, tares, described, VAN_FIELDS, VEHICLES, wayOf, within, type Answer, type Base, type Load, type Question, type Setup } from './axle'
import { Drawing } from './draw'
import { calledIn, lines, missedBy, onKingpin, up } from './tell'
import { nameOf } from './words'

export default function Axles({ question, told, start }: { question: Setup; told: Base; start: Load[] }) {
  const [q, setQ] = useQuestion<Question>({ ...question, loads: start }, read)
  const setup: Setup = { vehicle: q.vehicle, own: q.own }, loads = q.loads
  const { answer: b, busy, fault } = useAnswer({ question, told }, setup, base)
  // While the engine is busy with another vehicle, the answer keeps the loads it was given for.
  const shown = useRef(start)
  if (!busy) shown.current = loads
  const a = evaluate(b, shown.current), v = lawful(b.setup)
  const setLoads = (next: (all: Load[]) => Load[]) => setQ(s => ({ ...s, loads: next(s.loads) }))
  const change = (i: number, part: Partial<Load>) => setLoads(all => all.map((l, k) => (k === i ? { ...l, ...part } : l)))
  const L = v.inner[0], next = freeFloor(loads, L)
  const pick = (id: string) => setQ(s => ({ vehicle: id, own: {}, loads: within(s.loads, listed(id).inner[0]) }))
  const valid = !a.refuse && !b.unsound
  return (
    <Tool busy={busy}>
      <div class="tool-in">
        <div class="form"><PickVehicle wide label="Araç" ids={VEHICLES} value={setup.vehicle} onChange={pick} /></div>
        {loads.map((l, i) => (
          <fieldset class="dingil-one" key={i}>
            <legend>{i + 1}. yük</legend>
            <div class="form c3">
              <NumberField label="Ağırlık" unit="kg" min={1} max={60000} value={l.weight} onChange={x => x !== null && change(i, { weight: x })} />
              <NumberField label="Boy" unit="cm" min={10} max={L / 10} value={(l.spread ? L : l.length) / 10} onChange={x => x !== null && change(i, { length: x * 10, spread: false })} />
              <NumberField label="Ön duvardan" unit="cm" min={0} max={L / 10} value={(l.spread ? 0 : l.at) / 10} onChange={x => x !== null && change(i, { at: x * 10, spread: false })} />
            </div>
            <div class="dingil-row">
              <Tick checked={l.spread} onChange={spread => change(i, { spread })}>Tabana yayılı yük</Tick>
              {loads.length > 1 && <Button small icon="trash" look="bare" label={`${i + 1}. yükü sil`} onClick={() => setLoads(all => all.filter((_, k) => k !== i))} />}
            </div>
          </fieldset>
        ))}
        {loads.length < MOST_LOADS && <Button small icon="plus" disabled={!next} onClick={() => setLoads(all => [...all, { weight: 2000, ...next!, spread: false }])}>Yük ekle</Button>}
        {loads.length < MOST_LOADS && !next && <p class="hint">Tabanda boş yer kalmadı. Yeni yük için bir yükü kısaltın ya da kaydırın.</p>}
        <Weights setup={setup} onChange={own => setQ(s => ({ ...s, own }))} />
      </div>
      <Out busy={busy} fault={fault}>
        {a.refuse || b.unsound ? <p class="tool-answer" role="status">{a.refuse || 'Boş ağırlık bir dingilin sınırını geçiyor. Aracın boş ağırlıklarını kontrol edin.'}</p>
            : <Result b={b} a={a} loads={shown.current} />}
        <Drawing v={v} base={b} a={a} loads={shown.current} onMove={(i, at) => change(i, { at })} />
        {valid && (
          <div class="tool-do">
            <Open setup={b.setup} loads={shown.current} busy={busy} />
            <Share q={{ ...b.setup, loads: shown.current }} busy={busy} lines={lines(b.setup, shown.current, a)} />
          </div>
        )}
      </Out>
    </Tool>
  )
}

/** Empty weights differ from truck to truck. */
function Weights({ setup, onChange }: { setup: Setup; onChange: (own: Setup['own']) => void }) {
  const v = described({ vehicle: setup.vehicle, own: {} })
  if (v.kind === 'van') {
    const own = setup.own.van ?? Array<number | null>(VAN_FIELDS).fill(null)
    const names = [['Ön dingil: ön duvarın önünde', 'cm'], ['Arka dingil: ön duvardan geride', 'cm'], ['Boş: ön dingil', 'kg'], ['Boş: arka dingil', 'kg'], ['Azami: ön dingil', 'kg'], ['Azami: arka dingil', 'kg'], ['Azami yüklü ağırlık', 'kg']]
    return (
      <fieldset class="dingil-one">
        <legend>Panelvanın dingil bilgileri (ruhsat ve ölçü)</legend>
        <p class="hint">Panelvanda dingil yeri ve sınırı modele göre değişir; hazır değer yok. Yedisini de doldurun.</p>
        <div class="form">
          {names.map(([label, unit], i) => (
            <NumberField key={label} label={label} unit={unit} optional min={1} max={20000} value={own[i] === null ? null : unit === 'cm' ? own[i]! / 10 : own[i]}
              onChange={x => onChange({ van: own.map((o, k) => (k === i ? (x === null ? null : unit === 'cm' ? x * 10 : x) : o)) })} />
          ))}
        </div>
      </fieldset>
    )
  }
  const now = setup.own.tare ?? tares(v)
  const names = v.axles.type === 'semi' ? ['Ön dingil', 'Çeker dingil', v.kind === 'container' ? 'Şasi dingilleri' : 'Dorse dingilleri'] : ['Ön dingil', 'Arka dingil']
  return (
    <fieldset class="dingil-one">
      <legend>Aracın boş ağırlıkları</legend>
      <div class="form c3">
        {names.map((label, i) => <NumberField key={`${setup.vehicle}${label}`} label={label} unit="kg" min={1} max={30000} value={now[i]} onChange={x => x !== null && onChange({ tare: now.map((o, k) => (k === i ? x : o)) })} />)}
      </div>
      <p class="hint">Örnek bir aracın değerleri{v.id === 'rigid-4ax-32t-daf' ? ' (bu kamyon için varsayılmıştır)' : ''}. Kendi aracınızı kantarda boş tartıp yazın.</p>
    </fieldset>
  )
}

function Result({ b, a, loads }: { b: Base; a: Answer; loads: Load[] }) {
  const v = lawful(b.setup), box = v.kind === 'container', L = v.inner[0]
  const name = calledIn(a, box), pin = onKingpin(a, b.setup)
  const firm = a.missed.filter(f => f.firm), soft = a.missed.filter(f => !f.firm)
  // Containers name a distance, not a weight.
  const weighed = firm.filter(f => f.by !== 'forward' && f.by !== 'back' && !f.by.startsWith('lift-'))
  // An axle first: the tractor as a whole is the second thing a driver hears.
  const axles = weighed.filter(f => f.by !== 'kingpin' && f.by !== 'leastDrive')
  const worst = (axles.length ? axles : weighed).reduce<(typeof weighed)[number] | null>((w, f) => (!w || f.over > w.over ? f : w), null)
  const roomiest = a.rows.filter(r => r.max > 0).sort((x, y) => x.max - x.load - (y.max - y.load))[0]
  const noAxles = !a.rows.length
  return (
    <>
      <p class="tool-answer" aria-live="polite">
        {worst?.by === 'leastDrive' ? <><b class="dingil-over">{num(up(worst.over))} kg eksik</b> {name(worst.by)}: toplam ağırlığın %25’inden az taşıyor.</>
          : worst ? <><b class="dingil-over">{num(up(worst.over))} kg fazla</b> {worst.by === 'payload' ? 'Taşıma sınırı aşılıyor.' : `${name(worst.by)}: sınır aşılıyor.`}</>
          : firm.length ? <><b class="dingil-over">Sınır aşılıyor</b> {name(firm[0].by)}.</>
            : noAxles ? <><b>{num(a.weight)} kg yük</b> Taşıma sınırı içinde. Dingil dağılımı için ruhsat bilgilerini girin.</>
              : <><b>Sınırlar içinde</b> En az pay: {name(roomiest.by as Exclude<Row['by'], 'tractor'>)}, {num(Math.floor(roomiest.max - roomiest.load))} kg. Yük {num(a.weight)} kg.</>}
      </p>
      {noAxles && firm.length > 0 && <p class="hint">Dingil sınırları denetlenmedi, yalnız taşıma sınırına bakıldı.</p>}
      {!noAxles && <Rows a={a} box={box} />}
      {a.share && <p class="hint">Çeker dingillerin toplam ağırlıktaki payı {pct(Math.max(0, a.share.value), 1)}; yasa en az %25 istiyor.</p>}
      {a.short && <p class="hint">Bu araç boşken çeker dingil payını sağlamıyor. Yük bu payı daha aşağı çekmedikçe sınır aşılmış sayılmaz.</p>}
      {pin && <p class="hint">{pin}</p>}
      {firm.length > 1 && <p>Aşılan diğer sınırlar: {firm.filter(f => f !== worst).map(f => missedBy(a, box, f)).join(', ')}.</p>}
      <Move a={a} loads={loads} L={L} />
      {soft.map(f => <p key={f.by} class="dingil-warn">{f.by === 'leastSteer' ? `Ön dingile aracın ağırlığının beşte birinden az yük biniyor (${num(up(f.over))} kg eksik). Bu, direksiyon tutuşu için gözetilen bir uygulama sınırıdır, yasada yazmaz.` : f.by === 'leastDrive' ? `Çeker dingil payı %25’in ${num(up(f.over))} kg altında.` : `${name(f.by)}: CTU Kodu, ağırlık merkezinin konteynerin ortasından en çok boyunun %5’i kadar sapmasını ister.`}</p>)}
    </>
  )
}

function Rows({ a, box }: { a: Answer; box: boolean }) {
  const legal = (r: Row) => (r.by === 'tractor' ? a.law.tractor : r.by === 'kingpin' ? undefined : a.law.groups[r.by])
  // The pin's load and limit both count the empty trailer.
  const source = (r: Row) => (r.by === 'kingpin' ? `boş ${box ? 'şasi ve konteynerle' : 'dorseyle'} birlikte, araç belgesi` : 'araç belgesi')
  return (
    <div class="scroll">
      <table class="figures dingil-table">
        <thead><tr><th scope="col">Dingil</th><th scope="col" class="n">Yük, kg</th><th scope="col" class="n">Sınır, kg</th><th scope="col" class="n">Durum</th></tr></thead>
        <tbody>
          {a.rows.map(r => {
            const over = r.load - r.max, bad = over > 0.5 || (r.axles > 0 && r.load < -0.5), law = legal(r)
            return (
              <tr key={r.by} class={bad ? 'bad' : undefined} data-by={r.by}>
                <th scope="row">{nameOf(r.by, r.axles, box)}<small>{law?.rules.length ? [...law.rules.map(x => tie(`${x.law === 'TR' ? 'TR' : 'AB'} ${num(x.kg)}`)), ...(r.by === 'gross' ? law.silent.map(x => `${x === 'TR' ? 'TR' : 'AB'}: ulusal sınır`) : [])].join(' · ') : source(r)}</small></th>
                <td class="n">{num(up(r.load))}</td>
                <td class="n">{num(r.max)}</td>
                <td class="n dingil-state">{r.axles > 0 && r.load < -0.5 ? 'kalkıyor' : <><span>{kg(over > 0.5 ? up(over) : Math.max(0, Math.floor(-over)))}</span> {over > 0.5 ? 'fazla' : 'pay'}</>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Where the centre of gravity is, where it may be, and what to do. */
export function Move({ a, loads, L }: { a: Answer; loads: Load[]; L: number }) {
  const room = a.room && wayOf({ x: a.x, room: a.room }), cm = (mm: number) => num(mm / 10, room?.step === 1 ? 1 : 0)
  const at = `Yükün ağırlık merkezi ön duvardan ${cm(a.x)} cm’de.`
  if (!room) {
    return <p>{at} {a.advice?.do === 'less' ? `Bu ağırlık hiçbir yerde sınırlara uymaz: en az ${num(a.advice.kg)} kg indirin.` : a.short ? 'Bu araç boşken de tahrikli dingil payını sağlamıyor.' : 'Bu ağırlık için uygun bir yer yok.'}</p>
  }
  const { from, to, back, by, step } = room, advice = a.advice, side = back ? 'kapıya' : 'ön duvara'
  const must = a.missed.some(f => f.firm), asked = must || a.missed.some(f => f.by === 'forward' || f.by === 'back')
  const far = (mm: number) => `${num(Math.abs(mm) / 10, 1)}\u00a0cm`, way = (mm: number) => `${far(mm)} ${mm > 0 ? 'kapıya' : 'ön duvara'}`
  const named = (i: number, form = 'yükü') => `${i + 1}. ${form} (${num(loads[i].weight)}\u00a0kg)`
  const middle = a.also === 'road' ? ' Dingil sınırları böyle tutar; ağırlık merkezi konteynerin ortasına ise yeterince yaklaşmaz.' : ''
  return (
    <p class="dingil-move">
      {at} Bu ağırlıkta merkez {from === to ? `tam ${cm(from)} cm’de` : `${cm(Math.max(0, from))} ile ${cm(Math.min(L, to))} cm arasında`} olmalı{step === 1 && '; hiç pay kalmadığı için biraz yük indirmek iyi olur'}.
      {/* Slid as a whole the load goes as far as its centre: the same number twice. */}
      {asked && by > 0 && <> <b>Merkezi en az {far(advice?.do === 'slide' ? Math.min(by, Math.abs(advice.by)) : by)} {side} doğru kaydırmak {must ? 'gerekiyor' : 'iyi olur'}.</b>
        {/* Spread over all there is, it cannot slide. A stretch left free at one end moves its centre by half of that. */}
        {loads.length === 1 && loads[0].spread ? ` Yük bütün tabana yayılı olduğu için kaydırılamıyor. ${back ? 'Ön duvarda' : 'Kapı tarafında'} ${far(2 * by)} boşluk bırakıp yükü kalan boya eşit yayın.`
          : advice?.do === 'slide' ? ` Bütün yükü ${way(advice.by)} doğru kaydırmak yeter${a.also === 'steer' ? '; ön dingile düşen pay da böyle beşte bire çıkar' : a.also === 'spare' && Math.abs(advice.by) > by ? `; sınırlara %${num(SPARE * 100)} pay da kalır` : ''}.${middle}`
          : advice?.do === 'piece' ? ` Yalnız ${named(advice.piece)} ${way(advice.by)} doğru almak yeter.${middle}`
          : advice?.do === 'swap' ? ` ${named(advice.a, 'yük')} ile ${named(advice.b, 'yükün')} yerini değiştirin.${middle}`
          : advice?.do === 'order' ? ` Yükleri ön duvardan başlayarak şu sırayla art arda dizin: ${advice.pieces.map(i => named(i, 'yük')).join(', ')}. ${advice.from ? `İlki ön duvardan ${far(advice.from)} geride başlasın.` : 'İlki ön duvara dayansın.'}${middle}`
          : advice?.do === 'move' ? ` Bütün yükü kaydıracak yer yok. ${num(advice.kg)} kg’lık bir kısmı ${num(Math.abs(advice.by) / 1000, 1)} m ${back ? 'kapıya' : 'ön duvara'} doğru almak yeter.`
          : advice?.do === 'stuck' ? (loads.length === 1 ? ' Bu parçanın bu araçta sınırlara uyacağı bir yer yok; daha uygun bir araç seçin.' : advice.sure ? (must ? ' Bu yükler hangi sırayla dizilirse dizilsin sınırlara uymuyor; yükü bölün ya da daha uygun bir araç seçin.' : ' Bu yükler hangi sırayla dizilirse dizilsin ağırlık merkezi ortaya yeterince yaklaşmıyor.') : ' Tek bir yükü kaydırmak ya da iki yükün yerini değiştirmek yetmiyor; yükleri baştan dizin ya da başka bir araç seçin.')
          : ' Bütün yükü kaydıracak yer yok; yüklerin yerini değiştirin.'}</>}
    </p>
  )
}

function Open({ setup, loads, busy }: { setup: Setup; loads: Load[]; busy: boolean }) {
  const v = described(setup)
  if (v.kind === 'van') return null
  if (!apart(loads, v.inner[0])) return <p class="hint">Birbirinin üstüne gelen yükler programa aktarılamaz. Programda açmak için yüklerin yerlerini ayırın.</p>
  const go = async () => {
    const [{ openPlan }, { sent }] = await Promise.all([import('../../calc/open'), import('./open')])
    openPlan(sent(setup, loads))
  }
  // A link's vehicle may still be on its way: what is shown is not yet what the fields say.
  return <button type="button" class="btn main" disabled={busy} onClick={go}>Bu planı programda aç</button>
}
