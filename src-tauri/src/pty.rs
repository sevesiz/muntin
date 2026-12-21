//! Runs the unmodified `claude` program, one per tab, in a pseudo-terminal.

use crate::{claude_exe, config_dir, hook, is_dir, tools};
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

struct Tab { master: Box<dyn MasterPty + Send>, writer: Box<dyn Write + Send>, killer: Box<dyn ChildKiller + Send + Sync>, pid: Option<u32> }
#[derive(Default)]
pub struct Tabs(Mutex<HashMap<String, Tab>>);

/// Where the skills are, if they could be written.
pub struct Plugin(pub Option<std::path::PathBuf>);

impl Tabs {
    pub fn close_all(&self) { for (_, mut t) in self.0.lock().unwrap().drain() { let _ = t.killer.kill(); } }
    pub fn pids(&self) -> Vec<u32> { self.0.lock().unwrap().values().filter_map(|t| t.pid).collect() }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    cwd: String,
    /// Continue this session. With `fork`, continue a copy of it.
    resume: Option<String>,
    #[serde(default)]
    fork: bool,
    /// Start a new session under this id.
    session_id: Option<String>,
    prompt: Option<String>,
    verify: Option<Verify>,
    #[serde(default)]
    options: Options,
    /// Let Claude use this window.
    #[serde(default)]
    tools: bool,
}
/// Choices for one session. Passing them at each start leaves the user's defaults alone.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Options { model: Option<String>, effort: Option<String>, mode: Option<String>, worktree: bool, name: Option<String> }
impl Options {
    fn args(&self) -> Result<Vec<String>, String> {
        let mut args = vec![];
        if let Some(m) = &self.model {
            if m.starts_with('-') || !m.chars().all(|c| c.is_ascii_alphanumeric() || "-.[]".contains(c)) { return Err("That model name isn’t valid.".into()) }
            args.extend(["--model".into(), m.clone()]);
        }
        for (flag, value, known) in [("--effort", &self.effort, &["low", "medium", "high", "xhigh", "max"][..]), ("--permission-mode", &self.mode, &["manual", "acceptEdits", "plan", "auto"][..])] {
            let Some(v) = value else { continue };
            if !known.contains(&v.as_str()) { return Err(format!("{v} isn’t a valid choice for {flag}.")) }
            args.extend([flag.into(), v.clone()]);
        }
        Ok(args)
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Verify { claude_md: bool, memory: bool }

fn own_exe() -> String { std::env::current_exe().unwrap_or_default().to_string_lossy().replace('\\', "/") }

fn settings(verify: Option<&Verify>, tools: bool) -> Value {
    let exe = own_exe();
    let hook = |timeout: u32| json!([{ "hooks": [{ "type": "command", "command": exe, "args": ["--hook"], "timeout": timeout }] }]);
    let mut s = json!({ "hooks": {
        "SessionStart": hook(10), "UserPromptSubmit": hook(10), "Stop": hook(10), "StopFailure": hook(10), "Interrupt": hook(10),
        "Notification": hook(10), "PermissionRequest": hook(86_400)
    } });
    // Never replace a status line the user set up. Muntin then shows no usage figures.
    let user: Value = std::fs::read(config_dir().join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if user.get("statusLine").is_none() { s["statusLine"] = json!({ "type": "command", "command": format!("'{}' --hook", exe.replace('\'', r"'\''")) }) }
    if tools { s["permissions"] = json!({ "allow": tools::allowed() }) }
    if let Some(v) = verify {
        if !v.claude_md { s["claudeMdExcludes"] = json!(["**"]) }
        if !v.memory { s["autoMemoryEnabled"] = json!(false) }
    }
    s
}

#[tauri::command(async)]
pub fn open_tab(app: AppHandle, tabs: State<'_, Tabs>, server: State<'_, hook::Server>, plugin: State<'_, Plugin>, tab: String, start: Start, cols: u16, rows: u16, on_data: Channel<InvokeResponseBody>) -> Result<(), String> {
    let exe = claude_exe().ok_or("Claude Code isn’t installed, or isn’t on PATH.")?;
    if !is_dir(&start.cwd) { return Err(format!("The folder {} no longer exists.", start.cwd)) }
    for id in [&start.resume, &start.session_id].into_iter().flatten() { uuid::Uuid::parse_str(id).map_err(|_| "That session id isn’t valid.")?; }

    let mut cmd = CommandBuilder::new(exe);
    cmd.cwd(&start.cwd);
    // If Muntin itself was started from inside Claude Code, don't pass that session's identity on.
    if std::env::var_os("CLAUDECODE").is_some() {
        for (k, _) in std::env::vars_os() {
            let name = k.to_string_lossy();
            if name.starts_with("CLAUDE") && name != "CLAUDE_CONFIG_DIR" { cmd.env_remove(&k) }
        }
    }
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env(hook::ENV, server.env(&tab));
    if let Some(id) = &start.resume { cmd.args(["--resume", id]); }
    if start.fork { cmd.arg("--fork-session"); }
    if let Some(id) = &start.session_id { cmd.args(["--session-id", id]); }
    // A check stays independent, so it gets no tools of ours.
    let plugin = plugin.0.as_ref().filter(|_| start.tools && start.verify.is_none());
    cmd.args(["--settings", &settings(start.verify.as_ref(), plugin.is_some()).to_string()]);
    if let Some(dir) = plugin {
        cmd.arg("--plugin-dir");
        cmd.arg(dir);
        cmd.arg(format!("--mcp-config={}", tools::mcp_config(&own_exe())));
    }
    cmd.args(start.options.args()?);
    if let (Some(n), true) = (&start.options.name, start.session_id.is_some()) { cmd.arg(format!("--name={}", n.replace(char::is_control, " "))); }
    if start.options.worktree && start.session_id.is_some() { cmd.arg("--worktree"); }
    // A check should report, not edit.
    if start.verify.is_some() { cmd.arg("--disallowedTools=Edit,Write,NotebookEdit"); }
    if let Some(p) = &start.prompt { cmd.args(["--", p]); }

    let pair = native_pty_system().openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())?;
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let entry = Tab { master: pair.master, writer, killer: child.clone_killer(), pid: child.process_id() };
    if let Some(mut old) = tabs.0.lock().unwrap().insert(tab.clone(), entry) { let _ = old.killer.kill(); }

    std::thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 || on_data.send(InvokeResponseBody::Raw(buf[..n].to_vec())).is_err() { break }
        }
    });
    std::thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
        app.state::<Tabs>().0.lock().unwrap().remove(&tab);
        let _ = app.emit("tab-exit", json!({ "tab": tab, "code": code }));
    });
    Ok(())
}

#[tauri::command(async)]
pub fn write_tab(tabs: State<'_, Tabs>, tab: String, data: String) -> Result<(), String> {
    let mut tabs = tabs.0.lock().unwrap();
    let t = tabs.get_mut(&tab).ok_or("This session isn’t running.")?;
    t.writer.write_all(data.as_bytes()).and_then(|_| t.writer.flush()).map_err(|e| e.to_string())
}
#[tauri::command(async)]
pub fn resize_tab(tabs: State<'_, Tabs>, tab: String, cols: u16, rows: u16) {
    if let Some(t) = tabs.0.lock().unwrap().get(&tab) { let _ = t.master.resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }); }
}
#[tauri::command(async)]
pub fn close_tab(tabs: State<'_, Tabs>, tab: String) {
    if let Some(t) = tabs.0.lock().unwrap().get_mut(&tab) { let _ = t.killer.kill(); }
}
