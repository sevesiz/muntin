<script lang="ts">
  import { store } from '../store.svelte'
  import { prefs } from '../settings.svelte'
  import { turnText, type Session } from '../types'
  import Menu from './Menu.svelte'
  let { s }: { s: Session } = $props()
  const copy = () => navigator.clipboard.writeText(s.turns.filter((t) => t.role !== 'note').map((t) => (t.role === 'user' ? `## ${turnText(t)}` : turnText(t))).filter(Boolean).join('\n\n'))
  const items = $derived([
    { label: 'Edit a file', keys: 'Ctrl E', run: () => store.openFile(s.folder) },
    { label: 'Git changes', keys: 'Ctrl Shift D', run: () => store.openChanges(s.folder) },
    { label: store.raw[s.id] ? 'Conversation' : 'Terminal', keys: 'Ctrl `', run: () => store.toggleTerminal(s.id) },
    null,
    { label: prefs.pinned.includes(s.id) ? 'Unpin from the top of the list' : 'Pin to the top of the list', run: () => store.togglePin(s.id) },
    { label: s.more ? 'Copy loaded messages' : 'Copy conversation', run: () => void copy() },
    ...(store.driver ? [{ label: 'New session in this folder', run: () => store.driver?.create(s.folder, true) }] : []),
    ...(s.awake && s.status === 'idle' && s.run !== 'elsewhere' ? [{ label: 'Put to sleep', run: () => store.sleep(s.id) }] : []),
  ])
</script>

<Menu label="More for {s.title}" {items} />
