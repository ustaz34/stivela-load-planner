// The script of every page besides the opening page: sets language and theme, and brings the
// calculators to life (island.tsx).
import '../styles/fonts.css'
import '../styles/tokens.css'
import '../styles/base.css'
import '../styles/app.css'
import './frame.css'
import './sub.css'
import { h, render, type FunctionComponent } from 'preact'
import { lang, type Lang } from '../i18n'
import { guest } from '../state/storage'
import { Toasts } from '../ui/toasts'
import './anew'
import { early } from './early'
import { settle } from './settle'

const root = document.documentElement
settle()
// What a visitor tries here must not touch the shipment they may have in the program.
guest()
lang.value = root.lang as Lang

const islands = import.meta.glob<{ default: FunctionComponent<any> }>('./pages/*/island.tsx')
await Promise.all([...document.querySelectorAll<HTMLElement>('[data-island]')].map(async el => {
  const { default: Is } = await islands[`./pages/${el.dataset.island}/island.tsx`]()
  // Drawn anew: the security policy has dropped the style attributes of the written page.
  const fill = early(el)
  el.replaceChildren()
  render(h(Is, JSON.parse(el.dataset.ask!)), el)
  await fill()
}))
// Fields say here why they went back to the number before.
render(h(Toasts, {}), document.body.appendChild(document.createElement('div')))
root.dataset.ready = 'yes'
