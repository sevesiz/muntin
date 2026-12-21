---
name: split
description: Split a task into sessions that can run side by side.
argument-hint: "[task]"
disable-model-invocation: true
---

Split this task into sessions that can work at the same time: $ARGUMENTS

If no task is given, use the work discussed in this conversation.

1. Read enough of the project to find where the work divides. Don't change anything.
2. Call `mcp__muntin__list_sessions` and leave out what another session is already doing.
3. Divide it into two to five parts that don't edit the same files. If two parts must touch one file, join them. If the work doesn't divide, say so and stop.
4. For each part write a first message that stands on its own, because the new session sees none of this conversation. Include the goal, the files involved, decisions already made, what not to touch, and how to check that it's done.
5. Call `mcp__muntin__suggest_sessions` once with every part. Set `worktree` to true when the folder is a Git repository and the part edits files.

Then tell the user in a few lines how you divided it and in what order to merge the results. The sessions start only when the user presses Start.
