<script lang="ts">
  import { keys } from '../system'
  import { blocksOf } from '../pastes'
  import { about, store } from '../store.svelte'
  import { activity } from '../activity'
  import { prefs } from '../settings.svelte'
  import { tick } from 'svelte'
  import { exchanges, type Exchange } from '../exchange'
  import { stick } from '../stick.svelte'
  import { turnText, type Session } from '../types'
  import { flip } from 'svelte/animate'
  import { glide, side } from '../motion'
  import AgentTile from './AgentTile.svelte'
  import Before from './Before.svelte'
  import Blocks from './Blocks.svelte'
  import Card from './Card.svelte'
  import CloudFoot from './CloudFoot.svelte'
  import RunsOn from './RunsOn.svelte'
  import { goesUp, makeOwn, mayGoUp, own } from '../cloud.svelte'
  import CodexSignIn from './CodexSignIn.svelte'
  import Composer from './Composer.svelte'
  import ExchangeView from './Exchange.svelte'
  import Doing from './Doing.svelte'
  import Said from './Said.svelte'
  import Older from './Older.svelte'
  import Raw from './Raw.svelte'
  import Gone from './Gone.svelte'
  import Work from './Work.svelte'
  import { opener } from '../opener'
  import Suggest from './Suggest.svelte'
  import Status from './Status.svelte'
  /** `front`: this is the pane in use. The others show what is going on in them instead of a message box. */
  let { s, dense = false, autofocus = false, front = true, center = false, room = false }: { s: Session; dense?: boolean; autofocus?: boolean; front?: boolean; center?: boolean; /** The narrow chat of the manager. */ room?: boolean } = $props()
  let w = $state(0), h = $state(0)
  const away = { window: 'Another Muntin window has this session.', slow: 'Muntin is connecting to this session…', stuck: 'The program that runs this session doesn’t answer. Restarting it stops what its sessions are doing. Their conversations stay.' }
  let taking = $state(false), refused = $state('')
  async function take() { taking = true; refused = ''; try { await store.driver?.takeOver(s.id) } catch (e) { refused = String(e) } taking = false }
  const agents = $derived(store.agentsOf(s.id))
  const rail = $derived(front && agents.length > 0 && prefs.agentSide !== 'off' && w >= 760)
  /** Without work or agents there is nothing here that the conversation doesn't already show. */
  const below = $derived(!front && (agents.length > 0 || (store.busy(s) && activity(s).log.length > 0)))
  /** Messages that arrive later rise in. The ones that were there on opening don't. */
  let settled = $state(false)
  $effect(() => { if (s.loaded !== false && s.turns.length) { const t = setTimeout(() => (settled = true), 600); return () => clearTimeout(t) } })
  const last = $derived(s.turns.findLast((t) => t.role === 'user'))
  let before: Exchange[] = []
  const list = $derived((before = exchanges(s.turns, before, room)))
  /** What the reader sent last, so sending goes to the end of the conversation. */
  const sent = $derived(`${last?.id ?? ''} ${s.queued?.length ?? 0}`)
  let talk = $state<HTMLElement>(), col = $state<HTMLElement>()
  $effect(() => {
    const to = store.found
    if (to?.session !== s.id || !talk) return
    const el = [...talk.querySelectorAll<HTMLElement>('[data-exchange]')].find((x) => x.dataset.exchange === to.id)
    if (!el) return
    el.scrollIntoView({ block: 'start', behavior: 'instant' })
    store.found = null
    el.classList.remove('found'); void el.offsetWidth; el.classList.add('found')
  })
  /** On its own, a conversation sits in the middle of the window, whatever is open beside it, as far as there is room. */
  let shift = $state(0)
  $effect(() => {
    void prefs.rail
    if (!center || !col) { shift = 0; return }
    const place = () => { const r = col!.getBoundingClientRect(), free = Math.max(0, (r.width - 740) / 2); shift = Math.round(Math.max(-free, Math.min(free, innerWidth / 2 - r.left - r.width / 2))) }
    const o = new ResizeObserver(place)
    o.observe(col)
    addEventListener('resize', place)
    return () => { o.disconnect(); removeEventListener('resize', place) }
  })

  let loading = false
  /** Reads further back, and keeps the line being read where it is. */
  async function earlier(el: HTMLElement) {
    if (loading || !s?.more || !store.driver) return // A closed pane can still scroll once.
    loading = true
    const from = el.scrollHeight - el.scrollTop
    await store.driver.earlier(s.id)
    await tick()
    el.scrollTop = el.scrollHeight - from
    loading = false
  }
