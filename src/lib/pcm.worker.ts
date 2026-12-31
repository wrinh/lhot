import { fitTrend } from './trend'
import { peakLevels } from './audio'
self.onmessage = ({
  data,
}: {
  data: {
    samples: Float32Array
    id: number
    kind: 'peaks' | 'stats' | 'robust' | 'robust_slow' | 'least_squares'
    duration: number
  }
}) => {
  const { samples, id, kind, duration } = data
  if (kind === 'peaks') {
    const levels = peakLevels(samples)
    postMessage({ id, levels }, { transfer: levels.map((level) => level.buffer) })
    return
  }
  if (kind !== 'stats') {
    postMessage({ id, stats: fitTrend(samples, kind) })
    return
  }
  let sum = 0,
    cross = 0,
    last = 0
  for (const v of samples) {
    sum += v * v
    if (v) {
      if (last * v < 0) cross++
      last = v
    }
  }
  postMessage({
    id,
    stats: {
      RMS: samples.length ? Math.sqrt(sum / samples.length) : null,
      ZCR: duration > 0 ? cross / duration : null,
    },
  })
}
