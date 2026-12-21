<script lang="ts">
  import { crossfade, fade, pop } from '../motion'
  import { fonts, themes, type ThemeName } from '../themes'
  import { claude, claudeSettings, prefs, savePrefs } from '../settings.svelte'
  import { about, store } from '../store.svelte'
  import { noticeLabel, type NoticeKind } from '../types'
  import Icon from './Icon.svelte'

  const folder = store.current?.folder ?? '~'
  // Muntin can't write Claude Code's settings yet, so the desktop app leaves them to the terminal.
  const pages = [...(store.driver ? [] : [['claude', 'Claude Code'] as const]), ['look', 'Appearance'] as const, ['muntin', 'Muntin'] as const, ['prompts', 'Saved prompts'] as const, ['notify', 'Notifications'] as const]
  let page = $state<'claude' | 'look' | 'muntin' | 'prompts' | 'notify'>(pages[0]![0])
  let name = $state(''), text = $state('')
  function addPrompt(e: SubmitEvent) {
    e.preventDefault()
    const n = name.trim().replace(/^\//, '').replace(/\s+/g, '-')
    if (!n || !text.trim()) return
    prefs.prompts = [...prefs.prompts.filter((p) => p.name !== n), { name: n, text: text.trim() }]
    name = text = ''
  }
  let scope = $state<'user' | 'folder'>('user')
  const target = $derived(scope === 'folder' ? folder : null)
  $effect(() => { JSON.stringify(prefs); savePrefs() })
  $effect(() => { if (store.settings) document.getElementById(`set-${store.settings}`)?.focus() })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global onclick={(e) => e.target === e.currentTarget && (store.settings = null)}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Settings">
    <nav class="slide">
      <h2>Settings</h2>
      {#each pages as [k, l]}<button class={{ on: page === k }} aria-current={page === k} onclick={() => (page = k)}>{l}</button>{/each}
    </nav>
    <div class="scroll body">
      <button class="icon x" aria-label="Close settings" onclick={() => (store.settings = null)}><Icon name="close" /></button>
      {#if page === 'claude'}
        <div class="scope" role="group" aria-label="Applies to">
          <button class={{ on: scope === 'user' }} aria-pressed={scope === 'user'} onclick={() => (scope = 'user')}>All folders</button>
          <button class={{ on: scope === 'folder' }} aria-pressed={scope === 'folder'} onclick={() => (scope = 'folder')}>Only {folder}</button>
        </div>
        {#each claudeSettings as c (c.key)}
          <div class="row">
            <label for="set-{c.key}">{c.label} <kbd>{c.slash}</kbd><small>{c.note}</small></label>
            <span>
              {#if target && claude.own(target, c.key)}<button class="reset" onclick={() => claude.reset(target, c.key)}>Use all-folders value</button>{/if}
              <select id="set-{c.key}" value={claude.value(target, c.key)} onchange={(e) => claude.set(target, c.key, e.currentTarget.value)}>{#each c.options as o}<option>{o}</option>{/each}</select>
            </span>
          </div>
        {/each}
        <p>These save to Claude Code’s own settings file, so the terminal uses them too. For any other command, type / in a message.</p>
      {:else if page === 'look'}
        <div class="themes" role="radiogroup" aria-label="Theme">
          {#each Object.entries(themes) as [k, t]}
            <button role="radio" aria-checked={prefs.palette === k} class={{ on: prefs.palette === k }} onclick={() => crossfade(() => (prefs.palette = k as ThemeName))}>
              <span class="pair">{#each [t.light, t.dark] as c}<span style:background={c[0]} style:color={c[3]}><b>Aa</b><i style:background={c[6]}></i><i style:background={c[2]}></i></span>{/each}</span>{t.name}
            </button>
          {/each}
        </div>
        <div class="row"><label for="set-theme">Light or dark</label><select id="set-theme" value={prefs.theme} onchange={(e) => { const v = e.currentTarget.value as typeof prefs.theme; crossfade(() => (prefs.theme = v)) }}><option value="system">Match Windows</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
        <div class="row"><label for="set-text">Text size</label><select id="set-text" bind:value={prefs.textSize}>{#each [14, 15, 16, 17, 18, 20] as n}<option value={n}>{n} px</option>{/each}</select></div>
        <div class="row"><label for="set-font">Font<small>For everything except code.</small></label><select id="set-font" bind:value={prefs.font}>{#each Object.entries(fonts) as [k, f]}<option value={k}>{f.name}</option>{/each}</select></div>
        <div class="row"><label for="set-motion">Motion<small>Windows’ own setting for animations also applies.</small></label><select id="set-motion" bind:value={prefs.motion}><option value="on">On</option><option value="off">Off</option></select></div>
      {:else if page === 'muntin'}
        <div class="row"><label for="set-agents">Agents beside their session<small>In the pane you’re using, when it’s wide enough.</small></label><select id="set-agents" bind:value={prefs.agentSide}><option value="right">On the right</option><option value="left">On the left</option><option value="off">Compact row</option></select></div>
        <label class="row chk"><span><span>Let Claude use this window<small>Claude can open files, suggest sessions and add to-dos. Adds /muntin:split, /muntin:handoff and /muntin:tour to sessions you start here. Your Claude Code settings aren’t changed.</small></span></span><input id="set-tools" type="checkbox" bind:checked={prefs.tools} /></label>
        <div class="row"><label for="set-hover">Enlarge a pane on hover<small>Clicking the enlarge button always works.</small></label><select id="set-hover" bind:value={prefs.hover}><option value="small">Small panes only</option><option value="always">All panes</option><option value="off">Off</option></select></div>
        <div class="row"><label for="set-delay">Hover delay</label><select id="set-delay" bind:value={prefs.hoverDelay}><option value={250}>Short</option><option value={450}>Medium</option><option value={800}>Long</option></select></div>
        <div class="row"><label for="set-awake">Sessions running at once<small>Each one uses about 250 MB. Past this number, the session idle longest goes to sleep and resumes when you message it.</small></label><select id="set-awake" bind:value={prefs.maxAwake}>{#each [2, 4, 6, 8, 12, 16] as n}<option value={n}>{n}</option>{/each}</select></div>
        {#if store.driver}
          <p>For Claude Code’s own settings, type a command such as /model or /config in a message.</p>
          {#if about.version}<p>Claude Code {about.version}. {about.version === about.tested ? 'Muntin was tested with this version.' : `Muntin was tested with ${about.tested}. If a conversation looks wrong, use the terminal view.`}</p>{/if}
        {/if}
      {:else if page === 'prompts'}
        <p class="top">Type / in a message to find these. Choosing one fills in the text, so you can edit it before sending.</p>
        {#each prefs.prompts as p (p.name)}
          <div class="row"><span class="saved"><b>/{p.name}</b><small>{p.text}</small></span><span><button class="reset" onclick={() => { name = p.name; text = p.text }}>Edit</button><button class="reset" onclick={() => (prefs.prompts = prefs.prompts.filter((x) => x !== p))}>Delete</button></span></div>
        {/each}
        <form onsubmit={addPrompt}>
          <input class="field" id="prompt-name" aria-label="Name" placeholder="Name, such as review" bind:value={name} />
          <textarea class="field" id="prompt-text" aria-label="Prompt" placeholder="Prompt" rows="4" bind:value={text}></textarea>
          <button class="btn go" disabled={!name.trim() || !text.trim()}>Save prompt</button>
        </form>
      {:else}
        <p class="top">Everything is kept in the activity log. Choose what also pops up.</p>
        {#each Object.entries(noticeLabel) as [k, l]}
          <label class="row chk"><span><Icon name={k as NoticeKind} />{l}</span><input id="pop-{k}" type="checkbox" bind:checked={prefs.popups[k as NoticeKind]} /></label>
        {/each}
      {/if}
    </div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 30; background: rgb(0 0 0 / .32); display: grid; place-items: center; padding: 16px; }
  .box { width: min(800px, 100%); height: min(580px, 100%); display: flex; background: var(--panel); border-radius: 12px; box-shadow: 0 18px 50px rgb(0 0 0 / .3); overflow: hidden; }
  nav { width: 180px; flex: none; padding: 18px 10px; background: var(--soft); display: flex; flex-direction: column; gap: 2px; }
  h2 { font-size: 18px; margin: 0 10px 10px; }
  nav button { text-align: left; padding: 7px 10px; border-radius: var(--r); font-size: 14.5px; } nav button:hover { background: color-mix(in srgb, var(--panel) 60%, transparent); } nav .on { font-weight: 650; }
  .body { flex: 1; padding: 18px 24px 24px; position: relative; }
  .x { position: absolute; right: 12px; top: 12px; }
  .scope { display: inline-flex; border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; margin: 0 40px 8px 0; } .scope button { padding: 5px 13px; font-size: 14px; } .scope .on { background: var(--ink); color: var(--panel); }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .row:first-of-type, .x + .row { margin-top: 26px; } .scope + .row, .row + .row { margin-top: 0; }
  label { font-weight: 600; } small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 44ch; }
  .row > span { display: flex; align-items: center; gap: 10px; flex: none; }
  .reset { font-size: 13px; color: var(--dim); } .reset:hover { color: var(--ink); text-decoration: underline; }
  .chk { font-weight: 500; cursor: pointer; } .chk input { width: 18px; height: 18px; accent-color: var(--accent); }
  p { font-size: 14px; color: var(--dim); margin: 14px 0 0; } .top { margin: 4px 40px 4px 0; } .top ~ .row { margin-top: 0; }
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; margin: 26px 0 10px; }
  .themes button { padding: 5px 5px 6px; border: 1.5px solid var(--line); border-radius: 10px; font-size: 13.5px; } .themes button:hover { border-color: var(--dim); } .themes .on { border-color: var(--accent); font-weight: 650; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; height: 46px; border-radius: 6px; overflow: hidden; margin-bottom: 5px; } .pair > span { display: flex; align-items: center; justify-content: center; gap: 4px; } .pair b { font-size: 14px; } .pair i { width: 8px; height: 18px; border-radius: 3px; }
  .themes + .row { margin-top: 0; }
  form { display: grid; gap: 8px; margin-top: 16px; justify-items: start; } form .field { width: 100%; } textarea { padding: 8px 10px; resize: vertical; }
  .row > .saved { display: block; flex: 1; overflow-wrap: anywhere; } .saved b { font: 600 14px var(--mono); } .saved small { max-width: none; white-space: pre-wrap; max-height: 60px; overflow: hidden; }
  @media (max-width: 640px) { .box { flex-direction: column; } nav { width: auto; flex-direction: row; flex-wrap: wrap; padding: 10px; } h2 { width: 100%; } .row { flex-wrap: wrap; gap: 8px; } }
</style>
