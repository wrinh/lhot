<script lang="ts">
  import Icon from './Icon.svelte'
  import type { IconName } from './icons'
  import type { Snippet } from 'svelte'
  let {
    icon,
    label,
    onclick,
    disabled = false,
    active = false,
    size = 16,
    cls = '',
    children,
  }: {
    icon?: IconName
    label: string
    onclick: (e: MouseEvent) => void
    disabled?: boolean
    active?: boolean
    size?: number
    cls?: string
    children?: Snippet
  } = $props()
  let tip: HTMLElement
  let timer: ReturnType<typeof setTimeout>
  function show(e: Event) {
    const el = e.currentTarget as HTMLElement
    if (
      e.type === 'focus' &&
      el.closest('dialog') &&
      el.getAttribute('aria-label')?.match(/^(关闭|Close)$/)
    )
      return
    clearTimeout(timer)
    timer = setTimeout(
      () => {
        if (!tip?.isConnected || tip.matches(':popover-open')) return
        const r = el.getBoundingClientRect()
        tip.showPopover()
        tip.style.left =
          Math.max(
            4,
            Math.min(innerWidth - tip.offsetWidth - 4, r.x + (r.width - tip.offsetWidth) / 2),
          ) + 'px'
        tip.style.top =
          (r.bottom + tip.offsetHeight + 8 > innerHeight ? r.y - tip.offsetHeight - 5 : r.bottom + 5) +
          'px'
      },
      e.type === 'focus' ? 80 : 450,
    )
  }
  function hide() {
    clearTimeout(timer)
    if (tip?.matches(':popover-open')) tip.hidePopover()
  }
</script>

<button
  class={['btn', cls, { active }]}
  {disabled}
  aria-label={label}
  onmouseenter={show}
  onmouseleave={hide}
  onfocus={show}
  onblur={hide}
  onclick={(e) => {
    hide()
    onclick(e)
  }}
>
  {#if icon}<Icon name={icon} {size} />{/if}{@render children?.()}
</button>
<span popover="manual" class="tip" bind:this={tip}>{label}</span>
