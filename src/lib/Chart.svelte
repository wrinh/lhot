<script lang="ts">
  import { fmt, dark } from './locale.svelte'
  import { valid, type Row } from './engine'
  import { clamp } from './grid'
  let {
    rows,
    keys,
    x,
    label,
    normalize = false,
    svg = $bindable(),
  }: {
    rows: Row[]
    keys: string[]
    x: string
    label: string
    normalize?: boolean
    svg?: SVGSVGElement
  } = $props()
  const colors = $derived(
    dark()
      ? ['#90bbcf', '#ff9197', '#66d4c3', '#c2a5f6', '#efbd62']
      : ['#406b85', '#bc3745', '#087974', '#7656b3', '#a86804'],
  )
  let width = $state(260),
    height = $state(130),
    cursor = $state(-1)
  let curves = $derived.by(() =>
    keys.map((key) => {
      const values = rows.map((r) => r[key] as number | null)
      const max = values.reduce<number>((m, v) => (valid(v) ? Math.max(m, v) : m), -Infinity)
      return values.map((v) => (valid(v) ? v - (normalize ? max : 0) : null))
    }),
  )
  let extent = $derived.by(() => {
    let low = Infinity,
      high = -Infinity
    for (const c of curves)
      for (const v of c)
        if (valid(v)) {
          low = Math.min(low, v)
          high = Math.max(high, v)
        }
    return normalize ? [-70, 0] : !isFinite(low) ? [0, 1] : [low, high === low ? low + 1 : high]
  })
  const xpos = (i: number) => (i / Math.max(1, rows.length - 1)) * (width - 2) + 1
  const ypos = (v: number) =>
    4 + (height - 25) * (1 - clamp((v - extent[0]) / (extent[1] - extent[0]), 0, 1))
  function shape(values: (number | null)[]) {
    let path = '',
      moving = true
    for (let i = 0; i < values.length; i++) {
      const v = values[i]
      if (!valid(v)) {
        moving = true
        continue
      }
      path += (moving ? 'M' : 'L') + xpos(i) + ' ' + ypos(v)
      moving = false
    }
    return path
  }
</script>

<div class="chart" bind:clientWidth={width} bind:clientHeight={height}>
  <svg
    bind:this={svg}
    role="img"
    aria-label={label}
    xmlns="http://www.w3.org/2000/svg"
    viewBox={'0 0 ' + width + ' ' + height}
    onpointermove={(e) =>
      (cursor = clamp(Math.round((e.offsetX / width) * (rows.length - 1)), 0, rows.length - 1))}
    onpointerleave={() => (cursor = -1)}
  >
    {#each [0, 0.25, 0.5, 0.75, 1] as v}
      <path
        d={'M0 ' + (4 + (height - 25) * v) + 'h' + width + ' M' + width * v + ' 4v' + (height - 25)}
        stroke="#8d8d8d"
        opacity=".28"
        stroke-dasharray="3 2"
      />
    {/each}
    {#each curves as values, i}
      {const line = $derived(shape(values))}
      {#if line}
        {#if i === 0 && normalize}<path
            d={line + ' V' + (height - 21) + ' H0 Z'}
            fill={colors[0]}
            opacity=".12"
          />{/if}
        <path
          d={line}
          fill="none"
          stroke={colors[i % colors.length]}
          stroke-width={normalize && i === 0 ? 1 : 2}
        />
      {/if}
    {/each}
    {#each [0, 0.5, 1] as f}
      <text
        x={f * width}
        y={height - 4}
        fill="currentColor"
        font-size="0.6875rem"
        text-anchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
      >
        {fmt(rows[Math.round(f * (rows.length - 1))]?.[x] as number, x === 'Hz' ? 0 : 2)}{f === 1
          ? ' ' + x
          : ''}
      </text>
    {/each}
    {#if cursor >= 0 && rows[cursor]}
      <path
        d={'M' +
          xpos(cursor) +
          ' 0V' +
          (height - 20) +
          ' M0 ' +
          ypos(curves[0]?.[cursor] ?? extent[0]) +
          'h' +
          width}
        stroke="currentColor"
        stroke-dasharray="3 2"
      />
    {/if}
  </svg>
  {#if cursor >= 0 && rows[cursor]}<small>
      {x}
      {fmt(rows[cursor][x] as number)}
      {keys.map((k, i) => k + ' ' + fmt(curves[i][cursor])).join(' · ')}
    </small>{/if}
</div>
