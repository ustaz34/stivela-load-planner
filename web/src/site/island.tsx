// The part of a page that works in the browser. It is written into the page the way it looks
// at the start, so that nothing jumps, and sub.ts brings it to life.
import type { FunctionComponent } from 'preact'

/** `name` is the folder of the page; `is` the default export of its island.tsx; `ask` its
 *  properties, which travel as JSON. */
export function Island<P extends object>({ name, is: Is, ask }: { name: string; is: FunctionComponent<P>; ask: P }) {
  return <div class="island" data-island={name} data-ask={JSON.stringify(ask)}><Is {...ask} /></div>
}
