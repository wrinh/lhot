import { clamp } from './grid'
export function nearestZero(pcm: Float32Array, rate: number, time: number) {
  const n = Math.round(time * rate)
  for (let d = 0; d <= rate * 0.02; d++)
    for (const i of [n - d, n + d]) {
      if (i > 0 && i < pcm.length && pcm[i - 1] * pcm[i] <= 0) return i / rate
    }
  return time
}
export function wav(pcm: Float32Array, rate: number, float = false) {
  const width = float ? 4 : 2,
    size = pcm.length * width
  const buf = new ArrayBuffer(44 + size),
    v = new DataView(buf)
  const ascii = (at: number, s: string) =>
    new Uint8Array(buf, at, s.length).set(new TextEncoder().encode(s))
  const u16 = (i: number, x: number) => v.setUint16(i, x, true),
    u32 = (i: number, x: number) => v.setUint32(i, x, true)
  ascii(0, 'RIFF')
  u32(4, size + 36)
  ascii(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, float ? 3 : 1)
  u16(22, 1)
  u32(24, rate)
  u32(28, rate * width)
  u16(32, width)
  u16(34, width * 8)
  ascii(36, 'data')
  u32(40, size)
  pcm.forEach((x, i) =>
    float
      ? v.setFloat32(44 + i * 4, x, true)
      : v.setInt16(44 + i * 2, Math.round(clamp(x, -1, 1) * (x < 0 ? 32768 : 32767)), true),
  )
  return buf
}
export function download(name: string, data: BlobPart, type = 'application/octet-stream') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export function peakLevels(samples: Float32Array) {
  const levels: Float32Array[] = []
  let src = samples
  for (let width = 1; src.length > 32; width *= 8) {
    const stride = width === 1 ? 1 : 2
    const dst = new Float32Array(2 * Math.ceil(src.length / (8 * stride)))
    for (let i = 0, j = 0; i < src.length; i += stride * 8, j += 2) {
      let lo = Infinity,
        hi = -Infinity
      for (let k = i; k < Math.min(src.length, i + stride * 8); k++) {
        lo = Math.min(lo, src[k])
        hi = Math.max(hi, src[k])
      }
      dst[j] = lo
      dst[j + 1] = hi
    }
    levels.push(dst)
    src = dst
  }
  return levels
}
