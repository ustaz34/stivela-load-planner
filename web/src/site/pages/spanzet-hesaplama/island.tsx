// How many straps over the top hold one piece, what decides the number, and what changes it.
import { num } from '../../../format'
import type { Vec3 } from '../../../model'
import { framed, type Reason } from '../../../ui/lashing/answer'
import { Cell, NumberField, Select, Tick } from '../../../ui/primitives'
import { useAnswer } from '../../calc/ask'
import { listed, PickVehicle, vehicle } from '../../calc/fleet'
import { Share, useQuestion } from '../../calc/share'
import { Out, Tool } from '../../calc/tool'
import { Drawing } from './draw'
import { answer, chosen, FLOORS, LIMITS, read, UNDERS, VEHICLES, type Answer, type Question } from './load'

/** What decides the number. */
const BY: Record<Reason, string> = {
  front: 'Sayıyı frenleme belirliyor (yük öne kayar).', side: 'Sayıyı viraj belirliyor (yük yana kayar).', rear: 'Sayıyı kalkış ve geri manevra belirliyor (yük arkaya kayar).',
  tiltFront: 'Sayıyı frenlemede öne devrilme belirliyor.', tiltSide: 'Sayıyı virajda yana devrilme belirliyor.', tiltRear: 'Sayıyı kalkışta arkaya devrilme belirliyor.',
  spread: 'Sayıyı her sıraya spanzet kuralı belirliyor.', least: 'Sayıyı 4 tona en az bir spanzet kuralı belirliyor.', pair: 'Sayıyı serbest duran yüke en az iki spanzet kuralı belirliyor.', none: 'Hiçbir yönde spanzet gerekmiyor.',
}
const POINTS = [['rings', 'Halkalar (EN 12640)'], ['frame', 'Delikli yan çerçeve']] as const

export default function Straps({ question, told }: { question: Question; told: Answer }) {
  const [q, setQ] = useQuestion(question, read)
  const { answer: a, asked, busy, fault } = useAnswer({ question, told }, q, answer)
  const set = (part: Partial<Question>) => setQ(b => ({ ...b, ...part }))
  const side = (k: number) => (v: number | null) => v !== null && set({ size: q.size.map((s, i) => (i === k ? Math.round(v * 10) : s)) as Vec3 })
  const pick = (id: string) => set({ vehicle: id, frame: q.frame && framed(vehicle(id)), floor: id.includes('frigo') ? 'aluminium' : q.vehicle.includes('frigo') ? 'plywood' : q.floor })
  return (
    <Tool busy={busy}>
      <div class="tool-in">
        <div class="form c4 spanzet-size">
          <NumberField label="Ağırlık" unit="kg" min={LIMITS.weight[0]} max={LIMITS.weight[1]} value={q.weight} onChange={v => v !== null && set({ weight: v })} />
          {['Boy', 'En', 'Yükseklik'].map((label, k) => (
            <NumberField key={label} label={label} unit="cm" digits={1} min={LIMITS.sides[k][0]} max={LIMITS.sides[k][1]} value={q.size[k] / 10} onChange={side(k)} />
          ))}
        </div>
        <p class="hint">Yük tek parça. Boy, aracın boyu yönündeki ölçüdür.</p>
        <div class="form">
          <PickVehicle wide label="Araç" ids={VEHICLES} value={q.vehicle} onChange={pick} />
          <Select wide label="Araç zemini" value={q.floor} options={FLOORS} onChange={floor => set({ floor })} />
          <Select wide label="Yükün altı" value={q.under} options={UNDERS} onChange={under => set({ under })} />
          {framed(vehicle(q.vehicle)) && <Select wide label="Bağlama noktaları" value={q.frame ? 'frame' : 'rings'} options={POINTS} onChange={x => set({ frame: x === 'frame' })} />}
        </div>
        <Tick checked={q.front} onChange={front => set({ front })}>Yük ön duvara dayalı</Tick>
        <Tick checked={q.mats} onChange={mats => set({ mats })}>Altına kaydırmaz mat seriyorum</Tick>
        <Tick checked={q.dirty} onChange={dirty => set({ dirty })}>Zemin süpürülmemiş, buzlu ya da karlı</Tick>
        <div class="form">
          <NumberField label="Etikette STF" unit="daN" min={LIMITS.stf[0]} max={LIMITS.stf[1]} value={q.stf} onChange={v => v !== null && set({ stf: v })} />
          <NumberField label="Etikette LC" unit="daN" min={LIMITS.lc[0]} max={LIMITS.lc[1]} value={q.lc} onChange={v => v !== null && set({ lc: v })} />
        </div>
        <p class="hint">Alanlarda 50 mm cırcırlı spanzetlerin yaygın en düşük değerleri yazılı: STF 250, LC 1.600 daN. Spanzetin dikili etiketindeki “STF” ve “LC” sayılarını girin. Etiketi okunmayan spanzeti kullanmayın.</p>
      </div>
      <Out busy={busy} fault={fault}>{a.refuse ? <p class="tool-answer" role="status">{a.refuse}</p> : <Result q={asked} a={a} set={set} busy={busy} />}</Out>
    </Tool>
  )
}

