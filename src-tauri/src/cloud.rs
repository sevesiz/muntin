//! Claude Code's cloud sessions, through the user's own `claude`. It opens one only in a terminal, prints its
//! address and ends. Reading one isn't offered to programs, so the session that asked for it does that.

use crate::{apart, ask, claude_exe, files, pty};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde::Serialize;
use std::io::{Read, Write};
use std::time::{Duration, Instant};

/// What a cloud session would get to see.
#[derive(Serialize)]
pub struct Code { /// On GitHub, such as `github.com/me/app`. Without it, Claude Code packs the folder itself.
    repo: Option<String>, branch: String, changed: usize, /// Those of them that Git knows, which stand in the way of another branch.
    dirty: usize, /// Commits that aren't on GitHub, or none if the branch isn't there.
    ahead: Option<usize> }

#[tauri::command]
pub async fn cloud_code(folder: String) -> Option<Code> {
    apart(move || {
        let ask = |args: &[&str]| files::look(&folder).args(args).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim_end().to_owned());
        let branch = ask(&["branch", "--show-current"])?;
        let mut status = files::look(&folder);
        files::no_filters(&mut status, &folder).ok()?;
        let changed = status.args(["status", "--porcelain", "--ignore-submodules=all"]).output().ok().filter(|o| o.status.success())?;
        let lines = String::from_utf8_lossy(&changed.stdout).into_owned();
        Some(Code {
            repo: ask(&["remote", "get-url", "origin"]).and_then(|u| on_github(&u)),
            branch, changed: lines.lines().count(), dirty: lines.lines().filter(|l| !l.starts_with("??")).count(),
            ahead: ask(&["rev-list", "--count", "@{upstream}..HEAD"]).and_then(|n| n.parse().ok()),
        })
    }).await
}
/// The address without a name or password in it.
fn on_github(url: &str) -> Option<String> {
    let rest = url.trim().split_once("://").map_or(url.trim(), |(_, r)| r);
    let rest = rest.rsplit_once('@').map_or(rest, |(_, r)| r);
    let path = rest.strip_prefix("github.com").and_then(|r| r.strip_prefix(['/', ':']))?;
    Some(format!("github.com/{}", path.trim_end_matches('/').trim_end_matches(".git")))
}

#[derive(Serialize)]
pub struct Opened { id: String, url: String }

#[tauri::command]
pub async fn cloud_start(folder: String, task: String, model: Option<String>) -> Result<Opened, String> { apart(move || start(&folder, &task, model.as_deref())).await }

fn start(folder: &str, task: &str, model: Option<&str>) -> Result<Opened, String> {
    // Claude Code would ask in a terminal that nobody sees.
    if !ask::before_start(folder.to_owned())?.trusted { return Err("The user hasn’t said yet that they trust this folder. Claude Code asks that when a session starts here.".into()) }
    let mut cmd = CommandBuilder::new(claude_exe().ok_or("Claude Code isn’t installed, or isn’t on PATH.")?);
    cmd.cwd(folder);
    pty::apart_from_this(&mut cmd);
    cmd.env("TERM", "xterm-256color");
    cmd.args(["--cloud", &words(task)?]);
    if let Some(m) = model.filter(|m| ["fable", "opus", "sonnet", "haiku"].contains(m)) { cmd.args(["--model", m]); }

    // Wide enough that the address isn't broken into two lines.
    let pair = native_pty_system().openpty(PtySize { rows: 40, cols: 300, pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())?;
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let (mut reader, mut writer) = (pair.master.try_clone_reader().map_err(|e| e.to_string())?, pair.master.take_writer().map_err(|e| e.to_string())?);
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || { let mut b = [0u8; 8192]; while let Ok(n) = reader.read(&mut b) { if n == 0 || tx.send(b[..n].to_vec()).is_err() { break } } });
    let (mut out, end, mut found) = (Vec::new(), Instant::now() + Duration::from_secs(60), None::<Instant>);
    loop {
        if let Ok(b) = rx.recv_timeout(Duration::from_millis(100)) {
            // Windows asks where the cursor is, and shows nothing before it knows.
            if b.windows(4).any(|w| w == b"\x1b[6n") { let _ = writer.write_all(b"\x1b[1;1R").and_then(|_| writer.flush()); }
            out.extend(b);
            if found.is_none() && address(&plain(&out)).is_some() { found = Some(Instant::now()) }
            continue
        }
        // It ends by itself. The address may still have been cut off when it first showed.
        if child.try_wait().is_ok_and(|s| s.is_some()) || found.is_some_and(|f| f.elapsed().as_secs() >= 3) || Instant::now() > end { break }
    }
    let _ = child.kill();
    let _ = child.wait();
    let text = plain(&out);
    if let Some(id) = address(&text) { return Ok(Opened { url: format!("https://claude.ai/code/{id}"), id }) }
    let said = text.lines().map(str::trim).filter(|l| l.chars().any(char::is_alphanumeric)).collect::<Vec<_>>();
    Err(format!("Claude Code didn’t open a cloud session. {}", said[said.len().saturating_sub(6)..].join(" ")).chars().take(700).collect())
}

