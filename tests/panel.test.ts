import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readLook } from '../src/lib/menus.ts'
import { drive, nthOf, readPanel, type Item, type Keys } from '../src/lib/panel.ts'

const lines = (s: string) => ['▔'.repeat(40), ...s.split('\n')]
const names = (list: Item[]) => list.map((x) => x.label)

test('settings are read with their tabs, search box and values', () => {
  const p = readPanel(lines(`  Settings  Status   Config   Usage   Stats

  ⌕ Search settings…

  ❯ Auto-compact                                on
    Auto-compact window                         auto (400k tokens) ›
    Editor mode                                 normal
    ↓ 31 more

  ↓ to navigate · ↑ to switch tabs · esc to go back`), 'Config')!
  assert.deepEqual([p.title, p.tabs, p.tab, p.search, p.rest], ['Settings', ['Status', 'Config', 'Usage', 'Stats'], 1, 'Search settings…', 31])
  assert.deepEqual(p.items.map((x) => [x.label, x.value, x.opens]), [['Auto-compact', 'on', false], ['Auto-compact window', 'auto (400k tokens)', true], ['Editor mode', 'normal', false]])
})
test('a status page has fields, and its long values are put together', () => {
  const p = readPanel(lines(`  Settings  Status   Config   Usage   Stats

  Version:                    2.1.358
  cwd:                        C:\\work\\some
                              thing
  Auto mode server:           Not reaching this session:
                              https://code.claude.com/docs

  System diagnostics
  ⚠ Something is off

  ←/→ to switch · esc to close`), 'Status')!
  assert.deepEqual(p.fields, [['Version', '2.1.358'], ['cwd', 'C:\\work\\something'], ['Auto mode server', 'Not reaching this session: https://code.claude.com/docs']])
  assert.deepEqual(p.notes, ['System diagnostics', '⚠ Something is off'])
})
test('a choice in use keeps its sign, and a sample beside the list is left out', () => {
  const p = readPanel(lines(`  Theme

  Choose a style

      Auto (match terminal)
  ❯ ✔ Dark mode
      Light mode

  ╌╌╌╌╌╌╌╌╌╌
   1  function greet() {
  ╌╌╌╌╌╌╌╌╌╌

  ↑/↓ to navigate · enter to select · esc to go back`))!
  assert.deepEqual(p.items.map((x) => [x.label, x.mark, x.pointed]), [['Auto (match terminal)', '', false], ['Dark mode', '✔', true], ['Light mode', '', false]])
  assert.deepEqual([p.above, p.notes], [['Choose a style'], []])
})
test('plugins have a box and a line under them, hooks stand under their event', () => {
  const plugins = readPanel(lines(`  Plugins  Discover   Installed   Errors

  ⌕ Search plugins…
   All 7546

  ❯ [ ] one      Directory
        Does one thing
    [x] two      Directory
        Does another

  space to select · enter for details · esc to close`), 'Discover')!
  assert.deepEqual(plugins.items.map((x) => [x.label, x.box, x.mark, x.more]), [['one', true, '[ ]', 'Does one thing'], ['two', true, '[x]', 'Does another']])
  const hooks = readPanel(lines(`  Hooks
  2 hooks on 2 events

    Stop  before the end
  ❯ [Startup] a.exe   command

    Notification  when sent
    [Startup] a.exe   command
    All events

  ↑/↓ to navigate · enter to view · esc to close`))!
  assert.deepEqual(hooks.items.map((x) => [x.label, x.group]), [['[Startup] a.exe', 'Stop: before the end'], ['[Startup] a.exe', 'Notification: when sent'], ['All events', 'Notification: when sent']])
})
test('memory files belong to their line, and a line in use above the list is not a choice', () => {
  const p = readPanel(lines(`  Memory

  ❯ Auto-memory  on

  ❯ User instructions
    Saved in ~/.claude/CLAUDE.md
    Project instructions   Saved in ./CLAUDE.md

  Learn more: https://code.claude.com

  ↑/↓ to navigate · enter to select · esc to close`))!
  assert.deepEqual([p.above, names(p.items), p.items[0]!.more], [['Auto-memory: on'], ['User instructions', 'Project instructions'], 'Saved in ~/.claude/CLAUDE.md'])
})
test('a line to type into has its name', () => {
  const p = readPanel(lines(`  Add ask permission rule
  Rules are a tool name.

  Rule
  >
  e.g., WebFetch

  enter to continue · esc to cancel`))!
  assert.deepEqual([p.input, p.above], [{ label: 'Rule', typed: '' }, ['Rules are a tool name.', 'e.g., WebFetch']])
})

