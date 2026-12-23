<!-- One prompt, several models, side by side. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { untrack } from 'svelte'
  import { fade, pop } from '../motion'
  import { codexChoices, haikuPlans, sessionChoices } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base, type Choice } from '../types'
  const groups = $derived<[string, Choice[]][]>([
    ['Claude Code', sessionChoices.model.slice(1).map(([model, name]) => ({ agent: 'claude', model, name }))],
    // The list holds more than an account may use, so the default from Codex's own settings comes first.
    ...(store.codex.on ? [['Codex', codexChoices.model.map(([model, name]) => ({ agent: 'codex', model, name: model ? name : 'Your default' }))] as [string, Choice[]]] : []),
  ])
  const key = (p: Choice) => `${p.agent} ${p.model}`
  let models = $state<string[]>(untrack(() => ['claude opus', groups[1] ? key(groups[1][1][0]!) : 'claude sonnet']))
  const picks = $derived(groups.flatMap(([, l]) => l).filter((p) => models.includes(key(p))))
  let how = $state<'plan' | 'ask' | 'worktree'>('plan')
  // Kept from when it opened: the store lets go of it before the closing animation ends.
  const c = untrack(() => store.compare!)
  const flip = (m: string) => (models = models.includes(m) ? models.filter((x) => x !== m) : [...models, m])
  const focus = (el: HTMLTextAreaElement) => el.focus()
  function start(e: SubmitEvent) { e.preventDefault(); store.runCompare(c.folder, c.text.trim(), $state.snapshot(picks), how) }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.compare = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Ask several models"><form onsubmit={start}>
    <h2>Ask several models</h2>
    <p>Each model answers in its own new session in {base(c.folder)}, side by side.</p>
    <textarea id="cmp-text" rows="5" aria-label="Prompt" placeholder="Prompt" bind:value={c.text} {@attach focus}></textarea>
    {#each groups as [maker, list] (maker)}<div class="checks" role="group" aria-label="{maker} models">{#if groups.length > 1}<b>{maker}</b>{/if}{#each list as p (key(p))}<label><input type="checkbox" checked={models.includes(key(p))} onchange={() => flip(key(p))} />{p.name}</label>{/each}</div>{/each}
    <div class="checks" role="group" aria-label="Edits">
      <label><input type="radio" name="how" value="plan" bind:group={how} />Plan only, no edits</label>
      <label><input type="radio" name="how" value="ask" bind:group={how} />Ask before each edit</label>
      <label><input type="radio" name="how" value="worktree" bind:group={how} />Edit, each in its own Git worktree</label>
    </div>
    <small>Every model uses your limits{groups.length > 1 ? ' with its maker' : ''}.{#if how === 'worktree' && picks.some((p) => p.agent === 'codex')} Codex’s worktrees are kept in .muntin\worktrees in your user folder until you remove them.{/if}{#if how === 'plan' && models.includes('claude haiku')} {haikuPlans}{/if}</small>
    <div class="acts"><button class="btn go" disabled={!c.text.trim() || picks.length < 2}>Ask {picks.length} models</button><button class="btn" type="button" onclick={() => (store.compare = null)}>Cancel</button></div>
  </form></div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(560px, 100%); }
  form { display: grid; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); }
  h2 { margin: 0; font-size: 18px; } p { margin: -6px 0 0; } p, small { color: var(--dim); font-size: 14px; }
  textarea { resize: vertical; padding: 9px 11px; border: 1px solid var(--line); border-radius: var(--r); background: var(--bg); line-height: 1.5; }
  b { flex: 0 0 100%; font-size: 13.5px; font-weight: 600; color: var(--dim); margin-bottom: -2px; }
  .checks { display: flex; flex-wrap: wrap; gap: 6px 18px; } label { display: flex; align-items: center; gap: 7px; font-size: 14.5px; } input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); }
  .acts { display: flex; gap: 8px; }
</style>
