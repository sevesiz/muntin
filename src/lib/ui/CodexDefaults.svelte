<!-- Codex's defaults, kept in its own settings file. -->
<script lang="ts">
  import { codexAccount, codexConfig } from '../codex.svelte'
  import CodexSignIn from './CodexSignIn.svelte'
  import { codexChoices } from '../settings.svelte'
  import { store } from '../store.svelte'
  const rows = $derived([
    { key: 'model', label: 'Model', note: 'The list shows what your account can use.', choices: codexChoices.model.slice(1) },
    { key: 'model_reasoning_effort', label: 'Effort', note: 'Higher effort thinks longer and uses more of your limit. Not every model has every step.', choices: codexChoices.effort.slice(1) },
    { key: 'approval_policy', label: 'When to ask', note: 'Codex can ask before it does something that its access doesn’t cover.', choices: [['on-request', 'When it needs more access'], ['untrusted', 'Before most commands'], ['never', 'Never']] },
    { key: 'sandbox_mode', label: 'Access', note: 'What commands and edits can reach without asking.', choices: [['read-only', 'Read only'], ['workspace-write', 'Edit this folder'], ['danger-full-access', 'Full access']] },
  ])
  let config = $state.raw<Record<string, unknown> | null>(null), error = $state('')
  const load = () => codexConfig.read().then((c) => (config = c), (e) => (error = String(e)))
  $effect(() => { if (store.driver) void load(); else config = {} })
  async function save(key: string, value: string) {
    error = ''
    try { await codexConfig.write(key, value || null) } catch (e) { error = String(e) }
    await load()
  }
  const c = $derived(store.codex)
  let sure = $state(false)
  const plan = $derived(c.account?.plan ? `, ${c.account.plan[0]!.toUpperCase()}${c.account.plan.slice(1)} plan` : '')
  async function signOut() { sure = false; error = ''; try { await codexAccount.signOut() } catch (e) { error = String(e) } }
  const risky = $derived(config?.approval_policy === 'never' && config?.sandbox_mode === 'danger-full-access')
</script>

<p class="top">Codex’s own settings. They count in its terminal and editor too.</p>
{#if c.out || c.expired || c.login}<div class="account"><CodexSignIn /></div>
{:else if c.account}
  <div class="row"><span class="who">Account<small>{c.account.kind === 'chatgpt' ? `Signed in with ChatGPT${c.account.who ? ` as ${c.account.who}` : ''}${plan}.` : c.account.kind === 'apiKey' ? 'Signed in with an API key, which OpenAI bills by use.' : 'Signed in through another service.'}{#if sure} Signing out also signs out Codex in your terminal and editor.{/if}</small></span>
    {#if sure}<span class="acts"><button class="btn" onclick={() => (sure = false)}>Keep</button><button class="btn go" onclick={signOut}>Sign out</button></span>{:else}<button class="btn" onclick={() => (sure = true)}>Sign out</button>{/if}</div>
{/if}
{#if error}<p class="bad" role="alert">{error}</p>{/if}
{#if config}
  {#each rows as r (r.key)}
    {const now = $derived(typeof config[r.key] === 'string' ? String(config[r.key]) : '')}
    <div class="row">
      <label for="codex-{r.key}">{r.label}<small>{r.note}</small></label>
      <select id="codex-{r.key}" value={now} onchange={(e) => save(r.key, e.currentTarget.value)}>
        <option value="">Default</option>
        {#each r.choices as [v, l] (v)}<option value={v}>{l}</option>{/each}
        {#if now && !r.choices.some(([v]) => v === now)}<option value={now}>{now}{r.key === 'model' ? ' (not in your list)' : ''}</option>{/if}
      </select>
    </div>
  {/each}
  {#if risky}<p class="bad">With these settings, Codex can change anything on this computer without asking.</p>{/if}
  <p>Saved in Codex’s own settings file. New sessions use them. To change one session, right-click it.</p>
  {#if store.codex.version}<p>Codex {store.codex.version}. Muntin was tested with 0.179.0.</p>{/if}
{/if}

<style>
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .account { padding-top: 12px; } .who { font-weight: 600; overflow-wrap: anywhere; } .acts { display: flex; gap: 8px; } .btn { flex: none; }
  label { font-weight: 600; } small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 44ch; }
  select { max-width: 230px; }
  p { font-size: 14px; color: var(--dim); margin: 14px 0 0; } .top { margin: 4px 40px 4px 0; } .bad { color: var(--del); overflow-wrap: anywhere; }
</style>
