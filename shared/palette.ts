/** The poster-ink palette. Everything in the game is printed from these. */
export const INK = {
  red: '#d6332a',
  darkRed: '#8f1f1d',
  orange: '#e8752a',
  mustard: '#e9b23c',
  cream: '#f3e3c0',
  paper: '#e6d2a6',
  tan: '#c39a63',
  brown: '#7a4a2b',
  darkBrown: '#472a1c',
  olive: '#75803a',
  green: '#3f6b4a',
  teal: '#2f7f7c',
  sky: '#8fc1b8',
  navy: '#1f3a52',
  steel: '#7d8a8c',
  grey: '#a8a08e',
  charcoal: '#2c2a2b',
  black: '#191617',
} as const;

export type InkName = keyof typeof INK;
