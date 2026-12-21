<!-- Every running session at a glance. Requests can be answered here. -->
<script lang="ts">
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  import Blocks from './Blocks.svelte'
  import { flip } from 'svelte/animate'
  import { glide, pop } from '../motion'
  import Doing from './Doing.svelte'
  const open = $derived(store.sessions.filter((s) => s.awake || s.status !== 'idle'))
  const groups = $derived([
    ['Needs you', open.filter((s) => s.status === 'waiting')],
    ['Working', open.filter((s) => s.status !== 'waiting' && store.busy(s))],
    ['Ready', open.filter((s) => s.status !== 'waiting' && !store.busy(s))],
  ] as [string, Session[]][])
  const request = (s: Session) => (s.ask?.blocks ?? s.turns.at(-1)?.blocks ?? []).filter((b) => b.t === 'ask' && !b.answer)
  const lift = (s: Session, e: MouseEvent) => store.openPeek({ kind: 'session', id: s.id }, true, (e.currentTarget as Element).getBoundingClientRect())
</script>

{#each groups as [name, list] (name)}
  {#if list.length}
    <h3>{name} <span>{list.length}</span></h3>
    <div class="cards">
      {#each list as s (s.id)}
        {const agents = $derived(store.agentsOf(s.id).filter((a) => a.status === 'running'))}
        <div class={['card', { wait: name === 'Needs you' }]} animate:flip={glide()} in:pop role="group" aria-label={s.title} oncontextmenu={(e) => store.openPanel(e, s.id)}>
          <button class="open" onclick={(e) => lift(s, e)}><b>{s.title}</b><small>{s.folder}</small></button>
          {#if name === 'Needs you'}{#if request(s).length}<Blocks blocks={request(s)} session={s.id} />{:else}<p>{s.blocked ?? 'Waiting for your choice'}</p>{/if}
          {:else}<Doing {s} lines={name === 'Working' ? 3 : 0} clamp={2} />{/if}
          <small>Context {s.context}%{agents.length ? `, ${agents.length} ${agents.length === 1 ? 'agent' : 'agents'} working` : ''}{s.run === 'elsewhere' ? ', in another terminal' : ''}</small>
        </div>
      {/each}
    </div>
  {/if}
{/each}
{#if !open.length}<p>Sessions that are running appear here.</p>{/if}

<style>
  h3 { margin: 18px 0 8px; font-size: 14px; } h3:first-child { margin-top: 0; } h3 span { color: var(--dim); font-weight: 450; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(270px, 100%), 1fr)); gap: 10px; }
  .card { display: grid; gap: 7px; align-content: start; padding: 11px 13px; border: 1px solid var(--line); border-radius: var(--r); background: var(--panel); } .wait { border-color: var(--wait); }
  .open { display: grid; text-align: left; } .open:hover b { text-decoration: underline; } b, .open small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } b { font-weight: 650; }
  small { font-size: 13px; color: var(--dim); } p { margin: 0; color: var(--dim); } .card :global(.ask) { margin: 0; border: 0; padding: 0; }
</style>
