// The first visit. What is on the screen is a sample, and this says so; then it shows the place:
// the page goes dark, one part of it stays lit, and a few words say what it is for. The menu
// opens it again.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { isSample } from '../../data/demo'
import { num } from '../../format'
import { strings } from '../../i18n'
import { doc, ready } from '../../state/doc'
import { editing } from '../../state/plan'
import { keep } from '../../state/storage'
import { openDialog, tab, type Tab } from '../../state/ui'
import '../../styles/tour.css'
import { beginEmpty, NARROW } from '../begin'
import { Button, useModal } from '../primitives'
import { place, seen, type Box } from './tour-place'

type Name = 'goods' | 'add' | 'vehicles' | 'stage' | 'sequence' | 'tabs' | 'report'
/** Parts of the page by their `data-tour`, and the tab they stand in on a phone. */
const STOPS: [Name, Tab][] = [['goods', 'goods'], ['add', 'goods'], ['vehicles', 'goods'], ['stage', 'summary'], ['sequence', 'summary'], ['tabs', 'summary'], ['report', 'summary']]
const HELLO = -1

const words = strings({
  tr: {
    hello: 'Ekrandaki yük bir örnek', why: (n: string) => `Programın ne yaptığını görün diye ${n} parçalık bir örnek yük koyduk. İsterseniz programı gezdirelim, isterseniz hemen kendi yükünüzü girin.`,
    show: 'Programı gezdir', list: 'Hazır listem var', type: 'Elle yazacağım', stay: 'Örneğe bakayım',
    next: 'İleri', back: 'Geri', stop: 'Turu bitir', done: 'Kapat', step: (i: number, n: number) => `Adım ${i} / ${n}.`,
    stops: {
      goods: ['Yükünüz burada', 'Her satır bir mal: ölçüsü, ağırlığı, adedi. Satırı seçince ayrıntıları açılır.'],
      add: ['Listenizi yapıştırın', '“Excel’den al”, Excel’den ya da bir mesajdan kopyaladığınız satırları okur. Artı düğmesiyle tek tek de eklersiniz.'],
      vehicles: ['Aracınızı seçin', 'TIR, konteyner, kamyon ve panelvanlar hazır. İsterseniz kendi aracınızın ölçülerini girersiniz.'],
      stage: ['Plan kendiliğinden çıkar', 'Yükü ya da aracı değiştirdikçe program kolileri yeniden dizer. Aracı sürükleyerek çevirebilirsiniz.'],
      sequence: ['Yükleme sırası', 'Hangi mal önce girecek, buradan adım adım izlersiniz.'],
      tabs: ['Hesaplar', '“Özet”te doluluk, “Denge”de dingil yükleri, “Bağlama”da kayış sayısı yazar. “Koli” daha çok sığan koli ölçülerini arar, “Fren” ani frende yüke ne olacağını gösterir.'],
      report: ['Yükleme kâğıdı', 'Kâğıt simgeli “Rapor al” düğmesi planı PDF yapar. Menüdeki “Depo modu” aynı planı depodaki telefonda blok blok gösterir.'],
    } satisfies Record<Name, [string, string]>,
    end: ['Sıra sizde', 'Yükünüzü girin, plan birkaç saniyede çıksın. Bu turu menüden yeniden açabilirsiniz.'],
    over: ['Hepsi bu kadar', 'Bu turu ve kılavuzu menüden açabilirsiniz.'],
  },
  en: {
    hello: 'The load on the screen is a sample', why: n => `We put a sample load of ${n} pieces here so that you can see what the program does. Let us show you around, or enter your own goods right away.`,
    show: 'Show me around', list: 'I have a list', type: 'I will type it in', stay: 'Look at the sample',
    next: 'Next', back: 'Back', stop: 'End the tour', done: 'Close', step: (i, n) => `Step ${i} of ${n}.`,
    stops: {
      goods: ['Your goods are here', 'Every row is one kind of goods: its size, weight and quantity. Select a row to open its details.'],
      add: ['Paste your list', '“From Excel” reads rows that you copied from Excel or from a message. The plus adds goods one by one.'],
      vehicles: ['Choose your vehicle', 'Trailers, containers, trucks and vans are ready. You can also enter the measurements of your own.'],
      stage: ['The plan makes itself', 'Whenever you change the goods or the vehicle, the program stacks the cartons anew. Drag the vehicle to turn it.'],
      sequence: ['Loading order', 'Follow step by step what goes in first.'],
      tabs: ['Calculations', '“Summary” shows how full the vehicle is, “Balance” the axle loads, “Lashing” the number of straps. “Carton” looks for sizes that fill it better, “Braking” shows what an emergency stop does to the load.'],
      report: ['The loading sheet', 'The button with the sheet of paper, “Get report”, makes a PDF of the plan. “Loading dock” in the menu shows the same plan block by block on a phone.'],
    },
    end: ['Your turn', 'Enter your goods and the plan is there in a few seconds. You can open this tour again from the menu.'],
    over: ['That is all', 'You can open this tour and the guide from the menu.'],
  },
  de: {
    hello: 'Die Ladung auf dem Bildschirm ist ein Beispiel', why: n => `Damit Sie sehen, was das Programm macht, liegt hier eine Beispielladung mit ${n} Stück. Lassen Sie sich alles zeigen, oder geben Sie gleich Ihre eigene Ladung ein.`,
    show: 'Programm zeigen', list: 'Ich habe eine Liste', type: 'Ich tippe sie ein', stay: 'Beispiel ansehen',
    next: 'Weiter', back: 'Zurück', stop: 'Rundgang beenden', done: 'Schließen', step: (i, n) => `Schritt ${i} von ${n}.`,
    stops: {
      goods: ['Hier steht Ihre Ladung', 'Jede Zeile ist eine Ware: Maße, Gewicht, Menge. Wählen Sie eine Zeile, um die Einzelheiten zu öffnen.'],
      add: ['Liste einfügen', '„Aus Excel“ liest Zeilen, die Sie in Excel oder in einer Nachricht kopiert haben. Mit dem Plus tragen Sie Ware einzeln ein.'],
      vehicles: ['Fahrzeug wählen', 'Auflieger, Container, Lkw und Transporter sind vorbereitet. Sie können auch die Maße Ihres eigenen Fahrzeugs eingeben.'],
      stage: ['Der Plan entsteht von selbst', 'Sobald Sie Ladung oder Fahrzeug ändern, stapelt das Programm neu. Ziehen Sie am Fahrzeug, um es zu drehen.'],
      sequence: ['Ladereihenfolge', 'Verfolgen Sie Schritt für Schritt, was zuerst hineinkommt.'],
      tabs: ['Berechnungen', '„Übersicht“ zeigt, wie voll das Fahrzeug ist, „Achslast“ die Last jeder Achse, „Sicherung“ die Zahl der Gurte. „Karton“ sucht Maße, die es besser füllen, „Bremsen“ zeigt, was eine Vollbremsung mit der Ladung macht.'],
      report: ['Das Ladeblatt', 'Der Knopf mit dem Blatt, „Bericht“, macht aus dem Plan ein PDF. Die „Verladeansicht“ im Menü zeigt denselben Plan Block für Block auf dem Telefon.'],
    },
    end: ['Jetzt sind Sie dran', 'Geben Sie Ihre Ladung ein, der Plan ist in wenigen Sekunden da. Im Menü können Sie diesen Rundgang wieder öffnen.'],
    over: ['Das war alles', 'Diesen Rundgang und die Anleitung öffnen Sie im Menü.'],
  },
})

