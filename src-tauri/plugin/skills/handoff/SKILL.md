---
name: handoff
description: Continue this work in a fresh session with a written brief.
argument-hint: "[what to do next]"
disable-model-invocation: true
---

Prepare a fresh session to take over this work. Next step, if given: $ARGUMENTS

Write its first message so that it can start without this conversation:

- the goal, and what the user asked for in their own terms
- what is done, with file paths, and how it was checked
- what is left, starting with the next step
- decisions and constraints, with the reason for each
- what was tried and didn't work
- commands to build and test

Check anything you aren't sure of against the files instead of relying on memory. Mark what you couldn't check. Leave out secrets.

Offer it with `mcp__muntin__suggest_sessions` as a single session, without a worktree so that it sees uncommitted changes. Then tell the user in one or two sentences what the brief covers.
