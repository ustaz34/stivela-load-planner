// The loading order as a video, to send to the warehouse or to the customer. It is made on
// this device, picture by picture, and shown while it grows.
import { useEffect, useRef, useState } from 'preact/hooks'
import { SLUG } from '../../brand'
import { canRecord, record, type Film } from '../../film/record'
import { Reel } from '../../film/reel'
import type { Pace } from '../../film/script'
import { num } from '../../format'
import { strings } from '../../i18n'
import { fileName } from '../../io/save'
import { brand, letterhead } from '../../report/brand'
import { active, stopSearch, type Planned } from '../../state/plan'
import { closeDialog } from '../../state/ui'
import '../../styles/film.css'
import { hasLoad, onScreen } from '../dock/here'
import { hand } from '../hand'
import { Icon } from '../icons'
import { Button, Segmented, Select, Sheet } from '../primitives'

const words = strings({
  tr: {
    title: 'Yükleme videosu', about: 'Araç boşken başlar, bloklar sırayla yerine girer. Altta malın adı, adedi, dizilişi ve durağı yazar. Video bu cihazda hazırlanır, hiçbir yere gönderilmez.',
    shape: 'Biçim', wide: 'Yatay', tall: 'Dikey', pace: 'Uzunluk', short: 'Kısa', full: 'Ayrıntılı', which: 'Araç', vehicle: (i: string, name: string) => `${i}. araç: ${name}`,
    long: (s: string) => `${s} saniye`, make: 'Videoyu hazırla', stop: 'Vazgeç', making: (p: string) => `Video hazırlanıyor, %${p}`, left: (s: string) => `yaklaşık ${s} saniye kaldı`, minutes: (m: string) => `yaklaşık ${m} dakika kaldı`,
    ready: (s: string, mb: string) => `Video hazır: ${s} saniye, ${mb} MB`, save: 'Videoyu kaydet', send: 'Gönder', again: 'Yeni video', close: 'Kapat',
    rare: 'Bu tarayıcı telefonların istediği biçimi (H.264) yazamıyor. Video tarayıcıda açılır, WhatsApp kabul etmeyebilir. Chrome, Edge ya da Safari ile hazırlanan video her telefonda açılır.',
    cannot: 'Bu tarayıcı video yazamıyor. Programı güncel bir Chrome, Edge, Safari ya da Firefox ile açın.', flat: 'Bu cihazda 3B görünüm açılamadığı için video hazırlanamıyor.',
    failed: 'Video hazırlanamadı. Başka programları kapatıp yeniden deneyin.', nothing: 'Önce yük listesine kalem ekleyin. Plan hazır olunca videosu buradan alınır.', waiting: 'Daha iyi bir plan aranıyor. Arama bitince video hazırlanabilir.', now: 'Şimdiki planla devam et',
    file: 'Yükleme videosu', preview: 'Videodan bir görüntü',
  },
  en: {
    title: 'Loading video', about: 'It begins with the empty vehicle, and the blocks go in one after the other. Below them stand name, number, arrangement and stop of the goods. The video is made on this device and is not sent anywhere.',
    shape: 'Shape', wide: 'Wide', tall: 'Upright', pace: 'Length', short: 'Short', full: 'Detailed', which: 'Vehicle', vehicle: (i, name) => `Vehicle ${i}: ${name}`,
    long: s => `${s} seconds`, make: 'Make video', stop: 'Cancel', making: p => `Making the video, ${p}%`, left: s => `about ${s} seconds left`, minutes: m => `about ${m} minutes left`,
    ready: (s, mb) => `Video ready: ${s} seconds, ${mb} MB`, save: 'Save video', send: 'Send', again: 'New video', close: 'Close',
    rare: 'This browser cannot write the format that phones ask for (H.264). The video plays in browsers, but WhatsApp may refuse it. Made with Chrome, Edge or Safari, it plays on every phone.',
    cannot: 'This browser cannot write videos. Open the program with a current Chrome, Edge, Safari or Firefox.', flat: 'The 3D view does not open on this device, so there can be no video.',
    failed: 'The video could not be made. Close other programs and try again.', nothing: 'Add goods to the list first. Once there is a plan, its video is made here.', waiting: 'A better plan is being looked for. The video can be made when the search ends.', now: 'Go on with the present plan',
    file: 'Loading video', preview: 'A picture from the video',
  },
  de: {
    title: 'Ladevideo', about: 'Es beginnt mit dem leeren Fahrzeug, dann fahren die Blöcke der Reihe nach ein. Darunter stehen Name, Anzahl, Anordnung und Stopp der Ware. Das Video entsteht auf diesem Gerät und wird nirgendwohin gesendet.',
    shape: 'Format', wide: 'Quer', tall: 'Hoch', pace: 'Länge', short: 'Kurz', full: 'Ausführlich', which: 'Fahrzeug', vehicle: (i, name) => `Fahrzeug ${i}: ${name}`,
    long: s => `${s} Sekunden`, make: 'Video erstellen', stop: 'Abbrechen', making: p => `Video wird erstellt, ${p} %`, left: s => `noch etwa ${s} Sekunden`, minutes: m => `noch etwa ${m} Minuten`,
    ready: (s, mb) => `Video fertig: ${s} Sekunden, ${mb} MB`, save: 'Video speichern', send: 'Senden', again: 'Neues Video', close: 'Schließen',
    rare: 'Dieser Browser kann das Format nicht schreiben, das Telefone verlangen (H.264). Das Video läuft im Browser, WhatsApp lehnt es vielleicht ab. Mit Chrome, Edge oder Safari erstellt läuft es auf jedem Telefon.',
    cannot: 'Dieser Browser kann keine Videos schreiben. Öffnen Sie das Programm mit einem aktuellen Chrome, Edge, Safari oder Firefox.', flat: 'Die 3D-Ansicht öffnet sich auf diesem Gerät nicht, deshalb kann kein Video entstehen.',
    failed: 'Das Video konnte nicht erstellt werden. Schließen Sie andere Programme und versuchen Sie es noch einmal.', nothing: 'Tragen Sie zuerst Ware in die Liste ein. Sobald ein Plan da ist, entsteht hier sein Video.', waiting: 'Ein besserer Plan wird gesucht. Das Video kann erstellt werden, sobald die Suche endet.', now: 'Mit dem jetzigen Plan weiter',
    file: 'Ladevideo', preview: 'Ein Bild aus dem Video',
  },
})