/** On a slow line the page is there before this part of it. Who has begun with goods of his own by
 *  then is not told that they are a sample. */
export default function Tour({ onClose, from = HELLO }: { onClose: () => void; from?: number }) {
  const due = useRef(from !== HELLO || isSample(doc.peek())).current
  useEffect(() => { if (!due) onClose() }, [])
  return due ? <Guide onClose={onClose} from={from} /> : null
}

function Guide({ onClose, from }: { onClose: () => void; from: number }) {
  const w = words(), [at, setAt] = useState(from)
  // What was there when it began: whose goods, which tab was open, and whether there is an order
  // of loading to be shown.
  const [sample, before, stops] = useRef([
    isSample(doc.peek()), tab.peek(), STOPS.filter(([name]) => name !== 'sequence' || (!editing.peek() && doc.peek().items.some(ready))),
  ] as const).current, end = stops.length
  const card = useRef<HTMLDivElement>(null)
  const page = () => document.querySelector<HTMLElement>('.app')
  const leave = () => {
    keep('tour', 'seen')
    tab.value = before
    page()!.inert = false
    // Nobody had the focus before the welcome came by itself; it must not be lost with it.
    if (from === HELLO) page()!.querySelector<HTMLElement>('.menu > button')?.focus({ preventScroll: true })
    onClose()
  }
  useModal(card, leave)
  useLayoutEffect(() => { page()!.inert = true; return () => { page()!.inert = false } }, [])
  const go = (to: number) => { if (to >= 0) keep('tour', 'seen'); setAt(Math.max(0, Math.min(end, to))) }

  const stop = stops[at] as (typeof stops)[number] | undefined
  const [spot, setSpot] = useState<{ lit: Box | null; x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    tab.value = stop && matchMedia(NARROW).matches ? stop[1] : before
    // Who steps back with the keys stays on that button as long as it is there.
    const box = card.current!, main = box.querySelector<HTMLElement>('.btn.main')
    if (document.activeElement === box || !box.contains(document.activeElement)) { main?.focus({ preventScroll: true }); if (!stop) main?.scrollIntoView({ block: 'nearest' }) }
    if (!stop) { setSpot(null); return }
    // The page may still move: a tab opens, a panel arrives, a phone is turned.
    let frame = 0, brought = false, last = ''
    const look = () => {
      frame = requestAnimationFrame(look)
      const el = document.querySelector(`[data-tour="${stop[0]}"]`)
      // Its tab may not be open yet.
      if (el && !brought && el.getClientRects().length) { el.scrollIntoView({ block: 'nearest', behavior: 'instant' }); brought = true }
      const lit = el && seen(el), W = innerWidth, H = innerHeight, { offsetWidth: cw, offsetHeight: ch } = box
      const [x, y] = lit ? place(lit, cw, ch, W, H) : [(W - cw) / 2, (H - ch) / 2], now = { lit, x: Math.round(x), y: Math.round(y) }
      if (JSON.stringify(now) !== last) { last = JSON.stringify(now); setSpot(now) }
    }
    look()
    return () => cancelAnimationFrame(frame)
  }, [at])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (at < 0 || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
      go(at + (e.key === 'ArrowRight' ? 1 : -1))
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [at])

  const list = (main: boolean) => <Button icon="import" look={main ? 'main' : undefined} onClick={() => { leave(); openDialog('import') }}>{w.list}</Button>
  const type = <Button icon="edit" onClick={() => { leave(); void beginEmpty() }}>{w.type}</Button>
  const stay = <button type="button" class="tour-link" onClick={leave}>{w.stay}</button>
  const [title, text] = at === HELLO ? [w.hello, w.why(num(doc.value.items.reduce((n, i) => n + i.qty, 0)))] : stop ? w.stops[stop[0]] : sample ? w.end : w.over
  const lit = spot?.lit
  return (
    <div class="tour">
      {lit ? <div class="tour-lit" style={{ left: `${lit.x}px`, top: `${lit.y}px`, width: `${lit.w}px`, height: `${lit.h}px` }} /> : <div class="tour-dark" />}
      <div class={`tour-card${stop ? '' : ' tour-middle'}`} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" ref={card} tabIndex={-1} style={stop && spot ? { transform: `translate(${spot.x}px, ${spot.y}px)` } : undefined}>
        <div aria-live="polite">
          {stop && <span class="sr">{w.step(at + 1, end)}</span>}
          <h2 id="tour-title">{title}</h2>
          <p id="tour-text">{text}</p>
        </div>
        {at === HELLO && <div class="tour-ways"><Button look="main" onClick={() => go(0)}>{w.show}</Button>{list(false)}{type}{stay}</div>}
        {stop && (
          <div class="tour-steps">
            <button type="button" class="tour-link" onClick={leave}>{w.stop}</button>
            <span class="n quiet" aria-hidden="true">{at + 1} / {end}</span>
            {at > 0 && <Button icon="back" label={w.back} onClick={() => go(at - 1)} />}
            <Button look="main" onClick={() => go(at + 1)}>{w.next}</Button>
          </div>
        )}
        {at === end && <div class="tour-ways">{sample ? <>{list(true)}{type}{stay}</> : <Button look="main" onClick={leave}>{w.done}</Button>}</div>}
      </div>
    </div>
  )
}
