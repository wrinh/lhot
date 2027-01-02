<script lang="ts">
  import { onMount } from 'svelte'
  import { Splitter } from '@ark-ui/svelte/splitter'
  import { Menu } from '@ark-ui/svelte/menu'
  import { ws, act, publish } from './lib/workspace.svelte'
  import {
    ui,
    fmt,
    tr,
    t,
    composing,
    dark,
    toggleTheme,
    setDensity,
    pref,
    save,
    type Key,
  } from './lib/locale.svelte'
  import { trackColors } from './lib/plotColors'
  import Editor from './lib/Editor.svelte'
  import Objects from './lib/Objects.svelte'
  import Inspector from './lib/Inspector.svelte'
  import Icon from './lib/Icon.svelte'
  import Btn from './lib/Btn.svelte'
  $effect(() => {
    document.documentElement.dataset.density = ui.density
    for (const [layer, color] of Object.entries(trackColors(dark())))
      document.documentElement.style.setProperty('--' + layer, color)
    document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark()
      ? '#000000'
      : '#f5f8fa'
  })
  const groups: [Key, string, Key[]][] = [
    [
      'file',
      'f',
      ['newProject', 'open', 'sample', 'record', 'archive', 'export', 'rename', 'remove', 'settings'],
    ],
    [
      'analysis',
      'a',
      [
        'live',
        'parameters',
        'publish',
        'vowels',
        'voice',
        'path',
        'slice',
        'ltas',
        'cep',
        'tone',
        'batch',
        'mfcc',
        'dtw',
      ],
    ],
    ['annotate', 't', ['tiers', 'insert', 'merge', 'snap', 'undo', 'redo', 'auto', 'source']],
    ['manip', 'm', ['psola', 'gender']],
    ['query', 'q', ['measure', 'history', 'data', 'voice', 'slice']],
    ['view', 'v', ['all', 'zoomIn', 'zoomOut', 'sel', 'back', 'lock', 'objects', 'inspector']],
  ]
  const shortcuts: Partial<Record<Key, string>> = {
    open: 'Ctrl+O',
    archive: 'Ctrl+S',
    export: 'Ctrl+E',
    insert: 'Enter',
    merge: 'Del',
    remove: 'Del',
    undo: 'Ctrl+Z',
    redo: 'Ctrl+Y',
    all: 'Home',
    zoomIn: '+',
    zoomOut: '−',
    sel: 'S',
    back: 'B',
    measure: 'Q',
  }
  let d = $derived(ws.doc),
    drag = $state(false),
    small = $state(innerWidth < 960),
    drawerOpen = $derived(small && (ws.left || ws.right))
  let drawerHost = $state<HTMLDivElement>()
  let drawerTrigger: HTMLElement | null = null
  let menu = $state(-1),
    focus = $state(0),
    announce = $state('')
  let sizes = $state<number[]>(JSON.parse(pref('sizes') || 'null') || [17, 62, 21])
  let panels = $derived([
    { id: 'objects', minSize: ws.left ? '182px' : 0, maxSize: ws.left ? '35%' : 0 },
    { id: 'editor', minSize: '340px' },
    { id: 'inspector', minSize: ws.right ? '224px' : 0, maxSize: ws.right ? '40%' : 0 },
  ])
  let layout = $derived([
    ws.left ? sizes[0] : 0,
    100 - (ws.left ? sizes[0] : 0) - (ws.right ? sizes[2] : 0),
    ws.right ? sizes[2] : 0,
  ])
  function handleFiles(list: FileList | null | undefined) {
    if (list?.length) ws.importFiles([...list])
    drag = false
  }
  function closeDrawer() {
    ws.left = false
    ws.right = false
    const trigger = drawerTrigger
    drawerTrigger = null
    if (trigger?.isConnected) trigger.focus({ preventScroll: true })
  }
  function toggle(k: Key) {
    if (small && (k === 'objects' || k === 'inspector')) {
      const opening = k === 'objects' ? !ws.left : !ws.right
      if (opening && !drawerOpen && document.activeElement instanceof HTMLElement)
        drawerTrigger = document.activeElement
      if (k === 'objects') ws.right = false
      if (k === 'inspector') ws.left = false
      act(k)
      if (!ws.left && !ws.right) {
        const trigger = drawerTrigger
        drawerTrigger = null
        if (trigger?.isConnected) trigger.focus({ preventScroll: true })
      }
      return
    }
    act(k)
  }
  $effect(() => {
    if (!drawerOpen || !drawerHost) return
    const first = drawerHost.querySelector<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
    )
    first?.focus({ preventScroll: true })
  })
  function switchMenu(i: number) {
    focus = (i + groups.length) % groups.length
    document.querySelectorAll<HTMLButtonElement>('nav button')[focus]?.focus()
    menu = focus
  }
  function transport(e: KeyboardEvent) {
    if (
      e.key !== ' ' ||
      !d ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      composing(e) ||
      e.defaultPrevented ||
      ws.modal ||
      ws.context ||
      menu !== -1
    )
      return
    if (
      (e.target as HTMLElement)?.closest(
        'input,textarea,select,[contenteditable],summary,[role=menu],[role=separator],[popover]:popover-open',
      )
    )
      return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) ws.play()
  }
  function key(e: KeyboardEvent) {
    if (composing(e) || ws.modal || ws.context || e.defaultPrevented) return
    if (drawerOpen && e.key === 'Escape') {
      e.preventDefault()
      closeDrawer()
      return
    }
    const k = e.key.toLowerCase()
    if (
      menu !== -1 &&
      !(e.target as Element)?.closest('[data-part=trigger-item]') &&
      ['arrowleft', 'arrowright'].includes(k)
    ) {
      e.preventDefault()
      switchMenu(menu + (k === 'arrowleft' ? -1 : 1))
      return
    }
    if (e.altKey && groups.some((g) => g[1] === k)) {
      e.preventDefault()
      switchMenu(groups.findIndex((g) => g[1] === k))
      return
    }
    if (
      (e.target as HTMLElement)?.closest(
        'input,textarea,select,[contenteditable],[role=menu],[role=separator]',
      )
    )
      return
    const cmd = e.ctrlKey || e.metaKey
    let action: Key | undefined
    if (cmd)
      action = (
        { o: 'open', s: 'archive', e: 'export', z: e.shiftKey ? 'redo' : 'undo', y: 'redo' } as Record<
          string,
          Key
        >
      )[k]
    else if (d) {
      if (k === ' ' || (e.target instanceof HTMLButtonElement && k === 'enter')) return
      if (k === 'delete') {
        if (e.repeat || e.altKey) return
        const target = e.target as HTMLElement
        if (target.closest('.object-list .object')) {
          if (!target.closest('.object.active')) return
          action = 'remove'
        } else if (target.closest('.plot, .tiers') || target === document.body) action = 'merge'
        if (action) {
          e.preventDefault()
          act(action)
        }
        return
      }
      if (k === 'enter') {
        e.preventDefault()
        ws.boundary(false, e.shiftKey)
        return
      }
      if (['arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault()
        const delta = (k === 'arrowleft' ? -1 : 1) * (e.altKey ? 0.001 : 0.01)
        if (e.shiftKey) ws.select(d.a, d.b + delta)
        else ws.select(d.a + delta)
        if (d.a < d.start || d.b > d.end) ws.view(d.a, d.a + d.end - d.start)
        return
      }
      action = (
        {
          home: 'all',
          '+': 'zoomIn',
          '=': 'zoomIn',
          '-': 'zoomOut',
          s: 'sel',
          b: 'back',
          q: 'measure',
        } as Record<string, Key>
      )[k]
    }
    if (action) {
      e.preventDefault()
      act(action)
    }
  }
  onMount(() => {
    if (small) {
      ws.left = false
      ws.right = false
    }
    ws.start()
    const saveOnHide = () => {
      if (ws.ready) ws.store()
    }
    window.addEventListener('pagehide', saveOnHide)
    window.addEventListener('keydown', transport, true)
    return () => {
      window.removeEventListener('pagehide', saveOnHide)
      window.removeEventListener('keydown', transport, true)
    }
  })
  $effect(() => {
    save('dc', String(ws.dc))
    save('rate', String(ws.target))
    save('channel', ws.channel)
  })
  $effect(() => {
    const msg = ws.message
    const timer = setTimeout(() => (announce = msg), 200)
    return () => clearTimeout(timer)
  })
  $effect(() => {
    if (ws.ready) {
      $state.snapshot(ws.meta)
      const timer = setTimeout(() => ws.store(), 120)
      return () => clearTimeout(timer)
    }
  })
  $effect(() => {
    document.documentElement.lang = t('zh-CN', 'en')
    document.title = 'Lhot · ' + t('声学分析工作站', 'Acoustic workstation')
    save('locale', document.documentElement.lang)
  })
</script>

<svelte:window
  onkeydown={key}
  onresize={() => {
    const compact = innerWidth < 960
    if (compact !== small) {
      small = compact
      ws.left = ws.right = !small
    }
  }}
  ondragover={(e) => {
    e.preventDefault()
    drag = true
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) drag = false
  }}
  ondrop={(e) => {
    e.preventDefault()
    handleFiles(e.dataTransfer?.files)
  }}
  onpaste={(e) => handleFiles(e.clipboardData?.files)}
