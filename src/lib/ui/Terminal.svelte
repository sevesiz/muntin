<script lang="ts">
  import { untrack } from 'svelte'
  import { tabOf } from '../live.svelte'
  import { store } from '../store.svelte'
  import { prefs } from '../settings.svelte'
  import { themes } from '../themes'
  import { paintTerminal, showTerminal } from '../terminals'
  import type { Session } from '../types'
  let { s, bare = false, card = false }: { s: Session; /** Without the line above it, and always with the keyboard. */ bare?: boolean; /** Above the message box, which has the line above it. */ card?: boolean } = $props()
  const tab = $derived(tabOf(s.id))
  const dark = $derived((themes[prefs.palette] ?? themes.muntin).dark)
  /** The pane in use gets the keyboard, unless something elsewhere has it. */
  function mayFocus(el: HTMLElement) {
    const has = document.activeElement as HTMLTextAreaElement | null, host = el.closest('.panel, section.pane')
    if (has && has !== document.body && !host?.contains(has)) return false
    // It appears while someone writes: what they type next isn't meant for it.
    if (card && has?.value) return false
    const c = store.peek ? store.peek.cell : store.cells[store.at]
    return c?.kind === 'session' && c.id === s.id
  }
  $effect(() => { if (tab) paintTerminal(tab, dark[0], dark[3]) })
</script>

{#if !bare && !card}<div class="bar"><span>{s.blocked ?? (s.run === 'starting' ? 'Starting Claude Code' : 'Claude Code in the terminal')}</span><button onclick={() => store.driver?.terminal(s.id)}>Back to conversation</button></div>{/if}
{#key tab}
  <div class="term" data-tab={tab} style:background={dark[0]} {@attach (el) => (tab ? untrack(() => showTerminal(tab, el, bare || mayFocus(el))) : undefined)}></div>
{/key}

<style>
  .bar { display: flex; justify-content: space-between; gap: 12px; padding: 6px 16px; font-size: 13.5px; color: var(--dim); flex: none; }
  button { color: var(--ink); font-weight: 600; white-space: nowrap; } button:hover { text-decoration: underline; }
  .term { flex: 1; min-height: 0; padding: 10px 0 6px 12px; overflow: hidden; }
</style>
