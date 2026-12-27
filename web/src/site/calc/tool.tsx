// The paper form that every calculator is: fields, and beside them the answer.
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { ready } from './ask'

export const FAULT = 'Hesap yapılamadı. Bağlantınızı denetleyip sayfayı yenileyin; yine olmazsa tarayıcınızı güncelleyin.'

/** `busy`: what is shown still answers the question before the one in the fields. */
export function Tool({ busy, children }: { busy: boolean; children: ComponentChildren }) {
  return <div class="tool" onFocusIn={ready} onPointerDown={ready} aria-busy={busy}>{children}</div>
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
