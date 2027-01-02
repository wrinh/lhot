<script lang="ts">
  import { ws, act } from './workspace.svelte'
  import { left, right, tickSize, render, raster, setup, drawRaster } from './canvas'
  import { ruler, waveSplit, defaultWaveRatio, editBox, wheelView } from './timeline'
  import { analyze, analyzeWindow, matrix, type Tracks } from './engine'
  import { detailWindow } from './resolution'
  import { compute } from './pcm'
  import { clamp, indexAt, isPhonetic } from './grid'
  import { fmt, tr, t, dark, composing, ui, save } from './locale.svelte'
  import Btn from './Btn.svelte'
  import Icon from './Icon.svelte'
  let d = $derived(ws.doc!)
  let host: HTMLDivElement, grid: HTMLCanvasElement, base: HTMLCanvasElement, top: HTMLCanvasElement
  let tiersHost: HTMLDivElement
  let w = $state(0),
    h = $state(0),
    ratio = $state(devicePixelRatio)
  let width = $derived(w - left - right),
    span = $derived(d.end - d.start)
  let hover = $state<number | null>(null),
    hoverY = $state(0),
    anchor: number | null = null
  // Display units and colors must not invalidate the acoustic analysis.
  function analysisOptions() {
    const { pitch, formants, intensity, harmonicity, spectrogram, mode, cpps } = ws.params
    return $state.snapshot({ pitch, formants, intensity, harmonicity, spectrogram, mode, cpps })
  }
  let chunks = $state.raw<ReturnType<typeof raster>[]>([])
  let detail = $state.raw<Tracks>()
  const overview = $derived(ws.tracks ? raster(ws.tracks, dark()) : undefined)
  const images = $derived(detail ? [raster(detail, dark())] : overview ? [overview] : chunks)
  const step = $derived(detail ? matrix(detail)?.dt : ws.tracks ? matrix(ws.tracks)?.dt : undefined)
  $effect(() => {
    detail = undefined
    const overviewGrid = ws.tracks && matrix(ws.tracks)
    if (!overviewGrid || !ws.layers.spectrogram) return
    const audio = ws.samples,
      rate = d.rate
    const request = detailWindow(
      d,
      audio.length,
      overviewGrid.dt,
      width * ratio,
      ws.params.spectrogram,
      ws.params.mode,
    )
    if (!request) return
    const params = analysisOptions()
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await analyzeWindow(audio, rate, params, request, controller.signal)
        if (!controller.signal.aborted && result && matrix(result)!.dt < overviewGrid.dt) detail = result
      } catch (error) {
        if (!controller.signal.aborted) ws.fail(error)
      }
    }, 140)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  })
  $effect(() => {
    function resize() {
      w = host.clientWidth
      h = host.clientHeight
      ratio = devicePixelRatio
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    window.addEventListener('resize', resize)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', resize)
    }
  })
  $effect(() => {
    const audio = ws.samples
    let disposed = false
    compute(audio, 'peaks')
      .then((peaks) => {
        if (!disposed) ws.peaks = peaks
      })
      .catch((e) => ws.fail(e))
    return () => {
      disposed = true
    }
  })
  $effect(() => {
    const controller = new AbortController(),
      s = controller.signal
    const audio = ws.samples,
      rate = d.rate,
      pulses = ws.layers.pulses
    const params = analysisOptions()
    chunks = []
    ws.tracks = null
    ws.busy = true
    ws.progress = 0
    const timer = setTimeout(async () => {
      try {
        const data = await analyze(audio, rate, params, pulses, s, (p, c) => {
          if (!s.aborted) {
            ws.progress = p
            if (c) chunks = [...chunks, raster(c, dark())]
          }
        })
        if (!s.aborted) {
          ws.tracks = data
          chunks = []
          ws.notify(t('分析完成', 'Analysis complete'))
        }
      } catch (e) {
        if (!s.aborted) ws.fail(e)
      } finally {
        if (!s.aborted) ws.busy = false
      }
    }, 50)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  })
  $effect(() => {
    if (width > 0 && h > 0) drawRaster(setup(base, w, h, ratio), d, w, h, images, dark())
  })
  $effect(() => {
    if (width > 0 && h > 0) {
      ui.zh
      render(d, w, h, ws.peaks, setup(grid, w, h, ratio))
    }
  })
  // Resolve the canvas color once per theme, outside the pointer and playback loops.
  const selectionColor = $derived.by(() => {
    dark()
    return getComputedStyle(top).color
  })
  const px = (time: number) => left + (width * (time - d.start)) / span
  function time(e: MouseEvent) {
    return clamp(
      d.start + ((e.clientX - host.getBoundingClientRect().left - left) * span) / width,
      d.start,
      d.end,
    )
  }
  $effect(() => {
    if (width <= 0 || !h) return
    const c = setup(top, w, h, ratio),
      a = px(d.a),
      b = px(d.b)
    c.save()
    c.beginPath()
    c.rect(left - 1, 0, width + 2, h)
    c.clip()
    c.fillStyle = selectionColor
    c.globalAlpha = dark() ? 0.17 : 0.12
    c.fillRect(a, ruler, b - a, h - ruler)
    c.globalAlpha = 1
    for (const x of [a, b]) {
      c.fillRect(x - 0.75, ruler - 7, 1.5, h)
      c.fillRect(x - 3, ruler - 8, 6, 8)
    }
    if (hover !== null) {
      const xx = px(hover)
      c.fillStyle = dark() ? '#ffffffaa' : '#161616aa'
      c.fillRect(xx, ruler, 1, h)
      if (hoverY > ruler) c.fillRect(left, hoverY, width, 1)
    }
    if (ws.position !== null) {
      c.fillStyle = '#fa4d56'
      c.fillRect(px(ws.position) - 1, 0, 2, h)
    }
    c.restore()
  })
  function pointer(e: PointerEvent) {
    if (e.button !== 0) return
    const x = time(e)
    top.focus()
    top.setPointerCapture(e.pointerId)
    anchor =
      e.shiftKey || Math.min(Math.abs(px(x) - px(d.a)), Math.abs(px(x) - px(d.b))) < 5
        ? Math.abs(x - d.a) < Math.abs(x - d.b)
          ? d.b
          : d.a
        : x
    ws.select(anchor, x)
  }
  function wheel(e: WheelEvent) {
    const next = wheelView(e, d, width, e.ctrlKey || e.metaKey ? time(e) : d.start)
    if (!next) return
    e.preventDefault()
    if (editing || anchor !== null || resizing || draft) return
    if (Math.abs(next.start - d.start) < 1e-10 && Math.abs(next.end - d.end) < 1e-10) return
    ws.view(next.start, next.end, true)
    if (hover !== null) hover = time(e)
  }
  $effect(() => {
    const targets = [host, tiersHost]
    for (const target of targets) target.addEventListener('wheel', wheel, { passive: false })
    return () => {
      for (const target of targets) target.removeEventListener('wheel', wheel)
    }
  })
  const split = $derived(waveSplit(h, ui.waveRatio))
  let resizing = $state<{ id: number; origin: number; initial: number } | null>(null)
  function setWaveRatio(value: number) {
    ui.waveRatio = clamp(value, split.min, split.max)
    save('wave-ratio', String(ui.waveRatio))
  }
  function startResize(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (e.button !== 0 || resizing || anchor !== null) return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    resizing = { id: e.pointerId, origin: e.clientY - split.y, initial: ui.waveRatio }
    hover = null
  }
  function moveResize(e: PointerEvent) {
    if (resizing?.id !== e.pointerId) return
    const ratio = (e.clientY - resizing.origin - ruler) / (h - ruler)
    ui.waveRatio = clamp(ratio, split.min, split.max)
  }
  function finishResize(e: PointerEvent) {
    if (resizing?.id !== e.pointerId) return
    if (e.type === 'pointerup') setWaveRatio(ui.waveRatio)
    else ui.waveRatio = resizing.initial
    resizing = null
  }
  function resizeKey(e: KeyboardEvent) {
    if (composing(e)) return
    const step = e.shiftKey ? 0.1 : 0.02
    const values: Record<string, number> = {
      ArrowUp: split.ratio - step,
      ArrowDown: split.ratio + step,
      Home: split.min,
      End: split.max,
      Enter: defaultWaveRatio,
    }
    if (!Object.hasOwn(values, e.key)) return
    e.preventDefault()
    setWaveRatio(values[e.key])
  }
  let draft = $state<{ tier: number; index: number; at: number } | null>(null)
  let editing = $state(false)
  function drag(e: PointerEvent, i: number, j: number) {
    const marks = d.tiers[i].marks
    const at = clamp(
      time(e),
      (marks[j - 1]?.at ?? 0) + 0.00001,
      (marks[j + 1]?.at ?? d.duration) - 0.00001,
    )
    draft = { tier: i, index: j, at }
  }
  function commit() {
    const change = draft
    if (!change) return
    ws.edit((tiers) => {
      tiers[change.tier].marks[change.index].at = change.at
    })
    d.tier = change.tier
    ws.select(change.at)
    draft = null
  }
  function coordinate(i: number, j: number) {
    return px(
      draft?.tier === i && draft.index === j ? draft.at : (d.tiers[i].marks[j]?.at ?? d.duration),
    )
  }
  const segments = $derived([
    [d.start, Math.min(d.a, d.end)],
    [Math.max(d.start, d.a), Math.min(d.end, d.b)],
    [Math.max(d.b, d.start), d.end],
  ])
  let activeTime = $derived(ws.position ?? hover ?? d.a)
  let ticks = $derived.by(() => {
    const step = tickSize(span, width)
    const items = []
    for (let i = Math.ceil(d.start / step); i * step <= d.end + 1e-9; i++) {
      items.push({
        x: px(i * step),
        label: fmt(i * step, Math.max(2, 1 - Math.floor(Math.log10(step)))),
      })
    }
    return items
  })
