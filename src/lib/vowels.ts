import type { Tracks } from './engine'
import type { Tier } from './grid'

export type VowelPoint = {
  label: string
  start: number
  end: number
  f1: number
  f2: number
  count: number
}

function voicedPair(
  frame: NonNullable<Tracks['formants']>['frames'][number],
  pitch: NonNullable<Tracks['pitch']>,
) {
  const time = frame.time
  const f1 = frame.formants[0]?.frequency,
    f2 = frame.formants[1]?.frequency
  if (!(f1 > 0 && f2 > f1 && Number.isFinite(f2))) return
  const f0 = pitch.frames[Math.round((time - pitch.t1) / pitch.dt)]?.frequency
  if (!f0 || f0 <= 0 || !Number.isFinite(f0)) return
  return { f1, f2 }
}

// Use paired formants from the same voiced frame. Tier means use the middle half
// of each labeled interval, avoiding transitions at annotation boundaries.
export function vowelPoints(
  formants: Tracks['formants'],
  pitch: Tracks['pitch'],
  start: number,
  end: number,
  duration: number,
  tier?: Tier,
) {
  const points: VowelPoint[] = []
  if (!formants || !pitch || end <= start || tier?.point) return points
  let j = 0,
    last = -1
  for (const frame of formants.frames) {
    const time = frame.time
    if (time < start) continue
    if (time >= end) break
    const pair = voicedPair(frame, pitch)
    if (!pair) continue
    const { f1, f2 } = pair
    if (!tier) {
      points.push({
        label: '',
        start: Math.max(start, time - formants.dt / 2),
        end: Math.min(end, time + formants.dt / 2),
        f1,
        f2,
        count: 1,
      })
      continue
    }
    const marks = tier.marks
    while (j + 1 < marks.length && marks[j + 1].at <= time) j++
    const m = marks[j],
      label = m?.text.trim()
    if (!label) continue
    const until = marks[j + 1]?.at ?? duration
    const trim = (until - m.at) / 4
    if (time < m.at + trim || time >= until - trim - 1e-9) continue
    if (last !== j) {
      points.push({ label, start: Math.max(start, m.at), end: Math.min(end, until), f1, f2, count: 1 })
      last = j
    } else {
      const item = points.at(-1)!
      item.f1 += f1
      item.f2 += f2
      item.count++
    }
  }
  for (const point of points) {
    point.f1 /= point.count
    point.f2 /= point.count
  }
  return points
}

export function visiblePoints(points: VowelPoint[], limit = 1500) {
  if (points.length <= limit) return points
  return Array.from(
    { length: limit },
    (_, i) => points[Math.round((i * (points.length - 1)) / (limit - 1))],
  )
}

// Bound the inspector's work independently of the length of the recording.
export function formantCloud(
  formants: Tracks['formants'],
  pitch: Tracks['pitch'],
  a: number,
  b: number,
) {
  const points: { f1: number; f2: number }[] = []
  if (!formants || !pitch) return points
  const { frames, t1, dt } = formants
  const first = b > a ? Math.max(0, Math.ceil((a - t1) / dt - 1e-9)) : 0
  const end = b > a ? Math.min(frames.length, Math.ceil((b - t1) / dt - 1e-9)) : frames.length
  const stride = Math.max(1, Math.ceil((end - first) / 360))
  for (let i = first; i < end; i += stride) {
    const pair = voicedPair(frames[i], pitch)
    if (pair) points.push(pair)
  }
  return points
}
