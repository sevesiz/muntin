<!-- What a session waits for, whole, with the buttons to answer it. -->
<script lang="ts">
  import Markdown from '../lib/ui/Markdown.svelte'
  import Questions from '../lib/ui/Questions.svelte'
  import type { Want } from '../lib/phone'
  import { link } from './link.svelte'
  let { want, session, codex = false }: { want: Want; session: string; codex?: boolean } = $props()
  const head = { command: 'Asks for permission', question: 'Asks you', plan: 'Has a plan', other: 'Waits for you' }
  /** The request that was answered, and the one that has been on screen long enough to be read. */
  let done = $state(''), shown = $state(''), problem = $state('')
  const key = $derived(`${session} ${want.request}`)
  $effect(() => { const k = key; problem = ''; const t = setTimeout(() => (shown = k), 600); return () => clearTimeout(t) })
  const kept = $derived(link.chosen(key))
  const can = $derived(link.act && !want.only && !!want.blocks && want.kind !== 'other')
  const off = $derived(shown !== key || done === key)
  async function answer(q: Record<string, unknown>) {
    const k = key
    if (off) return
    done = k; problem = ''
    try { await link.ask('answer', { ...q, session, request: want.request }); link.forget(k); link.say('Answered') } catch (e) { done = ''; problem = String(e) }
  }
</script>

<section>
  <h3>{head[want.kind]}</h3>
  {#each want.blocks ?? [] as b}
    {#if b.t === 'ask'}<code>{b.command}</code>{#if b.reason}<p class="dim">{b.reason}</p>{/if}
    {:else if b.t === 'diff'}<figure><figcaption>{b.file}</figcaption><pre class="scroll">{#each b.lines as [k, l]}<i class={{ plus: k === '+', minus: k === '-' }}>{k} {l || ' '}</i>{/each}</pre></figure>
    {:else if b.t === 'code'}<figure><figcaption>{b.lang}</figcaption><pre class="scroll">{#each b.text.split('\n') as l}<i>{l || ' '}</i>{/each}</pre></figure>
    {:else if b.t === 'plan'}<div class="plan"><Markdown text={b.text} /></div>
    {:else if b.t === 'p'}<p>{b.text}</p>
    {:else if b.t === 'question'}
      {#if can}<div class={['form', { off }]}><Questions questions={b.questions} {kept} who={codex ? 'Codex' : 'Claude'} onanswer={(answers) => answer(answers ? { answers } : { no: true })} /></div>
      {:else}{#each b.questions as q}<p>{q.question}</p>{#if q.options.length}<ul>{#each q.options as o}<li>{o.label}</li>{/each}</ul>{/if}{/each}{/if}
    {/if}
  {:else}<p>{want.text}</p>{/each}
  {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
  {#if !can}<p class="dim">{want.only === 'long' ? 'This is too long to check on a phone. ' : ''}Answer it on the computer.{#if !link.act && !want.only && want.kind !== 'other'}{' '}To answer from here, turn on <b>Reply and allow</b> for this phone in Settings > Phone there.{/if}</p>
  {:else if want.kind === 'command'}<div class="acts"><button class="btn go" disabled={off} onclick={() => answer({ allow: true })}>Allow once</button><button class="btn" disabled={off} onclick={() => answer({ allow: false })}>Deny</button></div>
  {:else if want.kind === 'plan'}
    <div class="acts tall"><button class="btn go" disabled={off} onclick={() => answer({ mode: 'default' })}>Approve, ask me first</button><button class="btn" disabled={off} onclick={() => answer({ mode: 'acceptEdits' })}>Approve, accept edits</button></div>
    <form onsubmit={(e) => { e.preventDefault(); void answer({ change: kept.change }) }}><textarea class="field" rows="2" aria-label="What to change in the plan" placeholder="Or say what to change" bind:value={kept.change}></textarea><button class="btn" disabled={off}>Keep planning</button></form>
  {/if}
</section>

<style>
  section { padding: 14px 16px; border: 1.5px solid var(--wait); border-radius: 14px; background: var(--panel); } h3 { margin: 0 0 5px; font-size: 14.5px; color: var(--wait); } p { margin: 0; overflow-wrap: anywhere; white-space: pre-line; } .dim { margin-top: 8px; font-size: 14.5px; color: var(--dim); } .bad { margin-top: 10px; color: var(--del); }
  code { display: block; font: 15px/1.5 var(--mono); overflow-wrap: anywhere; white-space: pre-wrap; max-height: 40dvh; overflow-y: auto; } .plan { max-height: 46dvh; overflow-y: auto; font-size: 15px; } ul { margin: 8px 0 0; padding-left: 20px; }
  figure { margin: 6px 0 10px; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--code); color: var(--code-ink); } figcaption { padding: 7px 10px; border-bottom: 1px solid var(--line); font: 13px/1.4 var(--mono); overflow-wrap: anywhere; }
  /* Long lines go on below, so nothing is allowed that was out of sight at the side. */
  pre { margin: 0; padding: 8px 0; max-height: 38dvh; overflow-y: auto; font: 12.5px/1.6 var(--mono); tab-size: 2; } pre i { display: block; padding: 0 10px 0 26px; text-indent: -16px; font-style: normal; white-space: pre-wrap; overflow-wrap: anywhere; } .plus { background: var(--add-bg); color: var(--add); } .minus { background: var(--del-bg); color: var(--del); }
  .acts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; } .btn { flex: 1 1 130px; min-height: 50px; border-radius: 10px; font-size: 16px; } form { display: grid; gap: 10px; margin-top: 14px; } .field { padding: 10px 12px; font: inherit; font-size: 16px; border-radius: 10px; resize: none; }
  .tall { display: grid; } .form.off { opacity: .6; } .form :global(.ask) { margin: 0; padding: 0; border: 0; background: none; } .form :global(label) { min-height: 46px; align-items: center; margin-inline: -8px; } .form :global(label > input:first-child) { width: 20px; height: 20px; margin: 0; } .form :global(.field) { min-height: 44px; font-size: 16px; } .form :global(.btn) { flex: 1 1 130px; min-height: 50px; border-radius: 10px; font-size: 16px; }
</style>
