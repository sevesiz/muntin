#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cloud;
mod codex;
mod ask;
mod commands;
mod config;
mod files;
mod home;
mod hook;
mod host;
mod link;
mod phone;
mod push;
mod tls;
mod pty;
mod system;
mod tools;
mod transcripts;
mod update;
mod wire;

use std::path::{Path, PathBuf};
use tauri::Manager;

/// The newest Claude Code this version of Muntin was tested with.
const TESTED: &str = "2.1.358";

pub fn claude_exe() -> Option<PathBuf> {
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    // npm puts only a script on PATH, next to the package that holds the real program.
    let npm = Path::new("node_modules/@anthropic-ai/claude-code/bin").join(name);
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    // Installers add these to PATH, but a program that is already running doesn't see that.
    dirs.extend(std::env::home_dir().map(|h| h.join(".local/bin")));
    dirs.extend(std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("Microsoft/WinGet/Links")));
    dirs.extend(std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("npm")));
    find_claude(&dirs, name, &npm)
}

fn find_claude(dirs: &[PathBuf], name: &str, npm: &Path) -> Option<PathBuf> {
    dirs.iter().filter(|d| d.is_absolute()).flat_map(|d| [d.join(name), d.join(npm)]).find(|f| f.is_file())
}

/// Ends one program, without what it started.
fn end(pid: u32) {
    let (pid, mut sys) = (sysinfo::Pid::from_u32(pid), sysinfo::System::new());
    sys.refresh_processes_specifics(sysinfo::ProcessesToUpdate::Some(&[pid]), true, sysinfo::ProcessRefreshKind::nothing());
    if let Some(p) = sys.process(pid) { p.kill(); }
}

/// Windows would otherwise flash a console window for each helper process.
fn quiet(cmd: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    cmd
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo { os_build: u32, claude_version: Option<String>, tested: &'static str }

/// The folder to start in: the argument, or the current folder when Explorer's address bar launched us.
#[tauri::command(async)]
fn start_folder() -> Option<String> { opened_in().map(|p| p.to_string_lossy().into_owned()) }

fn opened_in() -> Option<PathBuf> {
    if let Some(arg) = std::env::args_os().nth(1) {
        return std::path::absolute(PathBuf::from(arg)).ok().filter(|p| p.is_dir());
    }
    let cwd = std::env::current_dir().ok()?;
    let exe = std::env::current_exe().ok()?;
    let system = std::env::var_os("SystemRoot").map(PathBuf::from);
    let ours = exe.starts_with(&cwd) || system.is_some_and(|s| cwd.starts_with(s)) || Some(&cwd) == std::env::home_dir().as_ref();
    (!ours && !cwd.join("tauri.conf.json").exists()).then_some(cwd)
}

#[tauri::command]
async fn app_info() -> AppInfo { apart(about).await }
fn about() -> AppInfo {
    let claude_version = claude_exe()
        .and_then(|exe| quiet(std::process::Command::new(exe).arg("--version")).output().ok())
        .and_then(|o| String::from_utf8_lossy(&o.stdout).split_whitespace().next().map(str::to_owned));
    AppInfo { os_build: sysinfo::System::kernel_version().and_then(|v| v.rsplit('.').next()?.parse().ok()).unwrap_or(0), claude_version, tested: TESTED }
}

/// Whether Claude Code has a sign-in. None when it can't tell, for example in an older version.
#[tauri::command]
async fn signed_in() -> Option<bool> { apart(sign_in).await }
fn sign_in() -> Option<bool> {
    let out = quiet(std::process::Command::new(claude_exe()?).args(["auth", "status"])).output().ok()?;
    serde_json::from_slice::<serde_json::Value>(&out.stdout).ok()?.get("loggedIn")?.as_bool()
}

/// Runs Anthropic's installer in its own window, so its output and errors stay readable.
#[tauri::command(async)]
fn install_claude() -> Result<(), String> {
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut cmd = std::process::Command::new("powershell.exe");
        // Started from PowerShell 7, Muntin has its module path, with which Windows PowerShell can't find Get-FileHash.
        cmd.env_remove("PSModulePath");
        cmd.args(["-NoProfile", "-NoExit", "-Command", "irm https://claude.ai/install.ps1 | iex"]).creation_flags(0x10); // CREATE_NEW_CONSOLE
        cmd
    };
    #[cfg(not(windows))]
    let mut cmd = {
        use std::os::unix::fs::PermissionsExt;
        // Terminal runs files with this ending.
        let file = std::env::temp_dir().join("muntin-install-claude.command");
        std::fs::write(&file, "#!/bin/bash\ncurl -fsSL https://claude.ai/install.sh | bash\n").and_then(|_| std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755))).map_err(|e| e.to_string())?;
        let mut cmd = std::process::Command::new("open");
        cmd.arg(file);
        cmd
    };
    cmd.spawn().map(drop).map_err(|e| e.to_string())
}

