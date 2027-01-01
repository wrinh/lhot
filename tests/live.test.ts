import { expect, test } from 'bun:test'
import { bandColor, defaultBands, formantBands } from '../src/lib/formants'
import { frameCount, historySeconds, hopSeconds, pushFrame } from '../src/lib/live'

test('live history retains the most recent five seconds in time order', () => {
  const frames: number[] = []
  for (let i = 0; i < frameCount * 3; i++) pushFrame(frames, i)
  expect(historySeconds).toBe(5)
  expect(frames.length * hopSeconds).toBe(5)
  expect(frames[0]).toBe(frameCount * 2)
  expect(frames.at(-1)).toBe(frameCount * 3 - 1)
})

test('formant tracks have distinct colors and independent visibility', () => {
  for (const dark of [false, true]) {
    const colors = formantBands.map((_, i) => bandColor(i, dark))
    expect(new Set(colors).size).toBe(5)
  }
  const visible = defaultBands()
  visible[1] = false
  expect(visible).toEqual([true, false, true, false, false])
  expect(defaultBands()).toEqual([true, true, true, false, false])
})

test('formant markers have comparable contrast on each theme background', () => {
  for (const dark of [false, true]) {
    const ratios = formantBands.map((_, i) => {
      const hex = bandColor(i, dark)
      const [r, g, b] = [1, 3, 5].map((offset) => {
        const v = parseInt(hex.slice(offset, offset + 2), 16) / 255
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      })
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
      return dark ? (luminance + 0.05) / 0.05 : 1.05 / (luminance + 0.05)
    })
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5)
    expect(Math.max(...ratios) - Math.min(...ratios)).toBeLessThan(0.15)
  }
})
