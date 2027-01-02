<script lang="ts">
  import { pitchScales } from './pitch'
  import { onMount, untrack } from 'svelte'
  import { pitchLabel, t, tr, ui, theme, setDensity, fmt, type Key, composing } from './locale.svelte'
  import { ws, stem } from './workspace.svelte'
  import { blank, serialize, parseGrid, type Tier } from './grid'
  import { wav, download } from './audio'
  import { picture } from './canvas'
  import { defaults, pool } from './engine'
  import Btn from './Btn.svelte'
  import Fields from './Fields.svelte'
  let { kind }: { kind: Key } = $props()
  let dialog: HTMLDialogElement
  const doc = untrack(() => ws.doc)
  let draft = $state(untrack(() => $state.snapshot(ws.params)))
  let name = $state(doc?.name ?? '')
  let format = $state('wav'),
    selection = $state(false),
    print = $state(true),
    working = $state(false)
  let tiers = $state<Tier[]>(doc ? $state.snapshot(doc.tiers) : [])
  let tier = $state(doc?.tier ?? 0)
  let code = $state(doc ? serialize(tiers, doc.duration) : '')
  let segment = $state({
    thresholdDb: -25,
    minSilence: 0.1,
    minSounding: 0.1,
    silentLabel: 'silent',
    soundingLabel: 'sounding',
  })
  let algorithm = $state('silences'),
    separate = $state(false)
  const simple = [
    'newProject',
    'settings',
    'export',
    'rename',
    'remove',
    'tiers',
    'source',
    'auto',
    'parameters',
  ]
  const reports = ['data', 'slice', 'history', 'voice', 'ltas', 'cep', 'tone', 'batch', 'mfcc', 'dtw']
  const lightDismiss = $derived(
    ['settings', 'parameters', 'export', 'vowels', ...reports].includes(kind),
  )
  const close = () => dialog.close()
  onMount(() => {
    ws.error = ''
    dialog.showModal()
    if (!lightDismiss || 'closedBy' in HTMLDialogElement.prototype) return
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    let pressedOutside = false
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e)
    }
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) close()
    }
    dialog.addEventListener('pointerdown', onDown)
    dialog.addEventListener('pointerup', onUp)
    return () => {
      dialog.removeEventListener('pointerdown', onDown)
      dialog.removeEventListener('pointerup', onUp)
    }
  })
  async function submit(saveFirst = false) {
    if (working) return
    working = true
    try {
      if (kind === 'parameters') {
        if (!(
          draft.pitch.pitchFloor > 0 &&
          draft.pitch.pitchCeiling > draft.pitch.pitchFloor &&
          draft.spectrogram.windowLength > 0 &&
          draft.range > 0 &&
          draft.spectrogram.maximumFrequency > 0 &&
          draft.spectrogram.maxTimeColumns > 0 &&
          draft.formants.maxNumFormants > 0
        ))
          throw Error(t('请检查频率、窗长和动态范围', 'Check frequencies, window and range'))
        if (JSON.stringify({ ...ws.params, scale: draft.scale }) === JSON.stringify(draft))
          ws.params.scale = draft.scale
        else ws.params = $state.snapshot(draft)
        ws.saveParams()
      }
      if (kind === 'newProject') {
        if (saveFirst) await ws.archive()
        if (dialog.open) ws.newProject()
        close()
        return
      }
      if (kind === 'remove') {
        ws.removeSelected()
        close()
        return
      }
      if (!doc) {
        close()
        return
      }
      const d = doc
      if (kind === 'rename' && name.trim()) d.name = name.trim()
      if (kind === 'export') {
        const a = selection ? d.a : 0,
          b = selection ? d.b : d.duration
        if (format.startsWith('wav'))
          download(
            stem(name) + '.wav',
            wav(
              ws.samples.slice(Math.round(a * d.rate), Math.round(b * d.rate)),
              d.rate,
              format === 'wav32',
            ),
            'audio/wav',
          )
        else if (format === 'svg' || format === 'png') await picture(format, print, selection)
        else
          download(
            stem(name) + '.TextGrid',
            serialize(d.tiers, d.duration, format === 'short'),
            'text/plain;charset=utf-8',
          )
      }
      if (kind === 'tiers') {
        ws.edit(() => $state.snapshot(tiers))
        d.tier = tier
      }
      if (kind === 'source') {
        const next = parseGrid(code)
        if (Math.abs(next.duration - d.duration) > 0.01)
          throw Error(t('时长不一致', 'Duration mismatch'))
        ws.edit(() => next.tiers)
      }
      if (kind === 'auto') {
        const client = await pool(),
          options = $state.snapshot(segment)
        const results =
          algorithm === 'silences'
            ? [
                {
                  name: 'Silences',
                  intervals: (await client.detectSilences(ws.samples, d.rate, options)).intervals,
                },
              ]
            : (
                await client.detectSpeechActivity(ws.samples, d.rate, {
                  ...options,
                  mode: algorithm === 'adaptive' ? 'adaptive' : 'praat',
                })
              ).tiers
        const generated = results.map((r) => ({
          name: r.name,
          point: false,
          marks: r.intervals.map((m) => ({ at: m.xmin, text: m.text })),
        }))
        if (!dialog.open) return
        if (separate) ws.add(stem(d.name) + '_VAD.wav', ws.samples, d.rate, generated)
        else {
          const i = d.tiers.length
          ws.edit((ts) => [...ts, ...generated])
          d.tier = i
        }
      }
      close()
    } catch (e) {
      ws.fail(e)
    } finally {
      working = false
    }
  }
  function move(delta: number) {
    const [entry] = tiers.splice(tier, 1)
    tier += delta
    tiers.splice(tier, 0, entry)
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="dialog-heading"
  class={simple.includes(kind) ? '' : 'wide'}
  {...{ closedby: lightDismiss ? 'any' : 'closerequest' } as Record<string, string>}
  onclose={() => {
    ws.modal = null
    ws.error = ''
  }}
>
  <div class="dialog-head row">
    <h2 id="dialog-heading">{tr(kind)}</h2>
    <span class="spacer"></span><Btn icon="X" size={20} label={tr('close')} onclick={close} />
  </div>
  <div class="body scroll">
    {#if kind === 'newProject'}
      <p>
        {t(
          '新建空白工程会清空当前工作区的音频、标注和查询历史，保留偏好设置。此操作无法撤销。',
          'A new project clears audio, annotations and query history from this workspace. Preferences are kept. This cannot be undone.',
        )}
      </p>
    {:else if kind === 'remove'}
      <p>
        {ws.picks.some((id) => id.endsWith('/sound'))
          ? t(
              '删除所选对象？删除音频也会删除其所有标注和分析对象。',
              'Delete selected objects? Removing audio also removes its annotations and analyses.',
            )
          : t('删除所选对象？', 'Delete selected objects?')}
      </p>
      <ul>
        {#each ws.picks as id}
          {const [docId, k] = $derived(id.split('/'))}
          {const audio = $derived(ws.meta.docs.find((d) => d.id === docId)?.name ?? '')}
          <li>{k === 'sound' ? audio : stem(audio) + '.' + (k === 'grid' ? 'TextGrid' : k)}</li>
        {/each}
      </ul>
    {:else if kind === 'settings'}
      <h3 id="theme-heading">{t('主题', 'Appearance')}</h3>
      <div class="choices preferences" role="radiogroup" aria-labelledby="theme-heading">
        {#each [null, 'light', 'dark'] as v}
          <label>
            <input type="radio" name="theme" checked={ui.scheme === v} onchange={() => theme(v)} />{v ===
            'light'
              ? t('浅色', 'Light')
              : v === 'dark'
                ? t('深色', 'Dark')
                : t('跟随系统', 'System') +
                  ' (' +
                  (ui.systemDark ? t('深色', 'Dark') : t('浅色', 'Light')) +
                  ')'}
          </label>
        {/each}
      </div>
      <h3 id="density-heading">{t('界面密度', 'Display density')}</h3>
      <div class="choices preferences" role="radiogroup" aria-labelledby="density-heading">
        {#each ['standard', 'compact'] as density}
          <label>
            <input
              type="radio"
              name="density"
              value={density}
              checked={ui.density === density}
              onchange={() => setDensity(density === 'compact' ? 'compact' : 'standard')}
            />
            {density === 'compact' ? t('紧凑', 'Compact') : t('标准', 'Standard')}
          </label>
        {/each}
      </div>
      <label>
        {t('语言', 'Language')}<select bind:value={ui.zh}>
          <option value={true}>简体中文</option><option value={false}>English</option>
        </select>
      </label>
      <h3>{t('音频导入', 'Audio import')}</h3>
      <div class="grid fields">
        <label>
          {t('声道', 'Channel')}<select bind:value={ws.channel}>
            <option value="mono">{t('混合单声道', 'Mono mix')}</option><option value="split">
              {t('拆分左右声道', 'Separate channels')}
            </option>
          </select>
        </label>
        <label>
          {t('采样率', 'Sample rate')} (Hz)<select bind:value={ws.target}>
            <option value={0}>
              {t('保留原采样率', 'Original')}
            </option>{#each [8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000] as rate}<option
                value={rate}
              >
                {rate}
              </option>{/each}
          </select>
        </label>
      </div>
      <label>
        <input type="checkbox" bind:checked={ws.dc} />{t('去除直流偏置', 'Remove DC offset')}
      </label>
      <p>Lhot · @wrinh/ngan · GPL-3.0-or-later</p>
    {:else if kind === 'parameters'}
      <details open>
        <summary>{tr('spectrogram')}</summary>
        <div class="choices">
          <button onclick={() => (draft.spectrogram.windowLength = 0.005)}>
            {t('宽带', 'Wideband')} · 5 ms
          </button><button onclick={() => (draft.spectrogram.windowLength = 0.03)}>
            {t('窄带', 'Narrowband')} · 30 ms
          </button>
        </div>
        <Fields
          values={draft}
          exclude={[
            'pitch',
            'formants',
            'intensity',
            'harmonicity',
            'spectrogram',
            'cpps',
            'scale',
            'energy',
            'filtered',
            ...(draft.palette === 'Praat' ? [] : ['white']),
          ]}
          options={{ mode: ['Linear', 'Mel', 'Bark', 'CPPS'], palette: ['Praat', 'Viridis', 'Inferno'] }}
        />
        <Fields values={draft.spectrogram} />
      </details>
      {#each ['pitch', 'formants', 'intensity', 'harmonicity', 'cpps'] as k}
        <details>
          <summary>{k === 'cpps' ? 'CPPS' : tr(k as Key)}</summary>
          <Fields
            values={draft[k as 'pitch']}
            options={{
              method: k === 'pitch' ? ['filtered_ac', 'ac', 'cc'] : ['ac', 'cc'],
              fitMethod: ['robust_slow', 'robust', 'least_squares'],
              lineType: ['straight', 'exponential_decay'],
            }}
          />
          {#if k === 'pitch'}<label>
              {t('基频标尺', 'Pitch scale')}<select bind:value={draft.scale}>
                {#each pitchScales as s}<option value={s}>
                    {pitchLabel(s)}
                  </option>{/each}
              </select>
            </label>
          {:else if k === 'intensity'}<label>
              <input type="checkbox" bind:checked={draft.energy} />{t(
                '能量加权音强',
                'Energy-weighted intensity',
              )}
            </label>{/if}
        </details>
      {/each}
      <button class="link" onclick={() => (draft = structuredClone(defaults))}>
        {t('恢复默认值', 'Restore defaults')}
      </button>
    {:else if kind === 'live'}
      {#await import('./LiveView.svelte')}
        <progress aria-label={tr(kind)}></progress>
      {:then { default: LiveView }}
        <LiveView {close} />
      {/await}
    {:else if kind === 'record'}
      {#await import('./RecordView.svelte')}
        <progress aria-label={tr(kind)}></progress>
      {:then { default: RecordView }}
        <RecordView {close} />
      {/await}
    {:else if doc}
      {#if kind === 'rename'}
        <label>
          {t(
            '名称',
            'Name',
          )}<!-- svelte-ignore a11y_autofocus (Focus primary rename input inside modal dialog) --><input
            autofocus
            bind:value={name}
            onkeydown={(e) => {
              if (e.key === 'Enter' && !composing(e)) submit()
            }}
          />
        </label>
      {:else if kind === 'vowels'}
        {#await import('./VowelSpace.svelte')}
          <progress aria-label={tr(kind)}></progress>
        {:then { default: VowelSpace }}
          <VowelSpace {close} />
        {/await}
      {:else if kind === 'source'}<textarea
          class="source"
          rows="18"
          aria-label={tr('source')}
          bind:value={code}></textarea>
      {:else if kind === 'tiers'}
        <div class="choices">
          {#each [false, true] as point}<button
              onclick={() => {
                tier = tiers.length
                tiers.push(blank('Tier ' + (tier + 1), point))
              }}
            >
              + {point ? t('点层', 'Point tier') : t('区间层', 'Interval tier')}
            </button>{/each}
        </div>
        {#each tiers as entry, i}
          <div class="tier-item row">
            <input
              aria-label={tr('annotate') + ' ' + (i + 1)}
              type="radio"
              bind:group={tier}
              value={i}
            /><input
              aria-label={tr('rename') + ' ' + (i + 1)}
              bind:value={entry.name}
              onfocus={() => (tier = i)}
            /><small>{entry.point ? 'Point' : 'Interval'} · {entry.marks.length}</small>
          </div>
        {/each}
        {#if tiers.length}
          <div class="choices">
            <button disabled={tier === 0} onclick={() => move(-1)}>{t('上移', 'Move up')}</button><button
              disabled={tier === tiers.length - 1}
              onclick={() => move(1)}
            >
              {t('下移', 'Move down')}
            </button>
            <button
              onclick={() => {
                tiers.push($state.snapshot(tiers[tier]))
                tier = tiers.length - 1
                tiers[tier].name += ' (2)'
              }}
            >
              {t('复制', 'Duplicate')}
            </button>
            <button
              onclick={() => {
                tiers.splice(tier, 1)
                tier = Math.max(0, tier - 1)
              }}
            >
              {tr('remove')}
            </button>
          </div>
        {/if}
      {:else if kind === 'auto'}
        <label>
          {t('切分方式', 'Method')}<select
            bind:value={algorithm}
            onchange={(e) => {
              const silence = e.currentTarget.value === 'silences'
              segment.thresholdDb = silence ? -25 : -35
              segment.silentLabel = silence ? 'silent' : 'non-speech'
              segment.soundingLabel = silence ? 'sounding' : 'speech'
            }}
          >
            <option value="silences">{t('静音检测', 'Silence detection')}</option><option value="praat">
              VAD · Praat
            </option><option value="adaptive">VAD · Adaptive</option>
          </select>
        </label>
        <Fields values={segment} />
        <label>
          <input type="checkbox" bind:checked={separate} />{t(
            '另存为独立音频与标注',
            'Create separate Sound and TextGrid',
          )}
        </label>
      {:else if kind === 'export'}
        <label>
          {t('格式', 'Format')}<select bind:value={format}>
            <option value="wav">WAV · PCM 16-bit</option><option value="wav32">
              WAV · Float 32-bit
            </option>
            <option value="long">TextGrid · Long</option><option value="short">TextGrid · Short</option>
            <option value="png">PNG · 3×</option><option value="svg">SVG</option>
          </select>
        </label>
        {#if !['long', 'short'].includes(format)}
          <label>
            <input type="checkbox" disabled={doc.a === doc.b} bind:checked={selection} />{t(
              '仅选区',
              'Selection only',
            )} ({fmt(doc.b - doc.a, 4)} s)
          </label>
        {/if}
        {#if format === 'svg' || format === 'png'}<label>
            <input type="checkbox" bind:checked={print} />{t('白底印刷模式', 'White print background')}
          </label>{/if}
        <button class="link" onclick={() => (ws.modal = 'data')}>{tr('data')} · CSV / TSV / JSON</button>
      {:else if reports.includes(kind)}
        {#await import('./Reports.svelte')}
          <progress aria-label={tr(kind)}></progress>
        {:then { default: Reports }}
          <Reports {kind} d={doc} />
        {/await}
      {:else}
        {#await import('./Manipulate.svelte')}
          <progress aria-label={tr(kind)}></progress>
        {:then { default: Manipulate }}
          <Manipulate {kind} d={doc} {close} />
        {/await}
      {/if}
    {/if}
  </div>
  {#if ws.error}<p role="alert" class="alert">{ws.error}</p>{/if}
  {#if simple.includes(kind)}
    <div class="dialog-actions row">
      <!-- svelte-ignore a11y_autofocus (Focus safe cancel action in destructive confirmation dialogs) -->
      <button autofocus={kind === 'remove' || kind === 'newProject'} onclick={close}>
        {tr('close')}
      </button>
      {#if kind === 'newProject' && (ws.meta.docs.length || ws.meta.history.length)}
        <button class="primary" disabled={working} onclick={() => submit(true)}>
          {t('保存并新建', 'Save and create')}
        </button>
      {/if}
      <button
        class={kind === 'remove' || kind === 'newProject' ? 'danger' : 'primary'}
        disabled={working}
        onclick={() => submit()}
      >
        {working
          ? '…'
          : kind === 'export' || kind === 'remove' || kind === 'newProject'
            ? tr(kind)
            : t('应用', 'Apply')}
      </button>
    </div>
  {/if}
</dialog>
