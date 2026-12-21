<script lang="ts">
  import { store } from '../store.svelte'
  import { noticeLabel } from '../types'
  import { flip } from 'svelte/animate'
  import { glide, side } from '../motion'
  import Icon from './Icon.svelte'
  const shown = $derived(store.toasts.flatMap((id) => store.notices.find((n) => n.id === id) ?? []))
</script>

<div class="toasts" role="status">
  {#each shown as n (n.id)}
    <div class={['toast', n.kind]} transition:side animate:flip={glide()}>
      <button class="open" onclick={() => store.openNotice(n)}><Icon name={n.kind} /><span><b>{noticeLabel[n.kind]}</b>{#if n.session}<small>{store.get(n.session)?.title}</small>{/if}<em>{n.text}</em></span></button>
      <button class="icon" aria-label="Dismiss" onclick={() => store.dropToast(n.id)}><Icon name="close" /></button>
    </div>
  {/each}
</div>

<style>
  .toasts { position: absolute; right: 16px; bottom: 16px; z-index: 25; display: grid; gap: 8px; width: min(350px, calc(100% - 32px)); }
  .toast { display: flex; align-items: flex-start; background: var(--panel); border: 1px solid var(--line); border-radius: calc(var(--r) + 2px); box-shadow: 0 10px 30px rgb(0 0 0 / .18); padding: 6px; --tone: var(--accent); }
  .needs, .conflict, .limit { --tone: var(--wait); } .done { --tone: var(--add); } .failed { --tone: var(--del); }
  .open { flex: 1; display: flex; gap: 10px; text-align: left; padding: 7px 8px; font-size: 14px; line-height: 1.45; }
  .open :global(svg) { color: var(--tone); margin-top: 2px; }
  span { display: grid; } small { font-size: 13px; color: var(--dim); } em { font-style: normal; overflow-wrap: anywhere; }
</style>
