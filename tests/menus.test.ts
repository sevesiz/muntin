import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fits, pointed, readLook, readMenu, standsFor } from '../src/lib/menus.ts'

const lines = (s: string) => ['▔'.repeat(40), ...s.split('\n')]
test('the choices of the rewind menu are read with what they would do', () => {
  const m = readMenu(lines(`  Rewind

  Restore to the point before you sent this message:

  │ EDIT two
  │ (8s ago)

  The conversation goes back to before this message.
  The code will be restored -1 in two.txt.

  ❯ 1. Restore code and conversation
    2. Restore conversation
    3. Never mind

  ⚠ Restored files go back whole.

  enter to confirm · esc to go back`))
  assert.equal(m?.kind, 'options')
  if (m?.kind !== 'options') return
  assert.deepEqual(m.options, ['Restore code and conversation', 'Restore conversation', 'Never mind'])
  assert.ok(m.notes.includes('The code will be restored -1 in two.txt.') && m.notes.includes('⚠ Restored files go back whole.'))
})
test('servers are read with their state, and one server with its fields', () => {
  const m = readMenu(lines(`  MCP servers
  4 servers

    Project MCPs (C:\\x\\.mcp.json)
  ❯ ✘ broken
    ✔ good     2 tools

    claude.ai
    ! claude.ai Arca FDA, Trials & PubMed   needs authentication

    Other MCPs
    ✔ muntin   6 tools

  Learn more: https://code.claude.com/docs/en/mcp
  ↑/↓ to navigate · enter to view · esc to close`))
  assert.deepEqual(m?.kind === 'servers' && [m.total, m.servers.map((x) => [x.mark, x.name, x.info])], [4, [['✘', 'broken', ''], ['✔', 'good', '2 tools'], ['!', 'claude.ai Arca FDA, Trials & PubMed', 'needs authentication'], ['✔', 'muntin', '6 tools']]])
  const one = readMenu(lines(`  broken
  MCP server

  Status:           ✘ failed
  Log:              ~\\Cache\\C--Users
                    -scratch\\a.jsonl
  Command:          no-such-program

  ❯ Reconnect
    Disable in this project
    Back

  ↑/↓ to navigate · enter to select · esc to go back`))
  assert.deepEqual(one?.kind === 'options' && [one.title, one.fields, one.options], ['broken', [['Status', '✘ failed'], ['Log', '~\\Cache\\C--Users-scratch\\a.jsonl'], ['Command', 'no-such-program']], ['Reconnect', 'Disable in this project', 'Back']])
})
test('a resumed session draws the border another way', () => {
  const m = readMenu(['─'.repeat(40), '  Rewind', '', '  ❯ 1. Restore conversation', '    2. Never mind', '', '  enter to confirm · esc to go back'])
  assert.deepEqual(m?.kind === 'options' && [m.title, m.options], ['Rewind', ['Restore conversation', 'Never mind']])
})
test('a line that was cut short still stands for its message', () => {
  assert.equal(pointed(['   a', ' ❯ b  c ']), 'b  c')
  assert.ok(standsFor('Write a story about…', 'Write a story\nabout a lighthouse') && standsFor('hi', 'hi') && !standsFor('hi', 'hi there') && !standsFor('…', 'x'))
})
test('what a command shows is a window, unless it takes typing', () => {
  const list = readLook(lines(`  Export conversation

  ❯ Copy to clipboard  Copy the conversation to your system clipboard
    Save to file       Save the conversation to a file in the current directory

  ↑/↓ to navigate · enter to select · esc to cancel`))!
  assert.ok(fits(list) && list.screen.kind === 'options' && list.screen.options.length === 2)
  const slider = readLook(lines(`  Auto-compact window

  Window: auto (400k tokens)
  ─▲──────
    auto  100k

  ←/→ to adjust · enter to apply · esc to cancel`))!
  assert.deepEqual(slider.keys, [['←/→', 'adjust'], ['enter', 'apply'], ['esc', 'cancel']])
  assert.deepEqual(slider.screen.kind === 'text' && slider.screen.lines, ['Window: auto (400k tokens)', '─▲──────', '  auto  100k'])
  assert.ok(fits(slider))
  for (const s of ['  Add directory\n\n  Directory path\n  > ../other\n\n  enter to add · esc to cancel', '  Skills\n\n  ⌕ Search skills…\n  ❯ one\n    two\n\n  ↑/↓ to navigate · space to change · esc to close', '  Memory\n\n  ❯ Auto-memory  on\n\n  ❯ User instructions\n    Project\n\n  ↑/↓ to navigate · enter to select · esc to close', '  Hooks\n\n    Stop\n  ❯ one\n\n    Start\n    two\n\n  ↑/↓ to navigate · enter to view · esc to close'])
    assert.equal(fits(readLook(lines(s))!), false, s)
})
test('a QR code keeps its shape', () => {
  const m = readMenu(lines(`  Remote Control

  This session is available in the Claude mobile app

    █▀▀▀█ ▄
    █ ▀ █▄▄▄█

  ❯ Disconnect this session
    Copy session link
    Hide QR code

  ↑/↓ to navigate · enter to select · esc to close`))
  assert.ok(m?.kind === 'options')
  assert.deepEqual([m.art, m.notes, m.options.length], [['█▀▀▀█ ▄', '█ ▀ █▄▄▄█'], ['This session is available in the Claude mobile app'], 3])
})
