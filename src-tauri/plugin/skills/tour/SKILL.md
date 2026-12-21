---
name: tour
description: Walk through code or changes one stop at a time, with each place opened beside the chat.
argument-hint: "[topic, or empty for the current changes]"
disable-model-invocation: true
---

Give the user a guided tour of: $ARGUMENTS

If nothing is given, tour the uncommitted Git changes.

1. Read the code first and choose up to eight stops, in the order that makes them easiest to understand. Skip mechanical changes. For something small, one stop is enough.
2. Show one stop: call `mcp__muntin__show_file` with the path, the line, and a one-sentence note. In your reply say what this code does, why it is this way, and anything the user should check. Keep it to a few sentences.
3. End with the stop number, the total, and what comes next. Then stop and wait. When the user says to go on, show the next one. Answer questions before moving on.

After the last stop, list the risks or open questions you found, if any.