export default function Dialog({ onClose = closeDialog }: { onClose?: () => void }) {
  const w = words(), { plan: live, busy } = onScreen()
  // The plan stands still while the dialog is open.
  const [taken, take] = useState<Planned | null>(() => (busy ? null : live))
  if (!taken && live && !busy) take(live)
  const ready = taken && hasLoad(taken) ? taken : null
  if (ready && canRecord()) return <Studio p={ready} onClose={onClose} />
  return (
    <Sheet title={w.title} width={520} onClose={onClose} footer={<Button onClick={onClose}>{w.close}</Button>}>
      {!canRecord() ? <p class="findings-line warning" role="alert"><Icon name="warning" /><span>{w.cannot}</span></p>
        : busy ? <div class="film-wait"><p role="status">{w.waiting}</p>{live && hasLoad(live) && <Button look="main" onClick={() => { stopSearch(); take(live) }}>{w.now}</Button>}</div>
          : <p role="status">{w.nothing}</p>}
    </Sheet>
  )
}

type State = { is: 'choice' } | { is: 'work'; done: number; left: number | null } | { is: 'ready'; film: Film; url: string } | { is: 'flat' } | { is: 'failed' }

function Studio({ p, onClose }: { p: Planned; onClose: () => void }) {
  const w = words(), { vehicles } = p.plan
  // On a phone the film is most likely watched on a phone.
  const [shape, setShape] = useState<'wide' | 'tall'>(() => (innerHeight > innerWidth ? 'tall' : 'wide'))
  const [pace, setPace] = useState<Pace>('short')
  const [at, setAt] = useState(() => (vehicles[active.peek()]?.groups.length ? active.peek() : vehicles.findIndex(v => v.groups.length)))
  const [state, set] = useState<State>({ is: 'choice' })
  const [seconds, setSeconds] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null), reel = useRef<Reel | null>(null), work = useRef<AbortController | null>(null)
  const film = state.is === 'ready' ? state : null

  // A picture from the middle shows what the film will look like.
  useEffect(() => {
    if (film) return
    let on = true, r: Reel
    const v = vehicles[at]
    try {
      r = new Reel({ load: p.load, plan: v, type: p.load.fleet[v.fleet].vehicle, at, of: vehicles.length, pace, tall: shape === 'tall', firm: letterhead(brand.peek()) }, canvas.current!)
    } catch (e) { console.warn(e); set({ is: 'flat' }); return }
    reel.current = r
    setSeconds(r.script.long)
    void r.ready().then(() => { if (on) r.draw(r.script.long * 0.6) })
    return () => { on = false; work.current?.abort(); reel.current = null; r.dispose() }
  }, [shape, pace, at, !film])
  useEffect(() => () => { if (film) URL.revokeObjectURL(film.url) }, [film?.url])

  const make = async () => {
    const r = reel.current
    if (!r) return
    const stop = work.current = new AbortController(), begun = performance.now()
    set({ is: 'work', done: 0, left: null })
    try {
      // The first press can come before the logo is read.
      await r.ready()
      if (stop.signal.aborted) return
      const made = await record(r, done => {
        const gone = (performance.now() - begun) / 1000
        // The first pictures take longer than the rest and say nothing about them.
        set({ is: 'work', done, left: gone > 2 && done > 0.02 ? (gone / done) * (1 - done) : null })
      }, stop.signal)
      if (stop.signal.aborted) return
      if (made) set({ is: 'ready', film: made, url: URL.createObjectURL(made.file) })
    } catch (e) {
      console.warn(e)
      if (!stop.signal.aborted) set({ is: 'failed' })
    }
  }
  const halt = () => { work.current?.abort(); set({ is: 'choice' }); const r = reel.current; if (r) r.draw(r.script.long * 0.6) }

  const name = fileName([p.load.name || w.file, vehicles.length > 1 && w.vehicle(num(at + 1), p.load.fleet[vehicles[at].fleet].vehicle.name)].filter(Boolean).join(' '), 'mp4')
  const parcel = film && new File([film.film.file], name.normalize('NFKD').replace(/[^\w .-]+/g, '') || `${SLUG}.mp4`, { type: 'video/mp4' })
  const canSend = !!parcel && !!navigator.canShare?.({ files: [parcel] })
  const keepIt = () => hand(name, film!.film.file)
  const send = () => navigator.share({ files: [parcel!], title: p.load.name || w.file }).catch(e => { if (e?.name !== 'AbortError') void keepIt() })
  const working = state.is === 'work' ? state : null

  return (
    <Sheet title={w.title} width={900} onClose={onClose} footer={working ? <Button onClick={halt}>{w.stop}</Button> : <>
      {film ? <Button onClick={() => set({ is: 'choice' })}>{w.again}</Button> : <Button onClick={onClose}>{w.close}</Button>}
      {film ? <>
        <Button icon="export" look={canSend ? undefined : 'main'} onClick={keepIt}>{w.save}</Button>
        {canSend && <Button icon="share" look="main" onClick={send}>{w.send}</Button>}
      </> : <Button icon="film" look="main" disabled={state.is === 'flat'} onClick={make}>{w.make}</Button>}
    </>}>
      <div class={`film ${shape}`}>
        <div class="film-picture">
          {film ? <video src={film.url} controls controlsList="nodownload" autoPlay muted loop playsInline />
            : <canvas key="film" ref={canvas} role="img" aria-label={w.preview} />}
        </div>
        <div class="film-side">
          {film ? <>
            <p class="film-ready" role="status"><Icon name="check" /><strong>{w.ready(num(seconds), num(film.film.file.size / 1e6, 1))}</strong></p>
            {!film.film.common && <p class="findings-line warning"><Icon name="warning" /><span>{w.rare}</span></p>}
          </> : <>
            <p class="hint">{w.about}</p>
            <fieldset disabled={!!working}>
              {vehicles.length > 1 && <Select label={w.which} value={String(at)} options={vehicles.flatMap((v, i) => (v.groups.length ? [[String(i), w.vehicle(num(i + 1), p.load.fleet[v.fleet].vehicle.name)] as const] : []))} onChange={v => setAt(Number(v))} />}
              <div><span class="label">{w.shape}</span><Segmented label={w.shape} value={shape} options={[['wide', w.wide], ['tall', w.tall]]} onChange={setShape} /></div>
              <div><span class="label">{w.pace}</span><Segmented label={w.pace} value={pace} options={[['short', w.short], ['full', w.full]]} onChange={setPace} /></div>
            </fieldset>
            <p class="film-long n">{w.long(num(seconds))}</p>
            {state.is === 'flat' && <p class="findings-line warning" role="alert"><Icon name="warning" /><span>{w.flat}</span></p>}
            {state.is === 'failed' && <p class="findings-line error" role="alert"><Icon name="error" /><span>{w.failed}</span></p>}
            {working && <div class="film-work">
              <progress max={1} value={working.done} aria-label={w.title} />
              <p>{w.making(num(working.done * 100))}{working.left !== null && <span>{working.left > 100 ? w.minutes(num(working.left / 60)) : w.left(num(Math.max(1, working.left)))}</span>}</p>
            </div>}
          </>}
        </div>
      </div>
    </Sheet>
  )
}
