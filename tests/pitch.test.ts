import { expect, test } from 'bun:test'
import { pitchReading, pitchScale, pitchScales } from '../src/lib/pitch'

test('scientific pitch notation resolves octaves, accidentals and signed cents', () => {
  expect(pitchReading(440, 'SPN')).toBe('A4')
  expect(pitchReading(261.625565, 'SPN')).toBe('C4')
  expect(pitchReading(277.1826, 'SPN')).toBe('C♯4')
  expect(pitchReading(220 * 2 ** (17 / 1200), 'SPN')).toBe('A3 +17¢')
  expect(pitchReading(190.5, 'SPN')).toBe('G3 −49¢')
})
test('pitch units retain continuous coordinates with A4 at MIDI 69 and zero cents', () => {
  expect(pitchScale(440, 'MIDI')).toBe(69)
  expect(pitchScale(440 * 2 ** (0.5 / 12), 'SPN')).toBeCloseTo(69.5)
  expect(pitchReading(880, 'cent')).toBe('1200')
  expect(pitchReading(220, 'cent')).toBe('-1200')
  expect(pitchReading(200, 'st 100')).toBe('12.00')
  expect(pitchReading(440, 'log Hz')).toBe('440.00')
})
test('missing or unvoiced pitch stays blank on all scales', () => {
  for (const scale of pitchScales)
    for (const hz of [null, undefined, NaN, Infinity, 0, -1]) expect(pitchReading(hz, scale)).toBe('—')
})
