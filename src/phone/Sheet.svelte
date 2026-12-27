<!-- What a session waits for, over the overview. -->
<script lang="ts">
  import Drawer from './Drawer.svelte'
  import Wants from './Wants.svelte'
  import { link } from './link.svelte'
  import type { Row, Want } from '../lib/phone'
  let { row, want, onclose }: { row: Row; want: Want; onclose: () => void } = $props()
  /** The overview has only the first words of it. */
  let whole = $state.raw<Want>(), problem = $state('')
  $effect(() => { const { request } = want; void link.ask<{ want?: Want }>('want', { session: row.id }).then((a) => { if (a.want?.request === request) whole = a.want; problem = '' }, (e) => { problem = String(e) }) })
</script>

<Drawer title={row.name} sub="{row.place}{row.codex ? ', Codex' : ''}" {onclose}>
  {#if row.asked}<section><h3>You asked</h3><p class="clamp">{row.asked}</p></section>{/if}
  {#if row.last && want.kind !== 'plan'}<section><h3>{row.codex ? 'Codex' : 'Claude'} said</h3><p class="clamp">{row.last}</p></section>{/if}
  {#if whole?.request === want.request}<Wants want={whole} session={row.id} codex={row.codex} />{:else}<p>{problem || want.text}</p>{/if}
  <button class="btn" onclick={() => { link.go({ session: row.id }); onclose() }}>Open the session</button>
</Drawer>

<style>
  h3 { margin: 0; font-size: 14.5px; color: var(--dim); } p { margin: 2px 0 0; overflow-wrap: anywhere; } .clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
</style>
