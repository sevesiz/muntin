<picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner-light.png" alt="Muntin: every Claude Code session in one window"></picture>

A Windows window for the Claude Code CLI. See every session in one list, put up to 16 on screen, and watch what each one and its agents are doing.

[![Watch the one-minute video: which session needs you?](docs/video.png)](https://youtu.be/YWJSzXwrFAY)
*One minute, with sample data.*

![Five overlapping terminal windows, next to the same work arranged in one Muntin window](docs/before-after.png)
*An illustration with sample data.*

Muntin runs the `claude.exe` you already installed, unmodified. It never handles your login. It isn't made by or affiliated with Anthropic.

A muntin is one of the bars that divide a window into panes.

It can run OpenAI's [Codex](#codex-experimental) beside Claude Code too, if you have it.

**Status:** early. It works with real sessions, but Claude Code's transcript format is undocumented and can change. When Muntin can't show something, it switches to the real terminal.

## What it does

**Keep track of the work**

- **Pick up where you left off.** When Muntin opens, tick the sessions to load, or start a new one in this folder, another one, or a new folder in `Documents\Muntin`.
- **Close the window, keep the work.** Claude Code's sessions go on when Muntin closes, crashes or updates. Open it again and they are back, with any permission request that is waiting. Five minutes after the last output without a window, a session closes by itself and resumes when you message it. Settings > Sessions can stop them with the window instead.
- **Idle sessions give their memory back.** After an hour without work, a session that isn't on screen goes to sleep. The conversation stays, and a message wakes it. One with a command, an agent, Remote Control or a scheduled task still running stays awake. Settings > Sessions has other times, or never.
- **Conversations you can scan.** Each question stands apart from its answer, and what Claude says while it works stays in view. The commands and edits in between are one click away. The side bar lists every question with what came of it: search them, read an answer there, or jump to its place.
- **Nothing disappears after a summary.** When Claude Code compacts a conversation, the terminal can stop showing what came before. Muntin still shows all of it: keep scrolling up.
- **Keep typing while Claude works.** A message waits for the current step. Press `↑` to take it back and change it, or `Ctrl+Enter` to send it without waiting.
- **Claude's questions and plans** are answered with buttons in the chat. Send a plan back with what to change, or approve it and choose how much Claude may do by itself.
- **The keys you know from Claude Code.** `/` lists commands, also your own skills, `@` finds files, `!` runs a shell command, `Shift+Tab` changes the permission mode, `↑` brings back an earlier message, `Esc` stops, `Esc` twice rewinds, and `Ctrl+B` moves a command to the background. Drop files anywhere on a session to add them.
- **Rewind in the window.** Point at one of your messages and choose *Rewind to here*, or press `Esc` twice. Claude Code says what would be restored: the conversation, the code or both.
- **MCP servers in the window.** `/mcp` lists the servers for a session's folder, with those that need attention first. Sign in, try one again, turn it on or off, or look at its tools.
- **Commands in the window.** `/model`, `/effort`, `/mcp`, `/plugin`, `/skills`, `/permissions`, `/status`, `/hooks`, `/memory`, `/export` and `/remote-control` open as Muntin's own window, also while Claude works. Muntin asks Claude Code for the data instead of reading its screen, so an update of Claude Code rarely breaks them. Other commands with a screen, such as `/config`, open Claude Code's own terminal in a window. Short answers appear as a message.
- **No surprise terminals.** Before Claude Code starts in a new folder, Muntin asks whether you trust it and which of its servers may run, and starts only after your answer.
- **The terminal when it's needed.** Muntin reads the screens that Claude Code draws. What it can't show itself, such as signing in or a question from a new version, appears as a small terminal above the message box, and the conversation stays where it is.
- **All sessions in one list** (`Ctrl+K`), from every folder. Tick several to open them together, pin the ones you return to, or search inside conversations.
- **Tabs** (`Ctrl+T`), each with its own layout, to keep related sessions together. They stay out of the way as a few short bars, and come down when the pointer is near. Rest on a tab to see what its sessions are doing before you switch. Drag a pane onto a tab to move it there. `Ctrl+Tab` goes to the next tab, `Ctrl+1` to `Ctrl+8` to one by its number, `Ctrl+9` to the last, and `Ctrl+Shift+T` brings back a closed one.
- **Agents beside their session**, as small live chats. Click one to read its whole conversation.
- **Current work at a glance.** Panes you aren't using show the last thing Claude said it was doing, with its latest steps below.
- **A closer look by resting the pointer.** A pane in a crowded layout grows when the pointer rests on it, and goes back when it leaves. Settings › Pointer shows a moving example while you change the area and the times.
- **A side bar like an editor's.** Its first tab lists what is open: drag to reorder, change what a pane shows, or bring in a session that's running off screen. The other tabs are dashboards.
- **Dashboards in the side bar or as panes:** all sessions sorted by who needs you, agents, to-dos you can hand to a new session, changed files, memory use, and your own commands.
- **Usage of Claude and Codex:** when each limit would run out at your pace, a notice at 80% and 95%, tokens per day, and which sessions, projects and models used the most.
- **Permission requests as buttons**, also in small panes and pop-ups, with a log and a badge on each pane. `Ctrl+J` goes to the session that has waited longest.
- **A warning when two sessions edit one file**, and a note in the request before the second one does.

![A conversation, with all its questions and answers listed in the side bar](docs/talk.png)

**See it from your phone**

Turn this on in Settings > Phone, and scan a code with the phone's camera. The phone then shows what the window does: every tab, which sessions need you, work or are done, and each conversation as it goes on.

- **Files open there too.** Tap a name in a conversation to read text and Markdown, or see pictures and PDFs. Pictures that Claude or Codex sends appear in the conversation itself.
- **Reply and allow from there**, once you turn that on for the phone. You see the whole command or edit, and allow it once or deny it, answer questions, approve plans, and send messages. Add pictures from the phone, or stop a session that is on the wrong path. A message that wasn't read yet can be sent now, edited or canceled. A new phone only reads.
- **Get notified** when a session waits for you, and if you like, when it is done. Turn on *Notify your phone* in Settings > Phone, add the phone again, and tap the bell there. An iPhone needs the page on its Home Screen for this.
- **Install it as an app**, so it has its own icon and your browser stays free for other pages. Tap *Install as an app* on the overview. On Android this needs the secure page that *Notify your phone* turns on.
- It needs [Tailscale](https://tailscale.com) on both, signed in to the same account, and Muntin open on the computer. [How it is protected](#privacy)

**Steer it without typing commands**

- **Right-click a session** to choose its model, effort and permission mode. The choice is for that session only and leaves your defaults alone. Compact, rewind, branch, review and other commands are there too.
- **Set Claude Code's defaults** in Settings, for every folder or just one: model, effort, permissions, reply language and more.
- **Remote Control.** Turn it on from a session's menu to continue on your phone, and see which sessions have it on.
- **Ask several models** the same thing and read the answers side by side.
- **Start a session in its own Git worktree**, so sessions don't edit the same files.
- **Verify in a new session.** Send part of a reply to a fresh session that has none of the context, then send its finding back.

**One conversation for all of it**

`Ctrl+M` opens the manager, a session that you talk to about all the others. Its chat stands in the side bar, so your panes stay as they are. A button there makes it a pane.

- **It passes on your words, not its own.** Muntin checks that what it sends is from your messages, always sends whole sentences, and marks where you said more. "Delete the tests" can't be cut out of "Don't delete the tests". Anything it adds, such as a file path, is marked as a note that isn't from you. So the sessions that do the work keep their own judgment.
- **It can't do the work itself.** It has no tools to edit files or run commands, and it can't answer a permission request. Claude Code asks you before it sends something, starts or stops a session, as your permission mode says.
- **It keeps you posted.** When any session finishes, gets stuck or needs you, the manager tells you in its conversation, also about work you started elsewhere. Answer it there, and it passes that on. What is in progress stands at the top, with requests you can answer.
- **You choose the news.** Every time, only what's important, or nothing: for a session, a tab, a folder, or all of them. Tell the manager, such as "from this tab only what needs me, and nothing about the docs", or set it in Settings > Manager. What you leave out doesn't wake the manager, so it uses none of your limit.
- **Replace it at any time.** A fresh one starts from the list of sessions and work, without the old one's opinions. Any session can take the role from its menu, or give it back.
- **It keeps things tidy.** Such as "give these sessions proper names", "put the login work in a tab of its own", "use Haiku for the docs" or "put what's idle to sleep". It only does this when you ask. It can't delete a conversation or change what a session is allowed to do.
- **Renamed and moved folders.** Say where a folder is now, or pick what Muntin found, and its sessions, to-dos and layouts go on there. This also works without a manager.

![The manager's chat in the side bar, next to three sessions and the usage dashboard](docs/manager.png)

**Let Claude use the window**

Sessions you start here get a few tools and skills. Claude can open a file beside the chat at the right line with a note, show the Git changes, see what your other sessions are doing, add to-dos, and suggest new sessions.

- `/muntin:split` divides a task into sessions that don't edit the same files.
- `/muntin:handoff` writes a brief so that a fresh session can carry on.
- `/muntin:tour` walks you through a change, one place at a time.

![Claude suggests two sessions, each in its own worktree](docs/suggest.png)

The tools only change what is on screen, so they run without a permission prompt. Suggested sessions start only when you press Start. Nothing is added to your Claude Code settings, and you can turn this off in Settings > Sessions.

**Send work to the cloud**

A new session can run in Anthropic's cloud instead of on your computer, also while that is off. Choose *Claude's cloud* above the message box of a new session. Muntin says what goes there and what is missing because you haven't pushed it, and your first message starts it. The session has a place of its own in your list, where you write to it. Its answers are on claude.ai, as Muntin can't read them. *Bring to this computer* opens the conversation here and switches the folder to the branch that the session made.

Claude can also start cloud sessions by itself, for long tests and builds that would slow your computer down. Turn this on in Settings > Cloud. Before the first one, Muntin shows the task, which repository and branch go there, and what is missing because you haven't pushed it. Allow it once, or always in that folder.

Such a session appears beside the one that started it, like an agent, and never fills your list of sessions. You see what Claude reports after looking at it. *Make it my own* moves it to your list. Cloud sessions count toward your Claude limits.

**Make the window yours**

- **Layouts you shape yourself.** Drag borders to resize, drag a pane, session or dashboard onto another's edge to split it or onto its middle to swap. Save an arrangement as a workspace.
- **File names are links.** When a reply names a file, by its full path, part of it or just `plan.md`, a click opens it beside the session. Muntin looks where the session worked: what it read, wrote or searched, its commands, and their output, also outside its folder. Markdown opens as a page, and a folder shows its files.
- **A small editor** (`Ctrl+E`) that follows Claude's edits and never overwrites a file that changed on disk, and **Git changes** (`Ctrl+Shift+D`).
- **Long pastes stay out of the way.** They stand as one line in the message box and in the conversation, and open with a click. Paste the same text twice to see all of it in the box.
- **Clean copying**, without the terminal's line breaks, pasted images, and saved prompts, found by typing `/`.
- Eleven themes, each light and dark. Motion can be turned off, and follows Windows' setting for animations.

| | |
|---|---|
| ![A session with two agents beside it](docs/agents.png) | ![The side bar with what is open, next to four dashboards](docs/dashboards.png) |
| ![The start screen, with three sessions ticked](docs/start.png) | ![The editor](docs/editor.png) |
| ![Nine panes with sessions and dashboards](docs/layout.png) | ![The themes in the settings](docs/themes.png) |

## Codex (experimental)

With OpenAI's Codex CLI installed, each new session can use Claude Code or Codex, and both kinds share the same list, tabs, layouts, notices and permission buttons. Without Codex, nothing changes.

- Replies, edits and commands, approvals, stopping, messages while it works, images, `!`, `/compact`, `/review`, copies, and rewinding the conversation.
- **Skills.** Type `$` in the message box, or open `/skills` to use them, turn them on or turn them off.
- **MCP servers.** `/mcp` shows which ones work, why one doesn't, and their tools. Connect again, sign in, or turn one on or off there. What a server asks you for appears in the conversation.
- **Each checks the other.** *Verify in new session* lets Codex check what Claude Code found, or the other way round. *Ask several models* gives one question to models of both, side by side.
- Sessions in their own Git worktree, in `.muntin\worktrees` in your user folder. Muntin doesn't remove these.
- Model, effort and access for one session, or Codex's own defaults in Settings > Codex.
- Limits next to Claude Code's.

Muntin starts Codex's own `codex app-server` and uses the sign-in that Codex already has. If there is none, *Sign in with ChatGPT* opens the page that Codex makes for it. Codex keeps the account: Muntin never sees your password or tokens. Tested with Codex 0.179.0. OpenAI marks this interface as experimental, so an update can break it.

Not there yet: Muntin's own tools and the manager role for Codex sessions, and a terminal view. Muntin can't tell when a Codex session is also open in a terminal or editor, so continue it in one place at a time. To hide Codex, turn off *Show Codex* in Settings > Sessions.

## Install

You need Windows 10 or 11 and [Claude Code](https://code.claude.com/docs) as `claude.exe`.

1. Download the setup file from [Releases](https://github.com/sevesiz/muntin/releases) and run it. It installs for your account only, without administrator rights.
2. Type `mtn` in Explorer's address bar to open it for the folder you're viewing, or open Muntin from the Start menu.

Muntin looks for a new version every four hours and downloads it. An *Update* button then appears at the top: press it to restart into the new version. Muntin opens again with the same tabs, and Claude Code's sessions keep working meanwhile. They stay on the version they started with until they rest, so Muntin says so in the session, and one button moves it. Codex sessions still end with the window, so while one is working you can have the update wait for it. To update by hand instead, turn this off in Settings > General. *Start with Windows* is there too, off by default.

If Claude Code isn't installed, Muntin offers to run Anthropic's installer. If you're signed out, it opens the sign-in screen. Your account details stay with Claude Code: Muntin only asks whether you're signed in.

The setup file isn't code-signed, so Windows SmartScreen may warn you. To check that GitHub built it from this repository, run `gh attestation verify <file> --repo sevesiz/muntin`.

### macOS (test build)

There is no macOS release yet. Each run of the [macOS workflow](https://github.com/sevesiz/muntin/actions/workflows/macos.yml) builds an app for Apple silicon and Intel, for macOS 14 or later. Sign in to GitHub, open the newest successful run and download `muntin-macos`.

1. Open the `.dmg` and drag Muntin into Applications.
2. Open it. macOS refuses the first time, because the app isn't notarized by Apple. Go to System Settings > Privacy & Security and press *Open Anyway*.

Shortcuts use Command where Windows uses Ctrl, except Control Tab, Control \` and Control M. Settings are kept in `~/Muntin`. The test build doesn't update itself. It is checked on GitHub's Macs with the real Claude Code, but hasn't had everyday use, and Codex hasn't been tried on a Mac: please [report](https://github.com/sevesiz/muntin/issues) what doesn't work.

## Privacy

Muntin has no server, account or telemetry. To look for updates, it asks GitHub for the newest release when it opens and every four hours, which you can turn off. An update is installed only if it's signed with this project's key.

It reads Claude Code's files in `~/.claude`, changes its settings file only when you change a default in Settings, and keeps its own settings on your computer: preferences and saved prompts in `Documents\Muntin\settings.json`, which you can copy to another computer, and what belongs to your sessions in its data folder. With Codex, it asks Codex's own program for sessions and settings and doesn't read its files. Pasted images are saved in `%TEMP%\muntin-images` so that Claude can read them, and Muntin doesn't delete them.

The page for your phone is off until you turn it on. It then listens only on this computer's Tailscale address, never on your Wi-Fi or the internet, and Tailscale encrypts the way there. A phone must also be added with a code that works once and for five minutes, and you can remove it at any time. It can read the conversations that are open in Muntin, and only those files that such a conversation names. It can't change anything until you turn on *Reply and allow* for that phone, on the computer. Then it can also send messages, answer questions and allow requests one at a time. It can't choose *Always allow* or auto mode, and Muntin's log notes each answer with the phone's name. Anyone who can use an added phone can do the same, so lock your phone, and remove it in Settings if you lose it.

Notifications are off until you turn them on, because they need two things from outside. Browsers allow them only over HTTPS, so Tailscale gets a certificate for this computer's name in your network, and such certificates are listed in public for good: rename the computer in Tailscale first if its name says too much. And the service of the browser's maker (Google, Apple, Mozilla or Microsoft) carries each notification. It sees when one is sent and to which browser, but the text is encrypted for your phone. The text names the session and says what it waits for in a few words, such as "Asks for permission".

A session runs in the cloud only when you choose that for it, or once you have let Claude start some. Your own Claude Code starts them, so your code goes to Anthropic, as its [documentation](https://code.claude.com/docs/en/claude-code-on-the-web) describes. A repository that isn't on GitHub is uploaded with its history.

Command monitors run the commands you type, on a timer, with your permissions.

## Develop

Bug reports, ideas and pull requests are welcome: see [Contributing](.github/CONTRIBUTING.md). Report security problems [privately](.github/SECURITY.md).

You need Node 24, Rust (tested with 1.94), and the Visual Studio C++ build tools, or Xcode's command line tools on a Mac. `?os=mac` shows the sample interface as on a Mac.

    npm ci
    npm run dev                      # the interface with sample data, at http://127.0.0.1:5199
    npm run tauri dev                # the app
    npm run tauri build -- --no-bundle   # src-tauri/target/release/mtn.exe
    npm run check; npm test
    cargo test --manifest-path src-tauri/Cargo.toml
    node tests/local-transcripts.ts  # can Muntin read every session on this computer? Prints counts, not text

If Rust can't find `link.exe`, put `scripts\msvc.cmd` in front of the command.

| Screen | Source in Claude Code |
|---|---|
| Conversations and the session list | `~/.claude/projects/**/*.jsonl` |
| Sessions open in other terminals | `~/.claude/sessions/*.json` |
| Replies, finished work, approvals, interrupts | Hooks, passed with `--settings` for that run only |
| Tools and skills for Claude | `--mcp-config` and `--plugin-dir`, for that run only. The skills are kept in Muntin's own data folder |
| Default settings | `~/.claude/settings.json`, or `.claude/settings.local.json` for one folder. Only the setting you change is touched |
| Usage and context | Status line JSON. Skipped if you have your own status line |

- `src/lib/live.svelte.ts` runs sessions and turns their events into interface state.
- `src/lib/transcript.ts` is the only place that interprets transcripts.
- `src/lib/codex.svelte.ts` runs Codex sessions, and `src/lib/codexItems.ts` is the only place that interprets them.
- `src/lib/tools.ts` carries out what Claude asks of the window. The skills are in `src-tauri/plugin/`.
- `src/phone/` is the page for the phone. `src/lib/phone.ts` decides what it is shown, and `src-tauri/src/phone.rs` serves it. Try it with sample data at http://127.0.0.1:5199/phone.html?demo.
- `src/lib/layout.ts` holds the layout as a tree of splits.
- `src/lib/themes.ts` holds the themes. A test checks that their text is readable.
- `src-tauri/src/`: `host.rs` runs the sessions in a process of its own, `link.rs` connects the window to it over the messages in `wire.rs`, `pty.rs` starts `claude.exe`, `hook.rs` passes on its hooks, `phone.rs` serves the phone's page, with `tls.rs` for HTTPS and `push.rs` for notifications, `codex.rs` runs Codex, `tools.rs` offers the window's tools to Claude, `transcripts.rs` reads sessions, `config.rs` changes Claude Code's defaults, `files.rs` serves the editor, Git and command monitors, `home.rs` keeps the folder in Documents, `system.rs` holds what differs between Windows and macOS, `update.rs` installs updates.

To release, set the version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`, then push a matching tag such as `v0.1.0`. The workflow signs the setup file with the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. A fork needs its own key pair (`npx tauri signer generate`), with the public key and address in `src-tauri/tauri.conf.json`. While testing, set `MUNTIN_HOME` to use another folder than `Documents\Muntin`, and `MUNTIN_DATA` for another than Muntin's data folder, so that you don't take over the sessions of a window in use.

After a Claude Code update, run `tests/local-transcripts.ts`, try the app, then update `TESTED` in `src-tauri/src/main.rs`. When a model is replaced, update `effortModels` in `src/lib/settings.svelte.ts` too.

## Not done

- A code-signed installer
- Codex sessions that outlive the window
- A macOS release: notarized by Apple, with updates
- Linux

## Credits

Theme colours are based on Catppuccin, Dracula, Everforest, GitHub Primer, Gruvbox, Nord, Rosé Pine, Solarized and Tokyo Night, adjusted for contrast. Built with [Tauri](https://tauri.app), [Svelte](https://svelte.dev), [xterm.js](https://xtermjs.org) and [CodeMirror](https://codemirror.net).

[MIT License](LICENSE)
