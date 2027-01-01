// Precomputed with https://meetevenlab.vercel.app/evenlab.js v0.1 for CSS, Canvas and SVG.
// EvenLCH: L = 0.46 (light) or 0.72 (dark), h = [29, 185, 291, 121, 340] degrees.
// For each hue: toHex(lchToLab([L, Math.min(0.35, 0.96 * maxChroma(L, h)), h])).
export const formantBands = [
  { name: 'F1', light: '#cc3134', dark: '#fb9489' },
  { name: 'F2', light: '#147a6e', dark: '#29c5ae' },
  { name: 'F3', light: '#8553c6', dark: '#b9a4fb' },
  { name: 'F4', light: '#577713', dark: '#89c127' },
  { name: 'F5', light: '#c03091', dark: '#fb8cd1' },
] as const

export const defaultBands = () => formantBands.map((_, i) => i < 3)
export const bandColor = (i: number, night: boolean) => formantBands[i][night ? 'dark' : 'light']
