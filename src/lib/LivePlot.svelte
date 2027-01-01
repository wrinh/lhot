<script lang="ts">
  import { frameCount, historySeconds, maxHz, type LiveFrame } from './live'
  import { bandColor } from './formants'
  import { dark, t } from './locale.svelte'
  import { ws } from './workspace.svelte'
  import { setup } from './canvas'
  import { clamp } from './grid'

  let { frames, current }: { frames: LiveFrame[]; current?: LiveFrame } = $props()
  let plot: HTMLCanvasElement
  let w = $state(0),
    h = $state(0)
  const strip = document.createElement('canvas')
  strip.width = frameCount
  strip.height = 160
  const raster = strip.getContext('2d')!
  const image = raster.createImageData(strip.width, strip.height)
  const pixels = new Uint32Array(image.data.buffer)

  $effect(() => {
    if (!w || !h) return
    const c = setup(plot, w, h, devicePixelRatio)
    const night = dark()
    const muted = night ? '#bbb' : '#506576'
    const line = night ? '#343434' : '#dce4e9'
    const wave = night ? '#90bbcf' : '#406b85'
    const pitch = night ? '#79c6f5' : '#176fa6'
    const intensity = night ? '#efbd62' : '#a86804'
    const left = 44,
      width = w - left - 34,
      step = width / frameCount
    const y1 = Math.round(h * 0.2),
      y2 = Math.round(h * 0.7),
      bottom = h - 23
    const history = current ? frames : []
    const first = frameCount - history.length
    const x = (i: number) => left + (first + i + 0.5) * step
    const fy = (hz: number) => y2 - ((y2 - y1) * hz) / maxHz
    const text = (s: string, at: number, y: number, color = muted, align: CanvasTextAlign = 'right') => {
      c.fillStyle = color
      c.textAlign = align
      c.fillText(s, at, y)
    }
    c.font = '11px "IBM Plex Sans Variable", sans-serif'
    c.textBaseline = 'middle'
    pixels.fill(night ? 0xff000000 : 0xffffffff)
    history.forEach((f, i) => {
      for (let row = 0; row < strip.height; row++) {
        const value = f.spectrum[Math.floor((row * f.spectrum.length) / strip.height)]
        const gray = night ? value * 0.78 : 255 - value * 0.8
        pixels[(strip.height - 1 - row) * frameCount + first + i] =
          0xff000000 | (gray << 16) | (gray << 8) | gray
      }
    })
    raster.putImageData(image, 0, 0)
    c.drawImage(strip, left, y1, width, y2 - y1)
    for (let i = 0; i <= historySeconds; i++) {
      const at = left + (width * i) / historySeconds
      c.fillStyle = line
      c.fillRect(at, 0, 1, bottom)
      text(
        i === historySeconds ? t('现在', 'Now') : i - historySeconds + ' s',
        at,
        bottom + 12,
        muted,
        'center',
      )
    }
    for (const y of [y1 / 2, y1, y2, bottom]) {
      c.fillStyle = line
      c.fillRect(left, y, width, 1)
    }
    text('PCM', left - 6, y1 / 2)
    for (let i = 1; i <= 5; i++) text(String(i * 1000), left - 6, fy(i * 1000) + 4)
    text('Hz', left - 6, y2 - 8)
    text('600', left - 6, y2 + 10, pitch)
    text('F0', left - 6, (y2 + bottom) / 2, pitch)
    text('0', left - 6, bottom - 7, pitch)
    text('100', w - 5, y2 + 10, intensity)
    text('dB', w - 5, (y2 + bottom) / 2, intensity)
    text('0', w - 5, bottom - 7, intensity)
    const colors = ws.bands.map((visible, i) => (visible ? bandColor(i, night) : null))
    history.forEach((frame, i) => {
      const amplitude = Math.min(1, frame.peak) * (y1 / 2 - 3)
      c.fillStyle = frame.peak >= 0.99 ? '#d43445' : wave
      c.fillRect(x(i) - step / 2, y1 / 2 - amplitude, step, Math.max(1, amplitude * 2))
      if (frame.peak < 0.002) return
      frame.formants.forEach((v, j) => {
        const color = colors[j]
        if (!color || v.frequency <= 0 || v.frequency > maxHz) return
        c.fillStyle = color
        c.beginPath()
        c.arc(x(i), fy(v.frequency), 1.8, 0, Math.PI * 2)
        c.fill()
      })
    })
    function curve(get: (f: LiveFrame) => number | null, max: number, color: string) {
      c.strokeStyle = color
      c.lineWidth = 1.7
      c.beginPath()
      let gap = true
      history.forEach((f, i) => {
        const v = get(f)
        if (v == null || !Number.isFinite(v)) {
          gap = true
          return
        }
        const y = bottom - 2 - clamp(v / max, 0, 1) * (bottom - y2 - 4)
        if (gap) c.moveTo(x(i), y)
        else c.lineTo(x(i), y)
        gap = false
      })
      c.stroke()
    }
    curve((f) => f.pitch.frequency, 600, pitch)
    curve((f) => f.intensityDb, 100, intensity)
  })
</script>

<canvas
  bind:this={plot}
  bind:clientWidth={w}
  bind:clientHeight={h}
  aria-label={t(
    '最近5秒的波形、语谱图、共振峰、基频和音强',
    'Last 5 seconds of waveform, spectrogram, formants, pitch and intensity',
  )}
></canvas>

<style>
  canvas {
    display: block;
    width: 100%;
    height: clamp(16rem, 42dvh, 25rem);
    background: var(--bg);
    border: 1px solid var(--line);
  }
</style>
