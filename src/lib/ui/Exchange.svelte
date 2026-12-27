<!-- One question with what came of it. The work behind an answer stays folded above it. -->
<script lang="ts">
  import { changed, clock, isReport, parts, span, stages, tally, type Exchange, type Step } from '../exchange'
  import { copy } from '../copy'
  import { store } from '../store.svelte'
  import { nameOf, turnText, type Block, type Session } from '../types'
  import Blocks from './Blocks.svelte'
  import Icon from './Icon.svelte'
  import Said from './Said.svelte'
  import TurnActions from './TurnActions.svelte'
  /** `live`: Claude is working on this one now. */
  let { e, s, live, room = false }: { e: Exchange; s: Session; live: boolean; room?: boolean } = $props()
  let el = $state<HTMLElement>()
  let whole = $state(false)

  /** In the manager's chat, what it says about a report stands below it. */
  const report = $derived(room && isReport(e.rest[0]) ? turnText(e.rest[0]!) : '')
  const p = $derived(parts(report ? e.rest.slice(1) : e.rest))
  const files = $derived(changed(p.steps))
  const text = $derived(e.ask?.blocks.flatMap((b) => (b.t === 'p' && !b.pasted ? [b.text] : [])) ?? [])
  const long = $derived(text.join('\n').length > 900 || text.join('\n').split('\n').length > 14)
  const took = $derived(span((e.rest.at(-1)?.end ?? 0) - (e.ask?.at ?? Infinity)))
  const list = $derived(stages(p.steps))
  /** The work that goes on now is open. */
  const now = $derived(live && !p.answer.length && 'work' in (list.at(-1) ?? {}) ? list.length - 1 : -1)
  const key = (i: number) => `work ${e.id} ${i}`
  /** Blocks in a row are drawn together, and notes stand between them. */
  const runs = (steps: Step[]) => {
    const out: (Block[] | string)[] = []
    for (const x of steps) {
      if (x.t === 'note') out.push(x.text)
      else { const was = out.at(-1); if (Array.isArray(was)) was.push(x); else out.push([x]) }
    }
    return out
  }
  // Finished work folds away, unless someone is reading further up.
  let was = -1
  $effect.pre(() => {
    const at = now, view = el?.closest('.talk')
    if (was >= 0 && was !== at && view && view.scrollHeight - view.scrollTop - view.clientHeight > 400) store.opened[key(was)] ??= true
    was = at
  })
