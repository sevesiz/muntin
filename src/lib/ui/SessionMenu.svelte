<script lang="ts">
  import { keys } from '../system'
  import { fill, plain } from '../pastes'
  import { copy } from '../copy'
  import { store } from '../store.svelte'
  import { prefs } from '../settings.svelte'
  import { turnText, type Session } from '../types'
  import { forgetOwn, own } from '../cloud.svelte'
  import { opener } from '../opener'
  import { isManager, setManager } from '../manager.svelte'
  import Menu from './Menu.svelte'
  let { s }: { s: Session } = $props()
  const copyAll = () => copy(s.turns.filter((t) => t.role !== 'note').map((t) => (t.role === 'user' ? `## ${turnText(t)}` : turnText(t))).filter(Boolean).join('\n\n'))
  const items = $derived(s.parent ? [{ label: 'Copy conversation', run: () => void copyAll() }] : own(s) ? [
    { label: 'Open on claude.ai', run: () => opener.link(s.cloud!.url) },
    { label: 'Rename', run: () => { const r = document.activeElement?.getBoundingClientRect(); store.panel = { id: s.id, x: r?.right ?? 0, y: r?.bottom ?? 0 } } },
    { label: prefs.pinned.includes(s.id) ? 'Unpin from the top of the list' : 'Pin to the top of the list', run: () => store.togglePin(s.id) },
    { label: 'Copy conversation', run: () => void copyAll() },
    null,
    { label: 'Remove from Muntin', run: () => { forgetOwn(s.id); store.say('It stays on claude.ai') } },
  ] : [
    { label: 'Session settings', keys: 'Right-click', run: () => { const r = document.activeElement?.getBoundingClientRect(); store.panel = { id: s.id, x: r?.right ?? 0, y: r?.bottom ?? 0 } } },
    ...(s.agent ? [] : [{ label: isManager(s.id) ? 'No longer the manager' : 'Make this the manager', run: () => setManager(isManager(s.id) ? '' : s.id) }]),
    { label: 'Ask several models', run: () => { store.compare = { folder: s.folder, text: plain(fill(store.drafts[s.id] ?? '', store.pasted[s.id])) } } },
    null,
    { label: 'Edit a file', keys: keys('Ctrl E'), run: () => store.openFile(s.folder) },
    { label: 'Git changes', keys: keys('Ctrl Shift D'), run: () => store.openChanges(s.folder) },
    ...(s.agent ? [] : [{ label: store.raw[s.id] === true ? 'Conversation' : 'Terminal', keys: keys('Ctrl `'), run: () => store.toggleTerminal(s.id) }]),
    null,
    { label: prefs.pinned.includes(s.id) ? 'Unpin from the top of the list' : 'Pin to the top of the list', run: () => store.togglePin(s.id) },
    { label: s.more ? 'Copy loaded messages' : 'Copy conversation', run: () => void copyAll() },
    ...(store.driver ? [{ label: 'New session in this folder', run: () => void store.driver?.create(s.folder, true, undefined, s.agent) }, { label: 'New session in its own worktree', run: () => void store.driver?.create(s.folder, true, { worktree: true }, s.agent) }] : []),
    ...(s.old && !s.restart ? [{ label: `Move to Muntin ${store.update.version}`, run: () => store.driver?.renew([s.id]) }] : []),
    ...(s.awake && s.status === 'idle' && s.run !== 'elsewhere' ? [{ label: 'Put to sleep', run: () => store.sleep(s.id) }] : []),
  ])
</script>

<Menu label="More for {s.title}" {items} />
