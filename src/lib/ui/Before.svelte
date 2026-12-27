<!-- What the user decides before Claude Code starts in a folder. Nothing is chosen for them without the button. -->
<script lang="ts">
  import { store } from '../store.svelte'
  import type { Before, Session } from '../types'
  let { s, b }: { s: Session; b: Before } = $props()
  let off = $state<Record<string, boolean>>({})
  const said = { hooks: 'commands that run by themselves (hooks)', rules: 'commands that Claude may run without asking', servers: 'servers that Claude can use' }
  const brings = $derived(b.brings.map((k) => said[k]))
  const list = $derived(brings.length > 1 ? `${brings.slice(0, -1).join(', ')} and ${brings.at(-1)}` : brings[0])
  const answer = (yes: string[] | null) => { if (store.driver) store.driver.begin(s.id, yes); else Object.assign(s, { before: undefined, blocked: undefined, status: 'idle' }) }
</script>

<form aria-label={b.trusted ? 'Servers of this folder' : 'Trust this folder'} onsubmit={(e) => { e.preventDefault(); answer(b.servers.map((x) => x.name).filter((n) => !off[n])) }}>
  <div class="scroll">
    {#if b.trusted}<h3>Which servers may start?</h3><p>This folder names servers for Claude. A server can run code on this computer.</p>
    {:else}<h3>Do you trust this folder?</h3><p class="path">{b.root}</p><p>Claude Code will read, change and run files here{list ? `. The folder brings ${list}` : ''}. Say yes only if you know where it comes from.</p>{/if}
    {#if b.servers.length}
      <fieldset><legend>{b.trusted ? 'Servers' : 'Servers that may start'}</legend>
        {#each b.servers as x (x.name)}<label><input type="checkbox" checked={!off[x.name]} onchange={(e) => (off[x.name] = !e.currentTarget.checked)} /><span><b>{x.name}</b>{#if x.what}<small>{x.what}</small>{/if}</span></label>{/each}
      </fieldset>
    {/if}
  </div>
  <div class="acts"><button class="btn go">{b.trusted ? 'Start' : 'Trust and start'}</button><button type="button" class="btn" onclick={() => answer(null)}>Don’t start</button></div>
</form>

<style>
  form { display: flex; flex-direction: column; gap: 12px; max-height: max(190px, calc(var(--high, 90vh) * .62)); margin-bottom: 8px; padding: 13px 16px 14px; border: 1.5px solid var(--wait); border-radius: calc(var(--r) + 4px); background: var(--panel); font-size: 14.5px; }
  .scroll { display: grid; gap: 6px; min-height: 0; } h3 { margin: 0; font-size: 15.5px; } p { margin: 0; color: var(--dim); overflow-wrap: anywhere; } .path { font: 13px/1.5 var(--mono); color: var(--ink); user-select: text; }
  fieldset { display: grid; min-width: 0; margin: 4px 0 0; padding: 0; border: 0; } legend { padding: 0 0 3px; font-weight: 600; }
  label { display: flex; align-items: flex-start; gap: 10px; padding: 6px 8px; border-radius: 8px; cursor: pointer; } label:hover { background: var(--soft); }
  input { flex: none; width: 16px; height: 16px; margin: 3px 0 0; accent-color: var(--accent); } span { display: grid; min-width: 0; overflow-wrap: anywhere; } b { font-weight: 600; } small { font: 12.5px/1.5 var(--mono); color: var(--dim); }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
