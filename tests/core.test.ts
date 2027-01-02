import { test, expect } from 'bun:test'
import {
  demo,
  parseGrid,
  serialize,
  decodeGrid,
  blank,
  insert,
  removeBoundary,
  isPhonetic,
} from '../src/lib/grid'
import { wav, nearestZero, peakLevels } from '../src/lib/audio'
import { mean, measurements } from '../src/lib/engine'
test('phonetic tier names and IPA symbols use the phonetic font', () => {
  for (const name of ['IPA', 'speaker_ipa', 'IPA-1', '音标', 'Phonetic'])
    expect(isPhonetic(name, 'ta')).toBe(true)
  for (const text of ['paɪ˧˥', 't͡s', 'ɕjoʊ˥˩', 'ʰ']) expect(isPhonetic('notes', text)).toBe(true)
  expect(isPhonetic('participant', '白')).toBe(false)
  expect(isPhonetic('words', 'café')).toBe(false)
})
for (const short of [false, true])
  test('TextGrid round trip ' + short, () => {
    const ts = demo()
    ts[0].marks[2].text = 'a "quoted" word!\npaɪ'
    const point = blank('Points', true)
    point.marks.push({ at: 0.75, text: 'q' })
    ts.push(point)
    expect(parseGrid(serialize(ts, 3.2, short))).toEqual({ duration: 3.2, tiers: ts })
  })
test('Chronological TextGrid', () => {
  expect(
    parseGrid(
      '"Praat chronological TextGrid text file"\n0 1 ! Time domain.\n2 ! Number of tiers.\n"IntervalTier" "words" 0 1\n"TextTier" "points" 0 1\n1 0 0.5 "a"\n2 0.25 "P"\n1 0.5 1 "b"',
    ).tiers[1].marks[0],
  ).toEqual({ at: 0.25, text: 'P' })
})
test('BOM and supplementary IPA characters', () => {
  expect(decodeGrid(new Uint8Array([254, 255, 0, 65]).buffer)).toBe('A')
  expect(decodeGrid(new Uint8Array([255, 254, 65, 0]).buffer)).toBe('A')
})
test('boundary insertion and merge', () => {
  const t = blank('words')
  expect(insert(t, 0.2, 1)).toBeTrue()
  expect(insert(t, 0.2, 1)).toBeFalse()
  t.marks[1].text = '花'
  removeBoundary(t, 0.2)
  expect(t.marks).toEqual([{ at: 0, text: '花' }])
})
test('wave PCM and float headers', () => {
  const x = Float32Array.of(-1, 0, 1)
  const pcm = new DataView(wav(x, 8000)),
    f = new DataView(wav(x, 8000, true))
  expect(pcm.getUint32(40, true)).toBe(6)
  expect(pcm.getInt16(44, true)).toBe(-32768)
  expect(f.getUint16(20, true)).toBe(3)
  expect(f.getFloat32(52, true)).toBe(1)
})
test('zero crossings and peaks', () => {
  const x = Float32Array.from({ length: 1000 }, (_, i) => (i < 502 ? 1 : -1))
  expect(nearestZero(x, 1000, 0.5)).toBe(0.502)
  expect(peakLevels(x).at(-1)!.includes(-1)).toBeTrue()
})
test('unvoiced frames excluded, dB mean and energy mean differ', () => {
  const tracks = {
    sampleRate: 10,
    duration: 1,
    pitch: {
      t1: 0,
      dt: 0.25,
      frames: [100, null, 200].map((frequency, i) => ({ time: i / 4, frequency, strength: 1 })),
    },
    intensity: { t1: 0, dt: 0.25, values: [50, 70] },
  }
  expect(measurements(tracks, 0, 0.5, false).F0).toBe(150)
  expect(measurements(tracks, 0, 0.5, false).Intensity).toBe(60)
  expect(measurements(tracks, 0, 0.5, true).Intensity).toBeCloseTo(67.03, 1)
})
import { fitTrend } from '../src/lib/trend'
import { subtractRange } from '../build/plex'
for (const method of ['robust', 'robust_slow', 'least_squares'])
  test('cepstral trend ' + method, () => {
    expect(fitTrend(Float32Array.of(1, 7, 2, 9, 3, 11, 4, 13), method)).toEqual({
      slope: 2,
      intercept: 5,
    })
  })
test('font unicode-range subtraction keeps fallback disjoint from core glyphs', () => {
  expect(subtractRange('U+4e00-4e05, U+4e10', new Set([0x4e00, 0x4e02, 0x4e03, 0x4e10]))).toBe(
    'U+4e01,U+4e04-4e05',
  )
  expect(subtractRange('U+4e00', new Set([0x4e00]))).toBe('')
})
