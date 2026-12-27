// The user guide. Names that are on screen stand in «these signs»; a test looks for every
// one of them among the words of the program, so that a changed button cannot leave the
// guide behind.
import { strings } from '../../i18n'
import { DE } from './de'
import { EN } from './en'
import { TR } from './tr'

export const CHAPTERS = ['start', 'goods', 'vehicle', 'rules', 'plan', 'balance', 'lashing', 'carton', 'pallets', 'brake', 'papers', 'files', 'questions', 'keys'] as const
export type ChapterId = (typeof CHAPTERS)[number]

export type Part =
  | string
  /** One after the other. */
  | { steps: string[] }
  /** A name or a question, and what there is to say about it. */
  | { list: [string, string][] }
  /** What must not be missed. */
  | { note: string }

export type Guide = Record<ChapterId, { title: string; parts: Part[] }>

export const guide = strings<Guide>({ tr: TR, en: EN, de: DE })
