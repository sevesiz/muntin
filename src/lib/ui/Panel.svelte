<script lang="ts">
  /** A screen of Claude Code with tabs, a search box or settings, drawn by Muntin. */
  import { untrack } from 'svelte'
  import { nthOf, type Doing, type Item, type Keys, type Panel } from '../panel'
  import Icon from './Icon.svelte'
  let { p, keys, busy, act }: { p: Panel; keys: Keys; busy: boolean; act: (what: Doing) => Promise<void> } = $props()
  let find = $state(untrack(() => p.typed)), line = $state(''), timer: ReturnType<typeof setTimeout> | undefined
  /** A list that is all here is searched here. Else Claude Code searches. */
  const whole = $derived(!p.rest && !p.typed)
  const shown = $derived.by(() => { const w = find.trim().toLowerCase(); return whole && w ? p.items.filter((x) => `${x.label} ${x.value} ${x.more} ${x.group}`.toLowerCase().includes(w)) : p.items })
  function search() { clearTimeout(timer); if (!whole || p.rest) timer = setTimeout(() => void act({ do: 'find', text: find.trim() }), 350) }
  const pick = (x: Item, mark = false) => act({ do: 'pick', item: x, nth: nthOf(p.items, x), mark })
  const long = (x: Item) => x.value.length > 34
  const onOff = (x: Item) => !x.opens && (x.value === 'on' || x.value === 'off')
  const has = (k: string) => keys.some(([x]) => x === k)
  /** Space goes through what a skill may do. */
  const turns = $derived(p.items.some((x) => x.mark && !x.box) && has('space') && !has('enter'))
  const states: [RegExp, string][] = [[/^name-only · /, 'Name only'], [/^user-only · /, 'Only by you'], [/^locked/, '']]
  const allowed = (x: Item) => (x.mark === '◯' ? 'Off' : states.find(([r]) => r.test(x.value))?.[1] ?? 'On')
  const detail = (x: Item) => x.value.replace(/^(name|user)-only · /, '')
  const url = /^(.*?)(https?:\/\/\S+)$/
  const focus = (el: HTMLElement) => el.focus()
</script>

