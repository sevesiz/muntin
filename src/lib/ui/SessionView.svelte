<script lang="ts">
  import { about, store } from '../store.svelte'
  import { activity } from '../activity'
  import { prefs } from '../settings.svelte'
  import { stick } from '../stick.svelte'
  import { turnText, type Session } from '../types'
  import { flip } from 'svelte/animate'
  import { glide, side } from '../motion'
  import AgentTile from './AgentTile.svelte'
  import Blocks from './Blocks.svelte'
  import Composer from './Composer.svelte'
  import Doing from './Doing.svelte'
  import Raw from './Raw.svelte'
  import Suggest from './Suggest.svelte'
  import Status from './Status.svelte'
  import TurnActions from './TurnActions.svelte'
  /** `front`: this is the pane in use. The others show what is going on in them instead of a message box. */
  let { s, dense = false, autofocus = false, front = true }: { s: Session; dense?: boolean; autofocus?: boolean; front?: boolean } = $props()
  let w = $state(0)
  const agents = $derived(store.agentsOf(s.id))
  const rail = $derived(front && agents.length > 0 && prefs.agentSide !== 'off' && w >= 760)
  /** Without work or agents there is nothing here that the conversation doesn't already show. */
  const below = $derived(!front && (agents.length > 0 || (store.busy(s) && activity(s).log.length > 0)))
  /** Messages that arrive later rise in. The ones that were there on opening don't. */
  let settled = $state(false)
  $effect(() => { if (s.loaded !== false && s.turns.length) { const t = setTimeout(() => (settled = true), 600); return () => clearTimeout(t) } })
  const last = $derived(s.turns.findLast((t) => t.role === 'user'))
  /** Pasted images reach Claude as files. Show that there was an image, not where it was saved. */
  const images = /^.*[\\/]muntin-images[\\/][\w-]+\.\w+$/gm
</script>

