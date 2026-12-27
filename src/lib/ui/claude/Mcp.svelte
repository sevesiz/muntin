<!-- /mcp: the servers whose tools Claude can use here. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { asking, tell } from '../../ask'
  import { need, servers, serverStates, type Server } from '../../claude'
  import { call } from '../../files.svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id }: { id: string } = $props()
  let list = $state.raw<Server[]>([]), first = $state(true), working = $state(''), error = $state(''), note = $state(''), q = $state(''), untrusted = $state(false)
  const s = $derived(store.get(id)), hits = $derived(list.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())))
  /** What needs attention comes first. */
  const groups = $derived(serverStates.map((g) => [g, hits.filter((x) => x.state === g)] as const).filter(([, l]) => l.length))
  async function load(turn?: [string, boolean]) {
    const r = await asking(id, ['mcp_status'], { servers: true, turn })
    list = servers(need(r.answers[0]), r.unapproved); untrusted = r.untrusted
  }
  async function act(name: string, go: () => Promise<unknown>) {
    working = name; error = ''; note = ''
    try { await go() } catch (e) { error = String(e) }
    working = ''; first = false
  }
  const turn = (x: Server, on: boolean) => act(x.name, async () => { await load([x.name, on]); if (s?.awake && !tell(id, `/mcp ${on ? 'enable' : 'disable'} ${x.name}`)) note = 'This session follows when it starts again.' })
  const again = (x: Server) => act(x.name, async () => { tell(id, `/mcp reconnect ${x.name}`); await load() })
  const signIn = (x: Server) => act(x.name, async () => { note = 'Finish signing in in your browser.'; await call('mcp_sign_in', { folder: s!.folder, name: x.name }); note = ''; tell(id, `/mcp reconnect ${x.name}`); await load() })
  $effect(() => { void untrack(() => act('all', load)) })
</script>

<Shell {id} title="MCP servers" about="Tools that Claude can use in “{s?.title}”. Muntin has just tried each server itself." command="/mcp" {error} {note} busy={first ? 'Asking the servers. One that doesn’t answer can take a few seconds' : ''}>
  {#if untrusted}<p class="hint">You haven’t trusted this folder yet, so its servers weren’t started.</p>{/if}
  {#if list.length > 8}<input class="field" id="mcp-q" aria-label="Search servers" placeholder="Search {list.length} servers" bind:value={q} />{/if}
  <div class="list scroll" aria-busy={!!working}>
    {#each groups as [name, all] (name)}<h3>{name}</h3>
      {#each all as x (x.name)}<div class="row"><i class={{ ok: name === 'Connected', bad: name === 'Failed', wait: name === 'Needs sign-in' || name === 'Waiting for your approval' }}></i>
        <div class="what">{#if x.tools.length}<details><summary><b>{x.name}</b><small>{x.tools.length} {x.tools.length === 1 ? 'tool' : 'tools'}</small></summary><ul>{#each x.tools as t (t.name)}<li><b>{t.name}</b> {t.does}</li>{/each}</ul></details>{:else}<b>{x.name}</b>{/if}<small title={x.at}>{x.from}</small>{#if x.error}<small class="error">{x.error}</small>{/if}{#if name === 'Waiting for your approval'}<small>It comes with the project. Claude Code asks about it when a session starts.</small>{/if}</div>
        {#if name === 'Needs sign-in'}<button class="btn" disabled={!!working} onclick={() => signIn(x)}>Sign in</button>{:else if name === 'Failed' || name === 'Connecting'}<button class="btn" disabled={!!working} onclick={() => again(x)}>Try again</button>{/if}
        {#if name !== 'Waiting for your approval'}<button class="btn" disabled={!!working} onclick={() => turn(x, name === 'Off')}>{working === x.name ? '…' : name === 'Off' ? 'Turn on' : 'Turn off'}</button>{/if}</div>{/each}
    {:else}{#if !error}<p class="none">{q ? 'No server matches.' : 'No servers are set up. Add one with “claude mcp add” in a terminal.'}</p>{/if}{/each}
  </div>
</Shell>

<style>
  i { flex: none; width: 8px; height: 8px; margin-top: 10px; border-radius: 50%; background: var(--dim); } .ok { background: var(--add); } .bad { background: var(--del); } .wait { background: var(--wait); } .error { color: var(--del); }
  summary { cursor: pointer; } summary small { margin-left: 8px; } ul { margin: 6px 0 4px; padding: 0; list-style: none; display: grid; gap: 4px; font-size: 13.5px; color: var(--dim); } li { overflow-wrap: anywhere; } li b { color: var(--ink); }
</style>
