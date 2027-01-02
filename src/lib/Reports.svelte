<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { ws, register, type Doc } from './workspace.svelte'
  import { pool, spectrum, valid, type Row } from './engine'
  import { compute } from './pcm'
  import { serialize } from './grid'
  import { t, tr, fmt, type Key } from './locale.svelte'
  import { download } from './audio'
  import Table from './Table.svelte'
  import Chart from './Chart.svelte'
  import Fields from './Fields.svelte'
  let { kind, d }: { kind: Key; d: Doc } = $props()
  let rows = $state.raw<Row[]>([]),
    longRows = $state.raw<Row[]>([]),
    keys = $state<string[]>([]),
    x = $state('s'),
    summary = $state('')
  let busy = $state(false),
    progress = $state(0),
    long = $state(false),
    full = $state(untrack(() => d.a === d.b)),
    filtered = $state(ws.params.filtered)
  let second = $state(
    untrack(
      () => ws.picked.find((v) => v !== d.id) ?? ws.meta.docs.find((v) => v.id !== d.id)?.id ?? '',
    ),
  )
  let svg = $state<SVGSVGElement>(),
    canvas = $state<HTMLCanvasElement>()
  let params = $state(
    untrack(() => ({
      ltas: { bandwidth: 100, fmin: 0, fmax: d.rate / 2 },
      tone: { lowHz: 0, highHz: 0, count: 11 },
      mfcc: { numberOfCoefficients: 12 },
      dtw: { radius: 0, mode: 'MFCC' },
      cep: $state.snapshot(ws.params.cpps),
      batch: {
        tierName: d.tiers.find((v) => !v.point)?.name ?? '',
        skipEmpty: true,
        energyIntensity: true,
        useFormantTracking: false,
        trajectoryPoints: '0.2, 0.5, 0.8',
      },
    })),
  )
  let show = $state(false)
  let runId = 0
  const chosen = () =>
    ws.meta.docs.filter((v) => (ws.picked.length > 1 ? ws.picked.includes(v.id) : true))
  function heatmap(m: number[][], path = false) {
    if (!canvas || !m[0]) return
    const ctx = canvas.getContext('2d')!,
      w = m.length,
      h = m[0].length
    canvas.width = 900
    canvas.height = 280
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 900, 280)
    if (path) {
      ctx.strokeStyle = '#f0efeb'
      ctx.lineWidth = 3
      ctx.beginPath()
      for (const [i, j] of m)
        ctx.lineTo(
          (i / Math.max(1, m.at(-1)![0])) * 896 + 2,
          278 - (j / Math.max(1, m.at(-1)![1])) * 276,
        )
      ctx.stroke()
    } else {
      const max = m.reduce((v, row) => Math.max(v, ...row.slice(1).map(Math.abs)), 1)
      m.forEach((row, i) =>
        row.forEach((v, j) => {
          const intensity = Math.min(1, Math.abs(v) / max)
          ctx.fillStyle = 'hsl(' + (v < 0 ? 205 : 30) + ' 95% ' + (12 + 70 * intensity) + '%)'
          ctx.fillRect((i * 900) / w, ((h - 1 - j) * 280) / h, 900 / w + 1, 280 / h + 1)
        }),
      )
    }
  }
  function curves(data: Row[], fields: string[], axis: string) {
    rows = data
    keys = fields
    x = axis
  }
  function addSeries(at: number, values: Row, label: string) {
    rows.push({ s: at, Layer: label, ...values })
  }
  async function run() {
    const id = ++runId
    busy = true
    progress = 0
    ws.error = ''
    summary = ''
    keys = []
    rows = []
    longRows = []
    try {
      const p = await pool(),
        rate = d.rate,
        all = ws.audio(d)
      const a = full ? 0 : d.a,
        b = full ? d.duration : d.b
      const pcm = full ? all : all.subarray(Math.round(a * rate), Math.round(b * rate))

      if (kind === 'history') rows = ws.meta.history
      if (kind === 'data') {
        const data = ws.tracks
        if (!data) return
        const formants = ws.override ?? data.formants
        data.pitch?.frames.forEach((f) =>
          addSeries(f.time, { F0: f.frequency, strength: f.strength }, 'Pitch'),
        )
        formants?.frames.forEach((f) =>
          addSeries(
            f.time,
            Object.fromEntries(
              f.formants.flatMap((v, i) => [
                ['F' + (i + 1), v.frequency],
                ['B' + (i + 1), v.bandwidth],
              ]),
            ),
            'Formant',
          ),
        )
        for (const [k, tier] of [
          ['Intensity', data.intensity],
          ['HNR', data.harmonicity],
        ] as const)
          tier?.values.forEach((v, i) => addSeries(tier.t1 + tier.dt * i, { [k]: v }, k))
        data.voiceReport?.pulses.forEach((s) => addSeries(s, { pulse: 1 }, 'Pulses'))
        const track = (
          {
            pitch: 'Pitch',
            formants: 'Formant',
            intensity: 'Intensity',
            harmonicity: 'HNR',
            pulses: 'Pulses',
          } as Record<string, string>
        )[ws.trackFilter]
        rows = rows
          .filter((v) => (!track || track === v.Layer) && Number(v.s) >= a && Number(v.s) <= b)
          .sort((a, b) => Number(a.s) - Number(b.s))
      }
      if (kind === 'voice') {
        const [report, cpps] = await Promise.all([
          p.analyzeVoiceReport(pcm, rate, { useFilteredAc: filtered }),
          p.analyzeCpps(pcm, rate, $state.snapshot(ws.params.cpps)),
        ])
        const measures: Row[] = []
        function metric(name: string, value: number | null, unit = '', mult = 1) {
          measures.push({
            [t('指标', 'Measure')]: name,
            [t('数值', 'Value')]: value == null ? null : value * mult,
            [t('单位', 'Unit')]: unit,
          })
        }
        metric(tr('pulses'), report.pulses.length)
        metric(tr('pitch'), report.meanPitchHz, 'Hz')
        metric(t('清音帧占比', 'Locally unvoiced'), report.fractionLocallyUnvoiced, '%', 100)
        metric(t('断音次数', 'Voice breaks'), report.numberOfVoiceBreaks)
        metric(t('断音程度', 'Degree of voice breaks'), report.degreeOfVoiceBreaks, '%', 100)
        metric('HNR', report.meanHnrDb, 'dB')
        metric('CPPS', cpps.cppsDb, 'dB')
        for (const [prefix, obj] of [
          ['Jitter', report.jitter],
          ['Shimmer', report.shimmer],
        ] as const) {
          for (const [name, value] of Object.entries(obj)) {
            const abs = name === 'localAbs',
              db = name === 'localDb'
            metric(prefix + ' · ' + name, value, abs ? 'μs' : db ? 'dB' : '%', abs ? 1e6 : db ? 1 : 100)
          }
        }
        rows = measures
        summary =
          'F0 ' +
          fmt(report.meanPitchHz) +
          ' Hz · HNR ' +
          fmt(report.meanHnrDb) +
          ' dB · CPPS ' +
          fmt(cpps.cppsDb) +
          ' dB'
      }
      if (kind === 'slice')
        curves(
          await spectrum(all, rate, (d.a + d.b) / 2, full || d.a === d.b ? undefined : [a, b]),
          ['FFT', 'LPC'],
          'Hz',
        )
      if (kind === 'ltas') {
        const v = await p.analyzeSpectral(pcm, rate, $state.snapshot(params.ltas))
        summary = t('谱重心', 'Center of gravity') + ' ' + fmt(v.centerOfGravityHz) + ' Hz'
        curves(
          v.ltas.values.map((dB, i) => ({ Hz: v.ltas.f1 + i * v.ltas.df, dB })),
          ['dB'],
          'Hz',
        )
      }
      if (kind === 'cep') {
        const o = $state.snapshot(params.cep)
        const [cep, analysis] = await Promise.all([
          p.analyzeCepstrum(pcm, rate),
          p.analyzeCpps(pcm, rate, o),
        ])
        summary = 'CPPS ' + fmt(analysis.cppsDb) + ' dB'
        const data = Array.from(cep.values.subarray(1, Math.ceil(0.05 / cep.dq)), (v, i) => ({
          ms: (i + 1) * cep.dq * 1000,
          dB: 20 * Math.log10(Math.abs(v) + 1e-20),
        }))
        const coord = (v: number) => (o.lineType === 'straight' ? v : Math.log(v))
        const points = data.filter(
          (r) => r.ms >= 1000 * o.tiltLineQuefrencyMin! && r.ms <= 1000 * o.tiltLineQuefrencyMax!,
        )
        const method = o.fitMethod ?? 'robust_slow'
        const { slope, intercept } = await compute(
          Float32Array.from(points.flatMap((r) => [coord(r.ms), r.dB])),
          method,
        )
        curves(
          data.map((r) => ({
            ...r,
            [method]: slope != null && intercept != null ? intercept + coord(r.ms) * slope : null,
          })),
          ['dB', method],
          'ms',
        )
      }
      if (kind === 'tone') {
        const { lowHz, highHz, count } = params.tone
        const docs = ws.picked.length > 1 ? chosen() : [d]
        const results = await Promise.all(
          docs.map((doc) =>
            p.analyzeTone(ws.audio(doc), doc.rate, {
              count,
              lowHz: lowHz || undefined,
              highHz: highHz || undefined,
              start: doc === d ? a : 0,
              end: doc === d ? b : doc.duration,
            }),
          ),
        )
        curves(
          results[0].points.map((pt, i) => ({
            ...pt,
            index: i + 1,
            ...Object.fromEntries(
              results.flatMap((r, j) =>
                Object.entries(r.points[i] ?? {}).map(([k, v]) => [
                  'T' + (j + 1) + (k === 'level' ? '' : '_' + k),
                  v,
                ]),
              ),
            ),
          })),
          results.map((_, i) => 'T' + (i + 1)),
          'index',
        )
        summary =
          t('五度值', 'Chao levels') +
          ' · ' +
          fmt(results[0].low) +
          ' – ' +
          fmt(results[0].high) +
          ' Hz · ' +
          new Intl.ListFormat(t('zh-CN', 'en')).format(
            docs.map((doc, i) => 'T' + (i + 1) + ' ' + doc.name),
          )
      }
      if (kind === 'batch') {
        const files = chosen(),
          { trajectoryPoints, ...options } = $state.snapshot(params.batch)
        const points = trajectoryPoints
          .split(/[,， ]+/)
          .filter(Boolean)
          .map(Number)
        if (points.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) throw Error('0 ≤ t ≤ 1')
        const wide: Row[] = [],
          tall: Row[] = []
        for (let i = 0; i < files.length; i += p.poolSize) {
          if (runId !== id) return
          const group = files.slice(i, i + p.poolSize)
          const results = await p.analyzeTextGridBatch(
            group.map((doc) => ({
              id: doc.name,
              samples: ws.audio(doc),
              sampleRate: doc.rate,
              textGrid: serialize(doc.tiers, doc.duration),
            })),
            { ...options, tierName: options.tierName || undefined, trajectoryPoints: points },
          )
          if (runId !== id) return
          for (const result of results) {
            if (!result.segments) {
              wide.push({ Sound: result.id, error: result.error })
              continue
            }
            for (const { trajectory, ...seg } of result.segments) {
              const row: Row = { Sound: result.id, ...seg }
              trajectory.forEach((pt) => {
                tall.push({ Sound: result.id, ...seg, ...pt })
                for (const [k, v] of Object.entries(pt)) row[k + '_' + pt.proportion] = v
              })
              wide.push(row)
            }
          }
          progress = Math.min(1, (i + group.length) / files.length)
          rows = wide.slice()
          longRows = tall.slice()
          await ((globalThis as any).scheduler?.yield?.() ?? new Promise((r) => setTimeout(r, 0)))
        }
      }
      if (kind === 'mfcc') {
        const result = await p.analyzeMfcc(pcm, rate, $state.snapshot(params.mfcc))
        const matrix = result.frames.map((f) => [f.c0, ...f.coeffs])
        rows = matrix.map((v, i) => ({
          s: a + result.frames[i].time,
          ...Object.fromEntries(v.map((x, j) => ['c' + j, x])),
        }))
        heatmap(matrix)
      }
      if (kind === 'dtw') {
        const other = ws.meta.docs.find((doc) => doc.id === second)
        if (!other) {
          summary = t('请再导入或录制一段音频。', 'Import or record a second sound.')
          return
        }
        const usePitch = params.dtw.mode === 'F0'
        async function features(samples: Float32Array, rate: number) {
          if (!usePitch)
            return (await p.analyzeMfcc(samples, rate, { numberOfCoefficients: 12 })).frames.flatMap(
              (f) => [f.c0, ...f.coeffs],
            )
          const values = (await p.analyzePitch(samples, rate)).frames
            .map((f) => f.frequency)
            .filter(valid)
          const min = values.reduce((a, b) => Math.min(a, b), Infinity),
            max = values.reduce((a, b) => Math.max(a, b), -Infinity)
          return values.map((v) => (v - min) / (max - min || 1))
        }
        const otherData = ws.audio(other)
        const secondPcm =
          !full && other.b > other.a
            ? otherData.subarray(Math.floor(other.a * other.rate), Math.ceil(other.b * other.rate))
            : otherData
        const [x, y] = await Promise.all([features(pcm, rate), features(secondPcm, other.rate)])
        const result = await p.dtw(x, y, {
          dimensions: usePitch ? 1 : 13,
          radius: params.dtw.radius || undefined,
        })
        rows = result.path.map(([A, B]) => ({ A, B }))
        heatmap(result.path, true)
        summary =
          t('总代价', 'Cost') +
          ' ' +
          fmt(result.cost) +
          ' · ' +
          t('归一化距离', 'Normalized distance') +
          ' ' +
          fmt(result.distance, 5)
      }
      if (
        rows.length &&
        id === runId &&
        kind !== 'data' &&
        kind !== 'history' &&
        kind !== 'batch' &&
        kind !== 'dtw'
      )
        register(kind)
    } catch (e) {
      if (id === runId) ws.fail(e)
    } finally {
      if (id === runId) busy = false
    }
  }
  onMount(() => {
    if (kind !== 'batch') run()
    return () => {
      runId++
    }
  })
