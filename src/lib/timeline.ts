import { clamp } from './grid'

export const ruler = 31
export const defaultWaveRatio = 0.345

// Keep both plots usable even if a saved split is restored in a shorter window.
export function waveSplit(height: number, preference: number) {
  const available = Math.max(1, height - ruler)
  const min = clamp(48 / available, 0.12, 0.3)
  const max = clamp(1 - 96 / available, 0.42, 0.8)
  const ratio = clamp(preference, min, max)
  return { min, max, ratio, y: ruler + Math.round(available * ratio) }
}

export function editBox(width: number, from: number, to: number) {
  const start = clamp(from, 0, width)
  const end = clamp(to, start, width)
  const size = Math.min(width, Math.max(76, end - start))
  return { left: clamp((start + end - size) / 2, 0, width - size), size }
}

type WheelInput = Pick<
  WheelEvent,
  'ctrlKey' | 'metaKey' | 'shiftKey' | 'deltaMode' | 'deltaX' | 'deltaY'
>
type View = { start: number; end: number; duration: number }

export function wheelView(e: WheelInput, view: View, width: number, at: number) {
  if (width <= 0) return
  const { start, end, duration } = view
  const span = end - start
  if (span <= 0) return
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? width : 1
  const { deltaX, deltaY } = e
  if (e.ctrlKey || e.metaKey) {
    const delta = (deltaY || deltaX) * unit
    const factor = Math.exp(clamp(delta, -200, 200) * 0.0025)
    const size = clamp(span * factor, Math.min(0.002, duration), duration)
    const next = clamp(at - ((at - start) / span) * size, 0, duration - size)
    return { start: next, end: next + size }
  }
  // Some browsers already remap Shift + wheel to the horizontal axis.
  const horizontal = Math.abs(deltaX) > Math.abs(deltaY)
  if (!e.shiftKey && !horizontal) return
  const pixels = (horizontal ? deltaX : deltaY) * unit
  const next = clamp(start + (pixels * span) / width, 0, duration - span)
  return { start: next, end: next + span }
}
