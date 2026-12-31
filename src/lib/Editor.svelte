<script lang="ts">
  import { ws, act } from './workspace.svelte'
  import { left, right, ruler, tickSize, render, raster, setup, drawRaster } from './canvas'
  import { analyze } from './engine'
  import { compute } from './pcm'
  import { clamp, indexAt } from './grid'
  import { fmt, tr, t, dark, composing, ui } from './locale.svelte'
  import Btn from './Btn.svelte'
  import Icon from './Icon.svelte'
  let d = $derived(ws.doc!)
  let host: HTMLDivElement, grid: HTMLCanvasElement, base: HTMLCanvasElement, top: HTMLCanvasElement
  let w = $state(0),
    h = $state(0),
    ratio = $state(devicePixelRatio)
  let width = $derived(w - left - right),
    span = $derived(d.end - d.start)
  let hover = $state<number | null>(null),
    hoverY = $state(0),
    anchor: number | null = null
  let chunks = $state.raw<ReturnType<typeof raster>[]>([])
  let images = $derived.by(() => {
    const night = dark() && !ws.params.white
    return ws.tracks ? [raster(ws.tracks, night)] : chunks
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
    const params = $state.snapshot(ws.params)
    chunks = []
    ws.tracks = null
    ws.busy = true
    ws.progress = 0
    const timer = setTimeout(async () => {
      try {
        const data = await analyze(audio, rate, params, pulses, s, (p, c) => {
          if (!s.aborted) {
            ws.progress = p
            if (c) chunks = [...chunks, raster(c, dark() && !ws.params.white)]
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
    if (width > 0 && h > 0)
      drawRaster(setup(base, w, h, ratio), d, w, h, images, dark() && !ws.params.white)
  })
  $effect(() => {
    if (width > 0 && h > 0) {
      ui.zh
      render(d, w, h, ws.peaks, setup(grid, w, h, ratio))
    }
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
    const blue = dark() ? '#78a9ff' : '#0f62fe'
    c.fillStyle = dark() ? '#4589ff33' : '#0f62fe1f'
    c.fillRect(a, ruler, b - a, h - ruler)
    c.fillStyle = blue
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
    e.preventDefault()
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      const dx = ((e.deltaX || e.deltaY) * span) / width
      ws.view(d.start + dx, d.end + dx, true)
    } else {
      const at = time(e),
        amount = Math.exp(clamp(e.deltaY, -200, 200) * 0.0025)
      ws.view(at + (d.start - at) * amount, at + (d.end - at) * amount, true)
    }
  }
  $effect(() => {
    const canvas = top
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => canvas.removeEventListener('wheel', wheel)
  })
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
  <Btn icon="cursor--1" label={t('选择工具', 'Selection tool')} active onclick={() => top.focus()} />
  <Btn icon="add" label={tr('insert') + ' (Enter)'} onclick={() => ws.boundary()} />
  <Btn icon="cut" label={tr('merge') + ' (Delete)'} onclick={() => ws.boundary(true)} />
  <i></i>
  <Btn
    icon="undo"
    label={tr('undo') + ' (Ctrl+Z)'}
    disabled={!d.undo.length}
    onclick={() => ws.undo()}
  />
  <Btn
    icon="redo"
    label={tr('redo') + ' (Ctrl+Y)'}
    disabled={!d.redo.length}
    onclick={() => ws.undo(true)}
  />
  <span class="spacer"></span>
  <Btn icon="fit-to-screen" label={tr('all')} onclick={() => ws.zoom('all')} />
  <Btn icon="zoom--in" label={tr('zoomIn')} onclick={() => ws.zoom('zoomIn')} />
  <Btn icon="zoom--out" label={tr('zoomOut')} onclick={() => ws.zoom('zoomOut')} />
  <Btn icon="zoom--area" label={tr('sel')} disabled={d.a === d.b} onclick={() => ws.zoom('sel')} />
  <Btn
    icon="zoom--reset"
    label={tr('back')}
    disabled={!d.views.length}
    onclick={() => ws.zoom('back')}
  />
  <i></i>
  <Btn icon="download" label={tr('export')} onclick={() => act('export')} />
</div>
<div class="plot" bind:this={host}>
  <canvas aria-hidden="true" style:color-scheme={ws.params.white ? 'light' : 'inherit'} bind:this={base}
  ></canvas>
  <canvas aria-hidden="true" bind:this={grid}></canvas>
  <canvas
    bind:this={top}
    tabindex="0"
    aria-label={t(
      '波形与语谱图，方向键移动，Shift扩选，空格播放',
      'Waveform and spectrogram. Arrows move, Shift extends, Space plays',
    )}
    aria-describedby="readout"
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
<div class="tiers scroll">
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
                <input
                  class="inline"
                  aria-label={tier.name}
                  style:left={Math.max(x - left, 0) + 'px'}
                  style:width={Math.max(42, Math.min(width, xx - left) - Math.max(x - left, 0)) + 'px'}
                  value={mark.text}
                  onblur={(e) => {
                    ws.changeText(e.currentTarget.value)
                    editing = false
                  }}
                  onkeydown={(e) => {
                    if (!composing(e) && e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
              {:else}
                <button
                  class={['label', { selected, point: tier.point }]}
                  aria-label={mark.text || tr('annotate')}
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
                      document.querySelector<HTMLInputElement>('.inline')?.focus(),
                    )
                  }}
                >
                  {mark.text}
                </button>
              {/if}
              {#if j > 0 || tier.point}
                <button
                  class="boundary"
                  aria-label={tr('edit') + ' ' + fmt(mark.at, 4)}
                  style:left={x - left + 'px'}
                  onpointerdown={(e) => {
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
        icon="overflow-menu--horizontal"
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
  <Btn icon="add" label={tr('tiers')} onclick={() => act('tiers')} />
  <div class="row">
    {#each segments as pair, i}
      {#if pair[1] > pair[0]}<button
          aria-label={t('播放', 'Play') + ' ' + fmt(pair[0], 3) + '–' + fmt(pair[1], 3)}
          class={{ marked: i === 1 }}
          style:width={((pair[1] - pair[0]) / span) * 100 + '%'}
          onclick={() => ws.play(pair[0], pair[1])}
        >
          <Icon name="play--filled" size={12} />{#if ((pair[1] - pair[0]) / span) * width > 76}{fmt(
              pair[1] - pair[0],
              3,
            )} s{/if}
        </button>{/if}
    {/each}
  </div>
  <Btn
    icon="play"
    label={t('播放可见窗口', 'Play visible window')}
    onclick={() => ws.play(d.start, d.end)}
  />
</div>
<div class="transport row">
  <Btn
    icon="skip--back--filled"
    label={t('回到起点', 'Go to start')}
    onclick={() => {
      ws.stop()
      ws.select(0)
    }}
  />
  <Btn
    cls="primary"
    size={20}
    icon={ws.playing ? 'pause' : 'play--filled'}
    label={ws.playing ? t('暂停', 'Pause') : t('播放', 'Play') + ' (Space)'}
    onclick={() => ws.play()}
  />
  <Btn icon="stop--filled" label={t('停止', 'Stop')} onclick={() => ws.stop()} />
  <Btn
    icon="skip--forward--filled"
    label={t('移至结尾', 'Go to end')}
    onclick={() => {
      ws.stop()
      ws.select(d.duration)
    }}
  />
  <Btn
    icon="repeat"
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
    icon={ws.volume ? 'volume--up' : 'volume--mute'}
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
