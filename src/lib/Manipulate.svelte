<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { FormantPath, FormantTier } from '@wrinh/ngan'
  import { ws, register, stem, type Doc } from './workspace.svelte'
  import { pool, valid, mean } from './engine'
  import { bandColor, formantBands } from './formants'
  import { fmt, t, tr, dark, type Key } from './locale.svelte'
  import { clamp } from './grid'
  import { download } from './audio'
  import Fields from './Fields.svelte'
  import FormantSwitches from './FormantSwitches.svelte'
  let { kind, d, close }: { kind: Key; d: Doc; close: () => void } = $props()
  type P = { time: number; value: number }
  let form = $state({
    middleCeiling: 5500,
    steps: 4,
    stepSize: 0.05,
    coefficients: '3 3 3 3',
    stressWeight: 1,
    intensityStepDb: 5,
    pathMode: 'praat',
  })
  let gender = $state({
    formantShiftRatio: 1.2,
    pitchMedian: 0,
    pitchRangeFactor: 1,
    durationFactor: 1,
    seed: 5489,
  })
  let factor = $state({ durationFactor: 1 })
  let shift = $state(2),
    unit = $state('st'),
    spread = $state(1.2),
    busy = $state(false)
  let result = $state.raw<Float32Array>(),
    path = $state.raw<FormantPath>(),
    choice = $state.raw<number[]>([])
  let original = $derived(ws.tracks?.pitch?.frames ?? [])
  let a = $state(untrack(() => (d.a === d.b ? 0 : d.a))),
    b = $state(untrack(() => (d.a === d.b ? d.duration : d.b)))
  let points = $state<P[]>([]),
    duration = $state<P[]>(
      untrack(() => [
        { time: 0, value: 1 },
        { time: d.duration, value: 1 },
      ]),
    )
  let ceiling = $derived(ws.params.pitch.pitchCeiling)
  let selected = $derived.by<FormantTier | undefined>(() => {
    const v = path
    if (!v) return
    return {
      ...v.selected,
      frames: v.selected.frames.map((f, i) => v.candidates[choice[i]]?.frames[i] ?? f),
    }
  })
  let inFlight = 0
  function stylize() {
    let last = -1
    points = original.flatMap((f) => {
      if (f.frequency && f.time - last >= 0.075) {
        last = f.time
        return [{ time: f.time, value: f.frequency }]
      }
      return []
    })
  }
  function transform(type: string) {
    const subset = points.filter((p) => p.time >= a && p.time <= b),
      avg = mean(subset.map((p) => p.value))
    if (!avg) return
    for (const point of subset) {
      const y = point.value
      point.value = clamp(
        type === 'flat'
          ? avg
          : type === 'scale'
            ? avg + (y - avg) * spread
            : unit === 'Hz'
              ? y + shift
              : y * 2 ** (shift / 12),
        1,
        ceiling,
      )
    }
  }
  let moving: P | undefined,
    start = -1
  function edit(e: PointerEvent, which: number, down: boolean) {
    const target = e.currentTarget as SVGSVGElement,
      r = target.getBoundingClientRect()
    const time = clamp((e.clientX - r.left) / r.width, 0, 1) * d.duration
    const value = clamp(1 - (e.clientY - r.top) / r.height, 0.01, 1) * (which ? 2 : ceiling)
    const set = which ? duration : points
    if (down) {
      target.setPointerCapture(e.pointerId)
      if (e.shiftKey) {
        start = time
        return
      }
      const i = set.findIndex((v) => (Math.abs(time - v.time) / d.duration) * r.width < 9)
      if (e.button === 2 || e.altKey) {
        if (i >= 0) set.splice(i, 1)
        return
      }
      if (i === -1) set.push({ time, value })
      moving = i === -1 ? set.at(-1) : set[i]
    }
    if (start >= 0) {
      a = Math.min(start, time)
      b = Math.max(start, time)
    } else if (moving) {
      moving.time = time
      moving.value = value
      set.sort((v, u) => v.time - u.time)
    }
  }
  function pathDots(tier: FormantTier, band: number) {
    return tier.frames
      .map((f) =>
        f.formants
          .slice(band, band + 1)
          .filter((v) => v.frequency < 6500)
          .map(
            (v) => 'M' + (f.time / d.duration) * 800 + ' ' + (150 - (150 * v.frequency) / 6500) + 'h1.8',
          )
          .join(''),
      )
      .join('')
  }
  function override(i: number) {
    if (!path) return
    choice = choice.map((v, j) => {
      const time = path!.selected.frames[j].time
      return time >= a && time <= b ? i : v
    })
  }
  async function run(play = false) {
    const id = ++inFlight
    busy = true
    ws.error = ''
    try {
      const p = await pool(),
        samples = ws.audio(d)
      if (kind === 'path') {
        const { coefficients, pathMode, ...other } = $state.snapshot(form)
        path = await p.analyzeFormantPath(samples, d.rate, {
          ...other,
          coefficients: coefficients.split(/[ ,]+/).map(Number),
          pathMode: pathMode === 'praat' ? 'praat' : 'minimum',
        })
        choice = Array.from(path.path)
      } else {
        const audio =
          kind === 'gender'
            ? await p.changeGender(samples, d.rate, $state.snapshot(gender))
            : await p.manipulatePsola(samples, d.rate, {
                pitchPoints: points.map((p) => ({ time: p.time, frequency: p.value })),
                durationPoints: duration.map((p) => ({ time: p.time, relativeDuration: p.value })),
                durationFactor: factor.durationFactor,
              })
        if (id !== inFlight) return
        if (!audio.length) throw Error(t('未生成有效音频', 'No resynthesis'))
        result = Float32Array.from(audio)
        if (play) await ws.play(0, undefined, result)
      }
      register(kind)
    } catch (e) {
      if (id === inFlight) ws.fail(e)
    } finally {
      if (id === inFlight) busy = false
    }
  }
  function publish() {
    if (!result) return
    ws.add(stem(d.name) + '_' + kind + '.wav', result, d.rate)
    close()
  }
  $effect(() => {
    JSON.stringify([gender, points, duration, factor])
    result = undefined
  })
  onMount(() => {
    if (kind === 'psola') {
      if (d.manipulation) {
        const saved = $state.snapshot(d.manipulation)
        points = saved.pitch
        duration = saved.duration
        factor.durationFactor = saved.factor
      } else stylize()
    }
    if (kind === 'path') run()
    return () => {
      if (kind === 'psola')
        d.manipulation = {
          pitch: $state.snapshot(points),
          duration: $state.snapshot(duration),
          factor: factor.durationFactor,
        }
      inFlight++
      ws.stop()
    }
  })
