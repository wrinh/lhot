<script lang="ts">
  import { pitchReading } from './pitch'
  import { onDestroy } from 'svelte'
  import { liveRate, pushFrame, startLive, type LiveFrame, type LiveSource } from './live'
  import { dark, fmt, t, tr } from './locale.svelte'
  import { ws } from './workspace.svelte'
  import { bandColor, formantBands } from './formants'
  import FormantSwitches from './FormantSwitches.svelte'
  import LivePlot from './LivePlot.svelte'

  let { close }: { close: () => void } = $props()
  let source = $state<LiveSource>('mic')
  let status = $state<'idle' | 'starting' | 'running' | 'paused' | 'stopped'>('idle')
  const active = $derived(status === 'running' || status === 'paused')
  let current = $state.raw<LiveFrame>()
  const frames: LiveFrame[] = []
  let session: Awaited<ReturnType<typeof startLive>> | undefined
  let controller: AbortController | undefined
  let stoppedAudio: Float32Array | undefined
  let redraw = 0
  const seconds = $derived((current?.totalSamples ?? 0) / liveRate)
  const level = $derived(current?.peak ?? 0)
  const shareAvailable = typeof navigator.mediaDevices?.getDisplayMedia === 'function'

  function release() {
    controller?.abort()
    controller = undefined
    session = undefined
    cancelAnimationFrame(redraw)
    redraw = 0
  }
  onDestroy(release)

  function clearWindow() {
    ws.error = ''
    frames.length = 0
    current = undefined
    stoppedAudio = undefined
    status = 'idle'
  }
  function stop(error?: unknown) {
    try {
      stoppedAudio = session?.recent()
    } catch (e) {
      error = e
    } finally {
      release()
    }
    current = frames.at(-1)
    status = current ? 'stopped' : 'idle'
    if (!error) return
    if (error instanceof DOMException && error.name === 'NotAllowedError')
      ws.error = t(
        '未获音频权限或已取消共享，请重新选择音频源。',
        'Permission denied or sharing cancelled. Choose a source and retry.',
      )
    else if (error instanceof DOMException && error.name === 'NotFoundError')
      ws.error =
        source === 'tab'
          ? t('没有共享音频，请选择标签页并勾选共享音频。', 'Select a tab and enable audio sharing.')
          : t('未找到麦克风。', 'No microphone found.')
    else ws.error = error instanceof Error ? error.message : String(error)
  }
  async function start() {
    if (active || status === 'starting') return
    ws.stop()
    clearWindow()
    status = 'starting'
    controller = new AbortController()
    const { signal } = controller
    try {
      const input = ws.doc ? { samples: ws.samples, rate: ws.doc.rate } : undefined
      const handle = await startLive(
        source,
        input,
        signal,
        (f) => {
          pushFrame(frames, f)
          if (!redraw)
            redraw = requestAnimationFrame(() => {
              redraw = 0
              current = frames.at(-1)
            })
        },
        (error) => {
          if (!signal.aborted) stop(error)
        },
      )
      if (signal.aborted) return
      session = handle
      status = 'running'
    } catch (error) {
      if (!signal.aborted) stop(error)
    }
  }
  async function pause() {
    const handle = session
    if (!handle) return
    const paused = status === 'running'
    status = paused ? 'paused' : 'running'
    try {
      await handle.pause(paused)
    } catch (error) {
      if (handle === session) stop(error)
    }
  }
  function capture() {
    const audio = session?.recent() ?? stoppedAudio
    if (!audio?.length) return
    ws.add('Live_' + Date.now() + '.wav', audio, liveRate)
    close()
  }
</script>

