<!-- /permissions: what Claude may do without asking, must ask about, or may never do. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { asking } from '../../ask'
  import { need, rules, type Rule } from '../../claude'
  import { call } from '../../files.svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id }: { id: string } = $props()
  const folder = untrack(() => store.get(id)!.folder)
  let all = $state.raw<Rule[]>([]), list = $state<Rule['list']>('allow'), busy = $state('Reading the rules'), error = $state(''), text = $state(''), place = $state<NonNullable<Rule['place']>>('folder'), untrusted = $state(false), working = $state(false)
  const pages = [['allow', 'Allowed', 'Claude does these without asking.'], ['ask', 'Asks first', 'Claude always asks before these, also where another rule allows them.'], ['deny', 'Never', 'Claude can’t do these. This wins over every other rule.']] as const
  const now = $derived(all.filter((r) => r.list === list))
  async function load() { try { const r = await asking(id, ['list_permission_rules']); all = rules(need(r.answers[0])); untrusted = r.untrusted } catch (e) { error = String(e) } busy = '' }
  async function change(r: { rule: string; place: string }, add: boolean) {
    working = true; error = ''
    try { await call('change_rule', { folder, place: r.place, list, rule: r.rule, add }); if (add) text = ''; await load() } catch (e) { error = String(e) }
    working = false
  }
  $effect(() => { void untrack(load) })
</script>

<Shell {id} title="Permission rules" about="Rules from your settings files. What you allowed only for one session isn’t listed." command="/permissions" {busy} {error}>
  {#if untrusted}<p class="hint">You haven’t trusted this folder yet, so its own rules aren’t shown.</p>{/if}
  <div class="pick2" role="group" aria-label="Kind of rule">{#each pages as [k, l] (k)}<button aria-pressed={list === k} onclick={() => (list = k)}>{l} {all.filter((r) => r.list === k).length || ''}</button>{/each}</div>
  <p class="hint">{pages.find(([k]) => k === list)![2]}</p>
  <form onsubmit={(e) => { e.preventDefault(); if (text.trim()) void change({ rule: text.trim(), place }, true) }}>
    <input class="field" id="rule-text" aria-label="New rule" placeholder="Such as Bash(npm test:*) or Read(.env)" bind:value={text} />
    <select aria-label="Where the rule counts" bind:value={place}><option value="folder">This folder, only you</option><option value="shared">Shared with the project</option><option value="user">All your folders</option></select><button class="btn go" disabled={!text.trim() || working}>Add</button>
  </form>
  <div class="list scroll">{#each now as r (`${r.from} ${r.rule}`)}<div class="row"><div class="what"><code>{r.rule}</code><small>{r.from}</small></div>{#if r.place}<button class="btn" disabled={working} aria-label="Remove {r.rule}" onclick={() => change({ rule: r.rule, place: r.place! }, false)}>Remove</button>{/if}</div>{:else}{#if !error}<p class="none">No rules.</p>{/if}{/each}</div>
</Shell>

<style> form { display: flex; gap: 8px; } form .field { flex: 1; min-width: 0; } select { max-width: 190px; } </style>