function Result({ q, a, set, busy }: { q: Question; a: Answer; set: (part: Partial<Question>) => void; busy: boolean }) {
  const holds = a.count !== null, W = vehicle(q.vehicle).inner[1]
  // A number that cannot be put on the vehicle is not shown as a number.
  const each = (n: number) => (n > a.pairs ? 'yetmez' : num(n))
  return (
    <>
      <p class="tool-answer" aria-live="polite">
        {holds ? <><b>{num(a.count!)} spanzet</b> gerekir: üstten bağlama, STF {num(q.stf)} daN.</>
          : <><b class="spanzet-no">Üstten spanzet yetmez</b> Bu yükü yalnız üstten bağlama tutmuyor, bu yüzden sayı verilmiyor.</>}
      </p>
      <Why q={q} a={a} />
      <ul class="spanzet-alt">
        <Other label={q.mats ? 'Kaydırmaz mat olmadan' : 'Kaydırmaz matla'} count={a.withMats} onUse={() => set({ mats: !q.mats })} />
        <Wall q={q} a={a} onUse={() => set({ front: !q.front })} />
        {a.withFrame !== a.count && <Other label={q.frame ? 'Halkalara bağlanırsa' : 'Delikli yan çerçeveyle'} count={a.withFrame} onUse={() => set({ frame: !q.frame })} />}
        {a.ways.map(w => (
          <li key={w.id}>
            <span>{w.id === 'loops' ? `Ön üst kenardan geriye çekilen ${num(w.value)} kayış (başlık askısı) eklenirse üstten` : w.id === 'sweep' ? 'Zemin süpürülürse' : 'STF 500, LC 2.500 daN’lık spanzetle (etikette yazmalı)'}:</span> <b class="n">{num(w.most)} spanzet</b>
          </li>
        ))}
      </ul>
      {!holds && (a.cross || a.bar > 0) && (
        <div class="spanzet-instead">
          <h2>Bunun yerine</h2>
          <ul>
            {a.cross && <Diagonal cross={a.cross} point={a.point} />}
            {a.bar > 0 && <li>Kapıya doğru en az <b class="n">{num(a.bar)} daN</b> taşıyan dayama (ahşap takoz ya da sertifikalı yük barı).</li>}
          </ul>
        </div>
      )}
      {a.nearTilt && <p class="spanzet-warn">Yük devrilmeye yakın: 0,5 g’de duruyor, 0,6 g’de devriliyor. Yandan dayama ya da çapraz bağ düşünün.</p>}
      {q.stf > q.lc / 2 && <p class="spanzet-warn">STF, LC’nin yarısını geçemez; hesapta {num(q.lc / 2)} daN kullanıldı. Etiketi yeniden okuyun.</p>}
      <div class="form c3 spanzet-cells">
        <Cell label="Sürtünme μ">{num(a.mu, 2)}</Cell>
        <Cell label="Kayış açısı">{num(a.alpha, 0)}°</Cell>
        <Cell label="Frenleme">{each(a.each[0])}</Cell>
        <Cell label="Viraj">{each(a.each[1])}</Cell>
        <Cell label="Kalkış">{each(a.each[2])}</Cell>
        <Cell label="Devrilme">{a.each[3] ? each(a.each[3]) : 'yok'}</Cell>
      </div>
      <p class="hint">Her kutudaki sayı, yalnız o durum için gereken spanzettir.</p>
      <Drawing q={q} a={a} />
      <Assumed q={q} a={a} width={W} />
      <div class="tool-do">
        <Open q={q} a={a} />
        <Share q={q} busy={busy} lines={lines(q, a)} />
      </div>
    </>
  )
}