{#if p.tabs.length}<div class="tabs" role="tablist">{#each p.tabs as t, i (t)}<button role="tab" aria-selected={i === p.tab} disabled={busy} onclick={() => { find = ''; if (i !== p.tab) void act({ do: 'tab', to: i }) }}>{t}</button>{/each}</div>{/if}
{#if p.search !== null}<label class="find"><Icon name="search" /><input id="panel-find" aria-label="Search" placeholder={/^type/.test(p.search) ? 'Search' : p.search.replace(/…$/, '')} spellcheck="false" bind:value={find} oninput={search} {@attach focus} /></label>{/if}
{#each p.above as t}<p>{t}</p>{/each}
{#if p.art.length}<pre class="scroll">{p.art.join('\n')}</pre>{/if}
{#if p.input}
  <form onsubmit={(e) => { e.preventDefault(); if (line.trim()) void act({ do: 'write', text: line.trim() }) }}><label for="panel-line">{p.input.label}</label><div><input id="panel-line" class="field" spellcheck="false" disabled={busy} bind:value={line} {@attach focus} /><button class="btn go" disabled={busy || !line.trim()}>Continue</button></div></form>
{/if}
{#if p.fields.length}<dl class="scroll">{#each p.fields as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>{/if}
{#if p.items.length}
  <div class="list scroll" aria-busy={busy}>
    {#each shown as x, i (x)}
      {#if x.group && x.group !== shown[i - 1]?.group}<h3>{x.group}</h3>{/if}
      {#if onOff(x)}
        <label class="row"><span><b>{x.label}</b>{#if x.more}<small>{x.more}</small>{/if}</span><input type="checkbox" checked={x.value === 'on'} disabled={busy} onclick={(e) => { e.preventDefault(); void pick(x) }} /></label>
      {:else if turns}
        <div class="row"><span><b>{x.label}</b><small>{detail(x)}</small></span>{#if allowed(x)}<button class="btn" disabled={busy} aria-label="{x.label}: {allowed(x)}. Change" onclick={() => pick(x)}>{allowed(x)}</button>{/if}</div>
      {:else}
        <div class="line">
          {#if x.box}<input type="checkbox" aria-label="Choose {x.label}" checked={/[x✔✓*]/.test(x.mark)} disabled={busy} onclick={(e) => { e.preventDefault(); void pick(x, true) }} />{/if}
          <button class="row" disabled={busy} aria-current={!x.box && /[✔✓●◉]/.test(x.mark) || undefined} onclick={() => pick(x)}><span><b>{x.label}</b>{#if long(x)}<small>{x.value}</small>{/if}{#if x.more}<small>{x.more}</small>{/if}</span>{#if x.value && !long(x)}<em>{x.value}</em>{/if}{#if x.opens}<Icon name="right" />{:else if !x.box && /[✔✓●◉]/.test(x.mark)}<Icon name="check" />{/if}</button>
        </div>
      {/if}
    {:else}<p>Nothing found.</p>{/each}
    {#if p.rest}<p class="rest">{p.rest} more. Search to find them.</p>{/if}
  </div>
{/if}
{#if p.turn}<div class="turn"><span>{p.turn}</span><button class="btn" aria-label="Less" disabled={busy} onclick={() => act({ do: 'turn', to: 'left' })}>←</button><button class="btn" aria-label="More" disabled={busy} onclick={() => act({ do: 'turn', to: 'right' })}>→</button></div>{/if}
{#each p.notes as t}{const m = $derived(url.exec(t))}<p>{#if m}{m[1]}<span class="url">{m[2]}</span>{:else}{t}{/if}</p>{/each}

<style>
  p { margin: 0; max-width: 68ch; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .url { user-select: text; }
  .tabs { display: flex; flex-wrap: wrap; gap: 2px; margin: 0 -8px; } .tabs button { padding: 6px 12px; border-radius: 8px; font-size: 14.5px; color: var(--dim); } .tabs button:hover { color: var(--ink); } .tabs [aria-selected=true] { background: var(--soft); color: var(--ink); font-weight: 600; }
  .find { display: flex; align-items: center; gap: 10px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--r); color: var(--dim); } .find:focus-within { border-color: var(--accent); } .find input { flex: 1; min-width: 0; padding: 9px 0; border: 0; background: none; outline: 0; color: var(--ink); }
  pre { margin: 0; flex: none; font: 13px/1.5 var(--mono); user-select: text; } form { display: grid; gap: 8px; } form label { font-weight: 600; } form div { display: flex; gap: 8px; } .field { flex: 1; min-width: 0; font-family: var(--mono); }
  dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 22px; margin: 0; min-height: 0; overflow: auto; font-size: 14.5px; } dt { color: var(--dim); } dd { margin: 0; overflow-wrap: anywhere; user-select: text; }
  .list { flex: 1 1 auto; min-height: 0; margin: 0 -12px; } h3 { margin: 14px 12px 2px; font-size: 13.5px; font-weight: 600; color: var(--dim); } h3:first-child { margin-top: 0; }
  .turn { display: flex; align-items: center; gap: 8px; } .turn span { flex: 1; font-weight: 550; }
  .line { display: flex; align-items: center; } .line > input { margin: 0 0 0 12px; }
  .row { flex: 1; min-width: 0; display: flex; align-items: center; gap: 14px; width: 100%; min-height: 40px; padding: 7px 12px; border-radius: 8px; text-align: left; } label.row { cursor: pointer; } label.row:hover, button.row:hover, button.row:focus-visible { background: var(--soft); }
  .row span { flex: 1; min-width: 0; } b { font-weight: 550; overflow-wrap: anywhere; } small { display: block; font-size: 13.5px; color: var(--dim); overflow-wrap: anywhere; } em { flex: none; max-width: 45%; font-style: normal; font-size: 14px; color: var(--dim); overflow-wrap: anywhere; text-align: right; }
  input[type=checkbox] { flex: none; width: 18px; height: 18px; accent-color: var(--accent); } .rest { padding: 10px 12px; }
</style>