{#snippet said(text: string)}
  {const n = $derived(text.match(images)?.length ?? 0)}
  {const rest = $derived(text.replace(images, '').trim())}
  {#if rest}<p>{rest}</p>{/if}
  {#if n}<span class="pic">{n === 1 ? 'Image attached' : `${n} images attached`}</span>{/if}
{/snippet}

{#if store.raw[s.id]}<Raw {s} />{:else}
<div class={['split', prefs.agentSide]} bind:clientWidth={w}>
{#if rail}<aside class="scroll" aria-label="Agents">{#each agents as a (a.id)}<div animate:flip={glide()} transition:side={{ x: prefs.agentSide === 'left' ? -20 : 20 }}><AgentTile {a} /></div>{/each}</aside>{/if}
<div class="col">
  <div class="scroll talk" data-session={s.id} {@attach stick(() => [s.turns, s.queued?.length, s.ask, s.suggested, below])}>
    <article class={{ dense, settled }}>
      {#if s.more}<button class="btn more" onclick={() => store.driver?.earlier(s.id)}>Show earlier messages</button>{/if}
      {#if s.fresh && !s.turns.length && !s.queued?.length}<p class="note">New session in {s.folder}. Claude Code starts when you send a message.</p>{/if}
      {#if s.unreadable && !s.turns.length}<p class="note">Muntin can’t read this conversation. This version of Claude Code may store it differently. The terminal still works.</p>{/if}
      {#each s.turns as t (t.id)}
        {#if t.role === 'user'}
          <div class="you">
            {#each t.images ?? [] as src}<img {src} alt="Attached" />{/each}
            {#each t.blocks as b}{#if b.t === 'p'}{@render said(b.text)}{/if}{/each}
          </div>
        {:else if t.role === 'note'}
          {#each t.blocks as b}{#if b.t === 'p'}<p class="note">{b.text}</p>{/if}{/each}
        {:else}
          <Blocks blocks={t.blocks} session={s.id} />
          <TurnActions turn={t} session={s.id} />
        {/if}
      {/each}
      {#each s.queued ?? [] as q}<div class="you sent">{@render said(q)}</div>{/each}
      {#if s.asks?.length}<p class="note">{s.asks.length} more {s.asks.length === 1 ? 'request' : 'requests'} after this one</p>{/if}
      {#if s.ask}{#key s.ask.request}<Blocks blocks={s.ask.blocks} session={s.id} />{/key}{/if}
      {#if s.suggested?.length}<Suggest {s} />{/if}
      {#if s.status === 'running'}<p class="busy"><Status {s} /></p>{/if}
    </article>
  </div>
  {#if below}
    <div class="now scroll" aria-label="Current work">
      {#if s.status === 'running' || s.run === 'elsewhere'}<Doing {s} />{/if}
      {#if agents.length}<div class="tiles">{#each agents as a (a.id)}<AgentTile {a} lines={1} />{/each}</div>{/if}
    </div>
  {:else if front && agents.length && !rail}
    <div class="chips scroll" aria-label="Agents">{#each agents as a (a.id)}<button class={{ on: a.status === 'running' }} onclick={(e) => store.openAgent(a.id, e.currentTarget.getBoundingClientRect())}>{a.title}</button>{/each}</div>
  {/if}
  <div class={['foot', { dense }]}>
    {#if s.parent}<div class="other"><span>This agent works for “{store.get(s.parent)?.title}” and reports there. Write to that session to steer it.</span><button class="btn" onclick={() => { store.peek = null; store.show(s.parent!, 'replace') }}>Go to session</button></div>
    {:else if s.run === 'elsewhere'}<div class="other"><span>This session is open in another terminal. New messages appear here as they’re saved.</span><button class="btn" onclick={() => store.driver?.copy(s.id)}>Continue in a copy</button></div>
    {:else}
      {#if s.signedOut}<div class="other out"><span>{about.signedOut ? 'Claude Code is signed out, so your message wasn’t answered.' : 'You’re signed in again.'}</span><span class="acts">{#if about.signedOut}<button class="btn go" onclick={() => store.driver?.signIn(s.id)}>Sign in</button>{/if}{#if last}<button class="btn" onclick={() => store.driver?.send(s.id, turnText(last), [])}>Send again</button>{/if}</span></div>{/if}
      <Composer session={s.id} {autofocus} />{/if}
  </div>
</div>
</div>
{/if}

<style>
  .split { flex: 1; min-height: 0; display: flex; } .split.right { flex-direction: row-reverse; }
  .col { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  aside { flex: 0 0 clamp(230px, 27%, 320px); display: flex; flex-direction: column; gap: 8px; padding: 10px; }
  .now { flex: none; max-height: 52%; display: grid; gap: 9px; margin: 0 10px 8px; padding: 10px 12px; border-radius: var(--r); background: var(--soft); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 7px; }
  .chips { flex: none; display: flex; gap: 6px; padding: 0 12px 8px; }
  .chips button { flex: none; max-width: 210px; padding: 3px 10px; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border: 1px solid var(--line); border-radius: 6px; color: var(--dim); }
  .chips .on { color: var(--ink); border-color: var(--accent); }
  .talk { flex: 1; min-height: 0; }
  article { max-width: 740px; margin: 0 auto; padding: 24px 28px 32px; font-size: var(--text, 16px); }
  article > :global(*) { transition: opacity .25s, translate .25s cubic-bezier(.2,.8,.2,1); }
  .settled > :global(*) { @starting-style { opacity: 0; translate: 0 8px; } }
  .you { margin: 0 0 18px; font-size: 1.44em; line-height: 1.32; font-weight: 680; letter-spacing: -.012em; text-wrap: pretty; }
  .you:not(:first-child) { margin-top: 38px; padding-top: 30px; border-top: 1px solid var(--line); }
  .you p { margin: 0 0 8px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .you p + p { font-size: var(--text, 16px); line-height: 1.6; font-weight: 420; letter-spacing: 0; padding: 12px 16px; background: var(--soft); border-radius: var(--r); }
  .you img { max-height: 180px; max-width: 100%; border-radius: var(--r); display: block; margin-bottom: 10px; }
  .pic { font: 14px var(--font); color: var(--dim); }
  .note { margin: 0 0 18px; color: var(--dim); font-size: .92em; white-space: pre-wrap; overflow-wrap: anywhere; }
  .more { display: block; margin: 0 auto 24px; }
  .sent { opacity: .6; }
  .other { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 10px 14px; border-radius: calc(var(--r) + 4px); background: var(--soft); font-size: 14px; color: var(--dim); } .other span { flex: 1 1 240px; }
  .out { margin-bottom: 8px; } .out > :first-child { flex: 1 1 260px; } .acts { display: flex; gap: 8px; }
  .busy { margin-top: 18px; }
  .foot { width: 100%; max-width: 740px; margin: 0 auto; padding: 0 20px 18px; }
  .dense { font-size: calc(var(--text, 16px) - 1px); }
  article.dense { padding: 14px 18px 20px; }
  .dense .you { font-size: 1.2em; }
  .dense .you:not(:first-child) { margin-top: 24px; padding-top: 20px; }
  .foot.dense { padding: 0 10px 10px; }
</style>
