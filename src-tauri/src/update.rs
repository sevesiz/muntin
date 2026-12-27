//! Updates from Muntin's releases on GitHub. Only a setup file signed with the project's key is run.

use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Ready(Mutex<Option<(Update, Vec<u8>)>>);

#[derive(serde::Serialize)]
pub struct Copy { version: String, installed: bool }

/// Only a copy that the setup file put here can be replaced by it.
fn installed() -> bool { cfg!(windows) && std::env::current_exe().is_ok_and(|e| e.with_file_name("uninstall.exe").is_file()) }

#[tauri::command(async)]
pub fn this_copy(app: AppHandle) -> Copy { Copy { version: app.package_info().version.to_string(), installed: installed() } }

/// Looks for a newer version and downloads it. Returns its number when it is ready.
#[tauri::command]
pub async fn update_check(app: AppHandle, ready: State<'_, Ready>) -> Result<Option<String>, String> {
    if !installed() { return Ok(None) }
    let handle = app.clone();
    let updater = app.updater_builder().timeout(std::time::Duration::from_secs(600))
        .on_before_exit(move || crate::close(&handle)).build().map_err(|e| e.to_string())?;
    let Some(found) = updater.check().await.map_err(|e| e.to_string())? else { return Ok(None) };
    let version = found.version.clone();
    if ready.0.lock().unwrap().as_ref().is_some_and(|(u, _)| u.version == version) { return Ok(Some(version)) }
    let bytes = found.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    *ready.0.lock().unwrap() = Some((found, bytes));
    Ok(Some(version))
}

/// Closes Muntin, installs and opens it again. Returns only when that didn't work.
#[tauri::command(async)]
pub fn update_install(ready: State<'_, Ready>) -> Result<(), String> {
    // The setup file closes every copy, and the sessions in another window would stop without a question.
    if others() > 0 { return Err("Close the other Muntin windows first. Updating would stop their sessions.".into()) }
    let held = ready.0.lock().unwrap();
    let (update, bytes) = held.as_ref().ok_or("No update is ready.")?;
    update.install(bytes).map_err(|e| e.to_string())
}

fn others() -> usize {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let (mut sys, me) = (System::new(), std::process::id());
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cmd(UpdateKind::Always));
    let name = std::env::current_exe().ok().and_then(|e| e.file_name().map(|n| n.to_ascii_lowercase()));
    // Claude Code runs this program too, for its hooks and tools. Those have no window.
    sys.processes().values().filter(|p| p.pid().as_u32() != me && Some(p.name().to_ascii_lowercase()) == name && !p.cmd().iter().skip(1).any(|a| a == "--hook" || a == "--tools")).count()
}
