<!-- Sessions that Claude suggests. The first messages can be read and changed, and nothing starts by itself. -->
<script lang="ts">
  import { glide, pop } from '../motion'
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  import { flip } from 'svelte/animate'
  let { s }: { s: Session } = $props()
  const list = $derived(s.suggested ?? [])
  const n = $derived(list.filter((x) => x.on && x.prompt.trim()).length)
</script>

<section aria-label="Suggested sessions" transition:pop>
  <h4>{list.length === 1 ? 'Claude suggests a new session' : `Claude suggests ${list.length} sessions`}</h4>
  {#each list as x, i (x.id)}
    <div class={['one', { off: !x.on }]} style:--i={i} animate:flip={glide()}>
      <input type="checkbox" aria-label="Start {x.title}" bind:checked={x.on} />
      <details><summary><b>{x.title}</b><small>{[x.model && x.model[0]!.toUpperCase() + x.model.slice(1), x.worktree && 'own worktree'].filter(Boolean).join(', ')}</small></summary>
        <textarea class="field" id="sug-{x.id}" aria-label="First message for {x.title}" rows="7" bind:value={x.prompt}></textarea>
        <label><input type="checkbox" bind:checked={x.worktree} /> Work in its own Git worktree</label></details>
    </div>
  {/each}
  <div class="acts"><button class="btn go" disabled={!n} onclick={() => store.startSuggested(s.id)}>{list.length === 1 ? 'Start' : `Start ${n}`}</button><button class="btn" onclick={() => (s.suggested = undefined)}>Dismiss</button></div>
</section>

<style>
  section { margin: 12px 0 16px; padding: 14px; border: 1.5px solid var(--accent); border-radius: var(--r); background: var(--panel); font-size: 14.5px; }
  h4 { margin: 0 0 8px; font-size: 15px; font-weight: 650; }
  .one { display: flex; gap: 10px; align-items: flex-start; padding: 7px 0; border-top: 1px solid var(--line); transition: opacity .15s; } .off { opacity: .55; }
  input { width: 16px; height: 16px; margin: 4px 0 0; accent-color: var(--accent); flex: none; } label input { margin: 0; }
  details { flex: 1; } summary { cursor: pointer; } small { margin-left: 8px; color: var(--dim); font-size: 13px; }
  textarea { width: 100%; margin: 8px 0; padding: 8px 10px; line-height: 1.5; resize: vertical; } label { display: flex; align-items: center; gap: 8px; font-size: 13.5px; }
  .acts { display: flex; gap: 8px; margin-top: 10px; }
</style>
