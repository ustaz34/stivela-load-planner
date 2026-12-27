// Colours of the goods: inks as they look printed on corrugated board. None of them comes
// near the blue of the stage.
export const INKS = [
  '#c49a6c', '#e7e1d6', '#d2a03e', '#a9503b', '#7e8450', '#3f7c7a',
  '#4b4f5a', '#cf8e7b', '#8daec6', '#7b4b63', '#a86f36', '#dbc6a0',
] as const

export const ink = (i: number) => INKS[((i % INKS.length) + INKS.length) % INKS.length]
