import { expect, test } from 'bun:test'
import { bandColor, formantBands } from '../src/lib/formants'
import { plotStyle, spectrogramRamp, trackColors } from '../src/lib/plotColors'

test('Praat axes and overlays follow the plot background, including fixed white in a dark UI', () => {
  const opts = { palette: 'Praat', white: true }
  const fixed = plotStyle(opts, true, true)
  expect(fixed.onDark).toBe(false)
  expect(fixed.marginDark).toBe(false)
  expect(fixed.colors).toEqual(trackColors(false))
  expect(fixed.outline).toStartWith('#ffffff')
  expect(spectrogramRamp(opts, true).pixels[0]).toBe(0xffffffff)
  expect(plotStyle({ ...opts, white: false }, true, true).onDark).toBe(true)
  expect(plotStyle(opts, true, false).colors).toEqual(trackColors(true))
  expect(plotStyle(opts, true, false).outline).toBe('')
})

test('color maps keep their full ramps and use dark outlines even with light margins', () => {
  for (const palette of ['Viridis', 'Inferno']) {
    const opts = { palette, white: true }
    const ramp = spectrogramRamp(opts, false)
    expect(ramp).toBe(spectrogramRamp({ ...opts, white: false }, true))
    expect(ramp.pixels.length).toBe(256)
    const bytes = new Uint8Array(ramp.pixels.buffer)
    expect([...bytes.slice(0, 4)]).toEqual(palette === 'Viridis' ? [68, 1, 84, 255] : [0, 0, 4, 255])
    expect([...bytes.slice(-4)]).toEqual(
      palette === 'Viridis' ? [253, 231, 37, 255] : [252, 255, 164, 255],
    )
    const style = plotStyle(opts, false, true)
    expect(style.marginDark).toBe(false)
    expect(style.onDark).toBe(true)
    expect(style.outline).toStartWith('#06090e')
    expect(plotStyle(opts, false, false).onDark).toBe(false)
  }
})

test('the stroke or its outline remains distinct across every ramp step', () => {
  const luminance = (rgb: number[]) =>
    rgb.reduce((sum, channel, i) => {
      const v = channel / 255
      return (
        sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      )
    }, 0)
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  for (const palette of ['Praat', 'Viridis', 'Inferno']) {
    for (const night of [true, false]) {
      const opts = { palette, white: false }
      const { outline, onDark, colors } = plotStyle(opts, night, true)
      const { pitch, intensity, harmonicity } = colors
      const fills = [
        pitch,
        intensity,
        harmonicity,
        ...formantBands.map((_, i) => bandColor(i, onDark)),
      ].map((c) => luminance(rgb(c)))
      const edge = rgb(outline)
      const opacity = parseInt(outline.slice(-2), 16) / 255
      const bytes = new Uint8Array(spectrogramRamp(opts, night).pixels.buffer)
      let worstEdge = Infinity,
        worstVisible = Infinity
      for (let i = 0; i < bytes.length; i += 4) {
        const bg = Array.from(bytes.slice(i, i + 3))
        const y = luminance(bg)
        const rim = luminance(edge.map((c, j) => c * opacity + bg[j] * (1 - opacity)))
        for (const fill of fills) {
          worstEdge = Math.min(worstEdge, contrast(fill, rim))
          worstVisible = Math.min(worstVisible, Math.max(contrast(fill, y), contrast(rim, y)))
        }
      }
      expect(worstEdge).toBeGreaterThan(4.5)
      expect(worstVisible).toBeGreaterThan(2)
    }
  }
})
