<script lang="ts">
  import { store } from '../store.svelte'
  import { noticeKinds } from '../store.svelte'
  import { noticeLabel, type NoticeKind } from '../types'
  import Icon from './Icon.svelte'
  let only = $state<NoticeKind | ''>('')
  const rows = $derived(store.notices.filter((n) => !only || n.kind === only))
  const time = (d: Date) => d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })
</script>

<div class="log">
  <div class="bar">
    <select aria-label="Show" bind:value={only}><option value="">All activity</option>{#each noticeKinds as [k, l]}<option value={k}>{l}</option>{/each}</select>
    <button disabled={!store.unread} onclick={() => store.notices.forEach((n) => (n.read = true))}>Mark all read</button>
  </div>
  <div class="scroll list">
    {#each rows as n (n.id)}
      <button class={['row', n.kind, { unread: !n.read }]} onclick={() => store.openNotice(n)}>
        <span class="ic"><Icon name={n.kind} /></span><b>{n.session ? store.get(n.session)?.title : noticeLabel[n.kind]}</b><time>{time(n.at)}</time><span class="tx">{n.text}</span>
      </button>
    {:else}<p>Nothing here yet.</p>{/each}
  </div>
</div>

<style>
  .log { flex: 1; min-height: 0; display: flex; flex-direction: column; font-size: 14px; }
  .bar { display: flex; justify-content: space-between; gap: 10px; padding: 8px 12px; }
  .bar button { color: var(--dim); white-space: nowrap; } .bar button:hover:enabled { color: var(--ink); } .bar button:disabled { opacity: .5; cursor: default; }
  .list { flex: 1; min-height: 0; padding: 0 6px 6px; }
  .row { display: grid; grid-template-columns: 22px 1fr auto; gap: 0 6px; width: 100%; text-align: left; padding: 8px; border-radius: var(--r); color: var(--dim); }
  .row:hover { background: var(--soft); }
  .row b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .unread b { color: var(--ink); font-weight: 680; } .unread .tx { color: var(--ink); }
  .ic { padding-top: 3px; } .tx { grid-column: 2 / -1; overflow-wrap: anywhere; }
  .unread .ic { color: var(--accent); } .unread.needs .ic, .unread.conflict .ic, .unread.limit .ic { color: var(--wait); } .unread.failed .ic { color: var(--del); } .unread.done .ic { color: var(--add); }
  time { font-variant-numeric: tabular-nums; font-size: 13px; }
  p { padding: 8px; color: var(--dim); }
</style>
