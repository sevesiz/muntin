<!-- The questions and answers of the session in use, newest first. A row goes to its place in the conversation. -->
<script lang="ts">
  import { changed, exchanges, gist, parts, tally, asked, clock, type Exchange } from '../exchange'
  import { store } from '../store.svelte'
  import Blocks from './Blocks.svelte'
  import Icon from './Icon.svelte'
  const s = $derived(store.current)
  let q = $state(''), open = $state<Record<string, boolean>>({}), loading = $state(false)
  let before: Exchange[] = []
  const all = $derived((before = exchanges(s?.turns ?? [], before)).filter((e) => e.ask))
  const list = $derived.by(() => {
    const find = q.trim().toLowerCase()
    const has = (e: Exchange) => [e.ask!, ...e.rest].some((t) => t.blocks.some((b) => b.t === 'p' && b.text.toLowerCase().includes(find)))
    return (find ? all.filter(has) : all).toReversed()
  })
  async function earlier() { if (!s) return; loading = true; await store.driver?.earlier(s.id); loading = false }
</script>

{#if s}
  <div class="top"><b>{s.title}</b><input class="field" id="chat-q" aria-label="Search this conversation" placeholder="Search {all.length} questions and answers" bind:value={q} /></div>
  <div class="scroll body">
    {#each list as e (e.id)}
      {const p = $derived(parts(e.rest))}
      {const files = $derived(changed(p.steps).length)}
      <div class="row">
        <div class="line">
          <button class="main" title="Go to it in the conversation" onclick={() => store.goTo(s.id, e.id)}><b>{asked(e)}</b>{#if !open[e.id]}<span>{gist(p.answer) || p.notes.at(-1) || (p.steps.length ? tally(p.steps) : 'No answer yet')}</span>{/if}<small>{[clock(e.ask?.at), files && `${files} ${files === 1 ? 'file' : 'files'} changed`].filter(Boolean).join(', ')}</small></button>
          <button class="icon" aria-label="{open[e.id] ? 'Hide' : 'Read'} the answer here" title="{open[e.id] ? 'Hide' : 'Read'} the answer here" aria-expanded={!!open[e.id]} onclick={() => (open[e.id] = !open[e.id])}><Icon name={open[e.id] ? 'down' : 'right'} /></button>
        </div>
        {#if open[e.id]}<div class="answer">{#if p.steps.length}<small>{tally(p.steps)}</small>{/if}<Blocks blocks={p.answer} session={s.id} /></div>{/if}
      </div>
    {:else}<p>{q ? `Nothing here matches “${q}”.` : 'Your questions appear here.'}</p>{/each}
    {#if s.more}<button class="btn more" disabled={loading} onclick={earlier}>{loading ? 'Loading' : 'Load earlier questions'}</button>{/if}
  </div>
{:else}<p>Open a session to see its questions and answers.</p>{/if}

<style>
  .top { display: grid; gap: 7px; padding: 2px 12px 8px 16px; flex: none; font-size: 13.5px; } .top b { font-weight: 550; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .field { width: 100%; min-height: 32px; }
  .body { flex: 1; min-height: 0; padding: 0 8px 12px; font-size: 14px; }
  .row { border-bottom: 1px solid var(--line); } .line { display: flex; align-items: flex-start; }
  .main { flex: 1; display: grid; gap: 1px; padding: 8px; border-radius: var(--r); text-align: left; line-height: 1.42; } .main:hover { background: var(--soft); }
  .main b { font-weight: 600; } .main b, .main span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; } .main span { color: var(--dim); }
  small { font-size: 12.5px; color: var(--dim); } .icon { margin-top: 5px; } .icon :global(svg) { width: 13px; height: 13px; }
  .answer { padding: 0 8px 4px; } .answer small { display: block; margin-bottom: 6px; }
  .more { width: calc(100% - 16px); margin: 12px 8px 0; } p { margin: 12px 16px; color: var(--dim); font-size: 14px; } .body p { margin: 12px 8px; }
</style>
