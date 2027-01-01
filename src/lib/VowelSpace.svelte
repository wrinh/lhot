<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { ws, stem } from './workspace.svelte'
  import { t, fmt, tr, dark } from './locale.svelte'
  import { bandColor } from './formants'
  import { isPhonetic } from './grid'
  import { download } from './audio'
  import { vowelPoints, visiblePoints, type VowelPoint } from './vowels'
  import Icon from './Icon.svelte'
  let { close }: { close: () => void } = $props()
  const doc = untrack(() => ws.doc!)
  const tiers = doc.tiers.filter((tier) => !tier.point && tier.marks.some((m) => m.text.trim()))
  let tier = $state(tiers.findIndex((item) => isPhonetic(item.name, '')))
  let selection = $state(false)
  let chosen = $state(0)
  const points = $derived(
    vowelPoints(
      ws.override ?? ws.tracks?.formants,
      ws.tracks?.pitch,
      selection ? doc.a : 0,
      selection ? doc.b : doc.duration,
      doc.duration,
      tiers[tier],
    ),
  )
  const shown = $derived(visiblePoints(points))
  const item = $derived(shown[chosen] ?? shown[0])
  const max1 = $derived(Math.ceil(shown.reduce((v, p) => Math.max(v, p.f1 + 40), 1000) / 200) * 200)
  const max2 = $derived(Math.ceil(shown.reduce((v, p) => Math.max(v, p.f2 + 100), 3000) / 500) * 500)
  const min2 = $derived(shown.every((p) => p.f2 >= 560) ? 500 : 0)
  const divisions = $derived((max2 - min2) / 500)
  const x = (p: VowelPoint) => 54 + ((max2 - p.f2) / (max2 - min2)) * 504
  const y = (p: VowelPoint) => 24 + (p.f1 / max1) * 300
  const color = (i: number) => (tier < 0 ? 'var(--pitch)' : bandColor(i % 5, dark()))
  let graphWidth = $state(580)
  const labelSize = $derived(Math.min(22, Math.max(15, (580 * 12) / graphWidth)))
  // Reject positions that cover a marker, another label or an axis.
  const labels = $derived.by(() => {
    if (tier < 0 || !item) return []
    const boxes: { x: number; y: number; w: number; h: number }[] = []
    const group = shown.length <= 36 ? [item, ...shown.filter((p) => p !== item)] : [item]
    return group.flatMap((p) => {
      const text = p.label.length > 14 ? p.label.slice(0, 13) + '…' : p.label
      const w = Math.max(labelSize, text.length * labelSize * 0.63),
        h = labelSize + 5
      const a = x(p),
        b = y(p)
      const gap = w / 2 + 12
      for (const [dx, dy] of [
        [0, -h],
        [gap, 0],
        [-gap, 0],
        [0, h],
        [gap, -h],
        [-gap, -h],
        [gap, h],
        [-gap, h],
      ]) {
        const cx = a + dx,
          cy = b + dy
        if (cx - w / 2 < 54 || cx + w / 2 > 558 || cy - h / 2 < 24 || cy + h / 2 > 324) continue
        if (boxes.some((r) => Math.abs(r.x - cx) < (w + r.w) / 2 && Math.abs(r.y - cy) < (h + r.h) / 2))
          continue
        if (shown.some((q) => Math.abs(x(q) - cx) < w / 2 + 8 && Math.abs(y(q) - cy) < h / 2 + 7))
          continue
        boxes.push({ x: cx, y: cy, w, h })
        return [{ text, x: cx, y: cy + labelSize * 0.33, selected: p === item }]
      }
      return []
    })
  })
  let list = $state<HTMLDivElement>()
  function choose(i: number) {
    chosen = i
    list?.children[i]?.scrollIntoView({ block: 'nearest' })
  }
  function locate(point: VowelPoint) {
    ws.stop()
    ws.select(point.start, point.end)
    if (point.start < doc.start || point.end > doc.end) ws.zoom('all')
    close()
  }
  function exportCsv() {
    const rows = points.map((p) =>
      [p.start, p.end, p.f1, p.f2, p.count, '"' + p.label.replaceAll('"', '""') + '"'].join(','),
    )
    download(
      stem(doc.name) + '-F1-F2.csv',
      ['start_s,end_s,F1_Hz,F2_Hz,frames,label', ...rows].join('\r\n'),
      'text/csv;charset=utf-8',
    )
  }
  onDestroy(() => ws.stop())
