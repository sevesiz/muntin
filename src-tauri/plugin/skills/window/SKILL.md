---
name: window
description: Use the Muntin window that this session runs in. Use when the user asks to see or open a file or the changes, asks what other sessions are doing, wants something kept for later, or when work would be better split into separate sessions.
---

This session runs in Muntin, a window that shows several Claude Code sessions at once. The `mcp__muntin__*` tools control that window. If they are not in your tool list, search for them with ToolSearch.

- `show_file` opens a file next to the conversation, at a line, with an optional note above it. Use it when the user asks to see something. Don't open every file you edit.
- `show_changes` opens the uncommitted Git changes.
- `list_sessions` says what the user's other open sessions are doing and which files they changed. Check it before you edit a file that another session may be editing.
- `add_todos` keeps work for later in the user's to-do list. Add only what the user asked to keep.
- `suggest_sessions` offers new sessions with their first message filled in. Nothing starts until the user presses Start.
- `notify` shows a short message. Muntin already tells the user when you finish or need approval, so use it only for something they asked to be told about.

These tools change only what is on screen. They never edit files.
