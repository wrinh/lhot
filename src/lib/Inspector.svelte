<script lang="ts">
  import { untrack } from 'svelte'
  import Pane from './Pane.svelte'
  import VowelPreview from './VowelPreview.svelte'
  import SpectrumPreview from './SpectrumPreview.svelte'
  import { pitchScales, pitchReading } from './pitch'
  import { Tabs } from '@ark-ui/svelte/tabs'
  import { isPhonetic } from './grid'
  import { ws, act } from './workspace.svelte'
  import { tr, t, fmt, composing, dark, pitchLabel, pref, save, type Key } from './locale.svelte'
  import { bandColor } from './formants'
  import { measurements, type Row } from './engine'
  import Btn from './Btn.svelte'
  import Icon from './Icon.svelte'
  let d = $derived(ws.doc)
  let follow = $state(pref('follow-playback') !== 'false')
  let clock = $state<number | null>(null)
  const running = $derived(follow && ws.playing && ws.panel === 'inspector')
  $effect(() => {
    if (!running) {
      clock = null
      return
    }
    const sample = () => {
      clock = ws.position
    }
    untrack(sample)
    const timer = setInterval(sample, 60)
    return () => clearInterval(timer)
  })
  const at = $derived(running ? clock : null)
  const stats = $derived.by(() => {
    if (at === null) return ws.stats
    const data = ws.tracks
    return measurements(
      data && ws.override ? { ...data, formants: ws.override } : data,
      at,
      at,
      ws.params.energy,
    )
  })
  const scaleLabel = $derived(pitchLabel(ws.params.scale))
  const followLabel = $derived(t('读数跟随播放', 'Follow playback'))

  let field = $state<HTMLTextAreaElement>()
  let text = $state('')
  let more = $state(false)
  let pitchFloorErr = $state('')
  let pitchCeilingErr = $state('')
  $effect(() => {
    text = ws.mark?.text ?? ''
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
      <button
        class={['btn', 'follow', { active: follow }]}
        title={followLabel}
        aria-label={followLabel}
        aria-pressed={follow}
        onclick={() => {
          follow = !follow
          save('follow-playback', String(follow))
        }}
      >
        <Icon name="Radio" />
      </button>
      <Btn icon="PanelRightClose" label={tr('inspector')} onclick={() => act('inspector')} />
    </Tabs.List>
    <Tabs.Content value="inspector" class="scroll">
      {#if d}
        <Pane id="cursor" label={d.b > d.a ? t('选区', 'Selection') : t('游标', 'Cursor')}>
          {#snippet actions()}
            {#if at !== null}<small>{fmt(at, 3)} s</small>{/if}
            <Btn icon="ScanSearch" disabled={d.a === d.b} label={tr('sel')} onclick={() => act('sel')} />
          {/snippet}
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
        </Pane>
        <Pane id="metrics" label={t('声学测量', 'Measurements')}>
          {#snippet actions()}
            <small>
              {at !== null ? t('播放中', 'Playing') : d.b > d.a ? t('均值', 'Mean') : t('单点', 'Point')}
            </small>
            <Btn
              icon="Copy"
              label={t('复制读数（Hz）', 'Copy values (Hz)')}
              onclick={() => copy(stats)}
            />
          {/snippet}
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
                {#if id === 'F0'}
                  <strong title={fmt(stats.F0 as number) + ' Hz'}>
                    {pitchReading(stats.F0 as number, ws.params.scale)}
                  </strong>
                  <label class="pitch-unit" title={scaleLabel}>
                    {ws.params.scale}<Icon name="ChevronDown" size={13} />
                    <select
                      aria-label={t('音高单位', 'Pitch unit')}
                      value={ws.params.scale}
                      onchange={(e) => {
                        ws.params.scale = e.currentTarget.value
                        ws.saveParams()
                      }}
                    >
                      {#each pitchScales as unit}<option value={unit}>{pitchLabel(unit)}</option>{/each}
                    </select>
                  </label>
                {:else}
                  <strong>
                    {fmt(stats[id] as number, id === 'Intensity' || id === 'HNR' ? 2 : 1)}
                  </strong><small>{unit}</small>
                {/if}
              </div>
            {/if}
          {/each}

          <button class="link" onclick={() => (more = !more)}>
            {more ? t('收起', 'Show less') : t('显示F4与F5', 'Show F4 & F5')}<Icon name="ChevronDown" />
          </button>
        </Pane>
        <Pane id="spectrum" label={tr('slice')} min={100} initial="clamp(7rem,15dvh,11rem)">
          {#snippet actions()}
            <small>{fmt(at ?? (d.a + d.b) / 2, 3)} s</small>
            <Btn icon="Maximize2" label={tr('slice')} onclick={() => act('slice')} />
          {/snippet}
          {#if ws.panel === 'inspector'}
            {#key d.id}
              <SpectrumPreview at={at ?? (d.a + d.b) / 2} playing={at !== null} />
            {/key}
          {/if}
        </Pane>
        <Pane id="vowels" label={tr('vowels')} min={108} initial="clamp(8rem,17dvh,13rem)">
          {#snippet actions()}
            <Btn icon="Maximize2" label={tr('vowels')} onclick={() => act('vowels')} />
          {/snippet}
          <VowelPreview f1={stats.F1 as number} f2={stats.F2 as number} />
        </Pane>
        <Pane id="annotation" label={tr('annotate')} min={50}>
          {#snippet actions(open)}
            {#if open}<button class="link" popovertarget="ipa">
                IPA<Icon name="ChevronDown" />
              </button>{/if}
          {/snippet}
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
        </Pane>
        <Pane id="parameters" label={tr('parameters')} collapsed>
          {#snippet actions()}<Btn
              icon="Settings"
              label={tr('parameters')}
              onclick={() => act('parameters')}
            />{/snippet}
          <div class="quick">
            <label>
              {t('基频下限', 'Pitch floor')} (Hz)<input
                type="number"
                min="20"
                max={ws.params.pitch.pitchCeiling - 1}
                required
                aria-invalid={pitchFloorErr ? 'true' : 'false'}
                aria-describedby={pitchFloorErr ? 'quick-floor-err' : undefined}
                value={ws.params.pitch.pitchFloor}
                onblur={(e) =>
                  (pitchFloorErr = e.currentTarget.matches(':user-invalid')
                    ? e.currentTarget.validationMessage
                    : '')}
                oninput={(e) => {
                  if (pitchFloorErr)
                    pitchFloorErr = e.currentTarget.matches(':user-invalid')
                      ? e.currentTarget.validationMessage
                      : ''
                }}
                onchange={(e) => {
                  pitchFloorErr = e.currentTarget.matches(':user-invalid')
                    ? e.currentTarget.validationMessage
                    : ''
                  if (e.currentTarget.checkValidity()) {
                    ws.params.pitch.pitchFloor = e.currentTarget.valueAsNumber
                    ws.saveParams()
                  }
                }}
              />
            </label>
            {#if pitchFloorErr}<small id="quick-floor-err" class="field-error">
                {pitchFloorErr}
              </small>{/if}
            <label>
              {t('基频上限', 'Pitch ceiling')} (Hz)<input
                type="number"
                min={ws.params.pitch.pitchFloor + 1}
                required
                aria-invalid={pitchCeilingErr ? 'true' : 'false'}
                aria-describedby={pitchCeilingErr ? 'quick-ceiling-err' : undefined}
                value={ws.params.pitch.pitchCeiling}
                onblur={(e) =>
                  (pitchCeilingErr = e.currentTarget.matches(':user-invalid')
                    ? e.currentTarget.validationMessage
                    : '')}
                oninput={(e) => {
                  if (pitchCeilingErr)
                    pitchCeilingErr = e.currentTarget.matches(':user-invalid')
                      ? e.currentTarget.validationMessage
                      : ''
                }}
                onchange={(e) => {
                  pitchCeilingErr = e.currentTarget.matches(':user-invalid')
                    ? e.currentTarget.validationMessage
                    : ''
                  if (e.currentTarget.checkValidity()) {
                    ws.params.pitch.pitchCeiling = e.currentTarget.valueAsNumber
                    ws.saveParams()
                  }
                }}
              />
            </label>
            {#if pitchCeilingErr}<small id="quick-ceiling-err" class="field-error">
                {pitchCeilingErr}
              </small>{/if}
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
          </div>
        </Pane>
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
      </section>
      <Pane id="history" label={tr('history') + ' (' + ws.meta.history.length + ')'} flush>
        {#if ws.meta.history.length}<button class="link" onclick={() => (ws.modal = 'history')}>
            {tr('export')} CSV / TSV
          </button>{/if}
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
      </Pane>
    </Tabs.Content>
  </Tabs.Root>
</aside>
