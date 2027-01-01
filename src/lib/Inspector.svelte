<script lang="ts">
  import { Tabs } from '@ark-ui/svelte/tabs'
  import { isPhonetic } from './grid'
  import { ws, act } from './workspace.svelte'
  import { tr, t, fmt, composing, dark, type Key } from './locale.svelte'
  import { bandColor } from './formants'
  import { spectrum, type Row } from './engine'
  import Btn from './Btn.svelte'
  import Icon from './Icon.svelte'
  import Chart from './Chart.svelte'
  let d = $derived(ws.doc)
  let rows = $state.raw<Row[]>([])
  let field = $state<HTMLTextAreaElement>()
  let text = $state('')
  let more = $state(false)
  $effect(() => {
    text = ws.mark?.text ?? ''
  })
  $effect(() => {
    const doc = d,
      audio = ws.samples
    if (!doc) return
    let disposed = false
    const at = (doc.a + doc.b) / 2
    const timer = setTimeout(async () => {
      try {
        const result = await spectrum(audio, doc.rate, at)
        if (!disposed) rows = result.filter((r) => Number(r.Hz) <= 5000)
      } catch {
        if (!disposed) rows = []
      }
    }, 100)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  })
  const combiningMark = /\p{Mark}/u
  const phones = [
    [
      '辅音',
      'Consonants',
      'p b t d ʈ ɖ c ɟ k ɡ q ɢ ʔ m ɱ n ɳ ɲ ŋ ɴ ʙ r ʀ ⱱ ɾ ɽ ɸ β f v θ ð s z ʃ ʒ ʂ ʐ ç ʝ x ɣ χ ʁ ħ ʕ h ɦ ɬ ɮ ʋ ɹ ɻ j ɰ l ɭ ʎ ʟ ɕ ʑ w ʍ ɥ',
    ],
    ['元音', 'Vowels', 'i y ɨ ʉ ɯ u ɪ ʏ ʊ e ø ɘ ɵ ɤ o ə ɛ œ ɜ ɞ ʌ ɔ æ ɐ a ɶ ɑ ɒ ɚ ɝ'],
    ['声调', 'Tones', '˥ ˦ ˧ ˨ ˩ ↗ ↘ ꜛ ꜜ'],
    ['附加符号', 'Diacritics', 'ˈ ˌ ː ˑ ʰ ʲ ʷ ˠ ˤ ̃ ̥ ̬ ̩ ̯ ̚ ͡ ̪ ̰ ̤'],
  ]
  const values: [string, Key, string][] = [
    ['F0', 'pitch', 'Hz'],
    ['F1', 'formants', 'Hz'],
    ['F2', 'formants', 'Hz'],
    ['F3', 'formants', 'Hz'],
    ['F4', 'formants', 'Hz'],
    ['F5', 'formants', 'Hz'],
    ['Intensity', 'intensity', 'dB'],
    ['HNR', 'harmonicity', 'dB'],
  ]
  async function copy(row: Row) {
    try {
      await navigator.clipboard.writeText(Object.values(row).join('\t'))
      ws.notify(t('已复制', 'Copied'))
    } catch (e) {
      ws.fail(e)
    }
  }
</script>