</script>

{#if kind !== 'gender'}
  <div class="choices">
    <label>
      {t('起点', 'Start')} (s)<input type="number" min="0" max={b} step=".001" bind:value={a} />
    </label>
    <label>
      {t('终点', 'End')} (s)<input type="number" min={a} max={d.duration} step=".001" bind:value={b} />
    </label>
    <button
      onclick={() => {
        a = 0
        b = d.duration
      }}
    >
      {tr('all')}
    </button>
  </div>
{/if}
{#if kind === 'path'}
  <details>
    <summary>{tr('parameters')}</summary><Fields
      values={form}
      options={{ pathMode: ['praat', 'minimum'] }}
    />
  </details>
  <div class="choices">
    <button class="primary" onclick={() => run()} disabled={busy}>{t('重新寻优', 'Find path')}</button>
    {#if selected}<button
        onclick={() => {
          ws.override = selected
          d.path = selected
          ws.showFormants()
          close()
        }}
      >
        {t('应用至编辑器', 'Apply to editor')}
      </button>
      <button onclick={() => download('FormantTier.json', JSON.stringify(selected))}>
        {tr('export')} FormantTier
      </button>{/if}
  </div>
  {#if path && selected}
    <FormantSwitches />
    <svg
      class="anchors"
      role="img"
      aria-label={tr('path')}
      viewBox="0 0 800 170"
      onpointerdown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        start = clamp(e.offsetX / e.currentTarget.clientWidth, 0, 1) * d.duration
      }}
      onpointermove={(e) => {
        if (start >= 0) {
          const at = clamp(e.offsetX / e.currentTarget.clientWidth, 0, 1) * d.duration
          a = Math.min(at, start)
          b = Math.max(at, start)
        }
      }}
      onlostpointercapture={() => (start = -1)}
    >
      {#each formantBands as _, b}{#if ws.bands[b]}<path
            d={pathDots(selected, b)}
            stroke={bandColor(b, dark())}
            stroke-width="3"
          />{/if}{/each}
      {#each choice as k, j}
        <rect
          x={(j * 800) / choice.length}
          y="154"
          height="16"
          width={800 / choice.length + 1}
          fill={'hsl(' + (220 - (180 * k) / path.ceilings.length) + ' 80% 45%)'}
        >
          <title>{fmt(path.ceilings[k], 0)} Hz</title>
        </rect>
      {/each}
      <rect
        x={(800 * a) / d.duration}
        width={(800 * (b - a)) / d.duration}
        height="152"
        fill="var(--selected)"
      />
    </svg>
    <h3>{t('选择候选上限以覆写选区', 'Choose a ceiling to override the selected interval')}</h3>
    <div class="candidates">
      {#each path.candidates as candidate, i}
        <button onclick={() => override(i)}>
          <svg viewBox="0 0 800 150" aria-hidden="true">
            {#each formantBands as _, b}{#if ws.bands[b]}<path
                  d={pathDots(candidate, b)}
                  stroke={bandColor(b, dark())}
                  stroke-width="6"
                />{/if}{/each}
          </svg>
          {fmt(path.ceilings[i], 0)} Hz · {t('应力', 'Stress')}
          {fmt(mean(path.stress[i].filter(valid)), 3)}
        </button>
      {/each}
    </div>
  {/if}
{:else}
  {#if kind === 'gender'}
    <Fields values={gender} />
  {:else}
    <p>
      {t(
        '点击添加，拖动调整，Shift拖动框选，Alt点击移除。',
        'Click to add, drag to adjust, Shift-drag to select, Alt-click to remove.',
      )}
    </p>
    {#each [points, duration] as set, i}
      <h3>{i ? 'DurationTier · 0 – 2×' : 'PitchTier · 0 – ' + ceiling + ' Hz'}</h3>
      <svg
        class="anchors"
        role="img"
        aria-label={i ? 'DurationTier' : 'PitchTier'}
        viewBox="0 0 800 150"
        onpointerdown={(e) => edit(e, i, true)}
        onpointermove={(e) => {
          if (e.buttons) edit(e, i, false)
        }}
        onlostpointercapture={() => {
          moving = undefined
          start = -1
        }}
        oncontextmenu={(e) => e.preventDefault()}
      >
        <rect
          x={(800 * a) / d.duration}
          width={(800 * (b - a)) / d.duration}
          height="150"
          fill="var(--selected)"
        />
        {#if !i}{#each original as f}{#if f.frequency}<circle
                cx={(800 * f.time) / d.duration}
                cy={150 - (f.frequency / ceiling) * 150}
                r="2.5"
                fill="#8d8d8d"
              />{/if}{/each}{/if}
        <polyline
          fill="none"
          stroke="var(--wave)"
          stroke-width="2"
          points={set
            .map((p) =>
              [(800 * p.time) / d.duration, 150 - (p.value / (i ? 2 : ceiling)) * 150].join(','),
            )
            .join(' ')}
        />
        {#each set as pt}<circle
            cx={(800 * pt.time) / d.duration}
            cy={150 - (pt.value / (i ? 2 : ceiling)) * 150}
            r="5"
            fill="var(--accent)"
          >
            <title>{fmt(pt.time, 4)} s · {fmt(pt.value)}</title>
          </circle>{/each}
      </svg>
      <details>
        <summary>{t('编辑锚点', 'Edit points')} ({set.length})</summary>
        {#each set as pt, j}<div class="choices">
            <input
              aria-label="s"
              type="number"
              min="0"
              max={d.duration}
              step=".001"
              bind:value={pt.time}
            /><input
              aria-label={i ? '×' : 'Hz'}
              type="number"
              min=".01"
              step=".01"
              bind:value={pt.value}
            /><button onclick={() => set.splice(j, 1)}>{tr('remove')}</button>
          </div>{/each}
        <button
          onclick={() => {
            set.push({ time: a, value: i ? 1 : 180 })
            set.sort((x, y) => x.time - y.time)
          }}
        >
          {tr('insert')}
        </button>
      </details>
      {#if i === 0}<div class="choices">
          <input aria-label={t('平移', 'Shift')} type="number" step=".1" bind:value={shift} /><select
            aria-label={t('单位', 'Unit')}
            bind:value={unit}
          >
            <option>st</option><option>Hz</option>
          </select><button onclick={() => transform('shift')}>{t('平移', 'Shift')}</button>
          <input aria-label={t('起伏度', 'Range')} type="number" step=".1" bind:value={spread} /><button
            onclick={() => transform('scale')}
          >
            {t('缩放', 'Scale')}
          </button>
          <button onclick={() => transform('flat')}>{t('拉平', 'Flatten')}</button><button
            onclick={stylize}
          >
            {t('抽稀', 'Stylize')}
          </button>
        </div>{/if}
    {/each}
    <Fields values={factor} />
  {/if}
  <div class="choices">
    <button onclick={() => ws.play(0, d.duration)}>{t('播放原声', 'Play original')}</button>
    <button class="primary" disabled={busy} onclick={() => run(true)}>
      {t('播放重合成', 'Play resynthesis')}
    </button>
    <button onclick={() => ws.stop()}>{t('停止', 'Stop')}</button>
    <button disabled={!result || busy} onclick={publish}>
      {t('发布至对象列表', 'Publish resynthesis')}
    </button>
  </div>
{/if}
{#if busy}<progress></progress>{/if}
