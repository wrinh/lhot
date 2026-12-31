<script lang="ts">
  import { icons, type IconName } from './icons'
  let { name, size = 16 }: { name: IconName; size?: number } = $props()
</script>

<span
  aria-hidden="true"
  class="icon"
  style:mask-image={'url("' + icons[name] + '")'}
  style:width={size + 'px'}
  style:height={size + 'px'}
></span>
