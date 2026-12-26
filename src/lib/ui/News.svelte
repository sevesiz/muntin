<!-- Which sessions the manager tells about, and how much: for tabs, folders and single sessions. The manager can change the same choices. -->
<script lang="ts">
  import { inherited, setNews } from '../manager.svelte'
  import { newsLabel, type News, type NewsLevel } from '../manager'
  import { prefs, savePrefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  const tabs = $derived(store.tabs.map((t) => ({ t, sessions: store.sessionsIn(t).filter((s) => s.id !== prefs.manager) })))
  const inTabs = $derived(new Set(tabs.flatMap((x) => x.sessions.map((s) => s.id))))
  const folders = $derived([...new Set([...prefs.news.flatMap((r) => (r.on === 'folder' ? [r.key] : [])), ...store.sessions.filter((s) => inTabs.has(s.id)).map((s) => s.folder)])])
  const others = $derived(store.sessions.filter((s) => !inTabs.has(s.id) && prefs.news.some((r) => r.on === 'session' && r.key === s.id)))
  const own = (on: News['on'], key: string) => prefs.news.find((r) => r.on === on && r.key === key)?.level ?? ''
  const set = (on: News['on'], key: string) => (e: Event & { currentTarget: HTMLSelectElement }) => setNews(on, key, e.currentTarget.value as NewsLevel | '')
</script>

{#snippet pick(on: News['on'], key: string, name: string, rest: string)}
  <select aria-label="News about {name}" value={own(on, key)} onchange={set(on, key)}><option value="">{rest}</option>{#each Object.entries(newsLabel) as [v, label] (v)}<option value={v}>{label}</option>{/each}</select>
{/snippet}

<div class="news" role="group" aria-label="News by tab, folder and session">
  <p><b>By tab, folder or session</b><small>The closest choice counts: a session’s own, then its tab’s, then its folder’s. You can also tell the manager, such as “from this tab only what’s important”. The session you’re working in is left out, unless it has “Every time” itself.</small></p>
  {#each tabs as { t, sessions } (t.id)}
    <div class="line head"><span>{store.tabTitle(t)}<i>{t.id === store.tab ? 'This tab' : 'Tab'}</i></span>{@render pick('tab', t.id, `tab ${store.tabTitle(t)}`, 'No choice')}</div>
    {#each sessions as s (s.id)}<div class="line in"><span>{s.title}</span>{@render pick('session', s.id, s.title, `As set: ${inherited(s)}`)}</div>{/each}
  {/each}
  {#if others.length}<div class="line head"><span>Not in a tab</span></div>{#each others as s (s.id)}<div class="line in"><span>{s.title}</span>{@render pick('session', s.id, s.title, `As set: ${inherited(s)}`)}</div>{/each}{/if}
  {#if folders.length}<div class="line head"><span>Folders</span></div>{#each folders as f (f)}<div class="line in"><span class="path" title={f}>{f}</span>{@render pick('folder', f, f, 'No choice')}</div>{/each}{/if}
  {#if prefs.news.length}<button class="btn" onclick={() => { prefs.news = []; savePrefs() }}>Clear these choices</button>{/if}
</div>

<style>
  .news { padding: 12px 0; border-bottom: 1px solid var(--line); } p { margin: 0 0 6px; } b { font-weight: 600; } small { display: block; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 60ch; }
  .line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 36px; font-size: 14px; } .head { margin-top: 6px; font-weight: 600; } .in { padding-left: 14px; }
  .line span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } i { margin-left: 8px; font-style: normal; font-weight: 420; font-size: 13px; color: var(--dim); } .path { font: 13px var(--mono); } select { flex: none; max-width: 230px; } .btn { margin-top: 10px; }
</style>
