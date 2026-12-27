// Every panel and dialog of the program. They load on first use.
import type { Tab } from '../state/ui'
import type { Loader } from './lazy'

export const panels: Partial<Record<Tab, Loader>> = {
  balance: () => import('./panels/balance'),
  lashing: () => import('./panels/lashing'),
  carton: () => import('./panels/carton'),
  brake: () => import('./panels/brake'),
  edit: () => import('./panels/edit'),
}

export const dialogs: Record<string, Loader> = {
  import: () => import('./dialogs/import'),
  export: () => import('./dialogs/export'),
  files: () => import('./dialogs/files'),
  vehicles: () => import('./dialogs/vehicles'),
  strength: () => import('./dialogs/strength'),
  pallets: () => import('./dialogs/pallets'),
  share: () => import('./dialogs/share'),
  loader: () => import('./dialogs/loader'),
  film: () => import('./dialogs/film'),
  report: () => import('./dialogs/report'),
  guide: () => import('./dialogs/guide'),
  about: () => import('./dialogs/about'),
  tour: () => import('./dialogs/tour'),
}
