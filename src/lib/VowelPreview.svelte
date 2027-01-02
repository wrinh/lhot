<script lang="ts">
  import { ws } from './workspace.svelte'
  import { fmt, t, tr } from './locale.svelte'
  import { formantCloud } from './vowels'
  let { f1, f2 }: { f1: number | null | undefined; f2: number | null | undefined } = $props()
  const doc = $derived(ws.doc!)
  const samples = $derived(
    formantCloud(ws.override ?? ws.tracks?.formants, ws.tracks?.pitch, doc.a, doc.b),
  )
  let w = $state(236),
    h = $state(114)
  const xmax = $derived(Math.max(3500, Math.ceil((f2 ?? 0) / 500) * 500))
  const ymax = $derived(Math.max(1200, Math.ceil((f1 ?? 0) / 200) * 200))
  const x = (value: number) => w - 5 - (value / xmax) * (w - 39)
  const y = (value: number) => 5 + (value / ymax) * (h - 24)
  const valid = $derived(f1 != null && f2 != null && f1 > 0 && f2 > f1)
</script>

<div class="vowel-graph" bind:clientWidth={w} bind:clientHeight={h}>
  {#if w > 48 && h > 32}
    <svg role="img" aria-label={tr('vowels')} viewBox={'0 0 ' + w + ' ' + h}>
      {#each [0, 0.5, 1] as k}
        <line x1="34" x2={w - 5} y1={y(k * ymax)} y2={y(k * ymax)} />
        <text text-anchor="end" x="29" y={y(k * ymax) + 4}>{k === 0.5 ? 'F1 ↓' : ymax * k}</text>
        <line y1="5" y2={h - 19} x1={x(k * xmax)} x2={x(k * xmax)} />
        <text x={x(k * xmax)} y={h - 4} text-anchor={k === 1 ? 'start' : k === 0 ? 'end' : 'middle'}>
          {k === 0.5 ? '← F2' : xmax * k}
        </text>
      {/each}
      {#each samples as p}
        {#if p.f1 <= ymax && p.f2 <= xmax}
          <circle cx={x(p.f2)} cy={y(p.f1)} r="1.8" fill="var(--pitch)" opacity=".58" />
        {/if}
      {/each}
      {#if valid}
        <path
          d={`M34 ${y(f1!)}H${x(f2!)}V${h - 19}`}
          stroke="var(--accent)"
          stroke-dasharray="3 2"
          fill="none"
        />
        <circle
          cx={x(f2!)}
          cy={y(f1!)}
          r="4.5"
          fill="var(--accent)"
          stroke="var(--bg)"
          stroke-width="1.6"
        />
      {/if}
    </svg>
  {/if}
</div>
<div
  class="vowel-readings"
  title={t('F1向下增大，F2向左增大', 'F1 increases downwards, F2 increases to the left')}
>
  <span>F1 <strong>{fmt(f1, 1)}</strong></span>
  <span>F2 <strong>{fmt(f2, 1)}</strong></span>Hz
</div>

<style>
  .vowel-graph {
    flex: 1;
    min-height: 75px;
    height: 0;
  }
  svg {
    height: 100%;
    width: 100%;
    font-size: 10px;
  }
  line {
    stroke: var(--line);
    stroke-dasharray: 3 2;
  }
  text {
    fill: var(--muted);
  }
  .vowel-readings {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem;
    color: var(--muted);
    font-size: 0.75rem;
    flex-wrap: wrap;
  }
  strong {
    font-size: 0.8125rem;
    color: var(--ink);
    font-weight: 500;
  }
</style>
