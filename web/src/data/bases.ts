/** Footprints of the common pallets in mm: euro, industrial, half, US 48 × 40 inches, chemical. */
export const BASES = [[1200, 800], [1200, 1000], [800, 600], [1219, 1016], [1140, 1140]] as const

/** The one that goods of this length and width stand on, or -1. */
export const baseOf = (length: number, width: number) => BASES.findIndex(([a, b]) => (a === length && b === width) || (a === width && b === length))
