import type { detailWindow } from './resolution'
import {
  createNganWorkerPool,
  createNgan,
  type MultiAnalysisResult,
  type NganWorkerPool,
  type PitchOptions,
  type FormantOptions,
  type CppsOptions,
  type HarmonicityOptions,
} from '@wrinh/ngan'
import workerUrl from '@wrinh/ngan/worker?worker&url'
import workletUrl from '@wrinh/ngan/worklet?worker&url'
export { workletUrl }
let module: WebAssembly.Module
let instance: Promise<NganWorkerPool> | undefined
export function init(m: WebAssembly.Module) {
  module = m
}
export const pool = () => (instance ??= createNganWorkerPool({ workerUrl, wasmSource: module }))
export const microphoneEngine = () => createNgan({ wasmSource: module })
export const defaults = {
  pitch: {
    method: 'filtered_ac',
    pitchFloor: 50,
    pitchCeiling: 800,
    timeStep: 0,
    maxCandidates: 15,
    veryAccurate: false,
    attenuationAtTop: 0.03,
    voicingThreshold: 0.5,
    silenceThreshold: 0.09,
    octaveCost: 0.055,
    octaveJumpCost: 0.35,
    voicedUnvoicedCost: 0.14,
  } as Required<PitchOptions>,
  formants: {
    timeStep: 0,
    maxNumFormants: 5,
    maxFormantFreq: 5500,
    windowLength: 0.025,
    preEmphasisFrom: 50,
    track: false,
    numTracks: 3,
    refF1: 550,
    refF2: 1650,
    refF3: 2750,
    refF4: 3850,
    refF5: 4950,
  } as Required<FormantOptions>,
  intensity: { minPitch: 100, subtractMean: true },
  harmonicity: { method: 'cc', minPitch: 75 } as HarmonicityOptions,
  spectrogram: { windowLength: 0.005, maximumFrequency: 5000, maxTimeColumns: 2400 },
  cpps: {
    fitMethod: 'robust_slow',
    lineType: 'exponential_decay',
    tiltLineQuefrencyMin: 0.001,
    tiltLineQuefrencyMax: 0.05,
    timeAveragingWindow: 0.02,
    quefrencyAveragingWindow: 0.0005,
  } as CppsOptions,
  scale: 'Hz',
  mode: 'Linear',
  palette: 'Praat',
  range: 70,
  white: false,
  energy: true,
  filtered: true,
}
export type Params = typeof defaults
export type AnalysisOptions = Pick<
  Params,
  'pitch' | 'formants' | 'intensity' | 'harmonicity' | 'spectrogram' | 'mode' | 'cpps'
>
export type Tracks = MultiAnalysisResult
export const matrix = (data: Tracks) =>
  data.spectrogram ?? data.melSpectrogram ?? data.barkSpectrogram ?? data.cpps?.cepstrogram

function spectralOptions(
  rate: number,
  o: AnalysisOptions,
  detail?: NonNullable<ReturnType<typeof detailWindow>>,
) {
  const spec = {
    ...o.spectrogram,
    maximumFrequency: Math.min(o.spectrogram.maximumFrequency, rate / 2),
    ...(detail && { timeStep: detail.timeStep, maxTimeColumns: detail.limit }),
  }
  return {
    spectrogram: o.mode === 'Linear' && spec,
    melSpectrogram: o.mode === 'Mel' && spec,
    barkSpectrogram: o.mode === 'Bark' && spec,
    cpps: o.mode === 'CPPS' && {
      ...o.cpps,
      includeCepstrogram: true,
      maxTimeColumns: spec.maxTimeColumns,
      ...(detail && { timeStep: detail.timeStep }),
    },
  }
}

export async function analyzeWindow(
  samples: Float32Array,
  rate: number,
  params: AnalysisOptions,
  window: NonNullable<ReturnType<typeof detailWindow>>,
  signal: AbortSignal,
) {
  const client = await pool()
  signal.throwIfAborted()
  const part = samples.slice(window.from, window.to)
  const opts = spectralOptions(rate, params, window)
  const data =
    part.length > 30 * rate
      ? await client.analyzeLongAudio(part, rate, {
          ...opts,
          chunkDurationSeconds: 10,
          retainChunks: false,
          signal,
        })
      : await client.analyze(part, rate, opts)
  signal.throwIfAborted()
  const grid = matrix(data)
  if (!grid?.numberOfTimeFrames) return
  // Local grid centers are relative to the padded slice. Keep the overview and all track times intact.
  grid.t1 += window.offset
  return data
}