<div class="stream">
  <div class="controls">
    <label>
      {t('音频源', 'Source')}
      <select disabled={active || status === 'starting'} bind:value={source} onchange={clearWindow}>
        <option value="mic">{t('麦克风', 'Microphone')}</option>
        {#if ws.doc}<option value="sound">{t('当前音频', 'Current sound')} · {ws.doc.name}</option>{/if}
        {#if shareAvailable}<option value="tab">{t('共享标签页音频', 'Shared tab audio')}</option>{/if}
      </select>
    </label>
    {#if active}
      <button onclick={pause}>{status === 'paused' ? t('继续', 'Resume') : t('暂停', 'Pause')}</button>
      <button onclick={() => stop()}>{t('停止', 'Stop')}</button>
    {:else if status === 'starting'}
      <button onclick={() => stop()}>{t('取消', 'Cancel')}</button>
    {:else}
      <button class="primary" onclick={start}>
        {status === 'stopped' ? t('重新开始', 'Restart') : t('开始分析', 'Start analysis')}
      </button>
    {/if}
    <button disabled={!current} onclick={capture}>
      {t('截取并打开', 'Capture and open')} · {fmt(Math.min(seconds, 5), 1)} s
    </button>
  </div>
  {#if source === 'tab' && !active}
    <small>
      {t(
        '请选择标签页并勾选共享音频。浏览器同时请求画面，应用会立即关闭视频轨。',
        'Choose a tab and enable audio sharing. The browser also requests video. Its track is immediately stopped.',
      )}
    </small>
  {/if}
  <div class="readouts">
    <div style:--tone="var(--pitch)">
      <small>{tr('pitch')} F0</small><strong>
        {pitchReading(current?.pitch.frequency, ws.params.scale, 1)}
      </strong>
      {ws.params.scale === 'SPN' ? '' : ws.params.scale === 'log Hz' ? 'Hz' : ws.params.scale}
    </div>
    {#each formantBands as band, i}
      <div style:--tone={bandColor(i, dark())}>
        <small>{band.name}</small><strong>
          {fmt(level >= 0.002 ? current?.formants[i]?.frequency : null, 0)}
        </strong> Hz
      </div>
    {/each}
    <div style:--tone="var(--intensity)">
      <small>{tr('intensity')}</small><strong>{fmt(current?.intensityDb, 1)}</strong> dB
    </div>
  </div>
  <LivePlot {frames} {current} />
  <div class="legend-row">
    <span>{tr('formants')}</span><FormantSwitches />
    <span class="spacer"></span>
    <span class={['state', { running: status === 'running' }]} role="status">
      {status === 'starting'
        ? t('连接中', 'Connecting')
        : status === 'paused'
          ? t('已暂停', 'Paused')
          : status === 'running'
            ? t('分析中', 'Live')
            : status === 'stopped'
              ? t('已停止', 'Stopped')
              : t('就绪', 'Ready')}
    </span>
    <span>{fmt(seconds, 1)} s</span>
  </div>
  <div class="level">
    <meter
      aria-label={t('峰值电平', 'Peak level')}
      min="0"
      max="1"
      optimum=".6"
      low="0.01"
      high=".95"
      value={level}
    ></meter>
    <span>
      {fmt(level ? 20 * Math.log10(level) : null, 1)} dBFS {level >= 0.99 ? t('削波', 'Clipping') : ''}
    </span>
  </div>
  <small>
    {t(
      '本机实时分析，仅保留最近5秒。截取后在工作台打开，长时间录制请使用「录音」。',
      'Local analysis keeps the last 5 seconds. Capture opens the clip in the workspace. Use Record for full sessions.',
    )}
  </small>
</div>

<style>
  .stream {
    display: grid;
    gap: 0.75rem;
    padding-block: 0.375rem;
  }
  .controls,
  .legend-row,
  .level {
    display: flex;
    gap: 0.625rem;
    align-items: center;
    flex-wrap: wrap;
    font-size: 0.8125rem;
  }
  .controls label {
    margin: 0;
    min-width: 0;
    flex: 1 1 14rem;
    white-space: nowrap;
  }
  .controls select {
    flex: 1;
    min-width: 0;
  }
  .controls button:not(.primary) {
    border: 1px solid var(--control-edge);
  }
  .readouts {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    background: var(--line);
    gap: 1px;
    border: 1px solid var(--line);
  }
  .readouts div {
    background: var(--bg);
    padding: 0.5rem 0.625rem;
    color: var(--muted);
    font-size: 0.6875rem;
  }
  .readouts small {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.2rem;
  }
  .readouts small::before,
  .state::before {
    content: '';
    display: inline-block;
    background: var(--tone, var(--muted));
    border-radius: 50%;
    width: 0.4375rem;
    height: 0.4375rem;
  }
  .readouts strong {
    font-size: 1rem;
    font-weight: 500;
    color: var(--ink);
  }
  .state {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }
  .running {
    --tone: var(--teal);
  }
  .level meter {
    width: auto;
    flex: 1;
    min-width: 4rem;
  }
  .level span {
    min-width: 6rem;
    text-align: right;
  }
  .legend-row :global(.band-switches) {
    min-width: min(13rem, 100%);
  }
  @media (max-width: 750px) {
    .readouts {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .readouts div {
      padding: 0.375rem;
    }
    .readouts div:last-child {
      grid-column: span 2;
    }
    .readouts strong {
      font-size: 0.875rem;
    }
  }
</style>
