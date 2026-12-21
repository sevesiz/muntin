# Muntin

A Windows window for the Claude Code CLI. See every session in one list, put up to 16 on screen, and stay in the terminal's workflow.

![Nine panes with sessions and monitors](docs/layout.png)

Muntin runs the `claude.exe` you already installed, unmodified. It never sees or stores your login. It isn't made by or affiliated with Anthropic.

A muntin is one of the bars that divide a window into panes.

**Status:** early. It works with real sessions, but Claude Code's transcript format is undocumented and can change. When Muntin can't show something, it switches to the real terminal.

## What it does

- **All sessions in one list** (`Ctrl+K`), from every folder. Tick several to open them together, pin the ones you return to, or search inside conversations.
- **Layouts you shape yourself.** Drag borders to resize, drag a pane onto another's edge to split it or onto its middle to swap. Save an arrangement as a workspace.
- **Permission requests as buttons**, with a log, pop-ups and a badge on each pane.
- **Clean copying**, without the terminal's line breaks, and pasted images.
- **Verify in a new session.** Send part of a reply to a fresh session that has none of the context, then send its finding back.
- **A small editor** (`Ctrl+E`) that follows Claude's edits and never overwrites a file that changed on disk.
- **Git changes** (`Ctrl+Shift+D`), usage limits, memory use, and monitors for your own commands.
- **Saved prompts**, found by typing `/`. Eleven themes, each light and dark.

| | |
|---|---|
| ![Opening several sessions](docs/sessions.png) | ![The editor](docs/editor.png) |

## Install

There is no installer yet. You need Windows 10 or 11, [Claude Code](https://code.claude.com/docs) as `claude.exe`, Node 24, Rust (tested with 1.94), and the Visual Studio C++ build tools.

    npm ci
    npm run tauri build -- --no-bundle

The app is `src-tauri/target/release/mtn.exe`. Add that folder to your `PATH`, and typing `mtn` in Explorer's address bar starts a session in the folder you're viewing. `mtn <folder>` works too.

If Rust can't find `link.exe`, put `scripts\msvc.cmd` in front of the command.

## Privacy

Muntin has no server, account or telemetry. It reads Claude Code's files in `~/.claude`, and keeps its own settings on your computer. Pasted images are saved in `%TEMP%\muntin-images` so that Claude can read them, and Muntin doesn't delete them.

Command monitors run the commands you type, on a timer, with your permissions.

## Develop

    npm run dev                      # the interface with sample data, at http://127.0.0.1:5199
    npm run tauri dev                # the app
    npm run check; npm test
    cargo test --manifest-path src-tauri/Cargo.toml
    node tests/local-transcripts.ts  # can Muntin read every session on this computer? Prints counts, not text

| Screen | Source in Claude Code |
|---|---|
| Conversations and the session list | `~/.claude/projects/**/*.jsonl` |
| Sessions open in other terminals | `~/.claude/sessions/*.json` |
| Replies, finished work, approvals, interrupts | Hooks, passed with `--settings` for that run only |
| Usage and context | Status line JSON. Skipped if you have your own status line |

- `src/lib/live.svelte.ts` runs sessions and turns their events into interface state.
- `src/lib/transcript.ts` is the only place that interprets transcripts.
- `src/lib/layout.ts` holds the layout as a tree of splits.
- `src/lib/themes.ts` holds the themes. A test checks that their text is readable.
- `src-tauri/src/`: `pty.rs` runs `claude.exe`, `hook.rs` receives its hooks, `transcripts.rs` reads sessions, `files.rs` serves the editor, Git and command monitors.

After a Claude Code update, run the last command above, try the app, then update `TESTED` in `src-tauri/src/main.rs`.

## Not done

- An installer and automatic updates
- Changing Claude Code's own settings from the settings window. Type `/config` or `/model` in a message instead
- macOS and Linux

## Credits

Theme colours are based on Catppuccin, Dracula, Everforest, GitHub Primer, Gruvbox, Nord, Rosé Pine, Solarized and Tokyo Night, adjusted for contrast. Built with [Tauri](https://tauri.app), [Svelte](https://svelte.dev), [xterm.js](https://xtermjs.org) and [CodeMirror](https://codemirror.net).

[MIT License](LICENSE)