/// Saves a pasted image, so its path can go in the message.
#[tauri::command(async)]
fn save_image(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected image bytes".into()) };
    let ext = match bytes.as_slice() {
        [0x89, b'P', b'N', b'G', ..] => "png",
        [0xff, 0xd8, ..] => "jpg",
        [b'G', b'I', b'F', ..] => "gif",
        [b'R', b'I', b'F', b'F', ..] => "webp",
        _ => return Err("That image type isn’t supported.".into()),
    };
    let dir = std::env::temp_dir().join("muntin-images");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{}.{ext}", uuid::Uuid::new_v4()));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    Ok(file.to_string_lossy().into_owned())
}

/// Keeps a copy of a file dropped on a message: the window gets its contents, but not where it is.
#[tauri::command(async)]
fn save_copy(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected file contents".into()) };
    let name = request.headers().get("name").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let dir = std::env::temp_dir().join("muntin-files").join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(safe_name(name));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    Ok(file.to_string_lossy().into_owned())
}
/// Takes a name with %XX escapes and leaves only what is safe as one file name.
fn safe_name(name: &str) -> String {
    let (mut raw, b, mut i) = (vec![], name.as_bytes(), 0);
    while i < b.len() {
        match (b[i], name.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())) {
            (b'%', Some(c)) => { raw.push(c); i += 3 }
            (c, _) => { raw.push(c); i += 1 }
        }
    }
    let clean: String = String::from_utf8_lossy(&raw).chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { '_' } else { c }).take(120).collect();
    let clean = clean.trim_matches([' ', '.']);
    let stem = clean.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let device = ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str()) || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")));
    if clean.is_empty() || device { format!("file{}{clean}", if clean.is_empty() { "" } else { "-" }) } else { clean.to_owned() }
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--hook") {
        hook::client();
        return;
    }
    if let (Some("--host"), Some(file)) = (std::env::args().nth(1).as_deref(), std::env::args_os().nth(2)) {
        host::run(&PathBuf::from(file));
        return;
    }
    if let (Some("--stop"), Some(dir)) = (std::env::args().nth(1).as_deref(), std::env::args_os().nth(2)) {
        host::stop_all(&PathBuf::from(dir));
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--tools") {
        tools::serve(std::env::args().nth(2).as_deref() == Some("manager"));
        return;
    }
    system::take_path();
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(system::menu).on_menu_event(|app, e| if e.id() == "quit" { for w in app.webview_windows().values() { let _ = w.close(); } });
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(link::Sessions::default())
        .manage(codex::Codex::default())
        .manage(update::Ready::default())
        .manage(phone::Phone::default())
        .manage(transcripts::Cache::default())
        .manage(transcripts::History::default())
        .setup(|app| {
            // Without the skills, sessions still work.
            let plugin = link::data_dir(app.handle()).map(|d| d.join("plugin")).ok().filter(|d| tools::write_plugin(d).inspect_err(|e| eprintln!("{e}")).is_ok());
            app.manage(link::Plugin(plugin));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info, start_folder, signed_in, install_claude, save_image, save_copy,
            transcripts::list_sessions, transcripts::live_sessions, transcripts::read_transcript, transcripts::find_transcript, transcripts::search_sessions, transcripts::list_agents, transcripts::usage_history,
            files::list_files, files::find_files, files::find_moved, files::is_folder, files::move_memory, files::add_worktree, files::read_file, files::write_file, files::read_picture, files::file_modified, files::git_changes, files::run_command,
            codex::codex_found, codex::codex_start, codex::codex_send,
            home::home_folder, home::read_settings, home::write_settings, home::new_workspace, home::manager_folder, system::starts_at_login, system::start_at_login,
            update::this_copy, update::update_check, update::update_install,
            phone::phone_start, phone::phone_stop, phone::phone_code, phone::phone_devices, phone::phone_remove, phone::phone_act, phone::phone_secure, phone::phone_notify, phone::phone_push, phone::phone_reply,
            cloud::cloud_code, cloud::cloud_start, cloud::cloud_send,
            commands::list_commands, ask::ask_claude, ask::before_start, ask::trust_folder, ask::choose_servers, ask::claude_plugins, ask::change_plugin, ask::mcp_sign_in, ask::memory_files, ask::change_rule, config::read_config, config::write_config,
            link::adopt_tabs, link::take_over, link::leave_tabs, link::follow_tab, link::open_tab, link::write_tab, link::resize_tab, link::close_tab, link::rest_tab, link::stop_tabs, link::answer_permission, link::answer_call
        ])
        .build(tauri::generate_context!())
        .expect("Muntin could not start")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event { close(app) }
        });
}

