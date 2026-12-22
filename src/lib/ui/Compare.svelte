<!-- One prompt, several models, side by side. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { untrack } from 'svelte'
  import { fade, pop } from '../motion'
  import { haikuPlans, sessionChoices } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base } from '../types'
  let models = $state<string[]>(['opus', 'sonnet'])
  let how = $state<'plan' | 'ask' | 'worktree'>('plan')
  // Kept from when it opened: the store lets go of it before the closing animation ends.
  const c = untrack(() => store.compare!)
  const flip = (m: string) => (models = models.includes(m) ? models.filter((x) => x !== m) : [...models, m])
  const focus = (el: HTMLTextAreaElement) => el.focus()
  function start(e: SubmitEvent) { e.preventDefault(); store.runCompare(c.folder, c.text.trim(), models, how === 'plan' ? { mode: 'plan' } : how === 'ask' ? { mode: 'manual' } : { worktree: true }) }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.compare = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Ask several models"><form onsubmit={start}>
    <h2>Ask several models</h2>
    <p>Each model answers in its own new session in {base(c.folder)}, side by side.</p>
    <textarea id="cmp-text" rows="5" aria-label="Prompt" placeholder="Prompt" bind:value={c.text} {@attach focus}></textarea>
    <div class="checks" role="group" aria-label="Models">{#each sessionChoices.model.slice(1) as [m, name] (m)}<label><input type="checkbox" checked={models.includes(m)} onchange={() => flip(m)} />{name}</label>{/each}</div>
    <div class="checks" role="group" aria-label="Edits">
      <label><input type="radio" name="how" value="plan" bind:group={how} />Plan only, no edits</label>
      <label><input type="radio" name="how" value="ask" bind:group={how} />Ask before each edit</label>
      <label><input type="radio" name="how" value="worktree" bind:group={how} />Edit, each in its own Git worktree</label>
    </div>
    <small>Every model uses your limits.{#if how === 'plan' && models.includes('haiku')} {haikuPlans}{/if}</small>
    <div class="acts"><button class="btn go" disabled={!c.text.trim() || models.length < 2}>Ask {models.length} models</button><button class="btn" type="button" onclick={() => (store.compare = null)}>Cancel</button></div>
  </form></div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(560px, 100%); }
  form { display: grid; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); }
  h2 { margin: 0; font-size: 18px; } p { margin: -6px 0 0; } p, small { color: var(--dim); font-size: 14px; }
  textarea { resize: vertical; padding: 9px 11px; border: 1px solid var(--line); border-radius: var(--r); background: var(--bg); line-height: 1.5; }
  .checks { display: flex; flex-wrap: wrap; gap: 6px 18px; } label { display: flex; align-items: center; gap: 7px; font-size: 14.5px; } input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); }
  .acts { display: flex; gap: 8px; }
</style>