</script>

{#if store.raw[s.id] === true && !s.before}<Raw {s} />{:else}
<div class={['split', prefs.agentSide]} bind:clientWidth={w}>
{#if rail}<aside class="scroll" aria-label="Agents">{#each agents as a (a.id)}<div animate:flip={glide()} transition:side={{ x: prefs.agentSide === 'left' ? -20 : 20 }}><AgentTile {a} /></div>{/each}</aside>{/if}
<div class={['col', { room }]} bind:this={col} bind:clientHeight={h} style:--shift="{shift}px" style:--high="{h}px">
  {#if room}<Work room />{/if}
  <div class="scroll talk" bind:this={talk} data-session={s.id} onscroll={(e) => { if (e.currentTarget.scrollTop < 150) void earlier(e.currentTarget) }} {@attach stick(() => sent, s.id)}>
    <article class={{ dense, settled }}>
      {#if s.more}<button class="btn more" onclick={(e) => earlier(e.currentTarget.closest<HTMLElement>('.talk')!)}>Show earlier messages</button>{/if}
      {#if room && !s.turns.length && !s.queued?.length}<p class="note">Say what you want done, in any of your sessions or a new one. The manager passes it on, and tells you when something finishes or needs you.</p>
      {:else if s.fresh && !s.turns.length && !s.queued?.length}<p class="note">New session in {s.folder}. {s.agent ? 'Codex' : 'Claude Code'} starts when you send a message.</p>{#if store.driver && mayGoUp(s)}<RunsOn {s} />{/if}{/if}
      {#if s.unreadable && !s.turns.length}<p class="note">Muntin can’t read this conversation. {s.agent ? 'Its file may be damaged, or from another version of Codex.' : 'This version of Claude Code may store it differently. The terminal still works.'}</p>{/if}
      {#each list as e, i (e.id)}<ExchangeView {e} {s} {room} live={i === list.length - 1 && s.status !== 'idle'} />{/each}
      {#each s.queued ?? [] as q}<div class={['sent', { waits: s.waiting }]}><b>You{#if s.waiting}<span>Waiting for the current step</span>{:else if own(s) || goesUp(s)}<span>{s.before ? 'Waiting for your answer' : 'On its way to the cloud'}</span>{/if}</b><Said turn={{ id: 'q', role: 'user', blocks: blocksOf(q) }} /></div>{/each}
      {#if s.waiting && s.queued?.length}<div class="hold"><button onclick={() => { store.takeBack(s.id); document.getElementById(`in-${s.id}`)?.focus() }}>Edit<kbd>↑</kbd></button><button onclick={() => store.sendNow(s.id)}>Send now<kbd>{keys('Ctrl Enter')}</kbd></button></div>{/if}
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
    {#if own(s)}<CloudFoot {s} {autofocus} />
    {:else if s.cloud}<div class="other"><span>In Anthropic’s cloud, for “{store.get(s.parent!)?.title}”. You see what Claude reported there. Write to that session to steer it.</span><span class="acts"><button class="btn" onclick={() => { store.peek = null; store.show(s.parent!, 'replace') }}>Go to session</button><button class="btn" onclick={() => opener.link(s.cloud!.url)}>Open on claude.ai</button><button class="btn" title="It moves to your sessions, and you write to it yourself" onclick={() => makeOwn(s.id)}>Make it my own</button></span></div>
    {:else if s.parent}<div class="other"><span>This agent works for “{store.get(s.parent)?.title}” and reports there. Write to that session to steer it.</span><button class="btn" onclick={() => { store.peek = null; store.show(s.parent!, 'replace') }}>Go to session</button></div>
    {:else if s.run === 'elsewhere' && s.away}<div class="other"><span role={refused ? 'alert' : undefined}>{refused || away[s.away]}</span>{#if s.away !== 'slow'}<button class="btn" disabled={taking} onclick={take}>{taking ? 'One moment…' : s.away === 'stuck' ? 'Restart it' : 'Bring it here'}</button>{/if}</div>
    {:else if s.run === 'elsewhere'}<div class="other"><span>This session is open in another terminal. New messages appear here as they’re saved.</span><button class="btn" onclick={() => store.driver?.copy(s.id)}>Continue in a copy</button></div>
    {:else}
      {#if s.signedOut}<div class="other out"><span>{about.signedOut ? 'Claude Code is signed out, so your message wasn’t answered.' : 'You’re signed in again.'}</span><span class="acts">{#if about.signedOut}<button class="btn go" onclick={() => store.driver?.signIn(s.id)}>Sign in</button>{/if}{#if last}<button class="btn" onclick={() => store.driver?.send(s.id, turnText(last), [])}>Send again</button>{/if}</span></div>{/if}
      {#if s.agent === 'codex' && (store.codex.out || store.codex.expired || store.codex.login)}<CodexSignIn />{/if}
      {#if s.gone}<Gone {s} />{/if}
      {#if s.old && !room && !store.keepOld[s.id]}<Older {s} />{/if}
      {#if prefs.manager === s.id && !room}<Work />{/if}
      {#if s.before}<Before {s} b={s.before} />{:else if store.raw[s.id]}<Card {s} />{/if}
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
  article { position: relative; left: var(--shift); max-width: 740px; margin: 0 auto; padding: 24px 28px 32px; font-size: var(--text, 16px); }
  article > :global(*) { transition: opacity .25s, translate .25s cubic-bezier(.2,.8,.2,1); }
  .settled > :global(*) { @starting-style { opacity: 0; translate: 0 8px; } }
  .sent b span { margin-left: 9px; font-weight: 400; color: var(--dim); } .waits { opacity: 1; margin-bottom: 8px; background: none; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 30%, transparent); }
  .hold { display: flex; justify-content: flex-end; gap: 18px; margin-bottom: 16px; font-size: 13.5px; color: var(--dim); } .hold button:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  .note { margin: 0 0 18px; color: var(--dim); font-size: .92em; white-space: pre-wrap; overflow-wrap: anywhere; }
  .more { display: block; margin: 0 auto 24px; }
  .sent { margin: 0 0 16px clamp(0px, 9%, 64px); padding: 10px 16px 13px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 11%, var(--bg)); opacity: .65; font-weight: 520; line-height: 1.55; } .sent b { font-size: 13px; color: var(--accent); }
  .other { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 10px 14px; border-radius: calc(var(--r) + 4px); background: var(--soft); font-size: 14px; color: var(--dim); } .other span { flex: 1 1 240px; }
  .out { margin-bottom: 8px; } .out > :first-child { flex: 1 1 260px; } .acts { display: flex; gap: 8px; }
  .busy { margin-top: 18px; }
  .foot { position: relative; left: var(--shift); width: 100%; max-width: 740px; margin: 0 auto; padding: 0 20px 18px; }
  .dense { font-size: calc(var(--text, 16px) - 1px); }
  article.dense { padding: 14px 18px 20px; }
  .foot.dense { padding: 0 10px 10px; }
  .room article { padding: 10px 12px 14px; } .room .note { margin-bottom: 12px; }
  .room .sent { width: fit-content; max-width: 88%; margin: 0 0 10px auto; padding: 7px 12px 8px; border-radius: 14px 14px 4px 14px; } .room .sent b { font-size: 12.5px; }
  /* The message gets the whole width, and the buttons stand below it. */
  .room :global(.composer .row) { flex-wrap: wrap; justify-content: flex-end; gap: 4px 8px; } .room :global(.composer textarea) { flex: 1 0 100%; } .room :global(.composer .mode) { display: block; margin-right: auto; }
  .room :global(.composer .slash button) { display: grid; gap: 0; }
</style>
