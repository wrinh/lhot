<script lang="ts">
  import { onMount } from 'svelte'
  import {
    startMicrophoneStream,
    type MicrophoneStreamHandle,
    type StreamFrameResult,
  } from '@wrinh/ngan'
  import { microphoneEngine, workletUrl } from './engine'
  import { ws } from './workspace.svelte'
  import { fmt, t } from './locale.svelte'
  let { close }: { close: () => void } = $props()
  let stream = $state.raw<MicrophoneStreamHandle>(),
    paused = $state(false),
    seconds = $state(0),
    level = $state(0)
  let frames = $state.raw<StreamFrameResult[]>([]),
    wave = $state.raw<number[]>([]),
    ended = false
  let chunks: Float32Array[] = [],
    length = 0,
    peak = 0
  const plot = (get: (v: StreamFrameResult) => number | null, max: number) =>
    frames
      .map((f, i) => {
        const v = get(f)
        return v == null
          ? ''
          : (i && get(frames[i - 1]) != null ? 'L' : 'M') +
              (i * 500) / 180 +
              ' ' +
              (190 - (v / max) * 105)
      })
      .join('')
  onMount(() => {
    ws.stop()
    async function begin() {
      try {
        const engine = await microphoneEngine()
        if (ended) return
        const handle = await startMicrophoneStream(engine, {
          workletUrl,
          sampleRate: 16000,
          historyDurationSeconds: 5,
          hopDurationSeconds: 0.025,
          onChunk(samples, rate) {
            if (ended || paused) return
            chunks.push(samples.slice())
            length += samples.length
            seconds = length / rate
            peak = Math.max(
              peak,
              samples.reduce((v, x) => Math.max(v, Math.abs(x)), 0),
            )
          },
          onFrame(f) {
            if (paused || ended) return
            frames = [...frames.slice(-179), f]
            level = peak
            wave = [...wave.slice(-179), peak]
            peak = 0
          },
          onError: (e) => ws.fail(e),
        })
        if (ended) await handle.stop()
        else stream = handle
      } catch (e) {
        ws.fail(e)
      }
    }
    begin()
    return () => {
      ended = true
      stream?.stop()
    }
  })
  async function finish(recent = false) {
    if (!stream || !length) return
    const rate = stream.sampleRate
    if (recent) {
      const audio = Float32Array.from(stream.session.getRecentSamples(5))
      ws.add('Window_' + Date.now() + '.wav', audio, rate)
      return
    }
    ended = true
    await stream.stop()
    stream = undefined
    const audio = new Float32Array(length)
    let offset = 0
    for (const chunk of chunks) {
      audio.set(chunk, offset)
      offset += chunk.length
    }
    ws.add('Recording_' + Date.now() + '.wav', audio, rate)
    close()
  }
</script>

<h3>
  {paused
    ? t('暂停', 'Paused')
    : stream
      ? t('录音中', 'Recording')
      : t('等待麦克风', 'Waiting for microphone')} · {fmt(seconds, 2)} s · {fmt(
    20 * Math.log10(level),
    1,
  )} dBFS {level >= 0.99 ? t('削波', 'Clipping') : ''}
</h3>
<meter min="0" max="1" low=".05" high=".95" optimum=".6" value={level}></meter>
<svg
  class="monitor"
  viewBox="0 0 800 225"
  role="img"
  aria-label={t('实时波形和元音空间', 'Live waveform and vowel space')}
>
  {#each wave as v, i}<path
      d={'M' + (i * 500) / 180 + ' ' + (45 - v * 42) + 'v' + v * 84}
      stroke="var(--wave)"
      stroke-width="2"
    />{/each}
  <path d={plot((f) => f.pitch.frequency, 500)} fill="none" stroke="var(--pitch)" stroke-width="2" />
  <path d={plot((f) => f.intensityDb, 100)} fill="none" stroke="var(--intensity)" stroke-width="2" />
  <path d="M530 20H780V185H620Z" stroke="currentColor" fill="none" />
  <g fill="currentColor">
    <text x="530" y="215">F2 ← 3000 – 500 Hz</text><text x="552" y="45">F1 ↓</text><text x="8" y="215">
      F0 · {fmt(frames.at(-1)?.pitch.frequency)} Hz　{fmt(frames.at(-1)?.intensityDb)} dB
    </text>
  </g>
  {#each frames as f, i}{#if f.formants[1] && f.pitch.frequency}<circle
        r="4"
        cx={780 - (f.formants[1].frequency - 500) / 10}
        cy={20 + (f.formants[0].frequency - 150) * 0.17}
        fill="#fa4d56"
        opacity={(i + 1) / frames.length}
      />{/if}{/each}
</svg>
<div class="choices">
  <button
    disabled={!stream}
    onclick={() => {
      if (paused) stream?.resume()
      else stream?.pause()
      paused = !paused
    }}
  >
    {paused ? t('继续', 'Resume') : t('暂停', 'Pause')}
  </button>
  <button disabled={!seconds} onclick={() => finish(true)}>
    {t('截取最近5秒', 'Capture last 5 s')}
  </button>
  <button class="primary" disabled={!seconds} onclick={() => finish()}>
    {t('停止并保存', 'Stop and save')}
  </button>
</div>
