/** A number and its unit stay on one line, also in a narrow cell. */
export const tie = (text: string) => text.replace(/ /g, '\u00a0')
/** For names such as "Tenteli TIR 13,6 m" or "80 × 120 cm (euro palet)": a number is not
 *  parted from its unit, nor a size at its "×". */
export const unbroken = (text: string) => text.replace(/(?<=\d) (?=(?:mm|cm|m|t|kg)(?!\p{L}))|(?<=\d) × (?=\d)/gu, tie)
