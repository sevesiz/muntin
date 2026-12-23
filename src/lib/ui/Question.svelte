<!-- Claude's own questions, answered here instead of in the terminal. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { store } from '../store.svelte'
  import { nameOf, type Question } from '../types'
  let { questions, session }: { questions: Question[]; session: string } = $props()
  const key = $props.id()
  /** Kept while the question is open, so enlarging the pane doesn't lose it. */
  const id = untrack(() => store.get(session)?.ask?.request ?? key)
  untrack(() => { store.partial[id] ??= { picked: {}, other: {}, own: {}, change: '' } })
  const { picked, other, own } = untrack(() => store.partial[id]!)
  const answer = (i: number) => [...(picked[i] ?? []), ...(own[i] && other[i]?.trim() ? [other[i].trim()] : [])]
  const wrong = (i: number) => { const n = questions[i]!.number, t = answer(i)[0]; return !!n && !!t && !(n === 'whole' ? Number.isInteger(Number(t)) : Number.isFinite(Number(t))) }
  const ready = $derived(questions.every((q, i) => (q.optional || answer(i).length) && !wrong(i)))
  function pick(i: number, label: string, many?: boolean) {
    const was = picked[i] ?? []
    picked[i] = many ? (was.includes(label) ? was.filter((l) => l !== label) : [...was, label]) : [label]
    if (!many) own[i] = false
  }
  function type(i: number, many?: boolean) { own[i] = true; if (!many) picked[i] = [] }
  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (ready) store.respond(session, { answers: Object.fromEntries(questions.map((q, i) => [q.question, answer(i).join(', ')])) })
  }
</script>

<form class="ask" aria-label="{nameOf(store.get(session))}’s question" onsubmit={submit}>
  {#each questions as q, i}
    <fieldset>
      <legend>{q.question}</legend>
      {#if q.hint}<small>{q.hint}</small>{/if}
      {#if q.multiSelect}<small>Choose any that apply.</small>{/if}
      {#each q.options as o}
        {const on = $derived(!!picked[i]?.includes(o.label))}
        <label class={{ on }}><input type={q.multiSelect ? 'checkbox' : 'radio'} name="{key}-{i}" checked={on} onchange={() => pick(i, o.label, q.multiSelect)} /><span><b>{o.label}</b>{#if o.description}<small>{o.description}</small>{/if}</span></label>
        {#if on && o.preview}<pre class="scroll">{o.preview}</pre>{/if}
      {/each}
      {#if q.closed}{:else if !q.options.length}<input class="field" id="{key}-other-{i}" aria-label={q.question} aria-invalid={wrong(i)} placeholder={q.number ? 'A number' : q.optional ? 'Can be left empty' : ''} value={other[i] ?? ''} oninput={(e) => { other[i] = e.currentTarget.value; own[i] = true }} />
      {:else}<label class={{ on: own[i] }}><input type={q.multiSelect ? 'checkbox' : 'radio'} name="{key}-{i}" checked={!!own[i]} onchange={(e) => { if (e.currentTarget.checked) type(i, q.multiSelect); else own[i] = false }} /><input class="field" id="{key}-other-{i}" aria-label="Your own answer to: {q.question}" placeholder="Something else" value={other[i] ?? ''} oninput={(e) => { other[i] = e.currentTarget.value; type(i, q.multiSelect) }} /></label>{/if}
    </fieldset>
  {/each}
  <div class="acts"><button class="btn go" disabled={!ready}>Answer</button><button type="button" class="btn" onclick={() => store.respond(session, { no: 'The user chose not to answer. Ask in another way, or wait for their next message.' })}>Don’t answer</button></div>
</form>

<style>
  .ask { margin: 0 0 14px; padding: 14px 16px; border: 1.5px solid var(--wait); border-radius: var(--r); background: var(--panel); transition: box-shadow .9s; box-shadow: 0 0 0 0 transparent; @starting-style { box-shadow: 0 0 0 7px color-mix(in srgb, var(--wait) 45%, transparent); } }
  fieldset { margin: 0 0 16px; padding: 0; border: 0; min-width: 0; display: grid; gap: 3px; } legend { padding: 0 0 6px; font-weight: 650; }
  small { font-size: 13.5px; color: var(--dim); }
  label { display: flex; align-items: flex-start; gap: 10px; padding: 7px 10px; border-radius: 8px; cursor: pointer; } label:hover { background: var(--soft); } .on { background: color-mix(in srgb, var(--accent) 11%, transparent); }
  label > input:first-child { flex: none; width: 16px; height: 16px; margin: 4px 0 0; accent-color: var(--accent); } label span { display: grid; min-width: 0; overflow-wrap: anywhere; } b { font-weight: 600; } .field { flex: 1; min-width: 0; }
  pre { margin: 2px 0 6px 36px; padding: 10px 12px; font: 13px/1.6 var(--mono); background: var(--code); color: var(--code-ink); border-radius: var(--r); }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
