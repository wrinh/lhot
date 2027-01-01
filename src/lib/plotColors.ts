import { viridis, inferno } from './colormaps'

// EvenLCH v0.1, L = 0.46 / 0.72, C = min(0.38, 0.96 × maxChroma(L, h)).
// Hue angles for pitch, intensity, harmonicity and pulses are 252°, 75°, 149° and 320°.
const light = { pitch: '#156ec4', intensity: '#926412', harmonicity: '#167d40', pulses: '#b431b5' }
const dark = { pitch: '#68b7fa', intensity: '#e4a526', harmonicity: '#2cca6a', pulses: '#f488fa' }
export const trackColors = (night: boolean) => (night ? dark : light)

function ramp(rgb: number[], onDark: boolean) {
  const pixels = Uint32Array.from(rgb, (v) => 0xff000000 | ((v & 255) << 16) | (v & 0xff00) | (v >>> 16))
  const stops = Array.from(
    { length: 9 },
    (_, i) => '#' + rgb[Math.round((i * 255) / 8)].toString(16).padStart(6, '0'),
  )
  return { pixels, onDark, gradient: 'linear-gradient(90deg, ' + stops.join(', ') + ')' }
}
function gray(from: number, to: number) {
  return Array.from({ length: 256 }, (_, i) => Math.round(from + (i / 255) * (to - from)) * 0x010101)
}
const paper = ramp(gray(255, 12), false)
const inverted = ramp(gray(0, 216), true)
const green = ramp(viridis, true)
const fire = ramp(inferno, true)

type Display = { palette: string; white: boolean }
export function spectrogramRamp(options: Display, night: boolean) {
  if (options.palette === 'Viridis') return green
  if (options.palette === 'Inferno') return fire
  return night && !options.white ? inverted : paper
}

// Axes sit on the margin. Traces cross bright and dark pixels even within a single frame.
export function plotStyle(options: Display, night: boolean, visible: boolean) {
  const ramp = spectrogramRamp(options, night)
  const marginDark = night && !(options.white && options.palette === 'Praat' && visible)
  const onDark = visible ? ramp.onDark : marginDark
  return {
    marginDark,
    onDark,
    colors: trackColors(onDark),
    outline: visible ? (onDark ? '#06090eef' : '#fffffff0') : '',
  }
}
