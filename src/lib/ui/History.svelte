<!-- Tokens per day, from the transcripts on this computer. One series, so one colour and no legend. -->
<script lang="ts">
  import { call, type Used } from '../files.svelte'
  import { base } from '../types'
  const DAYS = 30
  let rows = $state.raw<Used[] | null>(null), failed = $state(''), pick = $state<number | null>(null)
  $effect(() => {
    const load = () => call('usage_history', { days: DAYS, shift: -new Date().getTimezoneOffset() }).then((r) => (rows = r), (e) => (failed = String(e)))
    void load()
    const timer = setInterval(load, 60_000)
    return () => clearInterval(timer)
  })
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const label = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en', { month: 'short', day: 'numeric' })
  const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
  const add = (list: Used[]) => list.reduce((t, r) => ({ output: t.output + r.output, replies: t.replies + r.replies }), { output: 0, replies: 0 })
  const days = $derived.by(() => {
    const m = Map.groupBy(rows ?? [], (r) => r.day)
    return Array.from({ length: DAYS }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (DAYS - 1 - i)); const day = iso(d); return { day, ...add(m.get(day) ?? []) } })
  })
  const from = $derived(days[0]!.day)
  const inRange = $derived((rows ?? []).filter((r) => r.day >= from))
  const total = $derived(add(inRange))
  const top = $derived(Math.max(1, ...days.map((d) => d.output)))
  const by = (key: (r: Used) => string) => [...Map.groupBy(inRange, key)].map(([name, l]) => ({ name, ...add(l) })).filter((r) => r.output).sort((a, b) => b.output - a.output).slice(0, 8)
  const tables = $derived([['Folder', by((r) => base(r.folder))], ['Model', by((r) => r.model.replace(/^claude-/, ''))]] as const)
  const shown = $derived(pick === null ? null : days[pick]!)
</script>

{#if failed}<p>{failed}</p>
{:else if !rows}<p>Reading your transcripts</p>
{:else}
  <p class="sum">{#if shown}<b>{short.format(shown.output)}</b> output tokens in {shown.replies} replies on {label(shown.day)}{:else}<b>{short.format(total.output)}</b> output tokens in {total.replies.toLocaleString('en')} replies, last {DAYS} days{/if}</p>
  <div class="plot" role="group" aria-label="Output tokens per day" onpointerleave={() => (pick = null)}>
    <span class="max">{short.format(top)}</span>
    {#each days as d, i (d.day)}<button aria-label="{label(d.day)}: {d.output.toLocaleString('en')} output tokens, {d.replies} replies" onpointerenter={() => (pick = i)} onfocus={() => (pick = i)} onblur={() => (pick = null)}><i class={{ on: pick === i }} style:--i={i} style:height="{(d.output / top) * 100}%"></i></button>{/each}
  </div>
  <div class="axis"><span>{label(days[0]!.day)}</span><span>Today</span></div>
  {#each tables as [name, list] (name)}
    <table><thead><tr><th>{name}</th><th>Output tokens</th><th>Replies</th></tr></thead><tbody>{#each list as r (r.name)}<tr><td>{r.name}</td><td>{short.format(r.output)}</td><td>{r.replies.toLocaleString('en')}</td></tr>{/each}</tbody></table>
  {/each}
  <small>Counted from the transcripts on this computer, agents included. It isn’t a bill, and other devices aren’t counted.</small>
{/if}

<style>
  p { margin: 0 0 12px; color: var(--dim); } .sum b { font-size: 22px; font-weight: 680; color: var(--ink); margin-right: 3px; }
  .plot { position: relative; display: flex; height: 130px; border-bottom: 1px solid var(--line); border-top: 1px dashed var(--line); } .max { position: absolute; right: 0; top: -19px; font-size: 12px; color: var(--dim); }
  .plot button { flex: 1; height: 100%; display: flex; align-items: flex-end; justify-content: center; padding: 0 1px; cursor: default; outline-offset: -2px; }
  i { width: 100%; max-width: 24px; background: var(--accent); border-radius: 4px 4px 0 0; transform-origin: bottom; transition: opacity .15s, scale .45s calc(var(--i) * 12ms) cubic-bezier(.2,.8,.2,1); @starting-style { scale: 1 0; } } .plot:hover i:not(.on) { opacity: .5; }
  .axis { display: flex; justify-content: space-between; margin: 4px 0 18px; font-size: 12.5px; color: var(--dim); }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px; } th { font-weight: 600; text-align: left; color: var(--dim); font-size: 13px; } td, th { padding: 4px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; } td:not(:first-child), th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; padding-left: 14px; white-space: nowrap; }
  small { color: var(--dim); font-size: 13px; }
</style>