/>
<input
  id="files"
  hidden
  multiple
  type="file"
  accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a,.webm,.TextGrid,.lhot"
  onchange={(e) => {
    handleFiles(e.currentTarget.files)
    e.currentTarget.value = ''
  }}
/>
<header class="row" inert={drawerOpen}>
  <h1><img src="/lhot.svg" width="28" height="28" alt="" />Lhot</h1>
  <nav aria-label={t('主菜单', 'Main menu')} class="row">
    {#each groups as [name, letter, items], i}
      <Menu.Root
        open={menu === i}
        onOpenChange={(v) => {
          if (v.open) menu = i
          else if (menu === i) menu = -1
        }}
        positioning={{ placement: 'bottom-start', gutter: 0, strategy: 'fixed' }}
        lazyMount
        unmountOnExit
      >
        <Menu.Trigger
          tabindex={focus === i ? 0 : -1}
          onfocus={() => (focus = i)}
          onpointerenter={() => {
            if (menu >= 0) menu = i
          }}
          onkeydown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              switchMenu(i + (e.key === 'ArrowRight' ? 1 : -1))
            }
          }}
        >
          {tr(name)}
        </Menu.Trigger>
        <Menu.Positioner>
          <Menu.Content>
            {#each items as item}
              {#if item === 'publish' && d}
                <Menu.Root
                  positioning={{ placement: 'right-start', gutter: 0, strategy: 'fixed' }}
                  lazyMount
                  unmountOnExit
                >
                  <Menu.TriggerItem>{tr(item)}<Icon name="ChevronRight" /></Menu.TriggerItem>
                  <Menu.Positioner>
                    <Menu.Content>
                      {#each ['pitch', 'formants', 'intensity', 'harmonicity', 'pulses', 'spectrogram', 'mel', 'bark', 'power'] as track}
                        <Menu.Item
                          value={track}
                          onSelect={() => {
                            publish(track as Key)
                            menu = -1
                          }}
                        >
                          {tr(track as Key)}
                        </Menu.Item>
                      {/each}
                    </Menu.Content>
                  </Menu.Positioner>
                </Menu.Root>
              {:else}
                <Menu.Item
                  value={item}
                  disabled={(item === 'remove' && !ws.picks.length) ||
                    (item === 'newProject' && !ws.ready) ||
                    (!d &&
                      ![
                        'newProject',
                        'record',
                        'live',
                        'sample',
                        'open',
                        'archive',
                        'settings',
                        'objects',
                        'inspector',
                      ].includes(item))}
                  onSelect={() => toggle(item)}
                >
                  {tr(item)}<small>{shortcuts[item] ?? ''}</small>
                </Menu.Item>
              {/if}
            {/each}
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
    {/each}
  </nav>
  <span class="spacer"></span>
  <button class="live-trigger" aria-label={tr('live')} title={tr('live')} onclick={() => act('live')}>
    <Icon name="AudioWaveform" size={18} /><span>{tr('live')}</span>
  </button>
  <button class="record" onclick={() => act('record')}><b></b>{tr('record')}</button>
  <Btn
    icon="ListChevronsUpDown"
    size={18}
    active={ui.density === 'compact'}
    label={ui.density === 'standard'
      ? t('切换到紧凑布局', 'Switch to compact density')
      : t('切换到标准布局', 'Switch to standard density')}
    onclick={() => setDensity(ui.density === 'standard' ? 'compact' : 'standard')}
  />
  <Btn
    icon={dark() ? 'Sun' : 'Moon'}
    size={20}
    label={t('切换主题', 'Toggle theme')}
    onclick={toggleTheme}
  />
  <Btn
    icon="Languages"
    size={20}
    label={t('切换为英文', 'Switch to Chinese')}
    onclick={() => (ui.zh = !ui.zh)}
  />
  <Btn icon="Settings" size={20} label={tr('settings')} onclick={() => act('settings')} />
</header>
{#snippet workspace()}
  <main inert={drawerOpen}>
    <div class="tabs row">
      {#if !ws.left || small}<Btn
          icon="PanelLeftOpen"
          label={tr('objects')}
          onclick={() => toggle('objects')}
        />{/if}
      <div class="tabstrip row">
        {#each ws.meta.tabs as id}
          {const doc = $derived(ws.meta.docs.find((v) => v.id === id)!)}
          <div class={['tab row', { current: d === doc }]}>
            <button
              oncontextmenu={(e) => {
                ws.open(id)
                ws.menu(e, ['rename', 'export', 'close'])
              }}
              onclick={() => ws.open(id)}
              aria-current={d === doc ? 'page' : undefined}
            >
              <Icon name="AudioWaveform" size={20} /><span class="truncate">{doc.name}</span>
            </button>
            <Btn icon="X" label={tr('close') + ' ' + doc.name} onclick={() => ws.closeTab(id)} />
          </div>
        {/each}
      </div>
      <Btn icon="Plus" label={tr('open')} onclick={() => act('open')} />
      <span class="spacer"></span>
      <Btn
        icon={ws.sync ? 'Lock' : 'LockOpen'}
        label={tr('lock')}
        active={ws.sync}
        onclick={() => act('lock')}
      />
      {#if !ws.right || small}<Btn
          icon="PanelRightOpen"
          label={tr('inspector')}
          onclick={() => toggle('inspector')}
        />{/if}
    </div>
    {#if d}
      {#key d.id}<Editor />{/key}
    {:else if ws.ready}
      <div class="empty">
        <Icon name="AudioWaveform" size={48} />
        <h2>{t('拖放音频或工程到此处', 'Drop audio or a project here')}</h2>
        <button class="action primary" onclick={() => act('open')}>
          {tr('open')}<Icon name="Upload" />
        </button>
        <button class="link" onclick={() => act('sample')}>{tr('sample')}</button>
      </div>
    {/if}
  </main>
{/snippet}
<div class="work">
  {#if small}
    {@render workspace()}
    {#if drawerOpen}
      <button aria-label={tr('close')} class="shade" tabindex="-1" onclick={closeDrawer}></button>
      <div
        class={['drawer-layer', { right: !ws.left }]}
        role="dialog"
        aria-modal="true"
        aria-label={ws.left ? tr('objects') : tr('inspector')}
        bind:this={drawerHost}
      >
        {#if ws.left}<Objects />{:else}<Inspector />{/if}
      </div>
    {/if}
  {:else}
    {#key [ws.left, ws.right].join()}
      <Splitter.Root
        class="split"
        {panels}
        defaultSize={layout}
        onResizeEnd={(e) => {
          if (ws.left && ws.right) {
            sizes = e.size
            save('sizes', JSON.stringify(sizes))
          }
        }}
      >
        <Splitter.Panel id="objects">
          {#if ws.left}<Objects />{/if}
        </Splitter.Panel>
        <Splitter.ResizeTrigger id="objects:editor" aria-label={tr('objects')} />
        <Splitter.Panel id="editor">{@render workspace()}</Splitter.Panel>
        <Splitter.ResizeTrigger id="editor:inspector" aria-label={tr('inspector')} />
        <Splitter.Panel id="inspector">
          {#if ws.right}<Inspector />{/if}
        </Splitter.Panel>
      </Splitter.Root>
    {/key}
  {/if}
</div>
{#if ws.context}
  {const popup = ws.context}
  {#key popup}
    <Menu.Root
      defaultOpen
      positioning={{
        strategy: 'fixed',
        placement: 'bottom-start',
        gutter: 2,
        getAnchorRect: () => ({ x: popup.x, y: popup.y, width: 0, height: 0 }),
      }}
      onOpenChange={({ open }) => {
        if (!open && ws.context === popup) {
          ws.context = null
          if (!ws.modal) popup.trigger.focus({ preventScroll: true })
        }
      }}
    >
      <Menu.Positioner>
        <Menu.Content aria-label={t('快捷菜单', 'Context menu')}>
          {#each popup.items as item}
            <Menu.Item
              value={item}
              onSelect={() => {
                ws.context = null
                popup.trigger.focus({ preventScroll: true })
                act(item)
              }}
            >
              {tr(item)}<small>{shortcuts[item] ?? ''}</small>
            </Menu.Item>
          {/each}
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  {/key}
{/if}
<footer class="row" inert={drawerOpen}>
  {#if ui.updateReady}
    <strong role="status">{t('新版已就绪，刷新生效', 'Update ready. Refresh to apply.')}</strong><i></i>
  {/if}
  {#if d}
    {#if ws.busy}{t('分析中', 'Analyzing')}<i></i>{/if}
    {fmt(d.rate, 0, true)} Hz<i></i>{t('单声道', 'Mono')}<i></i>{fmt(d.duration, 4)} s
    {#if d.sample}<span class="sample">{t('合成示例', 'Synthesized sample')}</span>{/if}
    <span class="spacer"></span><span class="window">
      {t('窗口', 'Window')}
      {fmt(d.start, 3)} – {fmt(d.end, 3)} s
    </span><i></i>{fmt(d.duration / (d.end - d.start), 1)}×
  {/if}
</footer>
<span class="sr" aria-live="polite">{announce}</span>
{#if ws.error && !ws.modal}<div class="error row" role="alert">
    {ws.error}<Btn icon="X" label={tr('close')} onclick={() => (ws.error = '')} />
  </div>{/if}
{#if drag}<div class="drop">{tr('open')}</div>{/if}
{#if ws.modal}
  {#await import('./lib/Dialog.svelte') then { default: Dialog }}
    {#key ws.modal}<Dialog kind={ws.modal} />{/key}
  {/await}
{/if}
