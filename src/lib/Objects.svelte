<script lang="ts">
  import { ws, layers, act, publish, stem, type Doc } from './workspace.svelte'
  import { dark, t, tr, fmt, type Key } from './locale.svelte'
  import { spectrogramRamp } from './plotColors'
  import Pane from './Pane.svelte'
  import Btn from './Btn.svelte'
  import FormantSwitches from './FormantSwitches.svelte'
  import Icon from './Icon.svelte'
  import type { IconName } from './icons'
  let search = $state('')

  const icons: Partial<Record<Key, IconName>> = {
    pitch: 'ChartLine',
    formants: 'ChartScatter',
    intensity: 'ChartArea',
    spectrogram: 'SlidersVertical',
    mfcc: 'Table2',
    psola: 'AudioWaveform',
    tone: 'ChartLine',
  }
  function pick(d: Doc, k: string, multi: boolean, context = false) {
    const id = d.id + '/' + k
    if (multi) {
      ws.picks = ws.picks.includes(id) ? ws.picks.filter((v) => v !== id) : [...ws.picks, id]
      ws.picked = [...new Set(ws.picks.map((v) => v.split('/')[0]))]
    } else {
      ws.open(d.id)
      ws.object = k
      ws.picks = [id]
      if (k === 'grid') {
        ws.right = true
        ws.panel = 'inspector'
        if (innerWidth < 960 && !context) ws.left = false
      }
      if (['mel', 'bark', 'power', 'spectrogram'].includes(k)) publish(k as Key)
    }
  }
</script>

<aside class="objects" aria-label={tr('objects')}>
  <div class="object-stack">
    <Pane id="objects" label={tr('objects')} flush grow min={150}>
      {#snippet actions()}<span class="counter">
          {ws.meta.docs.reduce((n, d) => n + 1 + Number(!!d.tiers.length) + d.derived.length, 0)}
        </span>
        <Btn icon="Plus" label={tr('open')} size={20} onclick={() => act('open')} />
        <Btn icon="PanelLeftClose" label={tr('objects')} onclick={() => act('objects')} />
      {/snippet}
      <search>
        <Icon name="Search" /><input
          type="search"
          aria-label={t('搜索对象', 'Search objects')}
          placeholder={t('搜索对象', 'Search objects')}
          bind:value={search}
        />
      </search>
      <div class="object-list scroll">
        {#each ws.meta.docs as d, i}
          {#each ['sound', ...(d.tiers.length ? ['grid'] : []), ...d.derived] as k, j}
            {const name = $derived(
              k === 'sound'
                ? d.name
                : k === 'grid'
                  ? stem(d.name) + '.TextGrid'
                  : stem(d.name) + '.' + k,
            )}
            {const active = $derived(ws.picks.includes(d.id + '/' + k))}
            {#if name.toLowerCase().includes(search.toLowerCase())}
              <button
                class={['object', { active }]}
                aria-pressed={active}
                oncontextmenu={(e) => {
                  if (!active || ws.picks.length === 1) pick(d, k, false, true)
                  if (ws.picks.length > 1) ws.menu(e, ['batch', 'remove'])
                  else if (k === 'sound') ws.menu(e, ['rename', 'vowels', 'export', 'remove'])
                  else if (k === 'grid') ws.menu(e, ['tiers', 'source', 'remove'])
                  else ws.menu(e, ['data', 'parameters', 'remove'])
                }}
                onclick={(e) => pick(d, k, e.ctrlKey || e.metaKey || e.shiftKey)}
                ondblclick={() => {
                  if (k === 'grid') act('tiers')
                  else if (['pitch', 'formants', 'intensity', 'harmonicity', 'pulses'].includes(k)) {
                    act('data')
                    ws.trackFilter = k
                  } else if (!['sound', 'mel', 'bark', 'power', 'spectrogram'].includes(k)) act(k as Key)
                }}
              >
                <span class={'fileicon ' + k}>
                  <Icon
                    name={k === 'sound'
                      ? 'AudioWaveform'
                      : k === 'grid'
                        ? 'Table2'
                        : (icons[k as Key] ?? 'File')}
                    size={20}
                  />
                </span>
                <span class="object-text">
                  <span class="row">
                    <span class="truncate">{stem(name)}</span>{name.slice(stem(name).length)}
                  </span>
                  <small>
                    {k === 'sound'
                      ? 'Sound · ' + fmt(d.duration, 3) + ' s'
                      : k === 'grid'
                        ? 'TextGrid · ' + d.tiers.length + t('层', ' tiers')
                        : tr(k as Key)}
                  </small>
                </span><small class="number">
                  {ws.meta.docs
                    .slice(0, i)
                    .reduce(
                      (n, item) => n + 1 + Number(!!item.tiers.length) + item.derived.length,
                      j + 1,
                    )}
                </small>
              </button>
            {/if}
          {/each}
        {/each}
      </div>
      <div class="row object-tools">
        <Btn icon="Upload" label={tr('open')} onclick={() => act('open')}>{t('导入', 'Import')}</Btn>
        <span class="spacer"></span>
        <Btn
          icon="Pencil"
          label={tr('rename')}
          disabled={!ws.doc}
          onclick={() => act(ws.object === 'grid' ? 'tiers' : 'rename')}
        />
        <Btn
          icon="Trash2"
          label={tr('remove')}
          disabled={!ws.picks.length}
          onclick={() => act('remove')}
        />
      </div>
      {#if ws.picked.length > 1}
        <div class="object-actions">
          <button class="link" onclick={() => act('dtw')}>{tr('dtw')}</button><button
            class="link"
            onclick={() => act('tone')}
          >
            {tr('tone')}
          </button><button class="link" onclick={() => act('batch')}>{tr('batch')}</button>
        </div>
      {:else if ws.picks.length > 1}
        <div class="object-actions">
          <button class="link" onclick={() => ws.open(ws.picked[0])}>{tr('joint')}</button><button
            class="link"
            onclick={() => act('batch')}
          >
            {tr('batch')}
          </button>
        </div>
      {/if}
    </Pane>
    <Pane id="layers" label={t('显示图层', 'Layers')} flush min={82}>
      {#snippet actions()}<Btn
          icon="Settings"
          label={tr('parameters')}
          onclick={() => act('parameters')}
        />
      {/snippet}
      <div class="layer-list">
        {#each layers as k}
          {#if k === 'formants'}
            <div class="band-layer">
              {tr(k)}
              <FormantSwitches />
            </div>
          {:else}
            <button
              class="layer"
              aria-pressed={ws.layers[k]}
              onclick={() => (ws.layers[k] = !ws.layers[k])}
            >
              <span
                class={'swatch ' + k}
                style:background={k === 'spectrogram'
                  ? spectrogramRamp(ws.params, dark()).gradient
                  : undefined}
              ></span>{tr(k)}<span class="spacer"></span><Icon name={ws.layers[k] ? 'Eye' : 'EyeOff'} />
            </button>
          {/if}
        {/each}
      </div>
    </Pane>
  </div>
  <button class="action settings" onclick={() => act('parameters')}>
    {tr('parameters')}<Icon name="SlidersVertical" size={20} />
  </button>
</aside>
