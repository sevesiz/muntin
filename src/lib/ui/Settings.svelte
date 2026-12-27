<script lang="ts">
  import { mac, systemName } from '../system'
  import { backdrop } from '../backdrop'
  import { crossfade, fade, pop } from '../motion'
  import { fonts, themes, type ThemeName } from '../themes'
  import { prefs, savePrefs } from '../settings.svelte'
  import { autostart } from '../desktop.svelte'
  import { store } from '../store.svelte'
  import { noticeKinds } from '../store.svelte'
  import { type NoticeKind } from '../types'
  import CodexDefaults from './CodexDefaults.svelte'
  import Defaults from './Defaults.svelte'
  import ManagerSettings from './ManagerSettings.svelte'
  import CloudSettings from './CloudSettings.svelte'
  import HoverSettings from './HoverSettings.svelte'
  import Icon from './Icon.svelte'
  import PhoneSettings from './PhoneSettings.svelte'

  /** Muntin's own settings, and apart from them those that belong to a tool and also apply outside Muntin. */
  const groups = $derived([
    ['Muntin', [['general', 'General'], ['sessions', 'Sessions'], ['look', 'Appearance'], ['hover', 'Pointer'], ['notify', 'Notifications'], ['phone', 'Phone'], ['cloud', 'Cloud'], ['manager', 'Manager'], ['prompts', 'Saved prompts']]],
    ['Command-line tools', [['claude', 'Claude Code'], ...(store.codex.on ? [['codex', 'Codex']] : [])]],
  ] as [string, [string, string][]][])
  /** Opened for a page, or for one of Claude Code's settings. */
  let page = $state(!store.settings ? 'general' : store.settings === 'manager' ? 'manager' : 'claude')
  let name = $state(''), text = $state('')
  function addPrompt(e: SubmitEvent) {
    e.preventDefault()
    const n = name.trim().replace(/^\//, '').replace(/\s+/g, '-')
    if (!n || !text.trim()) return
    prefs.prompts = [...prefs.prompts.filter((p) => p.name !== n), { name: n, text: text.trim() }]
    name = text = ''
  }
  let auto = $state(false), autoError = $state('')
  $effect(() => { if (store.driver) void autostart.get().then((v) => (auto = v), () => {}) })
  async function startUp(on: boolean) { autoError = ''; try { await autostart.set(on) } catch (e) { autoError = String(e) } auto = await autostart.get() }
  $effect(() => { JSON.stringify(prefs); savePrefs() })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.settings = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1" {@attach (el) => { if (!el.contains(document.activeElement)) el.focus() }}>
    <nav class="slide">
      <h2>Settings</h2>
      {#each groups as [title, pages] (title)}
        <h3>{title}</h3>
        {#each pages as [k, l] (k)}<button class={{ on: page === k }} aria-current={page === k} onclick={() => (page = k)}>{l}</button>{/each}
      {/each}
    </nav>
    <div class="scroll body">
      <button class="icon x" aria-label="Close settings" onclick={() => (store.settings = null)}><Icon name="close" /></button>
      {#if page === 'claude'}
        <Defaults />
      {:else if page === 'codex'}
        <CodexDefaults />
      {:else if page === 'look'}
        <div class="themes" role="radiogroup" aria-label="Theme">
          {#each Object.entries(themes) as [k, t]}
            <button role="radio" aria-checked={prefs.palette === k} class={{ on: prefs.palette === k }} onclick={() => crossfade(() => (prefs.palette = k as ThemeName))}>
              <span class="pair">{#each [t.light, t.dark] as c}<span style:background={c[0]} style:color={c[3]}><b>Aa</b><i style:background={c[6]}></i><i style:background={c[2]}></i></span>{/each}</span>{t.name}
            </button>
          {/each}
        </div>
        <div class="row"><label for="set-theme">Light or dark</label><select id="set-theme" value={prefs.theme} onchange={(e) => { const v = e.currentTarget.value as typeof prefs.theme; crossfade(() => (prefs.theme = v)) }}><option value="system">Match {systemName}</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
        <div class="row"><label for="set-text">Text size</label><select id="set-text" bind:value={prefs.textSize}>{#each [14, 15, 16, 17, 18, 20] as n}<option value={n}>{n} px</option>{/each}</select></div>
        <div class="row"><label for="set-font">Font<small>For everything except code.</small></label><select id="set-font" bind:value={prefs.font}>{#each Object.entries(fonts) as [k, f]}<option value={k}>{f.name}</option>{/each}</select></div>
        <div class="row"><label for="set-motion">Motion<small>{systemName}’s own setting for animations also applies.</small></label><select id="set-motion" bind:value={prefs.motion}><option value="on">On</option><option value="off">Off</option></select></div>
      {:else if page === 'hover'}
        <HoverSettings />
      {:else if page === 'manager'}
        <ManagerSettings />
      {:else if page === 'phone'}
        <PhoneSettings />
      {:else if page === 'cloud'}
        <CloudSettings />
      {:else if page === 'general'}
        <div class="row"><label for="set-launch">When Muntin opens</label><select id="set-launch" bind:value={prefs.launch}><option value="choose">Choose sessions</option><option value="last">Open the last layout</option></select></div>
        {#if store.driver}
          <label class="row chk"><span><span>{mac ? 'Open at login' : 'Start with Windows'}<small>Opens Muntin when you sign in.{#if autoError} {autoError}{/if}</small></span></span><input id="set-auto" type="checkbox" checked={auto} onchange={(e) => startUp(e.currentTarget.checked)} /></label>
        {/if}
        <div class="row"><label for="set-rail">Side bar<small>What is open, and every dashboard.</small></label><select id="set-rail" bind:value={prefs.rail}><option value="left">On the left</option><option value="right">On the right</option><option value="off">Off</option></select></div>
        <div class="row"><label for="set-agents">Agents beside their session<small>In the pane you’re using, when it’s wide enough.</small></label><select id="set-agents" bind:value={prefs.agentSide}><option value="right">On the right</option><option value="left">On the left</option><option value="off">Compact row</option></select></div>
        {#if store.driver}
          {#if store.update.installed}
            <label class="row chk"><span><span>Update automatically<small>Asks GitHub every four hours and downloads a new version. It is installed when you say so.</small></span></span><input id="set-update" type="checkbox" bind:checked={prefs.update} /></label>
            <div class="row"><span>Muntin {store.update.version}<small>{store.update.error || (store.update.ready ? `${store.update.ready} is ready. Press Update at the top.` : store.update.checking ? 'Looking for a new version' : store.update.checked ? 'This is the newest version.' : '')}</small></span><button class="btn" disabled={store.update.checking} onclick={() => store.update.check()}>Check now</button></div>
          {:else}<p>Muntin {store.update.version}. This copy wasn’t installed with the setup file, so it doesn’t update itself.</p>{/if}
          {#if store.home}<p>These settings are kept in {store.home}\settings.json. Copy it to use them on another computer.</p>{/if}
        {/if}
      {:else if page === 'sessions'}
        <div class="row"><label for="set-awake">Sessions running at once<small>Each one uses 100 to 250 MB. Past this number, the session idle longest goes to sleep and resumes when you message it.</small></label><select id="set-awake" bind:value={prefs.maxAwake}>{#each [2, 4, 6, 8, 12, 16] as n}<option value={n}>{n}</option>{/each}</select></div>
        <div class="row"><label for="set-rest">Put idle sessions to sleep<small>Frees their memory when they aren’t on screen. Never while a command, an agent, Remote Control or a scheduled task goes on. The conversation stays, and a message wakes them.</small></label><select id="set-rest" bind:value={prefs.restAfter}><option value={15}>After 15 minutes</option><option value={30}>After 30 minutes</option><option value={60}>After an hour</option><option value={180}>After 3 hours</option><option value={0}>Never</option></select></div>
        <div class="row"><label for="set-close">When Muntin closes<small>Claude Code’s sessions can finish what they are doing. Five minutes after the last output they close, and resume when you message them.</small></label><select id="set-close" bind:value={prefs.closing}><option value="finish">Let sessions finish</option><option value="stop">Stop every session</option></select></div>
        <label class="row chk"><span><span>Let Claude use this window<small>Claude can open files, suggest sessions and add to-dos. Adds /muntin:split, /muntin:handoff and /muntin:tour to sessions you start here. Your Claude Code settings aren’t changed.</small></span></span><input id="set-tools" type="checkbox" bind:checked={prefs.tools} /></label>
        <label class="row chk"><span><span>Show Codex<small>Runs OpenAI’s Codex next to Claude Code, if it is installed. Applies when Muntin opens again.</small></span></span><input id="set-codex" type="checkbox" bind:checked={prefs.codex} /></label>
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
        {#each noticeKinds as [k, l]}
          <label class="row chk"><span><Icon name={k as NoticeKind} />{l}</span><input id="pop-{k}" type="checkbox" bind:checked={prefs.popups[k as NoticeKind]} /></label>
        {/each}
        <label class="row chk"><span><span>{mac ? 'Bounce the Dock icon' : 'Flash the taskbar button'}<small>When one of these pops up while another window is in front.</small></span></span><input id="set-flash" type="checkbox" bind:checked={prefs.flash} /></label>
      {/if}
    </div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 30; background: rgb(0 0 0 / .32); display: grid; place-items: center; padding: 16px; }
  .box { outline: 0; width: min(800px, 100%); height: min(580px, 100%); display: flex; background: var(--panel); border-radius: 12px; box-shadow: 0 18px 50px rgb(0 0 0 / .3); overflow: hidden; }
  nav { width: 180px; flex: none; padding: 18px 10px; background: var(--soft); display: flex; flex-direction: column; gap: 2px; }
  h2 { font-size: 18px; margin: 0 10px 10px; }
  h3 { font-size: 12.5px; font-weight: 600; color: var(--dim); margin: 0 10px 3px; } h3 ~ h3 { margin-top: 16px; }
  nav button { text-align: left; padding: 7px 10px; border-radius: var(--r); font-size: 14.5px; } nav button:hover { background: color-mix(in srgb, var(--panel) 60%, transparent); } nav .on { font-weight: 650; }
  .body { flex: 1; padding: 18px 24px 24px; position: relative; }
  .x { position: absolute; right: 12px; top: 12px; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .row:first-of-type, .x + .row { margin-top: 26px; } .row + .row { margin-top: 0; }
  label { font-weight: 600; } small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 44ch; }
  .row > span { display: flex; align-items: center; gap: 10px; flex: none; }
  .reset { font-size: 13px; color: var(--dim); } .reset:hover { color: var(--ink); text-decoration: underline; }
  .chk { font-weight: 500; cursor: pointer; } .chk input { width: 18px; height: 18px; accent-color: var(--accent); }
  p { overflow-wrap: anywhere; font-size: 14px; color: var(--dim); margin: 14px 0 0; } .top { margin: 4px 40px 4px 0; } .top ~ .row { margin-top: 0; }
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; margin: 26px 0 10px; }
  .themes button { padding: 5px 5px 6px; border: 1.5px solid var(--line); border-radius: 10px; font-size: 13.5px; } .themes button:hover { border-color: var(--dim); } .themes .on { border-color: var(--accent); font-weight: 650; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; height: 46px; border-radius: 6px; overflow: hidden; margin-bottom: 5px; } .pair > span { display: flex; align-items: center; justify-content: center; gap: 4px; } .pair b { font-size: 14px; } .pair i { width: 8px; height: 18px; border-radius: 3px; }
  .themes + .row { margin-top: 0; }
  form { display: grid; gap: 8px; margin-top: 16px; justify-items: start; } form .field { width: 100%; } textarea { padding: 8px 10px; resize: vertical; }
  .row > .saved { display: block; flex: 1; overflow-wrap: anywhere; } .saved b { font: 600 14px var(--mono); } .saved small { max-width: none; white-space: pre-wrap; max-height: 60px; overflow: hidden; }
  @media (max-width: 640px) { .box { flex-direction: column; } nav { width: auto; flex-direction: row; flex-wrap: wrap; padding: 10px; } h2, h3 { width: 100%; } h3 ~ h3 { margin-top: 6px; } .row { flex-wrap: wrap; gap: 8px; } }
</style>
