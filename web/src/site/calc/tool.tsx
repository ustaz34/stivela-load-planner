// The paper form that every calculator is: fields, and beside them the answer.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../../ui/icons'
import { ready } from './ask'

export const FAULT = 'Hesap yapılamadı. Bağlantınızı denetleyip sayfayı yenileyin; yine olmazsa tarayıcınızı güncelleyin.'

/** `busy`: what is shown still answers the question before the one in the fields. */
export function Tool({ busy, children }: { busy: boolean; children: ComponentChildren }) {
  const { calc, bar } = usePeek(busy)
  return (
    <>
      <div class="tool" ref={calc} onFocusIn={ready} onPointerDown={ready} aria-busy={busy}>{children}</div>
      {bar}
    </>
  )
}

/** On a phone the answer stands below the fields, out of sight while they are typed into. Its
 *  figure then stands in a slim bar at the lower edge, which leads to it. For the eye and the
 *  thumb only: the answer itself is read aloud already.
 *  A hook, not a component: with the same properties as before a component is not drawn again
 *  here (signals), and the bar would keep an old figure. `calc` goes on the calculator. */
export function usePeek(busy?: boolean) {
  const of = useRef<HTMLDivElement>(null)
  const [bar, setBar] = useState<{ text: string; color: string; lift: number } | null>(null)
  const look = () => {
    const calc = of.current, answer = calc?.querySelector('.tool-answer')
    if (!calc || !answer) return setBar(null)
    const figure = answer.querySelector('b') ?? answer, view = window.visualViewport
    // A keyboard covers the lower part of the window without making it smaller.
    const bottom = view ? view.offsetTop + view.height : innerHeight
    const at = figure.getBoundingClientRect(), all = calc.getBoundingClientRect()
    // Out of sight below, or under the bar above; and only while the calculator is on the screen.
    if (!((at.bottom > bottom || at.top < 60) && all.top < bottom && all.bottom > 120)) return setBar(null)
    const next = { text: figure.textContent!, color: getComputedStyle(figure).color, lift: Math.max(0, Math.round(innerHeight - bottom)) }
    setBar(was => (was && was.text === next.text && was.color === next.color && was.lift === next.lift ? was : next))
  }
  // After every answer, and whenever it may have come into sight or left it.
  useLayoutEffect(look)
  useEffect(() => {
    const view = window.visualViewport, moved = [[window, 'scroll'], [window, 'resize'], [view, 'scroll'], [view, 'resize']] as const
    moved.forEach(([on, what]) => on?.addEventListener(what, look, { passive: true }))
    const grown = new ResizeObserver(look)
    grown.observe(of.current!)
    return () => { moved.forEach(([on, what]) => on?.removeEventListener(what, look)); grown.disconnect() }
  }, [])
  const go = () => {
    // The keyboard goes, so that the answer has the room.
    ;(document.activeElement as HTMLElement | null)?.blur()
    of.current!.querySelector('.tool-answer')!.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  return {
    calc: of,
    bar: bar && (
      <button type="button" class={busy ? 'tool-peek busy' : 'tool-peek'} aria-hidden="true" tabIndex={-1} style={{ bottom: `${bar.lift}px` }} onMouseDown={e => e.preventDefault()} onClick={go}>
        <b style={{ color: bar.color }}>{bar.text}</b>
        <span>Sonuca git<Icon name="down" size={16} /></span>
      </button>
    ),
  }
}

/** The side of the answer. On a slow line the first one waits for half a megabyte of engine;
 *  then the page says so instead of standing still. */
export function Out({ busy, fault, children }: { busy: boolean; fault: boolean; children: ComponentChildren }) {
  const late = useLate(busy)
  return (
    <div class="tool-out">
      {late && <p class="tool-wait" role="status">Hesaplanıyor…</p>}
      {fault ? <p class="tool-fault">{FAULT}</p> : children}
    </div>
  )
}

/** Whether `busy` has lasted long enough to be worth a word. */
export function useLate(busy: boolean, after = 700) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!busy) return setLate(false)
    const t = setTimeout(() => setLate(true), after)
    return () => clearTimeout(t)
  }, [busy])
  return late && busy
}
