import { hzToMel, hzToBark, hzToErb, hzToSemitones } from '@wrinh/ngan'
import { clamp, isPhonetic } from './grid'
import { dark, fmt, ui } from './locale.svelte'
import { ruler, waveSplit } from './timeline'
import { bandColor } from './formants'
import { ws, type Doc } from './workspace.svelte'
import type { Tracks } from './engine'
import { download } from './audio'
export function tickSize(span: number, width: number) {
  const interval = span / Math.max(2, width / 82)
  const mag = 10 ** Math.floor(Math.log10(interval))
  return ([1, 2, 2.5, 5, 10].find((v) => v * mag >= interval) ?? 10) * mag
}
export const left = 50,
  right = 44
export const pitchScale = (v: number, s: string) =>
  s === 'Mel'
    ? hzToMel(v)
    : s === 'Bark'
      ? hzToBark(v)
      : s === 'ERB'
        ? hzToErb(v)
        : s === 'log Hz'
          ? Math.log(v)
          : s.startsWith('st')
            ? hzToSemitones(v, s === 'st 1' ? 1 : 100)
            : v
export function setup(el: HTMLCanvasElement, width: number, height: number, dpr: number) {
  const w = Math.round(width * dpr),
    h = Math.round(height * dpr)
  if (el.width !== w) el.width = w
  if (el.height !== h) el.height = h
  const c = el.getContext('2d')!
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, width, height)
  return c
}
const dayTracks = { pitch: '#176fa6', intensity: '#dd941c', harmonicity: '#00897d' }
const nightTracks = {
  pitch: '#79c6f5',
  intensity: '#efbd62',
  harmonicity: '#66d4c3',
}
const palettes: Record<string, number[][]> = {
  Viridis: [
    [68, 1, 84],
    [59, 82, 139],
    [33, 145, 140],
    [94, 201, 98],
    [253, 231, 37],
  ],
  Inferno: [
    [0, 0, 4],
    [87, 16, 110],
    [188, 55, 84],
    [249, 142, 9],
    [252, 255, 164],
  ],
  Praat: [
    [255, 255, 255],
    [12, 12, 12],
  ],
}
function lut(key: string, night: boolean) {
  const ramp = palettes[key] || palettes.Praat
  return Uint32Array.from({ length: 256 }, (_, i) => {
    const f = (ramp.length - 1) * (i / 255)
    if (key === 'Praat' && night) {
      const gray = Math.round(216 * f)
      return 0xff000000 | (gray << 16) | (gray << 8) | gray
    }
    const k = Math.min(ramp.length - 2, Math.floor(f))
    const [r, g, b] = ramp[k].map((v, j) => Math.round(v + (ramp[k + 1][j] - v) * (f - k)))
    return 0xff000000 | (b << 16) | (g << 8) | r
  })
}
export function raster(data: Tracks, night: boolean) {
  const sg = data.spectrogram ?? data.melSpectrogram ?? data.barkSpectrogram ?? data.cpps?.cepstrogram
  if (!sg || !sg.numberOfTimeFrames) return
  const w = sg.numberOfTimeFrames,
    power = 'power' in sg,
    values = power ? sg.power : sg.values,
    h = values.length / w
  if (!h) return
  const surface =
    typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : document.createElement('canvas')
  surface.width = w
  surface.height = h
  const ctx = surface.getContext('2d')!,
    im = ctx.createImageData(w, h),
    buf = new Uint32Array(im.data.buffer)
  const ramp = lut(ws.params.white ? 'Praat' : ws.params.palette, night)
  const max = power ? sg.maxPower : values.reduce((v, b) => Math.max(v, b), -Infinity),
    range = ws.params.range
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = values[y * w + x],
        db = power ? 10 * Math.log10(v / max) : v - max
      buf[(h - 1 - y) * w + x] = ramp[clamp(Math.round(255 * (1 + db / range)), 0, 255) || 0]
    }
  ctx.putImageData(im, 0, 0)
  return {
    surface: 'transferToImageBitmap' in surface ? surface.transferToImageBitmap() : surface,
    start: sg.t1 - sg.dt / 2,
    span: w * sg.dt,
  }
}
export function drawRaster(
  c: CanvasRenderingContext2D,
  d: Doc,
  w: number,
  h: number,
  images: ReturnType<typeof raster>[],
  night: boolean,
) {
  const y = waveSplit(h, ui.waveRatio).y,
    width = w - left - right
  c.fillStyle = night ? '#000000' : 'white'
  c.fillRect(0, y, width + left + right, h - y)
  if (!ws.layers.spectrogram) return
  c.save()
  c.beginPath()
  c.rect(left, y, width, h - y)
  c.clip()
  for (const image of images)
    if (image)
      c.drawImage(
        image.surface,
        left + ((image.start - d.start) * width) / (d.end - d.start),
        y,
        (image.span * width) / (d.end - d.start),
        h - y,
      )
  c.restore()
}
type Level = Float32Array[]
export function render(
  d: Doc,
  w: number,
  h: number,
  peaks: Level,
  paint?: CanvasRenderingContext2D,
  print = false,
) {
  const night = !print && dark(),
    white = print || ws.params.white || !night
  const colors = white ? dayTracks : nightTracks
  const ink = night ? '#b6b6b6' : '#506576',
    line = night ? '#393939' : '#dce4e9',
    base = night ? '#000000' : '#ffffff'
  const sy = waveSplit(h, ui.waveRatio).y,
    mid = (ruler + sy) / 2,
    span = d.end - d.start,
    width = w - left - right
  const x = (at: number) => left + ((at - d.start) * width) / span
  const svg: string[] = []
  const c = paint
  function path(pts: number[], color: string, weight = 1) {
    if (pts.length < 4) return
    if (c) {
      c.lineWidth = weight
      c.strokeStyle = color
      c.beginPath()
      c.moveTo(pts[0], pts[1])
      for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1])
      c.stroke()
    } else
      svg.push(
        `<polyline fill="none" stroke="${color}" stroke-width="${weight}" points="${pts.map((v) => Math.round(v * 100) / 100).join(' ')}"/>`,
      )
  }
  function rect(x: number, y: number, w: number, h: number, col: string) {
    if (c) {
      c.fillStyle = col
      c.fillRect(x, y, w, h)
    } else svg.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}"/>`)
  }
  function text(label: string, x: number, y: number, col = ink, align: CanvasTextAlign = 'center') {
    if (c) {
      c.textBaseline = 'middle'
      c.textAlign = align
      c.font = '400 0.75rem "IBM Plex Sans Variable", sans-serif'
      c.fillStyle = col
      c.fillText(label, x, y)
    } else
      svg.push(
        `<text x="${x}" y="${y + 4}" fill="${col}" text-anchor="${align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'}">${escapeXml(label)}</text>`,
      )
  }
  const specInk = white ? '#506576' : '#b6b6b6',
    specLine = white ? '#dce4e9' : '#393939'
  rect(0, 0, w, sy, base)
  const step = tickSize(span, width)
  text('s', 14, 14)
  for (let i = Math.ceil((d.start * 5) / step); (i * step) / 5 <= d.end + 1e-9; i++) {
    const time = (i * step) / 5,
      xx = Math.round(x(time)) + 0.5
    path([xx, ruler - (i % 5 ? 4 : 8), xx, ruler], line)
    if (i % 5 === 0) {
      if (!paint) text(fmt(time, Math.max(2, 1 - Math.floor(Math.log10(step)))), xx, 12)
      path([xx, ruler, xx, sy], line, 0.6)
      path([xx, sy, xx, h], white ? '#50657630' : '#ffffff30', 0.6)
    }
  }
  const samples = ws.samples
  let p = samples,
    stride = 1,
    factor = 1
  const spp = (span * d.rate) / width
  while (factor * 8 < spp / 2 && factor < samples.length) {
    const next = peaks[Math.round(Math.log(factor) / Math.log(8))]
    if (!next) break
    p = next
    factor *= 8
    stride = 2
  }
  const env: number[] = [],
    vscale = Math.min((sy - ruler) * 0.46, mid - ruler - 7)
  const peak = peaks.at(-1)?.reduce((m, v) => Math.max(m, Math.abs(v)), 0.001) ?? 1
  const limit = Math.ceil(peak * 10) / 10
  for (const v of sy - ruler < 44 ? [-1, 1] : [-1, 0, 1]) {
    const y = mid - v * vscale
    text(fmt(v * limit, v ? 1 : 0), left - 8, y, ink, 'right')
    path([left, y, w - right, y], line, v ? 0.5 : 1)
  }
  if (peaks.length || samples.length < 50000)
    for (let i = 0; i <= width * 2; i++) {
      const n = Math.floor((d.start * d.rate + (spp * i) / 2) / factor) * stride
      const end = Math.min(
        p.length,
        Math.max(n + stride, Math.floor((d.start * d.rate + (spp * (i + 1)) / 2) / factor) * stride),
      )
      if (n >= end) break
      let min = p[n],
        max = p[n]
      for (let j = n + 1; j < end; j++) {
        min = Math.min(min, p[j])
        max = Math.max(max, p[j])
      }
      env.push(left + i / 2, mid - (vscale * max) / limit, left + i / 2, mid - (vscale * min) / limit)
    }
  path(env, night ? '#90bbcf' : '#406b85', 1)
  const data = ws.tracks,
    l = ws.layers,
    o = ws.params
  if (l.pulses)
    for (const time of data?.voiceReport?.pulses ?? [])
      if (time >= d.start && time <= d.end)
        path([x(time), ruler, x(time), sy], night ? '#c2a5f6' : '#7656b3', 0.8)
  const mode = o.mode,
    fmax = Math.min(o.spectrogram.maximumFrequency, d.rate / 2)
  const spec = data?.cpps?.cepstrogram
  const scale = (v: number) => (mode === 'Mel' ? hzToMel(v) : mode === 'Bark' ? hzToBark(v) : v)
  const max =
    mode === 'CPPS' && spec ? 1000 * (spec.q1 + spec.dq * (spec.numberOfQuefrencyBins - 1)) : scale(fmax)
  const unit = mode === 'Linear' ? 'Hz' : mode === 'CPPS' ? 'ms' : mode
  const ticks = h - sy > 190 ? 5 : h - sy >= 132 ? 3 : h - sy >= 84 ? 2 : 1
  for (let i = 0; i <= ticks; i++) {
    const y = sy + ((h - sy) * i) / ticks,
      ty = clamp(y, sy + 11, h - 10)
    text(fmt(max * (1 - i / ticks), 0), left - 8, ty, specInk, 'right')
    if (i > 0 && i < ticks) path([left, y, w - right, y], white ? '#50657644' : '#ffffff44', 0.6)
    if (i === 0) text(unit, left - 8, ty + 15, specInk, 'right')
  }
  const bands = ws.bands.map((visible, i) => (visible ? bandColor(i, !white) : null))
  if (bands.some(Boolean) && mode !== 'CPPS')
    for (const f of (ws.override ?? data?.formants)?.frames ?? []) {
      if (f.time < d.start || f.time > d.end) continue
      const level = data?.intensity
      if (level && (level.values[Math.round((f.time - level.t1) / level.dt)] ?? 0) < 36) continue
      for (const [i, v] of f.formants.entries()) {
        const color = bands[i]
        if (color && v.frequency > 0 && v.frequency <= fmax) {
          const a = x(f.time),
            b = h - (scale(v.frequency) / max) * (h - sy)
          if (c) {
            c.fillStyle = color
            c.beginPath()
            c.arc(a, b, 1.45, 0, Math.PI * 2)
            c.fill()
          } else svg.push(`<circle cx="${a}" cy="${b}" r="1.65" fill="${color}"/>`)
        }
      }
    }
  function series(
    t1: number,
    dt: number,
    vs: (number | null)[],
    min: number,
    max: number,
    col: string,
    weight: number,
  ) {
    let line: number[] = []
    for (
      let i = Math.max(0, Math.ceil((d.start - t1) / dt));
      i < vs.length && i * dt + t1 <= d.end;
      i++
    ) {
      const v = vs[i]
      if (v == null || !Number.isFinite(v) || v < min || v > max) {
        path(line, col, weight)
        line = []
        continue
      }
      line.push(x(i * dt + t1), h - ((v - min) / (max - min)) * (h - sy))
    }
    path(line, col, weight)
  }
  const it = data?.intensity,
    hn = data?.harmonicity,
    pt = data?.pitch
  if (l.intensity && it) series(it.t1, it.dt, it.values, 40, 100, colors.intensity, 1.8)
  if (l.harmonicity && hn) series(hn.t1, hn.dt, hn.values, -10, 50, colors.harmonicity, 1.8)
  if (l.pitch) {
    const convert = (v: number) => pitchScale(v, o.scale)
    const min = convert(o.pitch.pitchFloor),
      max = convert(o.pitch.pitchCeiling)
    if (pt)
      series(
        pt.t1,
        pt.dt,
        pt.frames.map((v) => (v.frequency ? convert(v.frequency) : null)),
        min,
        max,
        colors.pitch,
        2.4,
      )
    const pitchTicks = h - sy >= 176 ? 4 : ticks
    for (let i = 0; i <= pitchTicks; i++) {
      const y = sy + (i * (h - sy)) / pitchTicks,
        val = max - (i * (max - min)) / pitchTicks
      text(
        fmt(o.scale === 'log Hz' ? Math.exp(val) : val, 0),
        w - right + 7,
        clamp(y, sy + 11, h - 10),
        white ? '#205d86' : '#86c9ec',
        'left',
      )
    }
    text(o.scale, w - right + 7, sy + 27, white ? '#205d86' : '#86c9ec', 'left')
  }
  if (h - sy > 180) {
    const tint = white ? '#855000' : '#ffb000'
    if (l.intensity) {
      text('dB', w - right + 7, h - 29, tint, 'left')
      text('70', w - right + 7, (sy + h) / 2 + 16, tint, 'left')
      text('100', w - right + 7, sy + 42, tint, 'left')
      text('40', w - right + 7, h - 44, tint, 'left')
    }
    if (l.harmonicity)
      text('HNR', w - right + 7, sy + (h - sy) * 0.25 + 16, white ? '#007d79' : '#3ddbd9', 'left')
  }
  for (const y of [ruler, sy, h - 0.5]) path([0, y, w, y], y === ruler ? line : specLine)
  for (const xx of [left, w - right]) path([xx, ruler, xx, h], line)
  return svg.join('')
}
const escapeXml = (v: string) =>
  v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// SVGs loaded as images cannot resolve the page's fonts. Keep the subset ranges
