// Keeps the stage in step with the test while its panel is open: one player per test, numbers
// on the pieces that went farthest, and a view that shows the movement.
import { effect, signal } from '@preact/signals'
import type { Vec3 } from '../model'
import { playing, step } from '../state/plan'
import { stage } from '../state/stage'
import { chosenGroup, dark, view } from '../state/ui'
import { turns } from './drive'
import { Player } from './player'
import { movers, onStage, ready, rolling, test, time, which } from './run'

/** Numbers that would cover each other: the first of them stays. Places in pixels. */
export function apart(at: [number, number][]): boolean[] {
  const done: [number, number][] = []
  return at.map(p => !done.some(d => Math.abs(d[0] - p[0]) < 24 && Math.abs(d[1] - p[1]) < 24) && !!done.push(p))
}

export function live(): () => void {
  const player = signal<Player | null>(null)
  let before: typeof view.value = null
  let pins: { el: HTMLElement; at: Vec3; group: number; piece: number; since: number; gone: () => void }[] = []
  // A number shows up when its piece begins to move.
  const follow = (p: Player) => { for (const q of pins) { p.place(q.piece).forEach((v, a) => { q.at[a] = v }); q.el.hidden = time.peek() < q.since } }

  const off = [
    // The loading film and the test both move the goods: the test steps back for the film.
    effect(() => {
      const s = stage.value, t = test.value, free = step.value === Infinity && !playing.value
      player.peek()?.dispose()
      player.value = s && t && free && ready.value ? new Player(s, t) : null
    }),
    effect(() => {
      dark.value
      const p = player.value
      if (p) p.strap = getComputedStyle(document.documentElement).getPropertyValue('--strap').trim()
    }),
    effect(() => { const p = player.value, t = test.value; if (p && t) { p.show(time.value, onStage(t, which.value)); follow(p) } }),

    // A running film tells the stage that more is to come, so that it may draw coarser on slow machines.
    effect(() => {
      const s = stage.value, on = rolling.value && !!player.value
      if (!s || !on) return
      const more = () => true
      s.tickers.add(more)
      s.invalidate()
      return () => { s.tickers.delete(more) }
    }),

    // From behind one sees best how a load leaves to the side. A view of the user's own stays.
    effect(() => {
      const t = test.value, on = ready.value
      if (on && t && turns(t.options.move)) { if (view.peek() && view.peek() !== 'rear') { before = view.peek(); view.value = 'rear' } }
      else if (!t && before) { if (view.peek() === 'rear') view.value = before; before = null }
    }),

    effect(() => {
      const p = player.value, t = test.value, s = stage.value, run = t && onStage(t, which.value)
      if (!p || !s || !run?.found) return
      // The number of the chosen block goes first, then those of the pieces that went farthest.
      const seen = (el: HTMLElement) => {
        const on = pins.filter(q => !q.el.hidden).sort((a, b) => +(b.group === chosenGroup.peek()) - +(a.group === chosenGroup.peek()))
        const free = apart(on.map(q => { const v = s.world(q.at).project(s.camera); return [(v.x * s.canvas.clientWidth) / 2, (v.y * s.canvas.clientHeight) / 2] }))
        return free[on.findIndex(q => q.el === el)] ?? false
      }
      pins = movers(t!, run).map((m, i) => {
        const el = document.createElement('span'), at = p.place(m.piece)
        el.className = 'brake-pin n'
        el.textContent = String(i + 1)
        el.setAttribute('aria-hidden', 'true')
        s.canvas.parentElement!.append(el)
        return { el, at, group: m.group, piece: m.piece, since: m.since, gone: s.pin({ at, el, show: () => seen(el) }) }
      })
      follow(p)
      return () => { for (const q of pins) { q.gone(); q.el.remove() } pins = [] }
    }),
  ]
  return () => { off.forEach(f => f()); player.peek()?.dispose(); if (before && view.peek() === 'rear') view.value = before }
}
