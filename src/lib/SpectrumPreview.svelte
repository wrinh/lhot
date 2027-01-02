<script lang="ts">
  import Chart from './Chart.svelte'
  import { ws } from './workspace.svelte'
  import { spectrum, type Row } from './engine'
  import { fmt, t, tr } from './locale.svelte'
  let { at, playing }: { at: number; playing: boolean } = $props()
  let rows = $state.raw<Row[]>([])
  const peak = $derived(
    rows.reduce<Row | undefined>(
      (best, row) => (Number(row.FFT) > Number(best?.FFT ?? -240) ? row : best),
      undefined,
    ),
  )
  // Serialize the worker calls and skip requests superseded while waiting.
  let tail = Promise.resolve()
  $effect(() => {
    const audio = ws.samples,
      rate = ws.doc?.rate,
      center = at,
      live = playing
    if (!rate) return
    let stale = false
    const timer = setTimeout(
      () => {
        tail = tail.then(async () => {
          if (stale) return
          try {
            const result = await spectrum(audio, rate, center)
            // On slower devices publish completed live frames while the next one waits.
            if (!stale || (live && playing && ws.samples === audio && ws.doc?.rate === rate))
              rows = result.filter((r) => Number(r.Hz) <= 5000)
          } catch {
            if (!stale) rows = []
          }
        })
      },
      live ? 0 : 70,
    )
    return () => {
      stale = true
      clearTimeout(timer)
    }
  })
</script>

<div class="mini">
  <Chart {rows} keys={['FFT', 'LPC']} x="Hz" label={tr('slice')} normalize />
</div>
<div class="row legend">
  <span></span>FFT<span></span>LPC
  <small title={t('FFT峰值频率', 'FFT peak frequency')}>
    {t('峰值', 'Peak')}
    {fmt(peak?.Hz as number, 0)} Hz
  </small>
</div>

<style>
  .mini {
    flex: 1;
    min-height: 64px;
    height: 0;
  }
  .legend {
    flex: none;
    flex-wrap: wrap;
    font-size: 0.6875rem;
  }
  .legend small {
    margin-inline-start: auto;
    font-size: inherit;
    white-space: nowrap;
  }
</style>
