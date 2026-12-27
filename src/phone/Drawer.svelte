<!-- Comes up from below, over the page. -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from '../lib/ui/Icon.svelte'
  let { title, sub = '', onclose, children }: { title: string; sub?: string; onclose: () => void; children: Snippet } = $props()
  const show = (el: HTMLDialogElement) => { el.showModal(); return () => el.close() }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog {@attach show} aria-label={title} oncancel={onclose} onclick={(e) => { if (e.target === e.currentTarget) onclose() }}>
  <div>
    <header><div><h2>{title}</h2>{#if sub}<p>{sub}</p>{/if}</div><button class="icon" aria-label="Close" onclick={onclose}><Icon name="close" /></button></header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog { width: 100%; max-width: 640px; max-height: 88dvh; margin: auto auto 0; padding: 0; border: 0; border-radius: 20px 20px 0 0; background: var(--bg); color: var(--ink); font: inherit; overflow-y: auto; animation: up .18s ease-out; } dialog::backdrop { background: rgb(0 0 0 / .42); } @keyframes up { from { translate: 0 30px; } }
  dialog > div { display: flex; flex-direction: column; gap: 16px; padding: 16px 18px max(18px, env(safe-area-inset-bottom)); } header { display: flex; gap: 8px; } header div { flex: 1; } h2 { margin: 6px 0 0; font-size: 23px; line-height: 1.18; overflow-wrap: anywhere; } p { margin: 2px 0 0; font-size: 15px; color: var(--dim); }
  .icon { width: 44px; height: 44px; margin-right: -10px; } dialog :global(.btn) { min-height: 50px; border-radius: 10px; font-size: 16px; }
</style>
