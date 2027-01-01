# Contributing to Muntin

Bug reports, ideas and pull requests are welcome from anyone. English is preferred, so that more people can follow along. Korean is fine too.

## Issues

- Use the forms, and search the existing issues first.
- **Before you post a log or a screenshot, remove what is private**: conversations, keys, names and paths. Everything here is public.
- Found a security problem? Don't open an issue. See [SECURITY.md](SECURITY.md).
- Muntin shows what Claude Code and Codex do. If it also goes wrong in a plain terminal, report it to them.

## Pull requests

- **Small fixes**: just open one.
- **New features and large changes**: open an issue first and wait for an answer, so that you don't build something that can't be merged.
- One change per pull request. Say what changes, why, and how you checked it. Add a screenshot if it can be seen.
- Code comments, documentation and text in the interface are in English.
- The checks have to pass. To run them yourself:

      npm ci
      npm run check -- --fail-on-warnings
      npm test
      npm run build
      cargo test --locked --manifest-path src-tauri/Cargo.toml

  What you need to build Muntin is under [Develop](../README.md#develop).
- You may use AI tools. You should understand what you send, have run it yourself, and be able to answer questions about it.
- New dependencies need a reason.

Checks on pull requests from outside start only after the maintainer has looked at them. The maintainer decides what is merged, and there is no promised time for an answer. Pull requests are squashed into one commit that carries their title and description.

Your contribution is published under the [MIT license](../LICENSE), like the rest of Muntin.

## What can't be merged

- Anything that changes, hooks into or extracts from the Claude Code program. Muntin runs it as Anthropic publishes it.
- Anything that reads, stores or passes on sign-in tokens, or offers its own sign-in to Claude.
- Anything that trusts a folder or allows a request without the user having chosen it.
- Telemetry, or a server that Muntin depends on.
