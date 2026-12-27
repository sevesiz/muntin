<script lang="ts">
  import { named } from '../paths'
  import { store } from '../store.svelte'
  import FileName from './FileName.svelte'
  import { source, type Block } from '../types'
  import Markdown from './Markdown.svelte'
  import Plan from './Plan.svelte'
  import Question from './Question.svelte'
  import Sent from './Sent.svelte'

  let { blocks, session, folder = store.get(session)?.folder, note }: { blocks: Block[]; session: string; folder?: string; note?: string } = $props()
  /** Its own files first, then every other place that came up. */
  const seen = $derived.by(() => { const s = store.get(session); return [...(s?.files ?? []), ...(s?.places ?? [])] })
  const codex = $derived(!!store.get(session)?.agent)
  const count = (b: Extract<Block, { t: 'diff' }>, k: string) => b.lines.filter((l) => l[0] === k).length
</script>

{#snippet arg(b: Extract<Block, { t: 'tool' }>)}{const n = $derived(folder && ['Read', 'Write', 'Edit', 'NotebookEdit'].includes(b.name) ? named(b.arg) : undefined)}{#if n}<FileName {...n} text={b.arg} folder={folder!} />{:else}{b.arg}{/if}{/snippet}

{#each blocks as b}
  {#if b.t === 'p' || b.t === 'list' || b.t === 'table' || b.t === 'code'}
    <Markdown text={source(b)} {folder} seen={seen} />
  {:else if b.t === 'diff'}
    <figure>
      <figcaption>{#if folder}<button class="file" title="Edit this file" onclick={() => store.openFile(folder, b.file)}>{b.file}</button>{:else}<span class="file">{b.file}</span>{/if}{#if note}<span>{note}</span>{/if}<span class="n"><i class="add">+{count(b, '+')}</i> <i class="del">−{count(b, '-')}</i></span></figcaption>
      <pre class="scroll diff"><span class="rows">{#each b.lines as [k, l]}<span class={['row', { plus: k === '+', minus: k === '-' }]}><b>{k}</b>{l || ' '}</span>{/each}</span></pre>
      {#if b.failed}<p class="failed">This edit failed: {b.failed}</p>{/if}
    </figure>
  {:else if b.t === 'tool'}
    {#if b.output || b.images}
      <details class="tool"><summary><b>{b.name}</b> <span class="arg">{@render arg(b)}</span> <span class="res">{b.result}</span></summary>{#each b.images ?? [] as src}<img {src} alt="What {b.name} gave back" />{/each}{#if b.output}<pre class="scroll">{b.output}</pre>{/if}</details>
    {:else}
      <div class="tool line"><b>{b.name}</b> <span class="arg">{@render arg(b)}</span> <span class="res">{b.result}</span></div>
    {/if}
  {:else if b.t === 'sent'}
    <Sent files={b.files} text={b.text} failed={b.failed} {folder} {seen} />
  {:else if b.t === 'question'}
    <Question questions={b.questions} {session} />
  {:else if b.t === 'plan'}
    <Plan text={b.text} auto={b.auto} {session} />
  {:else if b.t === 'unknown'}
    <details class="tool"><summary>Muntin doesn’t know how to show “{b.kind}”</summary><pre class="scroll">{b.text}</pre></details>
  {:else}
    <section class={['ask', { done: b.answer }]}>
      <div class="cmd">{b.command}</div>
      {#if b.answer}
        <p class="why">{b.answer === 'denied' ? 'Denied' : b.answer === 'always' ? (codex ? 'Allowed for this session' : 'Always allowed in this folder') : 'Allowed once'}</p>
      {:else}
        <p class="why">{b.reason}</p>
        <div class="acts">
          <button class="btn go" onclick={() => store.answer(session, b, 'once')}>Allow once</button>
          {#if !b.noAlways}<button class="btn" onclick={() => store.answer(session, b, 'always')}>{codex ? 'Allow for this session' : 'Always allow'}</button>{/if}
          <button class="btn" onclick={() => store.answer(session, b, 'denied')}>Deny</button>
        </div>
      {/if}
    </section>
  {/if}
{/each}

<style>
  figure, .tool, .ask, .scroll { margin: 0 0 14px; }
  .failed { margin: 0; padding: 8px 12px; font-size: 13.5px; color: var(--del); border-top: 1px solid var(--line); overflow-wrap: anywhere; }
  figure { border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; background: var(--code); color: var(--code-ink); }
  figcaption { display: flex; justify-content: space-between; gap: 12px; padding: 7px 12px; border-bottom: 1px solid var(--line); font-size: 13px; color: var(--dim); }
  button.file { text-align: left; } button.file:hover { color: var(--ink); text-decoration: underline; }
  .file { flex: 1; font-family: var(--mono); overflow-wrap: anywhere; }
  .n { white-space: nowrap; } .n i { font-style: normal; font-variant-numeric: tabular-nums; }
  .add { color: var(--add); } .del { color: var(--del); }
  figure pre.scroll, .tool pre.scroll { margin-bottom: 0; }
  pre { padding: 11px 12px; font: 13px/1.65 var(--mono); tab-size: 2; }
  .diff { padding: 8px 0; }
  .rows { display: block; width: max-content; min-width: 100%; }
  .row { display: block; padding: 0 12px; }
  .row b { display: inline-block; width: 18px; font-weight: 400; user-select: none; }
  .plus { background: var(--add-bg); color: var(--add); } .minus { background: var(--del-bg); color: var(--del); }
  .tool { font-size: 13.5px; color: var(--dim); }
  .tool b { color: var(--ink); font-weight: 600; }
  .tool summary { cursor: pointer; list-style: none; }
  .tool summary::after { content: ' ›'; }
  .tool[open] summary::after { content: ' ⌄'; }
  .tool img { display: block; max-width: 100%; margin-top: 6px; border: 1px solid var(--line); border-radius: var(--r); }
  .tool pre { margin-top: 6px; background: var(--code); border-radius: var(--r); }
  .arg { font: 13px var(--mono); overflow-wrap: anywhere; }
  .res { margin-left: 6px; }
  .ask { transition: box-shadow .9s; box-shadow: 0 0 0 0 transparent; @starting-style { box-shadow: 0 0 0 7px color-mix(in srgb, var(--wait) 45%, transparent); } border: 1.5px solid var(--wait); border-radius: var(--r); padding: 14px; background: var(--panel); }
  .ask.done { border: 1px solid var(--line); }
  .cmd { font: 14px/1.5 var(--mono); overflow-wrap: anywhere; white-space: pre-wrap; max-height: 240px; overflow-y: auto; }
  .why { margin: 4px 0 0; font-size: 13.5px; color: var(--dim); }
  .acts { transition: opacity .4s; @starting-style { opacity: .25; } display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
</style>
