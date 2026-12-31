<script lang="ts">
  import { download } from './audio'
  import { fmt, t } from './locale.svelte'
  import { ws } from './workspace.svelte'
  import type { Row } from './engine'
  let { rows, name }: { rows: Row[]; name: string } = $props()
  const id = $props.id()
  let filter = $state(''),
    sort = $state(''),
    desc = $state(false),
    count = $state(100)
  let cols = $derived([...new Set(rows.flatMap((r) => Object.keys(r)))])
  let data = $derived.by(() => {
    let items = filter
      ? rows.filter((r) =>
          Object.values(r).some((v) => String(v).toLowerCase().includes(filter.toLowerCase())),
        )
      : rows
    if (sort)
      items = items.toSorted((a, b) => {
        const x = a[sort] ?? '',
          y = b[sort] ?? ''
        return (
          (desc ? -1 : 1) *
          (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)))
        )
      })
    return items
  })
  function csv(sep: string) {
    function escape(v: Row[string]) {
      const s = String(v ?? '')
      return /[",\r\n\t]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
    }
    return [
      cols.map(escape).join(sep),
      ...data.map((r) => cols.map((k) => escape(r[k])).join(sep)),
    ].join('\r\n')
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(csv('\t'))
      ws.notify(t('已复制', 'Copied'))
    } catch (e) {
      ws.fail(e)
    }
  }
</script>

<div class="tabletools row">
  <search>
    <input
      type="search"
      placeholder={t('筛选', 'Filter')}
      aria-label={t('筛选', 'Filter')}
      bind:value={filter}
    />
  </search>
  <span class="spacer"></span>
  <button onclick={copy}>{t('复制', 'Copy')}</button>
  {#each ['csv', 'tsv', 'json'] as ext}
    <button
      class="link"
      onclick={() =>
        download(
          name + '.' + ext,
          ext === 'json' ? JSON.stringify(data, null, 2) : '\ufeff' + csv(ext === 'tsv' ? '\t' : ','),
        )}
    >
      {ext.toUpperCase()}
    </button>
  {/each}
</div>
<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard scrolling for the named table region) -->
<div class="scroll tablewrap" role="region" tabindex="0" aria-labelledby={id}>
  <table>
    <caption {id}>{name} · {data.length}</caption>
    <thead>
      <tr>
        {#each cols as col}<th
            scope="col"
            aria-sort={sort === col ? (desc ? 'descending' : 'ascending') : undefined}
          >
            <button
              type="button"
              onclick={() => {
                desc = col === sort ? !desc : false
                sort = col
              }}
            >
              {col}<span aria-hidden="true"></span>
            </button>
          </th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each data.slice(0, count) as row}
        <tr>
          {#each cols as k, i}
            {#if i === 0}<th scope="row">{typeof row[k] === 'number' ? fmt(row[k], 5) : row[k]}</th>
            {:else}<td>{typeof row[k] === 'number' ? fmt(row[k], 5) : (row[k] ?? '—')}</td>{/if}
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
  {#if count < data.length}<button class="link" onclick={() => (count += 200)}>
      {t('加载更多', 'Load more')}
    </button>{/if}
</div>
