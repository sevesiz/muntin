//! Runs the unmodified `claude` program, one per tab, in a pseudo-terminal.

use crate::{claude_exe, cloud, config_dir, hook, is_dir, tools};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{Read, Write};

pub struct Running { pub master: Box<dyn MasterPty + Send>, pub writer: Box<dyn Write + Send>, pub reader: Box<dyn Read + Send>, pub child: Box<dyn Child + Send + Sync> }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    pub cwd: String,
    /// Continue this session. With `fork`, continue a copy of it. The id of a cloud session brings that one here. It has no
    /// field of its own, so that a host from an earlier version refuses it, instead of starting something else.
    resume: Option<String>,
    #[serde(default)]
    fork: bool,
    /// Start a new session under this id.
    session_id: Option<String>,
    pub prompt: Option<String>,
    verify: Option<Verify>,
    #[serde(default)]
    options: Options,
    /// Let Claude use this window.
    #[serde(default)]
    tools: bool,
    /// Set for the manager session: what the user added to its instructions.
    #[serde(default)]
    manager: Option<String>,
}
impl Start { pub fn id(&self) -> String { self.session_id.clone().or_else(|| self.resume.clone().filter(|id| !cloud::known(id))).unwrap_or_default() } }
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

fn settings(verify: Option<&Verify>, tools: Option<bool>) -> Value {
    let exe = own_exe();
    let hook = |timeout: u32| json!([{ "hooks": [{ "type": "command", "command": exe, "args": ["--hook"], "timeout": timeout }] }]);
    let mut s = json!({ "hooks": {
        "SessionStart": hook(10), "UserPromptSubmit": hook(10), "Stop": hook(10), "StopFailure": hook(10), "Interrupt": hook(10),
        "Notification": hook(10), "PermissionRequest": hook(86_400)
    } });
    // Never replace a status line the user set up. Muntin then shows no usage figures.
    let user: Value = std::fs::read(config_dir().join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if user.get("statusLine").is_none() { s["statusLine"] = json!({ "type": "command", "command": format!("'{}' --hook", exe.replace('\'', r"'\''")) }) }
    if let Some(manager) = tools { s["permissions"] = json!({ "allow": tools::allowed(manager), "ask": [tools::CLOUD_START] }) }
    if let Some(v) = verify {
        if !v.claude_md { s["claudeMdExcludes"] = json!(["**"]) }
        if !v.memory { s["autoMemoryEnabled"] = json!(false) }
    }
    s
}

/// If Muntin itself was started from inside Claude Code, that session's identity isn't passed on.
pub fn apart_from_this(cmd: &mut CommandBuilder) {
    if std::env::var_os("CLAUDECODE").is_none() { return }
    for (k, _) in std::env::vars_os() {
        let name = k.to_string_lossy();
        if name.starts_with("CLAUDE") && name != "CLAUDE_CONFIG_DIR" { cmd.env_remove(&k) }
    }
}

/// Starts a session. `hooks` goes to its hooks and tools, which report back with it. `plugin` is where the skills are.
pub fn run(start: &Start, plugin: Option<&std::path::Path>, hooks: &str, (cols, rows): (u16, u16)) -> Result<Running, String> {
    let exe = claude_exe().ok_or("Claude Code isn’t installed, or isn’t on PATH.")?;
    if !is_dir(&start.cwd) { return Err(format!("The folder {} no longer exists.", start.cwd)) }
    let from_cloud = start.resume.as_deref().filter(|id| cloud::known(id));
    for id in [&start.resume, &start.session_id].into_iter().flatten().filter(|id| Some(id.as_str()) != from_cloud) { uuid::Uuid::parse_str(id).map_err(|_| "That session id isn’t valid.")?; }

    let mut cmd = CommandBuilder::new(exe);
    cmd.cwd(&start.cwd);
    apart_from_this(&mut cmd);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env(hook::ENV, hooks);
    if let Some(id) = &start.resume { cmd.args([if from_cloud.is_some() { "--teleport" } else { "--resume" }, id]); }
    if start.fork { cmd.arg("--fork-session"); }
    if let Some(id) = &start.session_id { cmd.args(["--session-id", id]); }
    // A check stays independent, so it gets no tools of ours.
    let plugin = plugin.filter(|_| (start.tools || start.manager.is_some()) && start.verify.is_none());
    cmd.args(["--settings", &settings(start.verify.as_ref(), plugin.map(|_| start.manager.is_some())).to_string()]);
    if let Some(dir) = plugin {
        cmd.arg("--plugin-dir");
        cmd.arg(dir);
        cmd.arg(format!("--mcp-config={}", tools::mcp_config(&own_exe(), start.manager.is_some())));
    }
    cmd.args(start.options.args()?);
    if let (Some(n), true) = (&start.options.name, start.session_id.is_some()) { cmd.arg(format!("--name={}", n.replace(char::is_control, " "))); }
    if start.options.worktree && start.session_id.is_some() { cmd.arg("--worktree"); }
    // A check should report, not edit.
    if start.verify.is_some() { cmd.arg("--disallowedTools=Edit,Write,NotebookEdit"); }
    if let (Some(extra), Some(_)) = (&start.manager, plugin) {
        // It passes work on, so it gets nothing to do the work with, and only one way to reach other sessions.
        cmd.arg("--disallowedTools=Edit,Write,NotebookEdit,Bash,PowerShell,Monitor,Agent,Workflow,SendMessage,ListAgents,CronCreate,RemoteTrigger,EnterWorktree");
        cmd.args(["--append-system-prompt", &tools::manager_prompt(extra)]);
        // Claude Code keeps the prompt of a conversation's first request. The role comes and goes later.
        cmd.args(["--system-prompt-snapshot", "off"]);
    }
    if let Some(p) = &start.prompt { cmd.args(["--", p]); }

    let pair = native_pty_system().openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())?;
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    Ok(Running { master: pair.master, writer, reader, child })
}
