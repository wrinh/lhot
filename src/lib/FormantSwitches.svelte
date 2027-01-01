<script lang="ts">
  import { ws } from './workspace.svelte'
  import { dark, tr, t } from './locale.svelte'
  import { bandColor, formantBands } from './formants'
</script>

<div class="band-switches" role="group" aria-label={tr('formants')}>
  {#each formantBands as band, i}
    <button
      style:--band={bandColor(i, dark())}
      aria-label={tr('formants') + ' ' + band.name}
      aria-pressed={ws.bands[i]}
      title={(ws.bands[i] ? t('隐藏', 'Hide ') : t('显示', 'Show ')) + band.name}
      onclick={() => (ws.bands[i] = !ws.bands[i])}
    >
      <span></span>{band.name}
    </button>
  {/each}
</div>

<style>
  .band-switches {
    display: flex;
    gap: 3px;
    flex-wrap: wrap;
  }
  .band-switches button {
    flex: 1 0 2rem;
    min-inline-size: 0;
    min-block-size: 1.75rem;
    padding: 0 0.125rem;
    gap: 0.25rem;
    font-size: 0.75rem;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    color: var(--muted);
  }
  button span {
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: 50%;
    border: 1px solid var(--muted);
  }
  button[aria-pressed='true'] {
    background: color-mix(in srgb, var(--band) 10%, var(--bg));
    border-color: color-mix(in srgb, var(--band) 50%, var(--bg));
    color: var(--ink);
  }
  button[aria-pressed='true'] span {
    background: var(--band);
    border-color: var(--band);
  }
  button:hover {
    border-color: var(--band);
  }
  @media (pointer: coarse) {
    .band-switches button {
      min-block-size: 2.5rem;
    }
  }
</style>