/** Lashings from the corners, never more of one than a lashing point holds. */
function Diagonal({ cross: { lashings, lc }, point }: { cross: NonNullable<Answer['cross']>; point: number }) {
  const each = <b class="n">{num(Math.ceil(lc / 10) * 10)} daN</b>
  if (!lashings) return <li>Çapraz bağ da yetmez: dört bağda her birine {each} düşer, sekiz bağda yarısı; bu araçtaki bir bağlama noktası {num(point)} daN taşır. Yükü ön duvara ya da zemine sabitlenmiş bir dayamaya yaslayın, altına kaydırmaz mat serin ya da bağlama noktaları daha güçlü bir araç seçin.</li>
  return <li>{lashings === 4 ? 'Dört çapraz bağ' : 'Sekiz çapraz bağ, her köşeden iki'}: her birinin LC değeri en az {each}. Bağlar yere 45°, boyuna eksene 45° açıyla, yükün bağlama halkalarına takılır{lashings === 8 && '; her bağa ayrı halka ve araçta ayrı bağlama noktası gerekir'}. Halka yoksa bu çözüm olmaz.</li>
}

/** What a driver needs to have the same calculation in a message. */
function lines(q: Question, a: Answer) {
  const word = <T extends string>(all: readonly (readonly [T, string])[], id: T) => all.find(x => x[0] === id)![1].toLocaleLowerCase('tr')
  const how = [`Sürtünme μ ${num(a.mu, 2)} (zemin: ${word(FLOORS, q.floor)}; yükün altı: ${word(UNDERS, q.under)}${q.mats ? '; kaydırmaz mat' : ''}${q.dirty ? '; zemin süpürülmemiş' : ''})`,
    q.front ? 'yük ön duvara dayalı' : 'yük duvarlardan uzak', q.frame ? 'delikli yan çerçeveye bağlanır' : 'halkalara bağlanır (EN 12640)']
  return [
    a.count === null ? 'Spanzet hesabı: üstten spanzet yetmez.' : `Spanzet hesabı: ${num(a.count)} spanzet, üstten.`,
    `Yük ${num(q.weight)} kg, ${num(q.size[0] / 10, 1)} × ${num(q.size[1] / 10, 1)} × ${num(q.size[2] / 10, 1)} cm (boy × en × yükseklik). Araç: ${listed(q.vehicle).name}.`,
    `${how.join(', ')}.`,
    `Spanzet: STF en az ${num(q.stf)} daN, LC ${num(q.lc)} daN.`,
  ]
}

