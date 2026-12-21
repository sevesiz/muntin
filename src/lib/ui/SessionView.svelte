<script lang="ts">
  import { about, store } from '../store.svelte'
  import { stick } from '../stick.svelte'
  import { turnText, type Session } from '../types'
  import Blocks from './Blocks.svelte'
  import Composer from './Composer.svelte'
  import Raw from './Raw.svelte'
  import Status from './Status.svelte'
  import TurnActions from './TurnActions.svelte'
  let { s, dense = false, autofocus = false }: { s: Session; dense?: boolean; autofocus?: boolean } = $props()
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
  <div class="scroll talk" data-session={s.id} {@attach stick(() => [s.turns, s.queued?.length, s.ask])}>
    <article class={{ dense }}>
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
      {#if s.ask}<Blocks blocks={s.ask.blocks} session={s.id} />{/if}
      {#if s.status === 'running'}<p class="busy"><Status {s} /></p>{/if}
    </article>
  </div>
  <div class={['foot', { dense }]}>
    {#if s.run === 'elsewhere'}<div class="other"><span>This session is open in another terminal. New messages appear here as they’re saved.</span><button class="btn" onclick={() => store.driver?.copy(s.id)}>Continue in a copy</button></div>
    {:else}
      {#if s.signedOut}<div class="other out"><span>{about.signedOut ? 'Claude Code is signed out, so your message wasn’t answered.' : 'You’re signed in again.'}</span><span class="acts">{#if about.signedOut}<button class="btn go" onclick={() => store.driver?.signIn(s.id)}>Sign in</button>{/if}{#if last}<button class="btn" onclick={() => store.driver?.send(s.id, turnText(last), [])}>Send again</button>{/if}</span></div>{/if}
      <Composer session={s.id} {autofocus} />{/if}
  </div>
{/if}

<style>
  .talk { flex: 1; min-height: 0; }
  article { max-width: 740px; margin: 0 auto; padding: 24px 28px 32px; font-size: var(--text, 16px); }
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