</script>

<div class="toolbar row">
  <Btn icon="MousePointer2" label={t('选择工具', 'Selection tool')} active onclick={() => top.focus()} />
  <Btn icon="Plus" label={tr('insert') + ' (Enter)'} onclick={() => ws.boundary()} />
  <Btn icon="Scissors" label={tr('merge') + ' (Delete)'} onclick={() => ws.boundary(true)} />
  <i></i>
  <Btn
    icon="Undo2"
    label={tr('undo') + ' (Ctrl+Z)'}
    disabled={!d.undo.length}
    onclick={() => ws.undo()}
  />
  <Btn
    icon="Redo2"
    label={tr('redo') + ' (Ctrl+Y)'}
    disabled={!d.redo.length}
    onclick={() => ws.undo(true)}
  />
  <span class="spacer"></span>
  {#if step && ws.layers.spectrogram && width > 530}
    <small class="time-step" title={t('语谱图每列的时间间隔', 'Time per spectrogram column')}>
      {fmt(step * 1000, 2)}
      {t('毫秒/列', 'ms/col')}
    </small>
  {/if}
  <Btn icon="Maximize" label={tr('all')} onclick={() => ws.zoom('all')} />
  <Btn icon="ZoomIn" label={tr('zoomIn')} onclick={() => ws.zoom('zoomIn')} />
  <Btn icon="ZoomOut" label={tr('zoomOut')} onclick={() => ws.zoom('zoomOut')} />
  <Btn icon="ScanSearch" label={tr('sel')} disabled={d.a === d.b} onclick={() => ws.zoom('sel')} />
  <Btn icon="History" label={tr('back')} disabled={!d.views.length} onclick={() => ws.zoom('back')} />
  <i></i>
  <Btn icon="Download" label={tr('export')} onclick={() => act('export')} />
</div>
<div class="plot" bind:this={host}>
  <canvas aria-hidden="true" bind:this={base}></canvas>
  <canvas aria-hidden="true" bind:this={grid}></canvas>
  <canvas
    bind:this={top}
    tabindex="0"
    aria-label={t(
      '波形与语谱图，方向键移动，Shift扩选，空格播放',
      'Waveform and spectrogram. Arrows move, Shift extends, Space plays',
    )}
    aria-describedby="readout"
    oncontextmenu={(e) => {
      if (e.clientX || e.clientY) {
        const at = time(e)
        if (at < d.a || at > d.b || d.a === d.b) ws.select(at)
      }
      ws.menu(e, [
        ws.playing ? 'pause' : 'play',
        ...(d.b > d.a ? ['sel' as const] : []),
        'all',
        'measure',
        'vowels',
        'slice',
        'parameters',
      ])
    }}
    onpointerdown={pointer}
    onpointermove={(e) => {
      hover = time(e)
      hoverY = e.offsetY
      if (anchor !== null) ws.select(anchor, hover)
    }}
    onpointerup={() => (anchor = null)}
    onpointerleave={() => (hover = null)}
    onlostpointercapture={() => (anchor = null)}
  >
    {tr('wave')} / {tr('spectrogram')}
  </canvas>
  {#if w}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (A focusable ARIA separator is a resize widget. Arrow keys, Home, End and Enter adjust it.) -->
    <div
      class={['wave-split', { resizing }]}
      style:top={split.y + 'px'}
      role="separator"
      tabindex="0"
      aria-label={t('波形高度', 'Waveform height')}
      aria-orientation="horizontal"
      aria-valuemin={Math.round(split.min * 100)}
      aria-valuemax={Math.round(split.max * 100)}
      aria-valuenow={Math.round(split.ratio * 100)}
      aria-valuetext={Math.round(split.ratio * 100) + '%'}
      title={t(
        '拖动或按上下键调整波形高度，双击或按Enter重置',
        'Drag or use ↑/↓ to resize the waveform. Double-click or press Enter to reset.',
      )}
      onpointerdown={startResize}
      onpointermove={moveResize}
      onpointerup={finishResize}
      onpointercancel={finishResize}
      onlostpointercapture={finishResize}
      ondblclick={() => setWaveRatio(defaultWaveRatio)}
      onkeydown={resizeKey}
    ></div>
    {#each ticks as tick}
      {#if activeTime < d.start || activeTime > d.end || Math.abs(tick.x - px(activeTime)) > 47}
        <span class="axis-tick" style:left={tick.x + 'px'}>{tick.label}</span>
      {/if}
    {/each}
    {#if activeTime >= d.start && activeTime <= d.end}<span
        class="stamp"
        style:left={clamp(px(activeTime), 35, w - 35) + 'px'}
      >
        {fmt(activeTime, 4)}
      </span>{/if}
    {#if ws.busy}<progress aria-label={tr('analysis')} value={ws.progress || undefined} max="100"
      ></progress>{/if}
  {/if}
</div>
<div class="tiers scroll" bind:this={tiersHost}>
  {#each d.tiers as tier, i}
    <div class={['tier', { chosen: i === d.tier }]}>
      <button
        class="tier-name"
        onclick={() => {
          if (d.tier === i) act('tiers')
          d.tier = i
        }}
      >
        {tier.name}
      </button>
      <div class="tier-strip">
        {#if tier.point}<button
            aria-label={tier.name}
            class="point-strip"
            onclick={(e) => {
              d.tier = i
              ws.select(time(e))
            }}
          ></button>{/if}
        {const first = $derived(Math.max(0, indexAt({ ...tier, point: false }, d.start)))}
        {const last = $derived(indexAt({ ...tier, point: false }, d.end) + 1)}
        {#each tier.marks.slice(first, last) as mark, n}
          {const j = $derived(first + n)}
          {const x = $derived(coordinate(i, j))}
          {const xx = $derived(coordinate(i, j + 1))}
          {const selected = $derived(i === d.tier && ws.mark === mark)}
          {#if xx >= left && x <= w - right}
            {#if !tier.point || x >= left}
              {#if selected && editing}
                {const box = $derived(editBox(width, x - left, tier.point ? x - left : xx - left))}
                <input
                  class={['inline', { phonetic: isPhonetic(tier.name, mark.text) }]}
                  aria-label={tier.name}
                  style:left={box.left + 'px'}
                  style:width={box.size + 'px'}
                  value={mark.text}
                  onblur={(e) => {
                    if (e.currentTarget.value !== mark.text) ws.changeText(e.currentTarget.value)
                    editing = false
                  }}
                  onkeydown={(e) => {
                    if (!composing(e) && e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
              {:else}
                <button
                  class={[
                    'label',
                    { selected, point: tier.point, phonetic: isPhonetic(tier.name, mark.text) },
                  ]}
                  aria-label={mark.text || tr('annotate')}
                  oncontextmenu={(e) => {
                    d.tier = i
                    ws.select(mark.at, tier.point ? mark.at : (tier.marks[j + 1]?.at ?? d.duration))
                    ws.menu(e, [
                      ws.playing ? 'pause' : 'play',
                      'measure',
                      'vowels',
                      'tiers',
                      ...(j > 0 || tier.point ? ['merge' as const] : []),
                    ])
                  }}
                  style:left={Math.max(0, x - left) + 'px'}
                  style:width={tier.point
                    ? 'auto'
                    : Math.max(0, Math.min(width, xx - left) - Math.max(x - left, 0)) + 'px'}
                  onclick={() => {
                    d.tier = i
                    ws.select(mark.at, tier.point ? mark.at : (tier.marks[j + 1]?.at ?? d.duration))
                  }}
                  ondblclick={() => {
                    editing = true
                    requestAnimationFrame(() =>
                      tiersHost.querySelector<HTMLInputElement>('.inline')?.focus(),
                    )
                  }}
                >
                  <span class="truncate">{mark.text}</span>
                </button>
              {/if}
              {#if j > 0 || tier.point}
                <button
                  class="boundary"
                  aria-label={tr('edit') + ' ' + fmt(mark.at, 4)}
                  style:left={x - left + 'px'}
                  oncontextmenu={(e) => {
                    d.tier = i
                    ws.select(mark.at)
                    ws.menu(e, ['merge', 'snap', 'tiers'])
                  }}
                  onpointerdown={(e) => {
                    if (e.button !== 0) return
                    e.currentTarget.setPointerCapture(e.pointerId)
                    d.tier = i
                    ws.select(mark.at)
                  }}
                  onpointermove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e, i, j)
                  }}
                  onpointerup={commit}
                  onpointercancel={() => (draft = null)}
                  onkeydown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.stopPropagation()
                      draft = {
                        tier: i,
                        index: j,
                        at: clamp(
                          mark.at + (e.key === 'ArrowLeft' ? -0.001 : 0.001),
                          (tier.marks[j - 1]?.at ?? 0) + 0.00001,
                          (tier.marks[j + 1]?.at ?? d.duration) - 0.00001,
                        ),
                      }
                      commit()
                    }
                  }}
                ></button>
              {/if}
            {/if}
          {/if}
        {/each}
      </div>
      <Btn
        icon="Ellipsis"
        label={tr('tiers')}
        onclick={() => {
          d.tier = i
          act('tiers')
        }}
      />
    </div>
  {/each}
</div>
<div class="segments row">
  <Btn icon="Plus" label={tr('tiers')} onclick={() => act('tiers')} />
  <div class="row">
    {#each segments as pair, i}
      {#if pair[1] > pair[0]}<button
          aria-label={t('播放', 'Play') + ' ' + fmt(pair[0], 3) + '–' + fmt(pair[1], 3)}
          class={{ marked: i === 1 }}
          style:width={((pair[1] - pair[0]) / span) * 100 + '%'}
          onclick={() => ws.play(pair[0], pair[1])}
        >
          <Icon name="Play" size={12} />{#if ((pair[1] - pair[0]) / span) * width > 76}{fmt(
              pair[1] - pair[0],
              3,
            )} s{/if}
        </button>{/if}
    {/each}
  </div>
  <Btn
    icon="Play"
    label={t('播放可见窗口', 'Play visible window')}
    onclick={() => ws.play(d.start, d.end)}
  />
</div>
<div class="transport row">
  <Btn
    icon="SkipBack"
    label={t('回到起点', 'Go to start')}
    onclick={() => {
      ws.stop()
      ws.select(0)
    }}
  />
  <Btn
    cls="primary"
    size={20}
    icon={ws.playing ? 'Pause' : 'Play'}
    label={ws.playing ? t('暂停', 'Pause') : t('播放', 'Play') + ' (Space)'}
    onclick={() => ws.play()}
  />
  <Btn icon="Square" label={t('停止', 'Stop')} onclick={() => ws.stop()} />
  <Btn
    icon="SkipForward"
    label={t('移至结尾', 'Go to end')}
    onclick={() => {
      ws.stop()
      ws.select(d.duration)
    }}
  />
  <Btn
    icon="Repeat"
    active={ws.loop}
    label={t('循环播放', 'Loop')}
    onclick={() => (ws.loop = !ws.loop)}
  />
  <i></i>
  <span class="timer" id="readout">
    {fmt(ws.position ?? d.a, 4)} <small>/ {fmt(d.duration, 4)} s</small>
  </span>
  <span class="spacer"></span>
  <Btn
    icon={ws.volume ? 'Volume2' : 'VolumeX'}
    label={t('静音', 'Mute')}
    onclick={() => (ws.volume = ws.volume ? 0 : 0.85)}
  />
  <input
    aria-label={t('音量', 'Volume')}
    type="range"
    min="0"
    max="1"
    step=".01"
    bind:value={ws.volume}
  />
</div>