</script>

  <section bind:this={el} class={['open', { room }]} data-exchange={e.id}>
    {#if e.ask}
      <div class="you" title={room ? clock(e.ask.at) : undefined}>
        {#if !room}<div class="who"><b>You</b><span>{clock(e.ask.at)}</span>{#if s.status === 'idle' && !s.parent && s.run !== 'elsewhere'}<button class="rewind" onclick={() => (store.menu = { id: s.id, what: 'rewind', turn: e.id })}>Rewind to here</button>{/if}</div>{/if}
        <div class={['said', { cut: long && !whole }]}><Said turn={e.ask} /></div>
        {#if long}<button class="all" onclick={() => (whole = !whole)}>{whole ? 'Show less' : 'Show all of it'}</button>{/if}
      </div>
    {/if}
    {#if report}<p class="note">{report}</p>{/if}
    {#if e.rest.length}
      {#if !room}<div class="who claude"><b>{nameOf(s)}</b>{#if took && !live}<span>{took}</span>{/if}</div>{/if}
      {#each list as x, i (i)}
        {#if 'said' in x}{#if room}<div class="reply"><Blocks blocks={x.said} session={s.id} /></div>{:else}<Blocks blocks={x.said} session={s.id} />{/if}
        {:else if x.work.every((w) => w.t === 'note')}{#each x.work as w}{#if w.t === 'note'}<p class="note">{w.text}</p>{/if}{/each}
        {:else}{const open = $derived(store.opened[key(i)] ?? i === now)}
          <div class="work">
            <button class="sum" aria-expanded={open} onclick={() => (store.opened[key(i)] = !open)}><Icon name={open ? 'down' : 'right'} />{tally(x.work)}</button>
            {#if open}<div class="steps">{#each runs(x.work) as r}{#if typeof r === 'string'}<p class="note">{r}</p>{:else}<Blocks blocks={r} session={s.id} />{/if}{/each}</div>{/if}
          </div>
        {/if}
      {/each}
      {#if files.length}<div class="files work">{#each files as f (f.file)}<button title="Edit this file" onclick={() => store.openFile(s.folder, f.file)}>{f.file}{#if f.add || f.del}<i class="add">+{f.add}</i><i class="del">−{f.del}</i>{/if}</button>{/each}</div>{/if}
      {#if room}{#if p.answer.length}<div class="reply"><Blocks blocks={p.answer} session={s.id} /><button class="icon" aria-label="Copy" title="Copy" onclick={() => copy(turnText({ id: e.id, role: 'claude', blocks: p.answer }))}><Icon name="copy" /></button></div>{/if}{:else}<Blocks blocks={p.answer} session={s.id} />{/if}
      {#each p.notes as n}<p class="note">{n}</p>{/each}
      {#if p.answer.length && !room}<TurnActions turn={{ id: e.id, role: 'claude', blocks: p.answer }} session={s.id} />{/if}
    {/if}
  </section>
{#if p.compacted}<p class="cut-here">{nameOf(s)} summarized everything above to free up context. You can still read all of it here.</p>{/if}

<style>
  .open { padding: 10px 0 22px; scroll-margin-top: 8px; content-visibility: auto; contain-intrinsic-size: auto 400px; }
  .open:global(.found) .you { animation: found 1.4s ease-out; } @keyframes found { 0%, 40% { box-shadow: 0 0 0 3px var(--accent); } }
  .you { margin: 0 0 16px clamp(0px, 9%, 64px); padding: 10px 16px 13px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 11%, var(--bg)); }
  .who { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--dim); } .who b { font-weight: 680; } .you .who b { color: var(--accent); }
  .rewind { margin-left: auto; opacity: 0; transition: opacity .12s; } .you:hover .rewind, .rewind:focus-visible { opacity: 1; } .rewind:hover { color: var(--ink); text-decoration: underline; }
  .claude { margin-bottom: 6px; } .claude b { color: var(--ink); }
  .said { font-weight: 520; line-height: 1.55; } .cut { max-height: 15em; overflow: hidden; mask-image: linear-gradient(#000 75%, transparent); }
  .all { margin-top: 4px; font-size: 13.5px; color: var(--dim); text-decoration: underline; text-underline-offset: 3px; } .all:hover { color: var(--ink); }
  .room { padding: 0 0 4px; contain-intrinsic-size: auto 120px; } .room .work { margin-bottom: 6px; } .room .note { margin: 2px 4px 10px; text-align: center; font-size: 13px; line-height: 1.4; }
  .room .you { width: fit-content; max-width: 88%; margin: 6px 0 10px auto; padding: 7px 12px 8px; border-radius: 14px 14px 4px 14px; } .room .said { font-weight: 450; }
  .reply { position: relative; width: fit-content; max-width: 100%; margin: 0 0 10px; padding: 8px 12px; border-radius: 14px 14px 14px 4px; background: var(--soft); line-height: 1.5; overflow-wrap: anywhere; } .reply > :global(:nth-last-child(2)) { margin-bottom: 0; }
  .reply .icon { position: absolute; top: 4px; right: 4px; width: 26px; height: 26px; background: var(--soft); opacity: 0; } .reply:hover .icon, .reply .icon:focus-visible { opacity: 1; }
  .work { margin: 0 0 14px; font-size: 13.5px; }
  .sum { display: flex; align-items: center; gap: 7px; min-height: 28px; color: var(--dim); text-align: left; } .sum:hover { color: var(--ink); } .sum :global(svg) { width: 13px; height: 13px; }
  .steps { margin: 6px 0 4px; padding: 12px 14px 0; border: 1px solid var(--line); border-radius: var(--r); font-size: .95rem; overflow: hidden; }
  .files { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; } .files button { display: inline-flex; gap: 7px; padding: 2px 9px; border: 1px solid var(--line); border-radius: 6px; font: 12.5px/1.6 var(--mono); overflow-wrap: anywhere; text-align: left; } .files button:hover { background: var(--soft); }
  i { font-style: normal; } .add { color: var(--add); } .del { color: var(--del); }
  .note { margin: 0 0 14px; color: var(--dim); font-size: .92em; white-space: pre-wrap; overflow-wrap: anywhere; }
  .cut-here { display: flex; align-items: center; gap: 14px; margin: 14px 0; font-size: 13px; line-height: 1.4; color: var(--dim); text-align: center; } .cut-here::before, .cut-here::after { content: ''; flex: 1 0 24px; border-top: 1px solid var(--line); }
</style>
