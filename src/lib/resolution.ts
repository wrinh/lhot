// A time column is an average of linear power, not a sample that can be recovered by stretching.
export function detailWindow(
  view: { start: number; end: number; rate: number },
  length: number,
  dt: number,
  pixels: number,
  settings: { windowLength: number; maxTimeColumns: number },
  mode: string,
) {
  const { start, end, rate } = view
  const span = end - start
  if (!(span > 0 && pixels > 0 && dt > 0) || (start <= 0 && end >= length / rate)) return
  const padding = Math.max(settings.windowLength * 3, mode === 'CPPS' ? 0.2 : 0.05)
  const from = Math.max(0, Math.floor((start - padding) * rate))
  const to = Math.min(length, Math.ceil((end + padding) * rate))
  const seconds = (to - from) / rate
  const limit = Math.min(Math.floor(settings.maxTimeColumns), Math.ceil((pixels * 1.5 * seconds) / span))
  const native = mode === 'Mel' || mode === 'Bark' ? 0.005 : 0.002
  const timeStep = Math.max(1 / rate, 0.00025, Math.min(native, span / pixels))
  const expected = Math.max(seconds / limit, timeStep)
  if (
    limit < 2 ||
    seconds < settings.windowLength * 2 ||
    dt <= expected * 1.12 ||
    span / dt >= pixels * 1.25
  )
    return
  return { from, to, offset: from / rate, limit, timeStep }
}
