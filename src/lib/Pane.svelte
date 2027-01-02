<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import { clamp } from './grid'
  import { composing, pref, save, t } from './locale.svelte'
  import Icon from './Icon.svelte'
  let {
    id,
    label,
    actions,
    children,
    min = 48,
    initial = 'auto',
    grow = false,
    collapsed = false,
    flush = false,
  }: {
    id: string
    label: string
    actions?: Snippet<[boolean]>
    children: Snippet
    min?: number
    initial?: string
    grow?: boolean
    collapsed?: boolean
    flush?: boolean
  } = $props()
  const key = untrack(() => 'pane-' + id)
  const saved = Number(pref(key + '-height'))
  let height = $state<number | null>(untrack(() => (saved >= min && saved <= 1200 ? saved : null)))
  let open = $state(untrack(() => (pref(key) === null ? !collapsed : pref(key) === 'open')))
  let body: HTMLDivElement
  let measured = $state(0)
  let drag = $state<{ id: number; origin: number; previous: number | null } | null>(null)
  function persist() {
    save(key + '-height', height === null ? null : String(height))
  }
  function reset() {
    height = null
    persist()
  }
  function start(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, origin: e.clientY - body.offsetHeight, previous: height }
  }
  function finish(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return
    if (e.type === 'pointerup') persist()
    else height = drag.previous
    drag = null
  }
  function resize(e: KeyboardEvent) {
    if (composing(e)) return
    if (e.key === 'Enter') {
      e.preventDefault()
      reset()
      return
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    height = clamp(
      body.offsetHeight + (e.key === 'ArrowDown' ? 1 : -1) * (e.shiftKey ? 48 : 12),
      min,
      1200,
    )
    persist()
  }
</script>

<div class={['pane', { grow: grow && open && height === null }]} data-pane={id}>
  <div class="pane-head">
    <button
      class="pane-toggle"
      aria-expanded={open}
      aria-controls={'pane-' + id}
      onclick={() => {
        open = !open
        save(key, open ? 'open' : 'closed')
      }}
    >
      <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={15} /><span class="truncate">
        {label}
      </span>
    </button>
    {@render actions?.(open)}
  </div>
  <div
    class={['pane-body', { flush }]}
    id={'pane-' + id}
    hidden={!open}
    bind:this={body}
    bind:offsetHeight={measured}
    style:height={height === null ? initial : height + 'px'}
    style:min-height={min + 'px'}
  >
    {#if open}{@render children()}{/if}
  </div>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Keyboard-adjustable splitter.) -->
    <div
      class={['pane-grip', { dragging: !!drag }]}
      role="separator"
      aria-orientation="horizontal"
      aria-label={label + t('高度', ' height')}
      aria-controls={'pane-' + id}
      aria-valuemin={min}
      aria-valuemax="1200"
      aria-valuenow={measured}
      title={t(
        '拖动或按上下键调整高度，双击或按Enter重置',
        'Drag or press ↑/↓ to resize. Double-click or Enter to reset.',
      )}
      tabindex="0"
      onpointerdown={start}
      onpointermove={(e) => {
        if (drag?.id === e.pointerId) height = clamp(e.clientY - drag.origin, min, 1200)
      }}
      onpointerup={finish}
      onpointercancel={finish}
      onlostpointercapture={finish}
      onkeydown={resize}
      ondblclick={reset}
    ></div>
  {/if}
</div>

<style>
  .pane {
    flex: none;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
  }
  .pane.grow {
    flex: 1 0 auto;
  }
  .grow .pane-body {
    flex: 1 0 0;
  }
  .pane-head {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    background: var(--panel);
    border-block-end: 1px solid var(--line);
    padding-inline: 0.25rem;
    min-height: var(--button-size);
  }
  .pane-toggle {
    justify-content: flex-start;
    flex: 1;
    gap: 0.32rem;
    font-size: 0.8125rem;
    font-weight: 600;
    padding-inline: 0.25rem;
    min-inline-size: 0;
  }
  .pane-head :global(.btn) {
    min-block-size: var(--button-size);
    min-inline-size: var(--button-size);
    padding: 0;
  }
  .pane-body:not([hidden]) {
    display: flex;
    flex-direction: column;
    overflow: auto;
    max-height: 1200px;
    scrollbar-width: thin;
  }
  .pane-body:not(.flush) {
    padding: var(--row-pad) var(--gutter) 0.25rem;
  }
  .pane-grip {
    flex: none;
    block-size: 7px;
    display: grid;
    place-items: center;
    cursor: ns-resize;
    touch-action: none;
    background: linear-gradient(var(--line), var(--line)) center/100% 1px no-repeat;
  }
  .pane-grip::before {
    content: '';
    width: 1.875rem;
    height: 3px;
    background: var(--edge);
    border-radius: 2px;
  }
  .pane-grip:is(:hover, :focus-visible, .dragging)::before {
    background: var(--accent);
  }
  @media (pointer: coarse) {
    .pane-grip {
      block-size: 16px;
    }
  }
</style>
