#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod hook;
mod pty;
mod transcripts;

use std::path::{Path, PathBuf};
use tauri::Manager;

/// The newest Claude Code this version of Muntin was tested with.
const TESTED: &str = "2.1.354";

pub fn claude_exe() -> Option<PathBuf> {
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    let on_path = std::env::var_os("PATH").and_then(|p| std::env::split_paths(&p).map(|d| d.join(name)).find(|f| f.is_file()));
    on_path.or_else(|| std::env::home_dir().map(|h| h.join(".local/bin").join(name)).filter(|f| f.is_file()))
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
struct AppInfo { os_build: u32, claude_version: Option<String>, tested: &'static str, folder: Option<String> }

/// The folder to start in: the argument, or the current folder when Explorer's address bar launched us.
fn start_folder() -> Option<PathBuf> {
    if let Some(arg) = std::env::args_os().nth(1) {
        return std::path::absolute(PathBuf::from(arg)).ok().filter(|p| p.is_dir());
    }
    let cwd = std::env::current_dir().ok()?;
    let exe = std::env::current_exe().ok()?;
    let system = std::env::var_os("SystemRoot").map(PathBuf::from);
    let ours = exe.starts_with(&cwd) || system.is_some_and(|s| cwd.starts_with(s)) || Some(&cwd) == std::env::home_dir().as_ref();
    (!ours && !cwd.join("tauri.conf.json").exists()).then_some(cwd)
}

#[tauri::command(async)]
fn app_info() -> AppInfo {
    let claude_version = claude_exe()
        .and_then(|exe| quiet(std::process::Command::new(exe).arg("--version")).output().ok())
        .and_then(|o| String::from_utf8_lossy(&o.stdout).split_whitespace().next().map(str::to_owned));
    AppInfo { os_build: sysinfo::System::kernel_version().and_then(|v| v.rsplit('.').next()?.parse().ok()).unwrap_or(0), claude_version, tested: TESTED, folder: start_folder().map(|p| p.to_string_lossy().into_owned()) }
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

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--hook") {
        hook::client();
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(pty::Tabs::default())
        .manage(transcripts::Cache::default())
        .setup(|app| {
            let server = hook::Server::start(app.handle().clone())?;
            app.manage(server);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info, save_image,
            transcripts::list_sessions, transcripts::live_sessions, transcripts::read_transcript, transcripts::find_transcript, transcripts::search_sessions,
            files::list_files, files::read_file, files::write_file, files::file_modified, files::git_changes, files::run_command,
            pty::open_tab, pty::write_tab, pty::resize_tab, pty::close_tab, hook::answer_permission
        ])
        .build(tauri::generate_context!())
        .expect("Muntin could not start")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event { app.state::<pty::Tabs>().close_all() }
        });
}

pub fn config_dir() -> PathBuf {
    std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).unwrap_or_else(|| std::env::home_dir().unwrap_or_default().join(".claude"))
}
pub fn is_dir(p: &str) -> bool { Path::new(p).is_dir() }
