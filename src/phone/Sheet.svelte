<!-- What a session waits for, over the overview. -->
<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte'
  import Wants from './Wants.svelte'
  import { link } from './link.svelte'
  import type { Row, Want } from '../lib/phone'
  let { row, want, onclose }: { row: Row; want: Want; onclose: () => void } = $props()
  /** The overview has only the first words of it. */
  let whole = $state.raw<Want>(), problem = $state('')
  $effect(() => { const { request } = want; void link.ask<{ want?: Want }>('want', { session: row.id }).then((a) => { if (a.want?.request === request) whole = a.want; problem = '' }, (e) => { problem = String(e) }) })
  const show = (el: HTMLDialogElement) => { el.showModal(); return () => el.close() }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog {@attach show} aria-label={row.name} oncancel={onclose} onclick={(e) => { if (e.target === e.currentTarget) onclose() }}>
  <div>
    <header><div><h2>{row.name}</h2><p>{row.place}{row.codex ? ', Codex' : ''}</p></div><button class="icon" aria-label="Close" onclick={onclose}><Icon name="close" /></button></header>
    {#if row.asked}<section><h3>You asked</h3><p class="clamp">{row.asked}</p></section>{/if}
    {#if row.last && want.kind !== 'plan'}<section><h3>{row.codex ? 'Codex' : 'Claude'} said</h3><p class="clamp">{row.last}</p></section>{/if}
    {#if whole?.request === want.request}<Wants want={whole} session={row.id} codex={row.codex} />{:else}<p>{problem || want.text}</p>{/if}
    <button class="btn" onclick={() => { link.go({ session: row.id }); onclose() }}>Open the session</button>
  </div>
</dialog>

<style>
  dialog { width: 100%; max-width: 640px; max-height: 88dvh; margin: auto auto 0; padding: 0; border: 0; border-radius: 20px 20px 0 0; background: var(--bg); color: var(--ink); font: inherit; overflow-y: auto; animation: up .18s ease-out; } dialog::backdrop { background: rgb(0 0 0 / .42); } @keyframes up { from { translate: 0 30px; } }
  dialog > div { display: flex; flex-direction: column; gap: 16px; padding: 16px 18px max(18px, env(safe-area-inset-bottom)); } header { display: flex; gap: 8px; } header div { flex: 1; } h2 { margin: 6px 0 0; font-size: 23px; line-height: 1.18; overflow-wrap: anywhere; } header p { font-size: 15px; color: var(--dim); }
  .icon { width: 44px; height: 44px; margin-right: -10px; } h3 { margin: 0; font-size: 14.5px; color: var(--dim); } p { margin: 2px 0 0; overflow-wrap: anywhere; } .clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
  .btn { min-height: 50px; border-radius: 10px; font-size: 16px; }
</style>
