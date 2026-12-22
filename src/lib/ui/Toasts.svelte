<script lang="ts">
  import { store } from '../store.svelte'
  import { noticeLabel, type Notice } from '../types'
  import { flip } from 'svelte/animate'
  import { glide, side } from '../motion'
  import Allow from './Allow.svelte'
  import Icon from './Icon.svelte'
  /** Answered elsewhere, a request has nothing left to say. */
  const open = (n: Notice) => { const s = store.get(n.session ?? ''); return [s?.ask, ...(s?.asks ?? [])].some((a) => a?.request === n.request) }
  const shown = $derived(store.toasts.flatMap((id) => store.notices.find((n) => n.id === id) ?? []).filter((n) => !n.request || open(n))),
    first = (n: Notice) => !!n.request && store.get(n.session!)?.ask?.request === n.request
</script>

<div class="toasts" role="status">
  {#each shown as n (n.id)}
    <div class={['toast', n.kind]} transition:side animate:flip={glide()}><div class="top">
      <button class="open" onclick={() => store.openNotice(n)}><Icon name={n.kind} /><span><b>{noticeLabel[n.kind]}</b>{#if n.session}<small>{store.get(n.session)?.title}</small>{/if}{#if !first(n) || !store.get(n.session!)?.ask?.blocks.some((b) => b.t === 'ask')}<em>{n.text}</em>{/if}</span></button>
      <button class="icon" aria-label="Dismiss" onclick={() => store.dropToast(n.id)}><Icon name="close" /></button></div>
      {#if first(n)}<Allow s={store.get(n.session!)!} bare />{/if}
    </div>
  {/each}
</div>

<style>
  .toasts { position: absolute; right: 16px; top: 44px; z-index: 25; display: grid; gap: 8px; width: min(350px, calc(100% - 32px)); }
  .top { display: flex; align-items: flex-start; }
  .toast { background: var(--panel); border: 1px solid var(--line); border-radius: calc(var(--r) + 2px); box-shadow: 0 10px 30px rgb(0 0 0 / .18); padding: 6px; --tone: var(--accent); }
  .needs, .conflict, .limit { --tone: var(--wait); } .done { --tone: var(--add); } .failed { --tone: var(--del); }
  .open { flex: 1; display: flex; gap: 10px; text-align: left; padding: 7px 8px; font-size: 14px; line-height: 1.45; }
  .open :global(svg) { color: var(--tone); margin-top: 2px; }
  span { display: grid; } small { font-size: 13px; color: var(--dim); } em { font-style: normal; overflow-wrap: anywhere; }
</style>
