<!-- One question with what came of it. Folded, it is a line to find it by. Open, the work stays folded above the answer. -->
<script lang="ts">
  import { changed, gist, parts, span, tally, type Exchange, type Step } from '../exchange'
  import { store } from '../store.svelte'
  import type { Block, Session } from '../types'
  import Blocks from './Blocks.svelte'
  import Icon from './Icon.svelte'
  import Said from './Said.svelte'
  import TurnActions from './TurnActions.svelte'
  /** `live`: Claude is working on this one now. */
  let { e, s, open, live }: { e: Exchange; s: Session; open: boolean; live: boolean } = $props()
  let el = $state<HTMLElement>()
  let whole = $state(false)

  const p = $derived(parts(e.rest))
  const files = $derived(changed(p.steps))
  const text = $derived(e.ask?.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])) ?? [])
  const long = $derived(text.join('\n').length > 900 || text.join('\n').split('\n').length > 14)
  const line = $derived(text.join(' ').replace(/^.*[\\/]muntin-images[\\/][\w-]+\.\w+$/gm, '').replace(/\s+/g, ' ').trim().slice(0, 240) || (e.ask ? 'Image' : 'Earlier work'))
  const took = $derived(span((e.rest.at(-1)?.end ?? 0) - (e.ask?.at ?? Infinity)))
  const time = $derived.by(() => {
    if (!e.ask?.at) return ''
    const d = new Date(e.ask.at), clock = d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })
    return d.toDateString() === new Date().toDateString() ? clock : `${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${clock}`
  })
  const key = $derived(`work ${e.id}`)
  const work = $derived(store.opened[key] ?? live)
  /** Blocks in a row are drawn together, and notes stand between them. */
  const runs = $derived.by(() => {
    const out: (Block[] | string)[] = []
    for (const x of work ? p.steps : ([] as Step[])) {
      if (x.t === 'note') out.push(x.text)
      else { const was = out.at(-1); if (Array.isArray(was)) was.push(x); else out.push([x]) }
    }
    return out
  })
  // Finished work folds away, unless someone is reading further up.
  let was = false
  $effect.pre(() => {
    const now = live, view = el?.closest('.talk')
    if (was && !now && view && view.scrollHeight - view.scrollTop - view.clientHeight > 400) store.opened[key] ??= true
    was = now
  })
</script>

{#if !open}
  <button class="line" aria-expanded="false" onclick={() => (store.opened[e.id] = true)}>
    <Icon name="right" /><span class="t"><b>{line}</b>{#if p.answer.length || p.notes.length}<span class="g">{gist(p.answer) || p.notes.at(-1)}</span>{/if}</span>
    <span class="m">{time}{#if files.length}<br />{files.length} {files.length === 1 ? 'file' : 'files'} changed{/if}</span>
  </button>
{:else}
  <section bind:this={el} class="open">
    {#if e.ask}
      <div class="you">
        <div class="who"><b>You</b><span>{time}</span><button class="icon" aria-label="Fold this question and its answer" title="Fold" aria-expanded="true" onclick={() => (store.opened[e.id] = false)}><Icon name="down" /></button></div>
        <div class={['said', { cut: long && !whole }]}><Said turn={e.ask} /></div>
        {#if long}<button class="all" onclick={() => (whole = !whole)}>{whole ? 'Show less' : 'Show all of it'}</button>{/if}
      </div>
    {/if}
    {#if e.rest.length}
      <div class="who claude"><b>Claude</b>{#if took && !live}<span>{took}</span>{/if}</div>
      {#if p.steps.length}
        <div class={['work', { shown: work }]}>
          <button class="sum" aria-expanded={work} onclick={() => (store.opened[key] = !work)}><Icon name={work ? 'down' : 'right'} />{live ? 'Work so far' : 'Work'}: {tally(p.steps)}</button>
          {#if work}<div class="steps">{#each runs as r}{#if typeof r === 'string'}<p class="note">{r}</p>{:else}<Blocks blocks={r} session={s.id} />{/if}{/each}</div>{/if}
          {#if files.length}<div class="files">{#each files as f (f.file)}<button title="Edit this file" onclick={() => store.openFile(s.folder, f.file)}>{f.file}{#if f.add || f.del}<i class="add">+{f.add}</i><i class="del">−{f.del}</i>{/if}</button>{/each}</div>{/if}
        </div>
      {/if}
      <Blocks blocks={p.answer} session={s.id} />
      {#each p.notes as n}<p class="note">{n}</p>{/each}
      {#if p.answer.length}<TurnActions turn={{ id: e.id, role: 'claude', blocks: p.answer }} session={s.id} />{/if}
    {/if}
  </section>
{/if}
{#if p.compacted}<p class="cut-here">Claude summarized everything above to free up context. You can still read all of it here.</p>{/if}

<style>
  .line { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 9px 10px; border-radius: var(--r); text-align: left; font-size: 14.5px; line-height: 1.45; } .line:hover { background: var(--soft); }
  .line > :global(svg) { margin-top: 3px; color: var(--dim); }
  .t { flex: 1; display: grid; } .t > * { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .t b { font-weight: 620; } .g { color: var(--dim); }
  .m { flex: none; text-align: right; font-size: 12.5px; line-height: 1.6; color: var(--dim); font-variant-numeric: tabular-nums; }
  .open { padding: 10px 0 22px; }
  .you { margin: 0 0 16px clamp(0px, 9%, 64px); padding: 10px 16px 13px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 11%, var(--bg)); }
  .who { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--dim); } .who b { font-weight: 680; } .you .who b { color: var(--accent); } .who .icon { margin: -2px -8px -2px auto; }
  .claude { margin-bottom: 6px; } .claude b { color: var(--ink); }
  .said { font-weight: 520; line-height: 1.55; } .cut { max-height: 15em; overflow: hidden; mask-image: linear-gradient(#000 75%, transparent); }
  .all { margin-top: 4px; font-size: 13.5px; color: var(--dim); text-decoration: underline; text-underline-offset: 3px; } .all:hover { color: var(--ink); }
  .work { margin: 0 0 14px; font-size: 13.5px; }
  .sum { display: flex; align-items: center; gap: 7px; min-height: 28px; color: var(--dim); text-align: left; } .sum:hover { color: var(--ink); } .sum :global(svg) { width: 13px; height: 13px; }
  .steps { margin: 6px 0 4px; padding: 12px 14px 0; border: 1px solid var(--line); border-radius: var(--r); font-size: .95rem; overflow: hidden; }
  .files { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; } .files button { display: inline-flex; gap: 7px; padding: 2px 9px; border: 1px solid var(--line); border-radius: 6px; font: 12.5px/1.6 var(--mono); overflow-wrap: anywhere; text-align: left; } .files button:hover { background: var(--soft); }
  i { font-style: normal; } .add { color: var(--add); } .del { color: var(--del); }
  .note { margin: 0 0 14px; color: var(--dim); font-size: .92em; white-space: pre-wrap; overflow-wrap: anywhere; }
  .cut-here { display: flex; align-items: center; gap: 14px; margin: 14px 0; font-size: 13px; line-height: 1.4; color: var(--dim); text-align: center; } .cut-here::before, .cut-here::after { content: ''; flex: 1 0 24px; border-top: 1px solid var(--line); }
</style>
