<script lang="ts">
  import { store } from '../store.svelte'
  import { prefs } from '../settings.svelte'
  import type { Cell } from '../types'
  import { call } from '../files.svelte'
  import AgentList from './AgentList.svelte'
  import History from './History.svelte'
  import Log from './Log.svelte'
  import Overview from './Overview.svelte'
  import Todo from './Todo.svelte'
  let { cell }: { cell: Extract<Cell, { kind: 'monitor' }> } = $props()

  let output = $state('')
  $effect(() => {
    if (cell.view !== 'command' || !cell.folder || cell.output) return
    const { folder, command, every } = cell
    let stopped = false
    const run = async () => {
      if (stopped) return
      output = await call('run_command', { folder, command }).then((o) => o.trimEnd() || 'Finished with no output.', String)
      setTimeout(run, every * 1000)
    }
    void run()
    return () => { stopped = true }
  })
  const awake = $derived(store.sessions.filter((s) => s.awake))
  const using = $derived(awake.filter((s) => s.context))
  const files = $derived.by(() => {
    const m = new Map<string, { folder: string; file: string; by: string[] }>()
    for (const s of store.sessions) for (const file of s.files) {
      const k = `${s.folder}/${file}`
      const row = m.get(k) ?? { folder: s.folder, file, by: [] }
      row.by.push(s.title)
      m.set(k, row)
    }
    return [...m.values()].sort((a, b) => b.by.length - a.by.length)
  })
</script>

{#snippet bar(label: string, value: number, note: string)}
  <div class="meter"><b>{label}</b><span class="v">{value}%</span>
    <div class="track" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin="0" aria-valuemax="100"><i class={{ high: value >= 80 }} style:width="{value}%"></i></div>
    {#if note}<small>{note}</small>{/if}</div>
{/snippet}

{#if cell.view === 'activity'}
  <Log />
{:else}
  <div class="scroll body">
    {#if cell.view === 'overview'}<Overview />
    {:else if cell.view === 'agents'}<AgentList />
    {:else if cell.view === 'todo'}<Todo />
    {:else if cell.view === 'history'}<History />
    {:else if cell.view === 'usage'}
      {#if store.usage.fiveHour !== null}{@render bar('5-hour limit', store.usage.fiveHour, `Resets ${store.usage.fiveHourReset}`)}{:else}<p class="off first">Limits appear after the first reply from a session that Muntin runs.</p>{/if}
      {#if store.usage.week !== null}{@render bar('Weekly limit', store.usage.week, `Resets ${store.usage.weekReset}`)}{/if}
      {#each store.codex.limits as l (l.name)}{@render bar(`Codex, ${l.name.toLowerCase()}`, l.used, l.reset && `Resets ${l.reset}`)}{/each}
      {#if using.length}<h3>Context used by session</h3>{/if}
      {#each using as s (s.id)}{@render bar(s.title, s.context, '')}{/each}
    {:else if cell.view === 'files'}
      {#if !files.length}<p class="off first">Files that open sessions change appear here.</p>{/if}
      {#each files as f (f.folder + f.file)}
        <div class={['file', { clash: f.by.length > 1 }]}><button title="Edit this file" onclick={() => store.openFile(f.folder, f.file)}><code>{f.file}</code></button><small>{f.by.length > 1 ? 'Changed by ' + f.by.join(' and ') : `${f.by[0]}, ${f.folder}`}</small></div>
      {/each}
    {:else if cell.view === 'processes'}
      <p class="sum"><b>{awake.length} running</b>, {(awake.reduce((n, s) => n + s.mb, 0) / 1024).toFixed(1)} GB of memory</p>
      {#each store.driver ? awake : store.sessions as s (s.id)}
        <div class="proc"><span class={{ off: !s.awake }}>{s.title}</span>
          {#if s.awake}<span class="v">{s.agent ? 'Codex' : `${s.mb} MB`}</span>{#if s.run === 'elsewhere'}<span class="off">Other terminal</span>{:else}<button disabled={s.status !== 'idle'} onclick={() => store.sleep(s.id)}>Sleep</button>{/if}{:else}<span class="off">Asleep</span>{/if}</div>
      {/each}
    {:else if cell.view === 'command'}
      <p class="cmd">{cell.command}</p>
      {#if cell.output || output}<pre class="scroll">{cell.output || output}</pre>{:else}<p class="off">{cell.folder ? 'Running' : 'Open a session first, then add this again. Commands run in its folder.'}</p>{/if}
      <small>Runs every {cell.every} seconds{cell.folder ? ` in ${cell.folder}` : ''}</small>
    {/if}
  </div>
{/if}

<style>
  .body { flex: 1; min-height: 0; padding: 14px 18px; font-size: 14.5px; }
  small { color: var(--dim); font-size: 13px; }
  h3 { font-size: 14px; margin: 20px 0 10px; }
  .meter { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; margin-bottom: 14px; }
  .meter b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .v { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .track, .meter small { grid-column: 1 / -1; }
  .track { height: 7px; border-radius: 4px; background: var(--soft); overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--accent); border-radius: 4px; transition: width .5s cubic-bezier(.2,.8,.2,1), background .3s; @starting-style { width: 0 !important; } }
  .track .high { background: var(--wait); }
  .file button { text-align: left; } .file button:hover { text-decoration: underline; }
  .file { display: grid; padding: 7px 0; border-bottom: 1px solid var(--line); }
  code { font: 13.5px var(--mono); overflow-wrap: anywhere; }
  .clash small, .clash code { color: var(--wait); } .clash code { font-weight: 650; }
  .sum { margin: 0 0 8px; }
  .proc { display: flex; gap: 14px; align-items: center; min-height: 34px; border-bottom: 1px solid var(--line); }
  .proc span:first-child { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .proc button { font-weight: 600; min-height: 28px; } .proc button:hover { text-decoration: underline; } .proc button:disabled { opacity: .45; text-decoration: none; cursor: default; }
  .off { color: var(--dim); }
  .first { margin-top: 0; }
  .cmd { margin: 0 0 8px; font: 13px var(--mono); color: var(--dim); }
  pre { margin: 0 0 8px; font: 13px/1.7 var(--mono); }
</style>
