<script lang="ts">
  import { icons, type IconName } from './icons'
  let { name, size = 16 }: { name: IconName; size?: number } = $props()
  const Glyph = $derived(icons[name])
  const solid = $derived(['Play', 'Pause', 'Square', 'SkipBack', 'SkipForward'].includes(name))
</script>

<Glyph class="icon" aria-hidden="true" {size} strokeWidth={1.8} fill={solid ? 'currentColor' : 'none'} />
