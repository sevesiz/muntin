<!-- Tokens per day and what used them, from the records on this computer. One series, so one colour and no legend. -->
<script lang="ts">
  import { call, type Used } from '../files.svelte'
  import { prefs, savePrefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base } from '../types'
  const MAX = 30
  let rows = $state.raw<Used[] | null>(null), failed = $state(''), pick = $state<number | null>(null)
  let kind = $state<'output' | 'input'>('output'), who = $state<'all' | 'claude' | 'codex'>('all')
  $effect(() => {
    const load = () => call('usage_history', { days: MAX, shift: -new Date().getTimezoneOffset(), codex: store.codex.on }).then((r) => ((rows = r), (failed = '')), (e) => (failed = String(e)))
    void load()
    const timer = setInterval(load, 60_000)
    return () => clearInterval(timer)
  })
  const span = $derived(prefs.historyDays)
  const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const label = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })
  const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
  const size = (r: Used) => (kind === 'output' ? r.output : r.input + r.cached)
  const add = (list: Used[]) => list.reduce((t, r) => ({ tokens: t.tokens + size(r), replies: t.replies + r.replies }), { tokens: 0, replies: 0 })
  const both = $derived(!!rows?.some((r) => r.codex) && rows.some((r) => !r.codex))
  const all = $derived((rows ?? []).filter((r) => !both || who === 'all' || r.codex === (who === 'codex')))
  const days = $derived.by(() => {
    const m = Map.groupBy(all, (r) => r.day)
    return Array.from({ length: span }, (_, i) => { const day = ago(span - 1 - i); return { day, ...add(m.get(day) ?? []) } })
  })
  const from = $derived(days[0]!.day)
  const inRange = $derived(all.filter((r) => r.day >= from))
  const total = $derived(add(inRange))
  /** Compared with as many days before, when they can be there. */
  const change = $derived.by(() => {
    if (span * 2 > MAX) return ''
    const start = ago(span * 2 - 1), was = add(all.filter((r) => r.day < from && r.day >= start)).tokens
    if (!was) return ''
    const more = total.tokens / was - 1, p = Math.round(Math.abs(more) * 100)
    return p < 3 ? `About the same as the ${span} days before.` : more > 2 ? `${(more + 1).toFixed(1)} times the ${span} days before.` : `${p}% ${more > 0 ? 'more' : 'less'} than the ${span} days before.`
  })
  const top = $derived(Math.max(1, ...days.map((d) => d.tokens)))
  type Row = { key: string; name: string; note: string; tokens: number; open?: string }
  const by = (key: (r: Used) => string, about: (key: string, first: Used) => Partial<Row>): Row[] => [...Map.groupBy(inRange, key)].map(([k, l]) => ({ key: k, name: k, note: '', ...about(k, l[0]!), tokens: add(l).tokens })).filter((r) => r.tokens).sort((a, b) => b.tokens - a.tokens).slice(0, 8)
  /** Claude can be in another folder for a while, so the session's own one counts. */
  const folder = (r: Used) => store.get(r.session)?.folder ?? r.folder
  const tables = $derived([
    ['Session', by((r) => r.session, (id, r) => { const s = store.get(id); return s ? { name: s.title, note: base(s.folder), open: id } : { name: 'No longer in the list', note: base(r.folder) } })],
    ['Project', by((r) => folder(r).replaceAll('\\', '/').toLowerCase(), (_, r) => ({ name: base(folder(r)) }))],
    ['Model', by((r) => r.model, (m) => ({ name: m.replace(/^claude-/, '') }))],
  ] as const)
  const shown = $derived(pick === null ? null : days[pick])
  const share = (n: number) => { const p = (n / Math.max(1, total.tokens)) * 100; return p < 1 ? '<1%' : `${Math.round(p)}%` }
</script>

