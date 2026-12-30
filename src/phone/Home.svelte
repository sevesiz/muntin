<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte'
  import Mark from '../lib/ui/Mark.svelte'
  import { ago, type Overview, type Row, type State } from '../lib/phone'
  import Alerts from './Alerts.svelte'
  import Install from './Install.svelte'
  import Sheet from './Sheet.svelte'
  import { install } from './installer.svelte'
  import { link } from './link.svelte'
  import { view } from './view.svelte'
  let { o }: { o: Overview } = $props()
  const tab = $derived(view.tab === '' || o.tabs.some((t) => t.id === view.tab) ? view.tab! : o.at)
  /** In a tab, in the order of its panes. All of them together start with what needs an answer. */
  const here = $derived(tab ? (o.tabs.find((t) => t.id === tab)?.ids ?? []).flatMap((id) => o.rows.find((r) => r.id === id) ?? []) : o.rows)
  const shown = $derived(view.only ? here.filter((r) => r.state === view.only) : here)
  const kinds: [State, string][] = [['needs', 'need you'], ['working', 'working'], ['done', 'done']]
  const heads: Record<State, string> = { needs: 'Needs you', working: 'Working', done: 'Done' }
  const waits = (id: string) => o.rows.filter((r) => r.state === 'needs' && (!id || r.tabs.includes(id))).length
  let up = $state(''), bell = $state(false), adding = $state(false)
  const sheet = $derived(o.rows.find((r) => r.id === up && r.want))
  const time = (r: Row) => ago(r.at, link.now)
  const foot = (r: Row) => (r.state === 'needs' ? 'Needs you' : r.state === 'working' ? (time(r) && time(r) !== 'now' ? `Working, ${time(r)}` : 'Working') : r.at ? `Done, ${time(r) === 'now' ? 'just now' : `${time(r)} ago`}` : 'Ready')
  const tap = (r: Row) => { if (r.want) up = r.id; else link.go({ session: r.id }) }
  const text = (r: Row) => (r.want && r.want.kind !== 'plan' ? r.want.text : r.last || r.now || r.asked).replaceAll(/\*\*|`/g, '')
</script>

<header>
  <div class="top"><Mark size={26} busy={o.rows.some((r) => r.state === 'working')} wait={waits('') > 0} /><h1>{o.computer}</h1>
    <button aria-label="Notifications" onclick={() => (bell = true)}><Icon name="bell" /></button>
    <div role="group" aria-label="View">
      <button aria-label="Panes" aria-pressed={!view.list} onclick={() => view.set({ list: false })}><Icon name="grid" /></button><button aria-label="List" aria-pressed={view.list} onclick={() => view.set({ list: true })}><Icon name="overview" /></button>
    </div>
  </div>
  <div class="tabs">{#each [...o.tabs, { id: '', name: 'All' }] as t (t.id)}{const n = $derived(waits(t.id))}<button aria-pressed={t.id === tab} {@attach (el) => { if (t.id === tab) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }} onclick={() => { view.tab = t.id; view.only = '' }}><span>{t.name}</span>{#if n} ({n}){/if}</button>{/each}</div>
</header>
<main>
  <div class="counts">
    {#each kinds as [k, l]}{const n = $derived(here.filter((r) => r.state === k).length)}<button class={[k, { none: !n }]} aria-pressed={view.only === k} onclick={() => (view.only = view.only === k ? '' : k)}><b>{n}</b>{l}</button>{/each}
  </div>
  {#if !view.list}
    <div class="panes">
      {#each shown as r (r.id)}
        <button class={['pane', r.state]} onclick={() => tap(r)}><b>{r.name}</b><span class="text">{text(r)}</span><span class="foot">{foot(r)}{#if r.codex}<i>Codex</i>{/if}</span></button>
      {/each}
    </div>
  {:else}
    {#each kinds as [k]}
      {const rows = $derived(shown.filter((r) => r.state === k))}
      {#if rows.length}<section><h2 class={k}>{heads[k]}</h2>
        {#each rows as r (r.id)}<button class="line" onclick={() => tap(r)}><span><b>{r.name}</b><small>{r.state === 'working' ? r.now || r.last : text(r)}</small></span><i class={k}>{time(r)}</i></button>{/each}
      </section>{/if}
    {/each}
  {/if}
  {#if !shown.length}<p>{view.only ? 'Nothing here.' : tab ? 'This tab has no sessions.' : 'Sessions that are open in Muntin appear here.'}</p>{/if}
  {#if install.possible && !install.over}<div class="add"><button onclick={() => (adding = true)}><b>Install as an app</b><small>Its own icon, apart from the browser</small></button><button aria-label="Don’t show this again" onclick={() => install.close()}><Icon name="close" /></button></div>{/if}
</main>
{#if sheet?.want}<Sheet row={sheet} want={sheet.want} onclose={() => (up = '')} />{/if}
{#if bell}<Alerts onclose={() => (bell = false)} oninstall={() => { bell = false; adding = true }} />{/if}
{#if adding}<Install onclose={() => (adding = false)} />{/if}

<style>
  header { flex: none; padding: 14px 18px 0; border-bottom: 1px solid var(--line); }
  .top { display: flex; align-items: center; gap: 12px; padding-bottom: 6px; } h1 { flex: 1; margin: 0; font-size: 20px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .top div { display: flex; margin-right: -8px; } .top button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 10px; color: var(--dim); } .top [aria-pressed='true'] { background: var(--soft); color: var(--ink); }
  .tabs { display: flex; gap: 22px; overflow-x: auto; scrollbar-width: none; margin: 0 -18px; padding: 0 18px; } .tabs button { flex: none; min-height: 44px; border-bottom: 2.5px solid transparent; font-weight: 600; color: var(--dim); white-space: nowrap; } .tabs span { display: inline-block; max-width: 190px; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; } .tabs [aria-pressed='true'] { border-color: var(--ink); color: var(--ink); }
  main { flex: 1; overflow-y: auto; padding: 14px 18px 22px; display: flex; flex-direction: column; gap: 18px; }
  .counts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .counts button { min-height: 56px; border: 1.5px solid var(--soft); border-radius: 10px; background: var(--soft); font-size: 14px; line-height: 1.2; color: var(--dim); } .counts b { display: block; font-size: 18px; color: var(--ink); } .counts [aria-pressed='true'] { border-color: var(--ink); background: var(--bg); }
  .counts .needs b, i.needs, h2.needs, .needs .foot { color: var(--wait); } .counts .working b, i.working, .working .foot { color: var(--accent); } .counts .none b { color: var(--dim); }
  .panes { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); grid-auto-rows: 172px; gap: 10px; }
  .pane { display: flex; flex-direction: column; gap: 5px; padding: 12px; border: 1.5px solid var(--line); border-radius: 12px; background: var(--panel); text-align: left; overflow: hidden; } .pane.needs { border-color: var(--wait); }
  .pane b { flex: none; font-size: 15px; line-height: 1.25; font-weight: 600; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
  .text { flex: 1; min-height: 0; font-size: 14px; line-height: 1.4; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; line-clamp: 5; overflow: hidden; overflow-wrap: anywhere; } .foot { flex: none; display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; color: var(--dim); } .foot i { font-style: normal; font-weight: 450; color: var(--dim); }
  h2 { margin: 0; font-size: 15px; color: var(--dim); } .line { width: 100%; min-height: 60px; display: flex; align-items: center; gap: 12px; padding: 7px 0; border-bottom: 1px solid var(--line); text-align: left; } .line > span { flex: 1; } .line b { display: block; font-weight: 600; overflow-wrap: anywhere; } small { display: block; font-size: 14px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .line i { font-style: normal; font-size: 14px; color: var(--dim); white-space: nowrap; }
  p { margin: 0; color: var(--dim); }
  .add { flex: none; display: flex; margin-top: auto; border-radius: 12px; background: var(--soft); } .add button { min-height: 60px; padding: 8px 14px; text-align: left; } .add button:first-child { flex: 1; min-width: 0; } .add button:last-child { width: 52px; display: grid; place-items: center; color: var(--dim); } .add b { display: block; font-weight: 600; }
  button:active { opacity: .7; }
</style>
