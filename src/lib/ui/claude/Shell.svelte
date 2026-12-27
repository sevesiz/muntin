<!-- The frame of a window that stands in for one of Claude Code's screens. -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { backdrop } from '../../backdrop'
  import { fade, pop } from '../../motion'
  import { store } from '../../store.svelte'
  import Icon from '../Icon.svelte'
  const { id, title, about, command, error = '', busy = '', note = '', wide = false, children, acts }: { id: string; title: string; about?: string; /** The same in the terminal. */ command?: string; error?: string; /** What it waits for. */ busy?: string; note?: string; wide?: boolean; children?: Snippet; acts?: Snippet } = $props()
  const s = $derived(store.get(id)), close = () => (store.menu = null)
  const why = $derived(!store.driver ? 'This needs the desktop app.' : s?.run === 'elsewhere' ? 'This session is open in another terminal.' : s?.status === 'running' ? 'The terminal is free when the reply has finished.' : s?.status === 'waiting' ? 'Answer Claude first.' : '')
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(close)}>
  <div class={['box', { wide }]} transition:pop|global role="dialog" aria-modal="true" aria-label={title} tabindex="-1" {@attach focus}>
    <h2>{title}</h2>
    {#if about}<p>{about}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if busy}<p role="status">{busy}…</p>{:else}{@render children?.()}{/if}
    <div class="acts">
      {@render acts?.()}<button class="btn" onclick={close}>Close</button>{#if note}<span role="status">{note}</span>{/if}
      {#if command}<button class="link" disabled={!!why} title={why || `Runs ${command} in Claude Code’s own screen`} onclick={() => { close(); store.driver?.command(id, command) }}><Icon name="terminal" />In the terminal</button>{/if}
    </div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(600px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  .wide { width: min(720px, 100%); }
  h2 { margin: 0; font-size: 18px; } p { margin: 0; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .error { color: var(--del); white-space: pre-line; }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .acts span { color: var(--dim); font-size: 13.5px; }
  .link { display: flex; align-items: center; gap: 6px; margin-left: auto; padding-left: 12px; font-size: 13.5px; color: var(--dim); } .link:hover:enabled { color: var(--ink); text-decoration: underline; } .link:disabled { opacity: .5; cursor: default; }
  .box :global(.list) { margin: 0 -10px; min-height: 0; } .box :global(h3) { margin: 10px 10px 2px; font-size: 13.5px; font-weight: 600; color: var(--dim); } .box :global(small) { font-size: 13.5px; color: var(--dim); overflow-wrap: anywhere; } .box :global(b) { font-weight: 550; overflow-wrap: anywhere; }
  .box :global(.row) { display: flex; align-items: flex-start; gap: 10px; padding: 7px 10px; border-radius: 8px; font-size: 14.5px; } .box :global(.row:hover) { background: var(--soft); } .box :global(.row .btn) { flex: none; min-height: 28px; padding: 0 10px; font-size: 13.5px; } .box :global(.what) { flex: 1; min-width: 0; display: grid; gap: 2px; padding-top: 2px; text-align: left; }
  .box :global(.none) { padding: 4px 10px; } .box :global(.none), .box :global(.hint) { margin: 0; color: var(--dim); font-size: 14px; }
  .box :global(.pick2) { display: flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 10px; } .box :global(.pick2 button) { flex: 1; min-height: 32px; padding: 0 12px; border-radius: 7px; font-size: 14px; white-space: nowrap; } .box :global(.pick2 button:hover) { background: var(--soft); } .box :global(.pick2 [aria-pressed=true]) { background: var(--accent); color: var(--accent-ink); font-weight: 600; }
  .box :global(input[type=checkbox]) { flex: none; margin-top: 5px; } .box :global(code) { font: 13px/1.6 var(--mono); overflow-wrap: anywhere; }
</style>