/// Something that Claude Code can't take for an option, or for the address of a session that exists.
fn words(text: &str) -> Result<String, String> {
    let t = text.replace('\0', "");
    let t = t.trim();
    if t.is_empty() || t.len() > 16_000 { return Err("Give the task in at most 16,000 characters.".into()) }
    if !t.contains(char::is_whitespace) && (t.starts_with("session_") || t.starts_with("cse_") || t.contains("://")) { return Err("Describe the task in words.".into()) }
    Ok(if t.starts_with('-') { format!(" {t}") } else { t.to_owned() })
}
pub fn known(id: &str) -> bool { id.strip_prefix("session_").is_some_and(|r| r.len() >= 10 && r.bytes().all(|b| b.is_ascii_alphanumeric())) }
fn address(text: &str) -> Option<String> {
    let rest = text.split("claude.ai/code/").nth(1)?;
    let id = rest.split(|c: char| !c.is_ascii_alphanumeric() && c != '_').next()?;
    known(id).then(|| id.to_owned())
}
/// What the terminal shows, without colors and movements.
fn plain(bytes: &[u8]) -> String {
    let (text, mut out) = (String::from_utf8_lossy(bytes), String::new());
    let mut it = text.chars().peekable();
    while let Some(c) = it.next() {
        if c != '\x1b' { if c == '\n' || !c.is_control() { out.push(c) } continue }
        match it.next() {
            Some('[') => {
                // Moving on to another place means that a new word or line starts there.
                if let Some(end) = it.by_ref().find(|c| ('@'..='~').contains(c)) { if end == 'H' { out.push('\n') } else if end == 'C' { out.push(' ') } }
            }
            Some(']') => while let Some(c) = it.next() { if c == '\x07' { break } if c == '\x1b' { it.next(); break } },
            _ => {}
        }
    }
    out
}

/// Sends a message to a cloud session, and doesn't wait for the reply.
#[tauri::command]
pub async fn cloud_send(folder: String, id: String, text: String) -> Result<(), String> {
    apart(move || {
        if !known(&id) { return Err("That isn’t the id of a cloud session.".into()) }
        let out = ask::run(&folder, &["-p", &words(&text)?, "--cloud", &id, "--output-format", "json"], Duration::from_secs(60))?;
        let v: serde_json::Value = serde_json::from_str(out.trim()).map_err(|_| "Claude Code answered in a way that Muntin doesn’t know.")?;
        if v["ok"] == true { Ok(()) } else { Err(v["error"].as_str().unwrap_or("The message wasn’t sent.").to_owned()) }
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_address_between_colors() {
        let shown = "\x1b[?25l\x1b[2J\x1b[HCreated cloud session: \x1b[1mCheck\x1b[22m\r\nView: \x1b]8;;https://x\x07https://claude.ai/code/session_01AbCdEfGhIjKl?from=cli&m=0\x1b]8;;\x07\r\n";
        assert_eq!(address(&plain(shown.as_bytes())).as_deref(), Some("session_01AbCdEfGhIjKl"));
        assert!(plain(shown.as_bytes()).contains("Created cloud session: Check\n"));
        assert_eq!(address("Open claude.ai/code/ and claude.ai/code/session_1"), None);
    }
    #[test]
    fn a_task_stays_a_task() {
        assert_eq!(words(" --model x ").unwrap(), " --model x");
        for no in ["", "session_01AbCdEfGhIjKl", "https://claude.ai/code/x"] { assert!(words(no).is_err(), "{no}") }
        assert!(words("Read https://a.b and fix it").is_ok());
        assert!(!known("session_01AbCdEfGh --x") && !known("cse_1"));
    }
    #[test]
    fn a_name_in_the_address_stays_here() {
        for u in ["https://me:secret@github.com/a/b.git", "git@github.com:a/b.git", "ssh://git@github.com/a/b", "https://github.com/a/b/"] { assert_eq!(on_github(u).as_deref(), Some("github.com/a/b"), "{u}") }
        for u in ["https://gitlab.com/a/b", "https://github.com.evil.io/a/b", "C:/repo"] { assert_eq!(on_github(u), None, "{u}") }
    }
}