</script>

<div class="choices">
  {#if !['batch', 'history'].includes(kind)}
    <label>
      <input type="checkbox" bind:checked={full} disabled={d.a === d.b} />{kind === 'slice'
        ? t('游标单帧', 'Single frame')
        : t('整个音频', 'Whole sound')}
    </label>
    <small>
      {full && kind !== 'slice' ? fmt(d.duration, 4) + ' s' : fmt(d.a, 4) + ' – ' + fmt(d.b, 4) + ' s'}
    </small>
  {/if}
  {#if kind === 'voice'}<label><input type="checkbox" bind:checked={filtered} />Filtered AC</label>{/if}
  {#if kind === 'dtw'}<select aria-label="B" bind:value={second}>
      {#each ws.meta.docs.filter((v) => v !== d) as doc}<option value={doc.id}>{doc.name}</option>{/each}
    </select>{/if}
  {#if kind !== 'history'}<span class="spacer"></span><button
      class="primary"
      disabled={busy}
      onclick={run}
    >
      {busy ? t('分析中', 'Analyzing') : t('运行分析', 'Run analysis')}
    </button>{/if}
</div>
{#if kind in params}
  <details open={kind === 'batch' || kind === 'dtw'}>
    <summary>{tr('parameters')}</summary>
    <Fields
      values={params[kind as keyof typeof params]}
      options={{
        mode: ['MFCC', 'F0'],
        fitMethod: ['robust', 'robust_slow', 'least_squares'],
        lineType: ['straight', 'exponential_decay'],
      }}
    />
  </details>
{/if}
{#if kind === 'batch'}
  <div class="choices">
    <span>{chosen().length} Sound</span><label>
      <input type="checkbox" bind:checked={long} />{t('长表', 'Long format')}
    </label>
    {#if busy}<button
        onclick={() => {
          runId++
          busy = false
        }}
      >
        {t('取消', 'Cancel')}
      </button>{/if}
  </div>
  <progress value={progress} max="1"></progress>
{:else if busy}<progress></progress>{/if}
{#if summary}<h3>{summary}</h3>{/if}
{#if keys.length}
  <div class="report-chart">
    <Chart bind:svg {rows} {x} {keys} label={tr(kind)} normalize={kind === 'slice'} />
  </div>
  <div class="choices">
    {keys.join(' · ')}{kind === 'slice' ? ' (dB rel.)' : ''}<button
      class="link"
      onclick={() =>
        svg && download(kind + '.svg', new XMLSerializer().serializeToString(svg), 'image/svg+xml')}
    >
      SVG
    </button>
  </div>
{/if}
{#if ['mfcc', 'dtw'].includes(kind)}<canvas class="matrix" bind:this={canvas} aria-label={tr(kind)}
  ></canvas>{/if}
{#if rows.length}
  {#if keys.length || ['mfcc', 'dtw'].includes(kind)}<button class="link" onclick={() => (show = !show)}>
      {t('数据表', 'Data table')} ({rows.length})
    </button>{/if}
  {#if show || (!keys.length && !['mfcc', 'dtw'].includes(kind))}<Table
      rows={long ? longRows : rows}
      name={tr(kind)}
    />{/if}
{:else if !busy && kind !== 'batch'}<p>{t('当前范围内没有可用数据。', 'No data in this range.')}</p>{/if}
