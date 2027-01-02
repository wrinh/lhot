<script lang="ts">
  import { onDestroy } from 'svelte'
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
  let timer: ReturnType<typeof setTimeout> | undefined
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  function onEscape(e: KeyboardEvent) {
    if (e.key === 'Escape') hide()
  }
  function show(e: Event) {
    const el = e.currentTarget as HTMLElement
    if (
      e.type === 'focus' &&
      el.closest('dialog') &&
      el.getAttribute('aria-label')?.match(/^(关闭|Close)$/)
    )
      return
    clearTimeout(hideTimer)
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
          (r.bottom + tip.offsetHeight + 8 > innerHeight ? r.y - tip.offsetHeight - 4 : r.bottom + 4) +
          'px'
        document.addEventListener('keydown', onEscape, true)
      },
      e.type === 'focus' ? 80 : 450,
    )
  }
  function keep() {
    clearTimeout(hideTimer)
  }
  function scheduleHide() {
    clearTimeout(timer)
    clearTimeout(hideTimer)
    hideTimer = setTimeout(hide, 120)
  }
  function hide() {
    clearTimeout(timer)
    clearTimeout(hideTimer)
    document.removeEventListener('keydown', onEscape, true)
    if (tip?.matches(':popover-open')) tip.hidePopover()
  }
  onDestroy(hide)
</script>

<button
  class={['btn', cls, { active }]}
  {disabled}
  aria-label={label}
  onmouseenter={show}
  onmouseleave={scheduleHide}
  onfocus={show}
  onblur={hide}
  onclick={(e) => {
    hide()
    onclick(e)
  }}
>
  {#if icon}<Icon name={icon} {size} />{/if}{@render children?.()}
</button>
<!-- svelte-ignore a11y_no_static_element_interactions (Hoverable tooltip container per WCAG 1.4.13) -->
<span
  {...{ popover: 'hint' } as Record<string, string>}
  class="tip"
  aria-hidden="true"
  bind:this={tip}
  onmouseenter={keep}
  onmouseleave={scheduleHide}
>
  {label}
</span>