test('models have the effort beside them, not among them', () => {
  const look = readLook(lines(`  Select model
  Your pick is the default.

  ❯ 1. Default (recommended) ✔   Use the default model · $4/$20 per Mtok
    2. Opus                      Opus 5.6 · For complex work

  ◐ Medium effort (default) ←/→ to adjust

  enter to confirm · s to use this session only · esc to cancel
  something below`))!, p = look.screen
  assert.ok(p.kind === 'panel')
  assert.deepEqual([p.turn, p.notes, p.items.map((x) => [x.label, x.mark])], ['Medium effort (default)', [], [['Default (recommended)', '✔'], ['Opus', '']]])
  assert.deepEqual(look.keys.map(([k]) => k), ['enter', 's', 'esc'])
})
test('a chart keeps its shape', () => {
  const p = readPanel(lines(`  Settings  Status   Config   Usage   Stats

      Mon  ··········░█
      Wed  ··········▒▒

  ←/→ to switch · esc to close`), 'Stats')!
  assert.deepEqual([p.tab, p.art.slice(0, 2), p.above], [3, ['Mon  ··········░█', 'Wed  ··········▒▒'], []])
})

/** Claude Code's settings, as far as keys go: the tabs, the search box and the list take the keyboard in turn. */
function screen() {
  const list = [['A', 'on'], ['B', 'on'], ['B', 'off'], ['C', 'x ›']], tabs = ['Status', 'Config', 'Usage'], s = { at: 0, tab: 1, in: 'search' as 'tabs' | 'search' | 'list', find: '', log: [] as string[] }
  const read = () => {
    const keys: Keys = s.in === 'tabs' ? [['↓', 'navigate'], ['←/→', 'switch']] : s.in === 'search' ? [['↓', 'navigate'], ['↑', 'switch tabs']] : [['↑/↓', 'navigate'], ...(s.at === 3 ? [['enter', 'open']] : [['space', 'toggle']]) as Keys, ['/', 'search']]
    return { panel: readPanel(lines(`  Settings  Status   Config   Usage\n\n  ⌕ ${s.find || 'Search settings…'}\n\n${list.map(([a, b], i) => `  ${i === s.at ? '❯' : ' '} ${a}    ${b}`).join('\n')}\n\n  hints`), tabs[s.tab]!)!, keys }
  }
  const press = async (data: string) => {
    for (const k of data.match(/\x1b\[.|[^]/g)!) {
      if (k === '\x1b[B') { if (s.in === 'list') s.at = Math.min(3, s.at + 1); else s.in = 'list' }
      else if (k === '\x1b[A') { if (s.in === 'list' && s.at) s.at--; else s.in = s.in === 'list' ? 'search' : 'tabs' }
      else if (s.in === 'tabs' && k === '\x1b[C') s.tab++
      else if (s.in === 'tabs' && k === '\x1b[D') s.tab--
      else if (s.in === 'list' && k === '/') s.in = 'search'
      else if (s.in === 'list') s.log.push(`${k === '\r' ? 'enter' : k === ' ' ? 'space' : k} ${s.at}`)
      else if (s.in === 'search') s.find = k === '\x7f' ? s.find.slice(0, -1) : s.find + k
    }
  }
  return { s, read, press }
}
test('a click reaches its line, its tab or the search box from wherever the keyboard is', async () => {
  const { s, read, press } = screen()
  await drive(read, press, { do: 'pick', item: read().panel.items[3]!, nth: 0 })
  await drive(read, press, { do: 'pick', item: read().panel.items[0]!, nth: 0 })
  assert.deepEqual(s.log, ['enter 3', 'space 0'])
  await drive(read, press, { do: 'tab', to: 2 })
  assert.deepEqual([s.tab, s.log.length], [2, 2])
  s.in = 'list'
  await drive(read, press, { do: 'find', text: 'theme' })
  assert.equal(s.find, 'theme')
  await drive(read, press, { do: 'find', text: 'co' })
  assert.equal(s.find, 'co')
})
test('lines with the same words are told apart, and a line that is gone changes nothing', async () => {
  const { s, read, press } = screen(), { items } = read().panel, second = items[2]!
  assert.equal(nthOf(items, second), 1)
  await drive(read, press, { do: 'pick', item: second, nth: 1 })
  assert.deepEqual(s.log, ['space 2'])
  await assert.rejects(drive(read, press, { do: 'pick', item: { ...second, label: 'gone' }, nth: 0 }))
  assert.equal(s.log.length, 1)
})