<aside class="inspector" aria-label={tr('inspector')}>
  <Tabs.Root value={ws.panel} onValueChange={(e) => (ws.panel = e.value)} class="inspector-tabs">
    <Tabs.List class="row">
      <Tabs.Trigger value="inspector">{tr('inspector')}</Tabs.Trigger>
      <Tabs.Trigger value="history">{tr('query')}</Tabs.Trigger>
      <Btn icon="PanelRightClose" label={tr('inspector')} onclick={() => act('inspector')} />
    </Tabs.List>
    <Tabs.Content value="inspector" class="scroll">
      {#if d}
        <section>
          <h2>
            {d.b > d.a ? t('选区', 'Selection') : t('游标', 'Cursor')}<span class="spacer"></span><Btn
              icon="ScanSearch"
              label={tr('sel')}
              onclick={() => act('sel')}
            />
          </h2>
          {#each [t('起点', 'Start'), t('终点', 'End'), t('时长', 'Duration')] as label, i}
            <label class="metric">
              {label}<span class="spacer"></span>
              {#if i === 2}<strong>{fmt(d.b - d.a, 4)}</strong>
              {:else}<input
                  aria-label={label}
                  type="number"
                  min="0"
                  max={d.duration}
                  step=".0001"
                  value={fmt(i ? d.b : d.a, 4)}
                  onchange={(e) => {
                    const v = e.currentTarget.valueAsNumber
                    if (isFinite(v)) i ? ws.select(d!.a, v) : ws.select(v, d!.b)
                  }}
                />{/if}<small>s</small>
            </label>
          {/each}
        </section>
        <section>
          <h2>
            {t('声学测量', 'Measurements')}<span class="spacer"></span><small>
              {d.b > d.a ? t('均值', 'Mean') : t('单点', 'Point')}
            </small><Btn
              icon="Copy"
              label={t('复制读数', 'Copy values')}
              onclick={() => copy(ws.stats)}
            />
          </h2>
          {#each values as [id, key, unit]}
            {#if more || !['F4', 'F5'].includes(id)}
              <div class="metric">
                <b
                  class={'dot ' + key}
                  style:--tint={key === 'formants'
                    ? bandColor(Number(id.slice(1)) - 1, dark())
                    : undefined}
                ></b>{id === 'Intensity'
                  ? tr(key)
                  : id === 'HNR'
                    ? 'HNR'
                    : id === 'F0'
                      ? tr(key) + ' (F0)'
                      : id}<span class="spacer"></span>
                <strong>
                  {fmt(
                    ws.stats[id] as number,
                    id === 'Intensity' || id === 'HNR' || id === 'F0' ? 2 : 1,
                  )}
                </strong><small>{unit}</small>
              </div>
            {/if}
          {/each}
          <button class="link" onclick={() => act('vowels')}>
            {tr('vowels')}<Icon name="ChartScatter" />
          </button>
          <button class="link" onclick={() => (more = !more)}>
            {more ? t('收起', 'Show less') : t('显示F4与F5', 'Show F4 & F5')}<Icon name="ChevronDown" />
          </button>
        </section>
        <section>
          <h2>
            {tr('slice')}<span class="spacer"></span><Btn
              icon="Maximize2"
              label={tr('slice')}
              onclick={() => act('slice')}
            />
          </h2>
          <div class="mini">
            <Chart {rows} keys={['FFT', 'LPC']} x="Hz" label={tr('slice')} normalize />
          </div>
          <div class="row legend"><span></span>FFT<span></span>LPC</div>
        </section>
        <section class="annotation">
          <h2>
            {tr('annotate')}<span class="spacer"></span><button class="link" popovertarget="ipa">
              IPA<Icon name="ChevronDown" />
            </button>
          </h2>
          <textarea
            class={{ phonetic: isPhonetic(d.tiers[d.tier]?.name ?? '', text) }}
            bind:this={field}
            aria-label={tr('annotate')}
            disabled={!ws.mark}
            rows="2"
            bind:value={text}
            oninput={(e) => {
              if (!(e instanceof InputEvent && e.isComposing)) ws.changeText(e.currentTarget.value)
            }}
            oncompositionend={(e) => ws.changeText(e.currentTarget.value)}
            onkeydown={(e) => {
              if (!composing(e) && (e.ctrlKey || e.metaKey) && e.key === 'Enter') e.currentTarget.blur()
            }}
            placeholder={t('选择区间或点', 'Select an interval or point')}></textarea>
          <div popover="auto" id="ipa">
            {#each phones as [zh, en, chars]}<h3>{t(zh, en)}</h3>
              {#each chars.split(' ') as ch}<button
                  onclick={() => {
                    if (!ws.mark || !field) return
                    field.setRangeText(ch, field.selectionStart, field.selectionEnd, 'end')
                    text = field.value
                    ws.changeText(text)
                    field.focus()
                  }}
                >
                  {combiningMark.test(ch) ? '◌' + ch : ch}
                </button>{/each}
            {/each}
          </div>
        </section>
        <details class="quick">
          <summary>{tr('parameters')}</summary>
          <label>
            {t('基频下限', 'Pitch floor')} (Hz)<input
              type="number"
              min="20"
              max={ws.params.pitch.pitchCeiling - 1}
              value={ws.params.pitch.pitchFloor}
              onchange={(e) => {
                if (e.currentTarget.checkValidity()) {
                  ws.params.pitch.pitchFloor = e.currentTarget.valueAsNumber
                  ws.saveParams()
                }
              }}
            />
          </label>
          <label>
            {t('基频上限', 'Pitch ceiling')} (Hz)<input
              type="number"
              min={ws.params.pitch.pitchFloor + 1}
              value={ws.params.pitch.pitchCeiling}
              onchange={(e) => {
                if (e.currentTarget.checkValidity()) {
                  ws.params.pitch.pitchCeiling = e.currentTarget.valueAsNumber
                  ws.saveParams()
                }
              }}
            />
          </label>
          <label>
            {tr('spectrogram')}<select
              value={ws.params.mode}
              onchange={(e) => {
                ws.params.mode = e.currentTarget.value
                ws.saveParams()
              }}
            >
              {#each ['Linear', 'Mel', 'Bark', 'CPPS'] as v}<option>{v}</option>{/each}
            </select>
          </label>
        </details>
        <button class="action" onclick={() => act('voice')}>
          {tr('voice')}<Icon name="ChevronRight" />
        </button>
      {/if}
    </Tabs.Content>
    <Tabs.Content value="history" class="scroll">
      <section>
        <button class="action primary" disabled={!d} onclick={() => act('measure')}>
          {tr('measure')}<Icon name="Plus" />
        </button>
        <h2>{tr('history')} ({ws.meta.history.length})</h2>
        {#if ws.meta.history.length}<button class="link" onclick={() => (ws.modal = 'history')}>
            {tr('export')} CSV / TSV
          </button>{/if}
      </section>
      {#each ws.meta.history as row}
        <section>
          <h2>
            {row.Sound}<span class="spacer"></span><Btn
              icon="Copy"
              label={t('复制TSV', 'Copy TSV')}
              onclick={() => copy(row)}
            />
          </h2>
          {#each Object.entries(row).slice(1) as [key, value]}<div class="metric">
              {key}<span class="spacer"></span>{fmt(value as number, 4)}
            </div>{/each}
        </section>
      {/each}
    </Tabs.Content>
  </Tabs.Root>
</aside>
