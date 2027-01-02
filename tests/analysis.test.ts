import { expect, test } from 'bun:test'
import { detailWindow } from '../src/lib/resolution'
import { formantCloud, vowelPoints, visiblePoints } from '../src/lib/vowels'
import { blank } from '../src/lib/grid'

const settings = { windowLength: 0.005, maxTimeColumns: 2400 }
test('time columns are recomputed over a padded viewport with absolute sample offsets', () => {
  const request = detailWindow(
    { start: 120, end: 121, rate: 16000 },
    600 * 16000,
    0.25,
    1000,
    settings,
    'Linear',
  )!
  expect(request.from).toBe(119.95 * 16000)
  expect(request.to).toBe(121.05 * 16000)
  expect(request.offset).toBe(request.from / 16000)
  expect(request.limit).toBeLessThanOrEqual(2400)
  expect(request.timeStep).toBeCloseTo(0.001)
  expect(
    detailWindow({ start: 0, end: 600, rate: 16000 }, 600 * 16000, 0.25, 1000, settings, 'Linear'),
  ).toBeUndefined()
  expect(
    detailWindow({ start: 1, end: 5, rate: 16000 }, 600 * 16000, 0.002, 1000, settings, 'Linear'),
  ).toBeUndefined()
})
test('local analysis clips edge padding to PCM and honors the user cap', () => {
  for (const mode of ['Linear', 'Mel', 'Bark', 'CPPS']) {
    const view = { start: 0, end: 0.5, rate: 44100 }
    const plan = detailWindow(view, 441000, 0.1, 920, { ...settings, maxTimeColumns: 128 }, mode)!
    expect(plan.from).toBe(0)
    expect(plan.limit).toBe(128)
    expect(detailWindow({ ...view, start: 9.9, end: 10 }, 441000, 0.1, 920, settings, mode)!.to).toBe(
      441000,
    )
  }
})
const times = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
const pitch = {
  t1: 0,
  dt: 0.1,
  frames: times.map((time, i) => ({ time, frequency: i === 3 ? null : 150, strength: 0.8 })),
}
const formants = {
  t1: 0,
  dt: 0.1,
  frames: times.map((time, i) => ({
    time,
    formants: (i === 6 ? [300] : [300 + i * 100, 1900]).map((frequency) => ({
      frequency,
      bandwidth: 60,
    })),
  })),
}
test('vowel space pairs F1 and F2 on voiced frames and excludes the right edge', () => {
  const points = vowelPoints(formants, pitch, 0.1, 0.9, 1)
  expect(points.map((p) => p.f1)).toEqual([400, 500, 700, 800, 1000, 1100])
  expect(visiblePoints(points, 3)).toEqual([points[0], points[3], points[5]])
  expect(vowelPoints(formants, undefined, 0, 1, 1)).toEqual([])
})
test('interval summaries use the middle half of each labeled interval', () => {
  const tier = blank('IPA')
  tier.marks = [
    { at: 0, text: 'i' },
    { at: 0.4, text: 'a' },
    { at: 0.8, text: '' },
  ]
  const means = vowelPoints(formants, pitch, 0, 1, 1, tier)
  expect(means.map((p) => [p.label, p.f1, p.count])).toEqual([
    ['i', 450, 2],
    ['a', 800, 1],
  ])
  expect(vowelPoints(formants, pitch, 0.2, 0.4, 1, tier)[0].f1).toBe(500)
  expect(vowelPoints(formants, pitch, 0, 1, 1, blank('point', true))).toEqual([])
})

test('inspector shows paired voiced samples inside the selection, or the whole cloud at a cursor', () => {
  expect(formantCloud(formants, pitch, 0.1, 0.9).map((p) => p.f1)).toEqual([
    400, 500, 700, 800, 1000, 1100,
  ])
  expect(formantCloud(formants, pitch, 0.2, 0.2)).toHaveLength(8)
  expect(formantCloud(formants, pitch, 0.3, 0.4)).toEqual([])
  expect(formantCloud(formants, undefined, 0, 1)).toEqual([])
})
test('inspector keeps a bounded sample even for a long recording', () => {
  const frames = Array.from({ length: 7200 }, (_, i) => ({ ...formants.frames[0], time: i * 0.1 }))
  const track = { ...pitch, frames: frames.map(({ time }) => ({ ...pitch.frames[0], time })) }
  expect(formantCloud({ ...formants, frames }, track, 0, 720)).toHaveLength(360)
})
