// How a page asks the engine. The same question is put twice: while the site is built, for the
// answer that stands in the page (now.ts), and in the browser, for whatever a visitor types.
import { useEffect, useRef, useState } from 'preact/hooks'
import { tool } from '../../engine/tools'

/** A function of the engine by its name (crates/loadplan-wasm); objects go in, objects come out. */
export type Call = <T>(name: string, ...args: unknown[]) => T | Promise<T>

/** Gets the engine ready, so that the first answer does not wait for it. It weighs half a
 *  megabyte, so it is fetched when a visitor touches the calculator and not before. */
let warm = false
export const ready = () => { if (!warm) { warm = true; tool('version').catch(() => { warm = false }) } }

/** Keeps the answer in step with the question. `first` is the question and answer of the written
 *  page. A new question waits until typing rests; an answer that comes after a newer question is
 *  dropped.
 *
 *  Until the new answer is there the old one stays, and `asked` is what it was asked for. Every
 *  figure, name and drawing beside the fields belongs to `asked`: on a slow line the engine takes
 *  seconds, and "33 pallets" must not stand next to a van that was chosen meanwhile. */
export function useAnswer<Q, A>(first: { question: Q; told: A }, question: Q, answer: (q: Q, call: Call) => Promise<A>) {
  const key = JSON.stringify(question)
  const [told, setTold] = useState(() => ({ key: JSON.stringify(first.question), asked: first.question, answer: first.told, fault: false }))
  const waits = useRef(told.key)
  useEffect(() => {
    if (waits.current === key) return
    waits.current = key
    const t = setTimeout(() => {
      answer(question, tool).then(
        a => { if (waits.current === key) setTold({ key, asked: question, answer: a, fault: false }) },
        e => { console.warn(e); if (waits.current === key) setTold(b => ({ ...b, key, fault: true })) })
    }, 120)
    return () => clearTimeout(t)
  }, [key])
  return { answer: told.answer, asked: told.asked, fault: told.fault, busy: told.key !== key }
}