// together with their WOFF2 data so PNG rendering and standalone SVG agree.
async function embeddedCharis() {
  const rules: Promise<string>[] = []
  for (const sheet of document.styleSheets) {
    if (sheet.href && new URL(sheet.href).origin !== location.origin) continue
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule) || !rule.style.fontFamily.includes('Charis SIL')) continue
      const path = rule.style.getPropertyValue('src').match(/url\(["']?([^"')]+)/)?.[1]
      if (!path) continue
      const url = new URL(path, sheet.href || document.baseURI)
      if (url.origin !== location.origin) continue
      rules.push(
        fetch(url).then(async (response) => {
          if (!response.ok) throw new Error('Charis SIL: ' + response.status)
          const data = new Uint8Array(await response.arrayBuffer())
          let binary = ''
          for (let i = 0; i < data.length; i += 8192)
            binary += String.fromCharCode(...data.subarray(i, i + 8192))
          return rule.cssText.replace(path, 'data:font/woff2;base64,' + btoa(binary))
        }),
      )
    }
  }
  const license = await fetch('/charis-sil-LICENSE.txt').then((response) => response.text())
  return (
    '<metadata>' +
    escapeXml(license) +
    '</metadata><style>' +
    (await Promise.all(rules)).join('\n') +
    '</style>'
  )
}