export async function analyze(
  samples: Float32Array,
  rate: number,
  o: AnalysisOptions,
  pulses: boolean,
  signal: AbortSignal,
  progress: (p: number, chunk?: Tracks) => void,
) {
  const client = await pool()
  signal.throwIfAborted()
  const opts = {
    pitch: o.pitch,
    formants: o.formants,
    intensity: o.intensity,
    harmonicity: o.harmonicity,
    voiceReport: pulses,
    ...spectralOptions(rate, o),
  }
  if (samples.length > rate * 30) {
    return client.analyzeLongAudio(samples, rate, {
      ...opts,
      chunkDurationSeconds: 10,
      retainChunks: false,
      signal,
      onChunk: (c, p) => progress(p.percent, { ...c, sampleRate: rate }),
    })
  }
  return client.analyze(samples, rate, opts)
}
export type Row = Record<string, string | number | null>
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
export const valid = (n: number | null | undefined): n is number => n != null && Number.isFinite(n)
export function measurements(data: Tracks | null, a: number, b: number, energy: boolean): Row {
  if (!data) return {}
  function part<T>(tier: { t1: number; dt: number }, items: T[]) {
    const left = (a - tier.t1) / tier.dt,
      right = (b - tier.t1) / tier.dt
    if (Math.ceil(left) > Math.floor(right) || a === b) {
      const i = Math.round((left + right) / 2)
      return i >= 0 && i < items.length ? [items[i]] : []
    }
    return items.slice(Math.max(0, Math.ceil(left)), Math.max(0, Math.floor(right) + 1))
  }
  const { pitch, formants, intensity, harmonicity } = data
  const f = pitch
    ? part(pitch, pitch.frames)
        .map((v) => v.frequency)
        .filter(valid)
        .sort((a, b) => a - b)
    : []
  const db = intensity ? part(intensity, intensity.values).filter(valid) : []
  const h = harmonicity ? part(harmonicity, harmonicity.values).filter(valid) : []
  const avg = mean(f),
    n = f.length
  const stats: Row = {
    F0: avg,
    Intensity: db.length && energy ? 10 * Math.log10(mean(db.map((v) => 10 ** (v / 10)))!) : mean(db),
    HNR: mean(h),
    F0min: f[0] ?? null,
    F0max: f.at(-1) ?? null,
    F0median: n ? (f[Math.floor((n - 1) / 2)] + f[Math.floor(n / 2)]) / 2 : null,
    F0sd: n > 1 ? Math.sqrt(f.reduce((s, v) => s + (v - avg!) ** 2, 0) / (n - 1)) : null,
    dBmin: db.length ? db.reduce((x, y) => Math.min(x, y)) : null,
    dBmax: db.length ? db.reduce((x, y) => Math.max(x, y)) : null,
  }
  const frames = formants ? part(formants, formants.frames) : []
  for (let i = 0; i < 5; i++) {
    stats['F' + (i + 1)] = mean(frames.map((v) => v.formants[i]?.frequency).filter(valid))
    stats['B' + (i + 1)] = mean(frames.map((v) => v.formants[i]?.bandwidth).filter(valid))
  }
  return stats
}
export async function spectrum(
  pcm: Float32Array,
  rate: number,
  center: number,
  range?: [number, number],
) {
  const len = Math.round(rate * 0.025)
  const start = Math.max(0, Math.min(pcm.length - len, Math.round(center * rate - len / 2)))
  const part = range
    ? pcm.slice(Math.floor(range[0] * rate), Math.ceil(range[1] * rate))
    : pcm.slice(start, start + len)
  if (!range)
    for (let i = 0; i < part.length; i++) part[i] *= Math.exp(-12 * (i / part.length - 0.5) ** 2)
  const client = await pool()
  const [fft, lpc] = await Promise.all([
    client.analyzeSpectrum(part, rate),
    client.analyzeLpc(part, rate, {
      order: Math.round(rate / 1000) + 2,
      windowLength: 0.01,
      preEmphasisFrom: 0,
    }),
  ])
  const frame = lpc.frames[Math.floor(lpc.frames.length / 2)]
  const rows: Row[] = []
  for (let i = 0; i < fft.real.length && i * fft.df <= Math.min(10000, rate / 2); i++) {
    const Hz = i * fft.df,
      w = (2 * Math.PI * Hz) / rate
    let re = 1,
      im = 0
    frame?.coefficients.forEach((v, j) => {
      re += v * Math.cos((j + 1) * w)
      im -= v * Math.sin((j + 1) * w)
    })
    rows.push({
      Hz,
      FFT: 20 * Math.log10(Math.max(1e-12, Math.hypot(fft.real[i], fft.imaginary[i]))),
      LPC: frame ? 10 * Math.log10(Math.max(frame.gain, 1e-24) / (re * re + im * im)) : null,
    })
  }
  return rows
}
