<!-- Right-click on a session: its settings and Claude Code's slash commands, without typing them. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { pop } from '../motion'
  import { codexChoices, haikuPlans, sessionChoices, prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { forgetOwn, own as cloudOwn } from '../cloud.svelte'
  import { opener } from '../opener'
  import { inherited, setNews } from '../manager.svelte'
  import { newsLabel } from '../manager'
  import { nameOf } from '../types'
  let { at: opened }: { at: { id: string; x: number; y: number } } = $props()
  // Kept from when it opened: the store lets go of it before the closing animation ends.
  const at = untrack(() => opened)
  const s = $derived(store.get(at.id))
  const choices = $derived(s?.agent ? codexChoices : sessionChoices)
  const own = $derived(prefs.options[at.id] ?? {})
  const news = $derived(prefs.news.find((r) => r.on === 'session' && r.key === at.id)?.level ?? '')
  let ask = $state<null | { command: string; label: string; optional?: boolean }>(null)
  let text = $state('')
  /** Commands go into Claude Code's own input, so they wait until it is free. */
  const why = $derived(!store.driver ? 'Commands need the desktop app.' : s?.run === 'elsewhere' ? 'This session is open in another terminal.' : s?.status === 'running' ? 'Commands are available when the reply finishes.' : s?.status === 'waiting' ? `Answer ${nameOf(s)} first.` : '')
  const rows = [['model', 'Model'], ['effort', 'Effort'], ['mode', 'Permissions']] as const
  const run = (command: string) => { if (!store.ownMenu(at.id, command)) store.driver?.command(at.id, command); store.panel = null }
  const commands: [string, string, string?][] = untrack(() => s?.agent) ? [['/review', 'Review changes'], ['/rewind', 'Rewind'], ['/branch', 'Branch'], ['/skills', 'Skills'], ['/mcp', 'MCP servers']] : [
    ['/goal', 'Set a goal', 'Keep working until this is true'], ['/btw', 'Side question', 'Your question. It isn’t added to the conversation'],
    ...(prefs.tools ? [['/muntin:split', 'Split into sessions', 'The task to divide'], ['/muntin:handoff', 'Hand off'], ['/muntin:tour', 'Tour the changes']] as [string, string, string?][] : []),
    ['/code-review', 'Review changes'], ['/rewind', 'Rewind'], ['/branch', 'Branch'], ['/export', 'Export'],
    ['/context', 'Context details'], ['/permissions', 'Permission rules'], ['/memory', 'Memory'], ['/mcp', 'MCP servers'], ['/skills', 'Skills'], ['/hooks', 'Hooks'],
  ]
  function submit(e: SubmitEvent) { e.preventDefault(); const t = text.trim().replace(/\s+/g, ' '); if (!ask || !t) return; if (ask.command === '/rename') { store.renameSession(at.id, t); store.panel = null } else run(`${ask.command} ${text.trim().replaceAll('\n', ' ')}`) }
  const place: Attachment<HTMLElement> = (el) => {
    const fit = () => {
      el.style.left = `${Math.max(8, Math.min(at.x, innerWidth - el.offsetWidth - 8))}px`
      el.style.top = `${Math.max(8, Math.min(at.y, innerHeight - el.offsetHeight - 8))}px`
    }
    const o = new ResizeObserver(fit)
    o.observe(el)
    el.focus()
    return () => o.disconnect()
  }
  const focus = (el: HTMLInputElement) => { el.focus(); el.select() }
</script>

{#if s}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="back" onpointerdown={(e) => { if (e.target === e.currentTarget) store.panel = null }} oncontextmenu={(e) => { e.preventDefault(); if (e.target === e.currentTarget) store.panel = null }}>
    <div class="box scroll" role="dialog" aria-label="Settings for {s.title}" tabindex="-1" transition:pop|global={{ y: -6, duration: 130 }} {@attach place}>
      <div class="head"><b>{s.title}</b><button class="link" disabled={s.run === 'elsewhere'} title={s.run === 'elsewhere' ? why : undefined} onclick={() => { ask = { command: '/rename', label: 'New name' }; text = s.title }}>Rename</button></div>
      {#if ask}
        <form onsubmit={submit}><input class="field" id="panel-text" aria-label={ask.label} placeholder={ask.label} bind:value={text} {@attach focus} /><button class="btn go" disabled={!text.trim()}>{ask.command === '/rename' ? 'Rename' : 'Send'}</button></form>
      {/if}
      {#if cloudOwn(s)}
        <small>It runs in Claude’s cloud. Its model and permissions are set on claude.ai.</small>
        <div class="cmds"><button onclick={() => { opener.link(s.cloud!.url); store.panel = null }}>Open on claude.ai</button><button onclick={() => { store.togglePin(s.id); store.panel = null }}>{prefs.pinned.includes(s.id) ? 'Unpin' : 'Pin'}</button><button title="It stays on claude.ai" onclick={() => { store.panel = null; forgetOwn(s.id) }}>Remove from Muntin</button></div>
      {:else}
      {#each rows as [key, label] (key)}
        <div class="row" role="group" aria-label={label}><span>{label}</span><div class="seg slide">{#each choices[key] as [value, name] (value)}<button aria-pressed={(own[key] ?? '') === value} onclick={() => store.setOptions(at.id, { [key]: value })}>{name}</button>{/each}</div></div>
      {/each}
      <small>{s.restart ? s.behind ? 'Applies when its background command has ended.' : 'Applies when the current work finishes.' : 'Only for this session, from your next message.'}{#if s.model}{' '}Now using {s.model}{s.effort ? `, ${s.effort} effort` : ''}.{/if}{#if own.model === 'haiku' && own.mode === 'plan'} {haikuPlans}{/if}</small>
      {#if store.get(prefs.manager) && s.id !== prefs.manager}
        <div class="row" role="group" aria-label="News from the manager"><span>Manager</span><div class="seg slide">{#each [['', 'Default'], ['all', 'Every time'], ['important', 'Important'], ['off', 'Nothing']] as const as [value, name] (value)}<button title={value ? newsLabel[value] : `As its tab, folder or the default: ${inherited(s)}`} aria-pressed={news === value} onclick={() => setNews('session', s.id, value)}>{name}</button>{/each}</div></div>{/if}
      <div class="row ctx"><span>Context</span><div class="track" role="meter" aria-label="Context used" aria-valuenow={s.context} aria-valuemin="0" aria-valuemax="100"><i class={{ high: s.context >= 80 }} style:width="{s.context}%"></i></div><em>{s.context}%</em>
        <button class="btn" disabled={!!why} title="Summarize the conversation to free up context" onclick={() => run('/compact')}>Compact</button><button class="btn" disabled={!!why} title="Start with an empty context. This conversation stays in the list." onclick={() => run('/clear')}>Clear</button></div>
      {#if !s.agent}<div class="row"><span>Remote</span>{#if s.remote && s.awake}<p>On. Continue on your phone or at claude.ai.</p><button class="btn" onclick={() => { store.driver?.link(s.remote!); store.panel = null }}>Open</button><button class="btn" disabled={!!why} onclick={() => run('/remote-control')}>QR code or turn off</button>{:else}<p>Continue this session on your phone.</p><button class="btn" disabled={!!why} title="/remote-control" onclick={() => run('/remote-control')}>Turn on</button>{/if}</div>{/if}
      <div class="cmds">{#each commands as [command, label, needs] (command)}<button disabled={!!why} title={command} onclick={() => { if (needs) { ask = { command, label: needs }; text = '' } else run(command) }}>{label}</button>{/each}</div>
      {#if why}<small>{why}</small>{/if}
      {/if}
    </div>
  </div>
{/if}

<style>
  .row p { flex: 1; margin: 0; color: var(--dim); }
  .back { position: fixed; inset: 0; z-index: 30; }
  .box { position: fixed; width: min(510px, calc(100vw - 16px)); max-height: calc(100vh - 16px); padding: 14px 16px; display: grid; gap: 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 18px 50px rgb(0 0 0 / .28); font-size: 14px; outline: 0; }
  .head { display: flex; gap: 12px; align-items: baseline; } .head b { flex: 1; font-size: 15px; font-weight: 680; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .link { color: var(--dim); font-size: 13.5px; } .link:hover { color: var(--ink); text-decoration: underline; }
  form { display: flex; gap: 8px; } form .field { flex: 1; }
  .row { display: flex; align-items: center; gap: 10px; } .row > span { flex: 0 0 84px; color: var(--dim); }
  .seg { flex: 1; display: flex; flex-wrap: wrap; gap: 2px; }
  .seg button { padding: 3px 9px; border-radius: 6px; font-size: 13.5px; } .seg button:hover { background: var(--soft); } .seg [aria-pressed='true'], .seg [aria-pressed='true']:hover { background: none; color: var(--accent-ink); } .seg { --slide: var(--accent); --slide-r: 6px; }
  small { font-size: 13px; color: var(--dim); }
  .ctx { padding-top: 10px; border-top: 1px solid var(--line); } em { font-style: normal; font-variant-numeric: tabular-nums; } .ctx .btn { min-height: 28px; padding: 0 9px; font-size: 13px; }
  .track { flex: 1; height: 7px; border-radius: 4px; background: var(--soft); overflow: hidden; } .track i { display: block; height: 100%; border-radius: 4px; background: var(--accent); } .track .high { background: var(--wait); }
  .cmds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin: 0 -8px; } .cmds button { padding: 5px 8px; border-radius: 6px; text-align: left; } .cmds button:hover { background: var(--soft); }
  button:disabled { opacity: .45; cursor: default; }
</style>
