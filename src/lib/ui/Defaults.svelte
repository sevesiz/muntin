<!-- Claude Code's own defaults, read from and written to its settings files. -->
<script lang="ts">
  import { call, type ConfigFiles } from '../files.svelte'
  import { claudeSettings, effortModels, haikuPlans, type ClaudeSetting, type Json } from '../settings.svelte'
  import { about, store } from '../store.svelte'

  const folder = store.current?.folder
  let scope = $state<'user' | 'folder'>('user')
  let files = $state.raw<ConfigFiles>()
  let error = $state('')
  const load = () => call('read_config', { folder: folder ?? null }).then((f) => { files = f }, (e) => { error = String(e) })
  void load()
  async function save(c: ClaudeSetting, value: Json) {
    error = ''
    try { await call('write_config', { folder: scope === 'folder' ? folder : null, key: c.key, value }) } catch (e) { error = String(e) }
    await load()
  }
  $effect(() => { if (files && store.settings) document.getElementById(`set-${store.settings}`)?.focus() })

  const effort = effortModels.map(([model, label]) => [model, label, { ...claudeSettings.find((c) => c.key === 'effortLevel')!, key: `modelSettings.${model}.effortLevel` }] as const)
  const id = (v: Json | undefined) => JSON.stringify(v ?? null)
  const name = (c: ClaudeSetting, v: Json | undefined) => c.choices?.find(([x]) => id(x) === id(v))?.[1] ?? (typeof v === 'string' ? v : 'Custom')
  const own = (c: ClaudeSetting) => files![scope][c.key]
  /** What applies to this folder when it has no value of its own. */
  const above = (c: ClaudeSetting) => files!.shared[c.key] ?? files!.user[c.key]
  /** Choices to offer, including a value that was set elsewhere. */
  const choices = (c: ClaudeSetting): [string, string][] => {
    // Claude Code ignores “auto” in a folder's own file. Effort for all models has nothing above it to show.
    const list = c.choices!.filter(([v]) => scope === 'user' || v !== 'auto').map(([v, l]): [string, string] => [id(v), v === null && scope === 'folder' ? (c.key === 'effortLevel' ? 'Not set here' : `Not set here: ${name(c, above(c))}`) : l])
    const now = id(own(c))
    return list.some(([v]) => v === now) ? list : [...list, [now, name(c, own(c))]]
  }
</script>

<p class="top">Claude Code’s own settings. They count in the terminal too.</p>
{#if folder}
  <div class="scope" role="group" aria-label="Applies to">
    <button class={{ on: scope === 'user' }} aria-pressed={scope === 'user'} onclick={() => (scope = 'user')}>All folders</button>
    <button class={{ on: scope === 'folder' }} aria-pressed={scope === 'folder'} title={folder} onclick={() => (scope = 'folder')}>Only {folder}</button>
  </div>
{/if}
{#if error}<p class="bad" role="alert">{error}</p>{/if}
{#if files}
  {#each claudeSettings.filter((c) => scope === 'user' || !c.everywhere) as c (c.key)}
    <div class="row">
      <label for="set-{c.key}">{c.label}{#if c.slash} <kbd>{c.slash}</kbd>{/if}<small>{c.key === 'model' && (own(c) ?? above(c)) === 'haiku' ? `${c.note} ${haikuPlans}` : c.note}</small></label>
      {#if c.key === 'effortLevel' && scope === 'user'}
        <div class="each">
          {#each effort as [model, label, one] (model)}
            <span>{label}</span><select id={model === 'claude-opus-5-6' ? 'set-effortLevel' : `set-${model}`} aria-label="Effort for {label}" value={id(own(one))} onchange={(e) => save(one, JSON.parse(e.currentTarget.value))}>{#each choices(one) as [v, l] (v)}<option value={v}>{l}</option>{/each}</select>
          {/each}
        </div>
      {:else if c.choices}
        <select id="set-{c.key}" value={id(own(c))} onchange={(e) => save(c, JSON.parse(e.currentTarget.value))}>{#each choices(c) as [v, l] (v)}<option value={v}>{l}</option>{/each}</select>
      {:else}
        <input class="field" id="set-{c.key}" placeholder={scope === 'folder' && above(c) ? String(above(c)) : 'Default'} value={own(c) ?? ''} onchange={(e) => save(c, e.currentTarget.value.trim() || null)} />
      {/if}
    </div>
  {/each}
  <p>{scope === 'folder' ? 'Saved in .claude/settings.local.json in this folder, for you only.' : 'Saved in Claude Code’s own settings file.'} New sessions use them, and some reach open sessions right away. To change one session, right-click it.</p>
  {#if about.version}<p>Claude Code {about.version}. {about.version === about.tested ? 'Muntin was tested with this version.' : `Muntin was tested with ${about.tested}. If a conversation looks wrong, use the terminal view.`}</p>{/if}
{/if}

<style>
  .scope { display: inline-flex; max-width: calc(100% - 40px); border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; margin-bottom: 8px; }
  .scope button { padding: 5px 13px; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: none; } .scope button:last-child { flex: 0 1 auto; } .scope .on { background: var(--ink); color: var(--panel); }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  label { font-weight: 600; } small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 44ch; }
  .each { display: grid; grid-template-columns: auto auto; gap: 6px 12px; align-items: center; font-size: 14px; }
  select { max-width: 230px; } input { width: 150px; }
  p { font-size: 14px; color: var(--dim); margin: 14px 0 0; } .top { margin: 4px 40px 12px 0; } .bad { color: var(--del); overflow-wrap: anywhere; }
</style>
