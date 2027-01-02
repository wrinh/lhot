import { hzToMel, hzToBark, hzToErb, hzToSemitones } from '@wrinh/ngan'

export const pitchScales = [
  'Hz',
  'SPN',
  'MIDI',
  'cent',
  'log Hz',
  'st 100',
  'st 1',
  'ERB',
  'Mel',
  'Bark',
] as const
const notes = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export function pitchScale(hz: number, unit: string) {
  switch (unit) {
    case 'MIDI':
    case 'SPN':
      return 69 + 12 * Math.log2(hz / 440)
    case 'cent':
      return 1200 * Math.log2(hz / 440)
    case 'Mel':
      return hzToMel(hz)
    case 'Bark':
      return hzToBark(hz)
    case 'ERB':
      return hzToErb(hz)
    case 'log Hz':
      return Math.log(hz)
    case 'st 1':
      return hzToSemitones(hz, 1)
    case 'st 100':
      return hzToSemitones(hz, 100)
    default:
      return hz
  }
}

export function noteName(midi: number, withCents = false) {
  const nearest = Math.round(midi)
  const cents = Math.round((midi - nearest) * 100)
  const name = notes[((nearest % 12) + 12) % 12] + (Math.floor(nearest / 12) - 1)
  return withCents && cents ? name + ' ' + (cents > 0 ? '+' : '−') + Math.abs(cents) + '¢' : name
}

export function pitchReading(hz: number | null | undefined, unit: string, digits = 2) {
  if (hz == null || !Number.isFinite(hz) || hz <= 0) return '—'
  if (unit === 'SPN') return noteName(pitchScale(hz, unit), true)
  // Log Hz changes the axis spacing only. The tick labels and readout stay in Hz.
  const value = unit === 'log Hz' ? hz : pitchScale(hz, unit)
  return value.toFixed(unit === 'cent' ? 0 : digits)
}