function Why({ q, a }: { q: Question; a: Answer }) {
  const need = a.near && `Yükün üzerinden ${num(a.near.need)} spanzet geçmeli, `
  const text = a.near && a.frame ? `${need}yanındaki delikli çerçeveye ise her yanda en çok ${num(a.near.have)} kayış takılır (metrede 3).`
    : a.near ? `${need}yanına ise en çok ${num(a.near.have)} çift bağlama noktası düşer. Halkalar EN 12640’ın istediği en az sayıya göre aralıklı sayıldı ve spanzetin halkaya en çok yarım aralık eğik indiği kabul edildi.`
    : a.flat ? `Kayış yükün üzerinden ${num(a.alpha, 0)}° ile iniyor. 30°’nin altında üstten bağlama yükü bastırmaz.`
    : a.count === null ? `${a.frame ? `Gereken spanzet, yan çerçevenin her yanda alabileceği ${num(a.pairs)} kayıştan fazla.` : `Gereken spanzet, bu boyda bir araçta sayılabilen ${num(a.pairs)} çift bağlama noktasından fazla.`} ${BY[a.by]}`
      : BY[a.by]
  return <p>{text}{q.dirty && a.mu <= 0.2 ? ' Kirli ya da buzlu zeminde sürtünme en çok 0,2 alınır.' : ''}</p>
}

function Other({ label, count, onUse }: { label: string; count: number | null; onUse: () => void }) {
  return (
    <li>
      <span>{label}:</span> <b class="n">{count === null ? 'üstten spanzet yetmez' : `${num(count)} spanzet`}</b>
      <button type="button" onClick={onUse}>Böyle hesapla</button>
    </li>
  )
}

/** The wall counts only when goods reach it, spread and high enough. Otherwise the answer says why. */
function Wall({ q, a, onUse }: { q: Question; a: Answer; onUse: () => void }) {
  const tall = q.size[2] >= a.wallLeast
  if (!tall && a.wallLeast) return <li><span>Ön duvar hesaba katılmaz: yük en az {num(a.wallLeast / 10)} cm yükseklikte ona yaslanmalı.</span></li>
  return <Other label={q.front ? 'Ön duvardan uzaktaysa' : 'Ön duvara dayalıysa'} count={a.atWall} onUse={onUse} />
}

function Assumed({ q, a, width }: { q: Question; a: Answer; width: number }) {
  return (
    <ul class="spanzet-assumed">
      <li>Yük aracın enine ortalanmış, {q.front ? 'ön duvara boşluksuz dayalı' : 'ön duvardan ve kapıdan uzak'} duruyor. Kasa eni {num(width / 10, 1)} cm.</li>
      {(a.wall === 'holds' || a.wall === 'part') && <li>Ön duvar {num(a.wallForce)} daN karşılıyor sayıldı. Bu yalnız EN 12642 belgeli kasada geçerlidir; belgeniz yoksa bu işareti kaldırın.</li>}
      {q.front && a.wall === 'narrow' && <li>Yük ön duvarın yarısından azına dokunuyor; duvar hesaba katılmadı.</li>}
      {a.otherWalls && <li>Yük yan ya da arka duvara çok yakın; o duvar da EN 12642 belgeli sayıldı.</li>}
      {q.mats && <li>Kaydırmaz matın sürtünmesi 0,6 alındı; matın belgesinde bu değer yazmalı.</li>}
      <li>{a.frame ? `Delikli yan çerçeve: delik başına en çok ${num(a.point)} daN, her yanda metrede en çok 3 spanzet. Dorsenizdeki etikette daha düşük bir değer yazıyorsa halkaları seçin.` : `Bağlama halkaları (EN 12640): araçta en az ${num(a.pairs)} çift, her halkaya bir spanzet.`}</li>
      <li>Spanzetler sağlam, cırcırla gerilmiş ve köşelerde korunmuş sayıldı.</li>
      <li>Karayolu: frenlemede 0,8 g, virajda ve kalkışta 0,5 g (EN 12195-1). Tren ya da gemiyle taşıma bu hesapta yok.</li>
    </ul>
  )
}

function Open({ q, a }: { q: Question; a: Answer }) {
  const go = async () => {
    const { openPlan } = await import('../../calc/open')
    openPlan({
      name: `Spanzet hesabı, ${num(q.weight)} kg`, vehicle: q.vehicle, groups: [a.group!],
      goods: [{ name: 'Yük', size: q.size, weight: q.weight, kind: 'crate' }], securing: chosen(q),
    })
  }
  return <button type="button" class="btn main" onClick={go}>Bu planı programda aç</button>
}