</script>

<div class="vowel">
  <div class="tools row">
    <select aria-label={t('统计方式', 'Aggregation')} bind:value={tier} onchange={() => (chosen = 0)}>
      <option value={-1}>{t('逐帧 · 有声段', 'Voiced frames')}</option>
      {#each tiers as v, i}<option value={i}>{v.name} · {t('区间均值', 'Interval means')}</option>{/each}
    </select>
    <select aria-label={t('分析范围', 'Range')} bind:value={selection} onchange={() => (chosen = 0)}>
      <option value={false}>{t('整段音频', 'Whole sound')}</option><option
        value={true}
        disabled={doc.b <= doc.a}
      >
        {t('仅选区', 'Selection only')}
      </option>
    </select>
    <span class="spacer"></span>
    <button class="link" disabled={!points.length} onclick={exportCsv}>
      <Icon name="Download" />CSV
    </button>
  </div>
  {#if !points.length}
    <p class="blank">
      {ws.busy
        ? t('分析中…', 'Analyzing…')
        : t(
            '没有找到同时包含F1和F2的有声帧。请更换范围或检查共振峰参数。',
            'No voiced frames with both F1 and F2. Change the range or check formant settings.',
          )}
    </p>
  {:else}
    <div class="layout">
      <div class="graph" bind:clientWidth={graphWidth}>
        <svg viewBox="0 0 580 368" role="img" aria-label={tr('vowels')}>
          {#each Array(divisions + 1) as _, i}
            <line x1={54 + (504 * i) / divisions} x2={54 + (504 * i) / divisions} y1="24" y2="324" />
            <text x={54 + (504 * i) / divisions} y="342">{fmt(max2 - 500 * i, 0)}</text>
          {/each}
          {#each Array(6) as _, i}
            <line x1="54" x2="558" y1={24 + 60 * i} y2={24 + 60 * i} />
            <text x="45" y={28 + 60 * i} text-anchor="end">{fmt((max1 * i) / 5, 0)}</text>
          {/each}
          <text x="8" y="15" text-anchor="start">F1 (Hz) ↓</text>
          <text x="306" y="362">← F2 (Hz)</text>
          {#each shown as point, i}
            <circle
              cx={x(point)}
              cy={y(point)}
              r={tier < 0 ? 2.5 : 5}
              fill={color(i)}
              opacity={tier < 0 ? 0.48 : 1}
            />
          {/each}
          <circle cx={x(item)} cy={y(item)} r="8" fill="none" stroke="var(--ink)" stroke-width="1.5" />
          {#each labels as label}
            <text
              class={['ipa', { focus: label.selected }]}
              x={label.x}
              y={label.y}
              style:font-size={labelSize + 'px'}
            >
              {label.text}
            </text>
          {/each}
        </svg>
        <button
          class="hit"
          tabindex="-1"
          aria-label={t('选择图中最近的点', 'Select nearest point')}
          onclick={(e) => {
            const b = e.currentTarget.getBoundingClientRect()
            const xx = ((e.clientX - b.left) * 580) / b.width,
              yy = ((e.clientY - b.top) * 368) / b.height
            let at = 0,
              dist = Infinity
            shown.forEach((p, i) => {
              const r = (x(p) - xx) ** 2 + (y(p) - yy) ** 2
              if (r < dist) {
                at = i
                dist = r
              }
            })
            choose(at)
          }}
        ></button>
      </div>
      <div class="values">
        <div class="table-row">
          <span>{tier < 0 ? t('时间 (s)', 'Time (s)') : tiers[tier].name}</span><span>F1</span><span>
            F2
          </span>
        </div>
        <div class="scroll" bind:this={list}>
          {#each shown as point, i}
            <button
              class="table-row"
              aria-pressed={item === point}
              onclick={() => (chosen = i)}
              ondblclick={() => locate(point)}
            >
              <span class={['truncate', { ipa: tier >= 0 }]}>
                <i style:background={color(i)}></i>{point.label || fmt((point.start + point.end) / 2, 4)}
              </span>
              <span>{fmt(point.f1, 0)}</span><span>{fmt(point.f2, 0)}</span>
            </button>
          {/each}
        </div>
      </div>
    </div>
    <div class="tools row detail">
      <strong>{fmt(item.start, 4)} – {fmt(item.end, 4)} s</strong>
      <span>F1 {fmt(item.f1, 1)} Hz · F2 {fmt(item.f2, 1)} Hz</span><span class="spacer"></span>
      <button
        onclick={() => {
          if (ws.playing) ws.stop()
          else
            ws.play(
              Math.max(0, item.start - (tier < 0 ? 0.1 : 0)),
              Math.min(doc.duration, item.end + (tier < 0 ? 0.1 : 0)),
            )
        }}
      >
        <Icon name={ws.playing ? 'Square' : 'Play'} />{ws.playing
          ? t('停止', 'Stop')
          : t('试听', 'Listen')}
      </button>
      <button class="primary" onclick={() => locate(item)}>{t('定位选区', 'Locate')}</button>
    </div>
    <small>
      {tier < 0
        ? t(
            '有声帧按时间排列，未自动识别元音。',
            'Voiced frames in time order. No automatic vowel classification.',
          )
        : t(
            '每个点表示一个标注区间中间50%的有声帧均值。',
            'Each point averages voiced frames in the middle 50% of one labeled interval.',
          )}
      {shown.length} / {points.length}{#if shown.length < points.length}
        · {t('图中等距抽样，CSV保留全部', 'Sampled for display. CSV includes all points.')}{/if}
    </small>
  {/if}
</div>

<style>
  .vowel {
    display: grid;
    gap: 0.8rem;
    min-width: 0;
  }
  .tools {
    gap: 0.6rem;
    flex-wrap: wrap;
  }
  .tools select {
    width: auto;
    max-width: 100%;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 14rem;
    gap: 0.8rem;
  }
  .graph {
    position: relative;
    align-self: center;
  }
  svg {
    width: 100%;
    background: var(--bg);
  }
  line {
    stroke: var(--line);
  }
  text {
    fill: var(--muted);
    font-size: 12px;
  }
  text:not([text-anchor]) {
    text-anchor: middle;
  }
  .ipa {
    font-family: var(--font-ipa);
  }
  text.ipa {
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 4;
  }
  text.focus {
    fill: var(--link);
    font-weight: 600;
  }
  .vowel .graph .hit,
  .vowel .graph .hit:hover {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background: transparent;
    border: 0;
    cursor: crosshair;
  }
  .values {
    display: flex;
    flex-direction: column;
    min-height: 0;
    max-height: 23rem;
    border: 1px solid var(--line);
  }
  .scroll {
    overflow: auto;
    flex: 1;
    height: 0;
    min-height: 0;
  }
  .table-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 3.2rem 3.2rem;
    width: 100%;
    align-items: center;
    text-align: right;
    gap: 0.125rem;
    padding: 0.38rem 0.55rem;
    font-size: 0.8125rem;
  }
  .table-row:first-child:not(button) {
    background: var(--panel);
    color: var(--muted);
  }
  .table-row span:first-child {
    text-align: left;
  }
  .table-row i {
    display: inline-block;
    width: 0.46rem;
    height: 0.46rem;
    margin-right: 0.4rem;
    border-radius: 50%;
  }
  .vowel .table-row[aria-pressed='true'] {
    background: var(--selected);
    color: var(--link);
  }
  .detail {
    border-top: 1px solid var(--line);
    padding-top: 0.75rem;
  }
  small,
  .detail span,
  .blank {
    color: var(--muted);
  }
  .blank {
    padding: 3rem 1rem;
    text-align: center;
  }
  @media (max-width: 760px) {
    text {
      font-size: 16px;
    }
    .tools select {
      flex: 1;
      min-width: 7rem;
    }
    .layout {
      grid-template-columns: 1fr;
    }
    .values {
      height: 10rem;
    }
  }
</style>