export async function picture(type: string, print: boolean, selection: boolean) {
  const doc = ws.doc
  if (!doc) return
  const d = selection && doc.b > doc.a ? { ...doc, start: doc.a, end: doc.b } : doc
  const w = 1300,
    h = 660,
    total = h + d.tiers.length * 40,
    width = w - left - right
  const canvas = document.createElement('canvas'),
    c = setup(canvas, w, h, 2)
  const night = !print && dark(),
    bg = night ? '#000000' : 'white',
    ink = night ? 'white' : '#000000'
  drawRaster(
    c,
    d,
    w,
    h,
    [ws.tracks ? raster(ws.tracks, night && !ws.params.white) : undefined],
    night && !ws.params.white,
  )
  let svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${total}" viewBox="0 0 ${w} ${total}" font-family="IBM Plex Sans, sans-serif" font-size="12"><rect width="100%" height="100%" fill="${bg}"/><image width="${w}" height="${h}" href="${canvas.toDataURL()}"/>` +
    render(d, w, h, ws.peaks, undefined, print)
  let usesCharis = false
  d.tiers.forEach((tier, i) => {
    const y = h + i * 40
    svg += `<text fill="${ink}" x="4" y="${y + 24}">${escapeXml(tier.name)}</text>`
    const pos = (v: number) => left + width * clamp((v - d.start) / (d.end - d.start), 0, 1)
    tier.marks.forEach((m, j) => {
      const a = pos(m.at),
        b = pos(tier.marks[j + 1]?.at ?? d.duration)
      if (b <= a) return
      const phonetic = isPhonetic(tier.name, m.text)
      if (phonetic) usesCharis = true
      const font = phonetic ? ' font-family="Charis SIL, IBM Plex Sans, sans-serif" font-size="16"' : ''
      svg += `<rect x="${a}" y="${y}" width="${b - a}" height="40" fill="none" stroke="${ink}"/><text x="${tier.point ? a : (a + b) / 2}" y="${y + 24}" fill="${ink}" text-anchor="middle"${font}>${escapeXml(m.text)}</text>`
    })
  })
  if (usesCharis) svg += await embeddedCharis()
  svg += '</svg>'
  if (type === 'svg') return download(d.name + '.svg', svg, 'image/svg+xml')
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await img.decode()
  setup(canvas, w, total, 3).drawImage(img, 0, 0)
  canvas.toBlob((blob) => {
    if (blob) download(d.name + '.png', blob)
  })
}
