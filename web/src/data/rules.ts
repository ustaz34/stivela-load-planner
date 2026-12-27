// How a new shipment is planned until somebody changes it. The calculators of the site count by
// the same rules, so a plan that goes over into the program stays the same there.
import type { Rules } from '../model'

export const RULES: Rules = { gap: 0, keepOrder: true, useAxles: true, support: 0.75, level: 4 }
/** Whose weight limits count: the lower ones of Turkish law and of Directive 96/53/EC. */
export const LEGAL = 'TR+EU'
