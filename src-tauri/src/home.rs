//! Muntin's folder in Documents: its settings, and the folders of new sessions that have no other place.

use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn home(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(d) = std::env::var_os("MUNTIN_HOME") { return Ok(d.into()) }
    app.path().document_dir().map(|d| d.join("Muntin")).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn home_folder(app: AppHandle) -> Result<String, String> { Ok(home(&app)?.to_string_lossy().into_owned()) }

/// None when nothing was saved yet.
#[tauri::command(async)]
pub fn read_settings(app: AppHandle) -> Result<Option<String>, String> {
    match std::fs::read_to_string(home(&app)?.join("settings.json")) {
        Ok(t) => Ok(Some(t.trim_start_matches('\u{feff}').to_owned())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Written beside the old file first, so a crash can't leave half of it.
#[tauri::command(async)]
pub fn write_settings(app: AppHandle, text: String) -> Result<(), String> {
    let dir = home(&app)?;
    let (new, file) = (dir.join(format!("settings.{}.tmp", std::process::id())), dir.join("settings.json"));
    std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(&new, text)).and_then(|_| std::fs::rename(&new, &file)).map_err(|e| { let _ = std::fs::remove_file(&new); e.to_string() })
}

#[tauri::command(async)]
pub fn new_workspace(app: AppHandle, name: String) -> Result<String, String> { Ok(make(&home(&app)?, &name)?.to_string_lossy().into_owned()) }

/// Where a manager session runs that wasn't something else before.
#[tauri::command(async)]
pub fn manager_folder(app: AppHandle) -> Result<String, String> {
    let dir = home(&app)?.join("Manager");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Never reuses a folder that exists, since it may hold something else.
fn make(home: &Path, name: &str) -> Result<PathBuf, String> {
    std::fs::create_dir_all(home).map_err(|e| e.to_string())?;
    let name = crate::safe_name(&name.replace('%', "%25"));
    for n in 1..1000 {
        let dir = home.join(if n == 1 { name.clone() } else { format!("{name} {n}") });
        match std::fs::create_dir(&dir) {
            Ok(()) => return Ok(dir),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Choose another name.".into())
}

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
fn command() -> Option<String> { Some(format!("\"{}\"", std::env::current_exe().ok()?.display())) }

/// Whether Windows starts this copy of Muntin at sign-in.
#[tauri::command(async)]
pub fn starts_with_windows() -> bool {
    #[cfg(windows)]
    return windows_registry::CURRENT_USER.open(RUN).and_then(|k| k.get_string("Muntin")).ok().is_some_and(|v| Some(v) == command());
    #[cfg(not(windows))]
    false
}
#[tauri::command(async)]
pub fn start_with_windows(on: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        let key = windows_registry::CURRENT_USER.create(RUN).map_err(|e| e.to_string())?;
        if on { return key.set_string("Muntin", command().ok_or("Muntin’s own path isn’t known.")?).map_err(|e| e.to_string()) }
        if key.get_type("Muntin").is_ok() { key.remove_value("Muntin").map_err(|e| e.to_string())? }
    }
    let _ = on;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_folder_is_always_empty_and_stays_inside() {
        let d = std::env::temp_dir().join(format!("muntin-{}", uuid::Uuid::new_v4()));
        assert_eq!(make(&d, "Tax 50%2F").unwrap(), d.join("Tax 50%2F"));
        assert_eq!(make(&d, "Tax 50%2F").unwrap(), d.join("Tax 50%2F 2"));
        assert_eq!(make(&d, r"..\up").unwrap().parent(), Some(d.as_path()));
        assert_eq!(make(&d, "보고서").unwrap(), d.join("보고서"));
        std::fs::remove_dir_all(d).unwrap();
    }
}
