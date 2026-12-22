<script lang="ts">
  import { store } from '../store.svelte'
  import { noticeLabel, type NoticeKind } from '../types'
  import Icon from './Icon.svelte'
  let { session }: { session: string } = $props()
  const kinds = $derived.by(() => {
    const m = new Map<NoticeKind, number>()
    for (const n of store.noticesFor(session)) m.set(n.kind, (m.get(n.kind) ?? 0) + 1)
    return [...m]
  })
</script>

{#if store.get(session)?.remote && store.get(session)?.awake}<i role="img" aria-label="Remote Control is on" title="Remote Control is on. Right-click the session for the link."><Icon name="phone" /></i>{/if}
{#each kinds as [kind, count] (kind)}
  <span class={kind} role="img" aria-label="{noticeLabel[kind]}{count > 1 ? `, ${count}` : ''}" title={noticeLabel[kind]}><Icon name={kind} />{#if count > 1}{count}{/if}</span>
{/each}

<style>
  i { display: inline-flex; padding: 0 2px; color: var(--dim); }
  span { display: inline-flex; align-items: center; gap: 3px; height: 22px; padding: 0 4px; border-radius: 5px; font-size: 12.5px; font-weight: 650; background: var(--accent); color: var(--accent-ink); transition: opacity .2s, scale .25s cubic-bezier(.3,1.6,.5,1); @starting-style { opacity: 0; scale: .5; } }
  .needs, .conflict, .limit { background: var(--wait); color: light-dark(#fff, #2b1700); }
  .done { background: var(--add); color: light-dark(#fff, #06210f); }
  .failed { background: var(--del); color: light-dark(#fff, #350705); }
</style>