/// Ends what this window runs by itself. Claude Code's sessions go on in their host.
pub fn close(app: &tauri::AppHandle) { app.state::<link::Sessions>().leave(); app.state::<codex::Codex>().close() }

pub fn config_dir() -> PathBuf {
    std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).unwrap_or_else(|| std::env::home_dir().unwrap_or_default().join(".claude"))
}
/// For work that can take long. Commands otherwise share a few threads, and typing or an answer would wait for it.
pub async fn apart<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T { tauri::async_runtime::spawn_blocking(work).await.expect("a command failed") }

/// Reads JSON that JavaScript wrote. Text cut in the middle of an emoji leaves half a character, which Rust refuses.
pub fn json<T: serde::de::DeserializeOwned>(bytes: &[u8]) -> serde_json::Result<T> {
    serde_json::from_slice(bytes).or_else(|e| mend(bytes).map_or(Err(e), |b| serde_json::from_slice(&b)))
}
fn mend(b: &[u8]) -> Option<Vec<u8>> {
    let code = |i: usize| (b.get(i..i + 2)? == b"\\u").then(|| u16::from_str_radix(std::str::from_utf8(b.get(i + 2..i + 6)?).ok()?, 16).ok()).flatten();
    let (mut out, mut i, mut found) = (Vec::with_capacity(b.len()), 0, false);
    while i < b.len() {
        if b[i] != b'\\' { out.push(b[i]); i += 1; continue }
        let n = match (code(i), code(i + 6)) {
            (Some(0xd800..=0xdbff), Some(0xdc00..=0xdfff)) => 12,
            (Some(0xd800..=0xdfff), _) => { out.extend(b"\\ufffd"); found = true; i += 6; continue }
            _ => 2,
        };
        out.extend(&b[i..b.len().min(i + n)]);
        i += n;
    }
    found.then_some(out)
}
pub fn is_dir(p: &str) -> bool { Path::new(p).is_dir() }

#[cfg(test)]
mod tests {
    #[test]
    fn a_dropped_file_keeps_only_a_safe_name() {
        for (a, b) in [("notes.txt", "notes.txt"), ("..%2F..%5Cevil.exe", "_.._evil.exe"), ("%EA%B0%80.md", "가.md"), ("nul.txt", "file-nul.txt"), ("..", "file"), ("50%", "50%")] {
            assert_eq!(super::safe_name(a), b);
        }
    }

    use super::*;

    #[test]
    fn half_an_emoji_does_not_lose_the_line() {
        let read = |s: &str| json::<String>(s.as_bytes()).ok();
        assert_eq!(read(r#""a\ud83d b""#).unwrap(), "a\u{fffd} b");
        assert_eq!(read(r#""\ud83d\ude00 \\ud83d \ude00""#).unwrap(), "\u{1f600} \\ud83d \u{fffd}");
        assert_eq!(read("\"open"), None);
    }

    #[test]
    fn an_npm_install_is_found_beside_its_script() {
        let d = std::env::temp_dir().join(format!("muntin-{}", uuid::Uuid::new_v4()));
        let npm = Path::new("node_modules/@anthropic-ai/claude-code/bin/claude.exe");
        std::fs::create_dir_all(d.join(npm).parent().unwrap()).unwrap();
        std::fs::write(d.join("claude.cmd"), "").unwrap();
        assert_eq!(find_claude(&[d.clone()], "claude.exe", npm), None);
        std::fs::write(d.join(npm), "").unwrap();
        assert_eq!(find_claude(&["relative".into(), d.clone()], "claude.exe", npm), Some(d.join(npm)));
        std::fs::remove_dir_all(d).unwrap();
    }
}