{#snippet choice(name: string, list: readonly (readonly [string | number, string])[], now: string | number, set: (v: any) => void)}
  <div class="seg" role="group" aria-label={name}>{#each list as [v, text] (v)}<button aria-pressed={now === v} onclick={() => { pick = null; set(v) }}>{text}</button>{/each}</div>
{/snippet}

{#if failed}<p>{failed}</p>
{:else if !rows}<p>Reading what was used</p>
{:else}
  <div class="picks">
    {@render choice('Days', [[7, '7 days'], [14, '14 days'], [30, '30 days']], span, (v) => { prefs.historyDays = v; savePrefs() })}
    {@render choice('Tokens', [['output', 'Output'], ['input', 'Input']], kind, (v) => (kind = v))}
    {#if both}{@render choice('From', [['all', 'Both'], ['claude', 'Claude'], ['codex', 'Codex']], who, (v) => (who = v))}{/if}
  </div>
  <p class="sum" aria-live="off">{#if shown}<b>{short.format(shown.tokens)}</b> {kind} tokens in {shown.replies.toLocaleString('en')} replies on {label(shown.day)}{:else}<b>{short.format(total.tokens)}</b> {kind} tokens in {total.replies.toLocaleString('en')} replies. {change}{/if}</p>
  <div class="plot" role="group" aria-label="{kind === 'output' ? 'Output' : 'Input'} tokens per day" onpointerleave={() => (pick = null)}>
    <span class="max">{short.format(top)}</span>
    {#each days as d, i (d.day)}<button aria-label="{label(d.day)}: {d.tokens.toLocaleString('en')} {kind} tokens, {d.replies} replies" onpointerenter={() => (pick = i)} onfocus={() => (pick = i)} onblur={() => (pick = null)}><i class={{ on: pick === i }} style:--i={i} style:height="{(d.tokens / top) * 100}%"></i></button>{/each}
  </div>
  <div class="axis"><span>{label(days[0]!.day)}</span><span>Today</span></div>
  {#each tables as [name, list] (name)}
    {#if list.length}<table><thead><tr><th>{name}</th><th>{kind === 'output' ? 'Output' : 'Input'}</th><th>Share</th></tr></thead><tbody>{#each list as r (r.key)}<tr><td>{#if r.open}<button class="open" title="Open this session" onclick={() => store.goToSession(r.open!)}>{r.name}</button>{:else}{r.name}{/if}{#if r.note}<small>{r.note}</small>{/if}</td><td>{short.format(r.tokens)}</td><td>{share(r.tokens)}</td></tr>{/each}</tbody></table>{/if}
  {/each}
  <small>{#if kind === 'input'}Every reply reads the whole conversation again, so long sessions weigh more here. Most of it comes from a cache, which costs much less than new text. {/if}Counted from the records on this computer, agents included. It isn’t a bill, and other devices aren’t counted.</small>
{/if}

<style>
  p { margin: 0 0 12px; color: var(--dim); } .sum { min-height: 48px; margin-bottom: 18px; } .sum b { font-size: 22px; font-weight: 680; color: var(--ink); margin-right: 3px; }
  .picks { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-bottom: 12px; } .seg { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: 8px; }
  .seg button { padding: 2px 9px; border-radius: 6px; font-size: 13px; min-height: 26px; } .seg button:hover { background: var(--soft); } .seg [aria-pressed='true'], .seg [aria-pressed='true']:hover { background: var(--accent); color: var(--accent-ink); }
  .plot { position: relative; display: flex; height: 130px; border-bottom: 1px solid var(--line); border-top: 1px dashed var(--line); } .max { position: absolute; right: 0; top: -19px; font-size: 12px; color: var(--dim); }
  .plot button { flex: 1; height: 100%; display: flex; align-items: flex-end; justify-content: center; padding: 0 1px; cursor: default; outline-offset: -2px; }
  i { width: 100%; max-width: 24px; background: var(--accent); border-radius: 4px 4px 0 0; transform-origin: bottom; transition: opacity .15s, height .3s, scale .45s calc(var(--i) * 12ms) cubic-bezier(.2,.8,.2,1); @starting-style { scale: 1 0; } } .plot:hover i:not(.on) { opacity: .5; }
  .axis { display: flex; justify-content: space-between; margin: 4px 0 18px; font-size: 12.5px; color: var(--dim); }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 14px; } th { font-weight: 600; text-align: left; color: var(--dim); font-size: 13px; } td, th { padding: 4px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; vertical-align: top; } td:not(:first-child), th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; padding-left: 14px; white-space: nowrap; }
  td small { display: block; } .open { text-align: left; } .open:hover { text-decoration: underline; }
  small { color: var(--dim); font-size: 13px; }
</style>
