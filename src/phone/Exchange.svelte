<script lang="ts">
  import { apart, attached, changed, clock, parts, stages, tally, type Exchange, type Step } from '../lib/exchange'
  import { lineCount } from '../lib/pastes'
  import { base, source, type Block, type Turn } from '../lib/types'
  import Icon from '../lib/ui/Icon.svelte'
  import Markdown from '../lib/ui/Markdown.svelte'
  import Sent from '../lib/ui/Sent.svelte'
  import Picture from './Picture.svelte'
  import { link } from './link.svelte'
  let { e, session, live, codex }: { e: Exchange; session: string; live: boolean; codex: boolean } = $props()
  const p = $derived(parts(e.rest)), list = $derived(stages(p.steps)), files = $derived(changed(p.steps))
  let open = $state<Record<number, boolean>>({}), whole = $state(false)
  /** Where a block is, so that its pictures can be asked for. */
  const home = $derived(new Map<Step, Turn>(e.rest.flatMap((t) => t.blocks.map((b) => [b, t] as const))))
  const words = (b: Block) => (b.t === 'p' ? apart(b.text).text : '')
  const pics = $derived(attached(e.ask?.blocks.reduce((n, b) => n + (b.t === 'p' ? apart(b.text).pictures.length : 0), 0) ?? 0))
  const long = $derived(e.ask ? e.ask.blocks.map(words).join('\n').length > 700 : false)
</script>

{#snippet said(blocks: Block[])}{#each blocks as b}{#if b.t === 'sent'}<Sent files={b.files} text={b.text} failed={b.failed} folder={session} />{:else if b.t === 'p' || b.t === 'list' || b.t === 'table' || b.t === 'code'}<Markdown text={source(b)} folder={session} />{/if}{/each}{/snippet}
{#snippet step(b: Step)}
  {#if b.t === 'note'}<p class="note">{b.text}</p>
  {:else if b.t === 'diff'}<figure><figcaption>{b.file}</figcaption><pre class="scroll"><span>{#each b.lines as [k, l]}<i class={{ plus: k === '+', minus: k === '-' }}>{k} {l || ' '}</i>{/each}</span></pre>{#if b.failed}<p class="note">This edit failed: {b.failed}</p>{/if}</figure>
  {:else if b.t === 'tool'}
    {#if b.output || b.images}<details><summary><b>{b.name}</b> <code>{b.arg}</code> {b.result}</summary>{#each b.images ?? [] as ref}<Picture {session} turn={home.get(b)?.id ?? ''} {ref} />{/each}{#if b.output}<pre class="scroll out">{b.output}</pre>{/if}</details>{:else}<p class="tool"><b>{b.name}</b> <code>{b.arg}</code> {b.result}</p>{/if}
  {:else if b.t === 'ask'}<p class="tool"><code>{b.command}</code> {b.answer === 'denied' ? 'Denied' : 'Allowed'}</p>
  {:else if b.t === 'unknown'}<details><summary>{b.kind}</summary><pre class="scroll out">{b.text}</pre></details>{/if}
{/snippet}

<section>
  {#if e.ask}
    <div class="you">
      <div class={{ cut: long && !whole }}>
        {#each e.ask.images ?? [] as ref}<Picture {session} turn={e.ask.id} {ref} />{/each}
        {#each e.ask.blocks as b}{#if b.t === 'p' && b.pasted}<details><summary>Pasted text, {lineCount(b.text)} lines</summary><pre class="scroll out">{b.text}</pre></details>{:else if words(b)}<p>{words(b)}</p>{/if}{/each}
      </div>
      {#if long}<button class="all" onclick={() => (whole = !whole)}>{whole ? 'Show less' : 'Show all of it'}</button>{/if}
      {#if pics}<small>{pics}</small>{/if}<small>{clock(e.ask.at)}</small>
    </div>
  {/if}
  {#each list as x, i (i)}
    {#if 'said' in x}{@render said(x.said)}
    {:else if x.work.every((w) => w.t === 'note')}{#each x.work as w}{@render step(w)}{/each}
    {:else}
      <button class="sum" aria-expanded={!!open[i]} onclick={() => (open[i] = !open[i])}><Icon name={open[i] ? 'down' : 'right'} />{tally(x.work)}</button>
      {#if open[i]}<div class="steps">{#each x.work as w}{@render step(w)}{/each}</div>{/if}
    {/if}
  {/each}
  {#if files.length}<div class="files">{#each files as f (f.file)}<button onclick={() => link.go({ file: f.file, in: session })}><span>{base(f.file)}</span>{#if f.add || f.del}<i class="add">+{f.add}</i><i class="del">−{f.del}</i>{/if}</button>{/each}</div>{/if}
  {@render said(p.answer)}
  {#each p.notes as n}<p class="note">{n}</p>{/each}
</section>
{#if p.compacted}<p class="note mid">{codex ? 'Codex' : 'Claude'} summarized everything above to free up context.</p>{/if}

<style>
  section { padding-bottom: 14px; }
  .you { width: fit-content; max-width: 88%; margin: 0 0 16px auto; padding: 10px 14px; border-radius: 14px 14px 4px 14px; background: color-mix(in srgb, var(--accent) 12%, var(--bg)); } .you p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; } .you p + p { margin-top: 8px; } .you small { display: block; margin-top: 3px; font-size: 12.5px; color: var(--dim); text-align: right; }
  .cut { max-height: 13em; overflow: hidden; mask-image: linear-gradient(#000 72%, transparent); } .all { min-height: 40px; font-size: 14.5px; color: var(--dim); text-decoration: underline; text-underline-offset: 3px; }
  .sum { display: flex; align-items: center; gap: 7px; min-height: 40px; margin-bottom: 10px; font-size: 14.5px; color: var(--dim); text-align: left; } .sum :global(svg) { width: 13px; height: 13px; }
  .steps { margin: 0 0 16px; padding: 12px 12px 2px; border: 1px solid var(--line); border-radius: 10px; }
  .tool, details { margin: 0 0 10px; font-size: 14px; color: var(--dim); overflow-wrap: anywhere; } summary { min-height: 30px; cursor: pointer; } b { font-weight: 600; color: var(--ink); } code { font: 13px var(--mono); }
  figure { margin: 0 0 12px; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--code); } figcaption { padding: 7px 10px; border-bottom: 1px solid var(--line); font: 13px/1.4 var(--mono); color: var(--dim); overflow-wrap: anywhere; }
  pre { margin: 0; padding: 8px 0; font: 12.5px/1.6 var(--mono); tab-size: 2; } pre span { display: block; width: max-content; min-width: 100%; } pre i { display: block; padding: 0 10px; font-style: normal; white-space: pre; } .plus { background: var(--add-bg); color: var(--add); } .minus { background: var(--del-bg); color: var(--del); } .out { padding: 9px 11px; margin-top: 6px; border-radius: 8px; background: var(--code); max-height: 50dvh; }
  .files { display: flex; flex-wrap: wrap; gap: 7px; margin: 0 0 14px; } .files button { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 12px; border: 1px solid var(--line); border-radius: 8px; font: 13.5px var(--mono); text-align: left; overflow-wrap: anywhere; } .files i { font-style: normal; } .add { color: var(--add); } .del { color: var(--del); }
  .note { margin: 0 0 12px; font-size: 14.5px; color: var(--dim); white-space: pre-wrap; overflow-wrap: anywhere; } .mid { text-align: center; }
  /* A finger needs more room between names than a pointer. */
  section :global(.file) { padding-block: 3px; }
</style>
