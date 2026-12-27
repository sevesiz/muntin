//! What differs between Windows and macOS.

/// Another computer. Looking at a path there would sign in, or wait for it.
pub fn elsewhere(path: &str) -> bool { if cfg!(windows) { path.starts_with(['/', '\\']) } else { path.starts_with("//") || path.starts_with('\\') } }
/// A path from the top of a drive, or of the only tree there is.
pub fn is_full(path: &str) -> bool {
    let b = path.as_bytes();
    if cfg!(windows) { b.get(1) == Some(&b':') && matches!(b.get(2), Some(b'/' | b'\\')) } else { b.first() == Some(&b'/') && b.get(1) != Some(&b'/') }
}
/// Written the way this system does.
pub fn own(path: &str) -> String { if cfg!(windows) { path.replace('/', "\\") } else { path.to_owned() } }

/// Ends a program and everything that it started.
#[cfg(windows)]
pub fn end_tree(pid: u32) { let _ = crate::quiet(std::process::Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"])).output(); }
/// Asks first, so that it can save, and ends what is left after a moment.
#[cfg(not(windows))]
pub fn end_tree(pid: u32) {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, Signal, System};
    let mut sys = System::new();
    let mut look = move || { sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing()); sys.processes().iter().map(|(id, p)| (*id, (p.parent(), p.start_time(), p.name().to_owned()))).collect::<std::collections::HashMap<_, _>>() };
    let all = look();
    let mut family = vec![Pid::from_u32(pid)];
    let mut at = 0;
    while at < family.len() { let p = family[at]; family.extend(all.iter().filter(|(id, (up, ..))| *up == Some(p) && **id != p).map(|(id, _)| *id).filter(|id| !family.contains(id)).collect::<Vec<_>>()); at += 1 }
    // By its start too: a number can belong to something else by then.
    let mut end = |how: Signal| {
        let now = look();
        let left: Vec<Pid> = family.iter().copied().filter(|p| now.get(p).is_some_and(|n| all.get(p).is_some_and(|a| a.1 == n.1))).collect();
        let mut sys = System::new();
        sys.refresh_processes_specifics(ProcessesToUpdate::Some(&left), true, ProcessRefreshKind::nothing());
        let alive: Vec<_> = left.iter().filter_map(|p| sys.process(*p)).filter(|p| p.status() != sysinfo::ProcessStatus::Zombie).collect();
        for p in &alive { let _ = p.kill_with(how); }
        alive.len()
    };
    if end(Signal::Term) == 0 { return }
    for _ in 0..15 { std::thread::sleep(std::time::Duration::from_millis(150)); if end(Signal::Continue) == 0 { return } }
    end(Signal::Kill);
}

/// An app opened from the Finder doesn't get the PATH that the user's shell sets up, so `claude`, `git` and `node` wouldn't be found.
#[cfg(not(windows))]
pub fn take_path() {
    use std::io::Read;
    use std::path::PathBuf;
    use std::process::{Command, Stdio};
    let mut dirs: Vec<PathBuf> = vec![];
    // Started from a terminal, it is there already.
    if std::env::var_os("TERM").is_none() {
        let shell = std::env::var("SHELL").ok().filter(|s| s.starts_with('/')).unwrap_or_else(|| "/bin/zsh".into());
        if let Ok(mut child) = Command::new(shell).args(["-ilc", "/usr/bin/env"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() {
            let (put, got) = std::sync::mpsc::channel();
            if let Some(mut out) = child.stdout.take() { std::thread::spawn(move || { let mut b = vec![]; let _ = out.read_to_end(&mut b); let _ = put.send(b); }); }
            // A shell that asks something would never end.
            let said = got.recv_timeout(std::time::Duration::from_secs(4)).unwrap_or_default();
            let _ = child.kill();
            let _ = child.wait();
            let said = String::from_utf8_lossy(&said).into_owned();
            let value = |name: &str| said.lines().rev().find_map(|l| l.strip_prefix(name)?.strip_prefix('=')).filter(|v| !v.is_empty()).map(str::to_owned);
            if let Some(p) = value("PATH") { dirs.extend(std::env::split_paths(&p)) }
            for name in ["LANG", "LC_ALL", "CLAUDE_CONFIG_DIR", "CODEX_HOME"] {
                if let (None, Some(v)) = (std::env::var_os(name), value(name)) { std::env::set_var(name, v) }
            }
        }
        if ["LANG", "LC_ALL", "LC_CTYPE"].iter().all(|n| std::env::var_os(n).is_none()) { std::env::set_var("LC_CTYPE", "UTF-8") }
    }
    let home = std::env::home_dir().unwrap_or_default();
    let more = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect::<Vec<_>>()).unwrap_or_default();
    for d in more.into_iter().chain([home.join(".local/bin"), "/opt/homebrew/bin".into(), "/usr/local/bin".into()]) { if !dirs.contains(&d) { dirs.push(d) } }
    if let Ok(p) = std::env::join_paths(dirs) { std::env::set_var("PATH", p) }
}
#[cfg(windows)]
pub fn take_path() {}

/// Whether Muntin opens when the user signs in.
#[tauri::command(async)]
pub fn starts_at_login() -> bool { login::on() }
#[tauri::command(async)]
pub fn start_at_login(on: bool) -> Result<(), String> { login::set(on) }

#[cfg(windows)]
mod login {
    const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    fn command() -> Option<String> { Some(format!("\"{}\"", std::env::current_exe().ok()?.display())) }
    pub fn on() -> bool { windows_registry::CURRENT_USER.open(RUN).and_then(|k| k.get_string("Muntin")).ok().is_some_and(|v| Some(v) == command()) }
    pub fn set(on: bool) -> Result<(), String> {
        let key = windows_registry::CURRENT_USER.create(RUN).map_err(|e| e.to_string())?;
        if on { return key.set_string("Muntin", command().ok_or("Muntin’s own path isn’t known.")?).map_err(|e| e.to_string()) }
        if key.get_type("Muntin").is_ok() { key.remove_value("Muntin").map_err(|e| e.to_string())? }
        Ok(())
    }
}
#[cfg(not(windows))]
mod login {
    use std::path::{Path, PathBuf};
    fn file() -> Option<PathBuf> { Some(std::env::home_dir()?.join("Library/LaunchAgents/dev.muntin.desktop.plist")) }
    fn text() -> Option<String> { std::env::current_exe().ok().and_then(|e| agent(&e)) }
    /// Opens the app that holds this program. None outside one.
    pub fn agent(exe: &Path) -> Option<String> {
        let app = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app"))?.to_str()?;
        let app = app.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        Some(format!(r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>dev.muntin.desktop.login</string>
<key>ProgramArguments</key><array><string>/usr/bin/open</string><string>{app}</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
"#))
    }
    pub fn on() -> bool { file().and_then(|f| std::fs::read_to_string(f).ok()).is_some_and(|t| Some(t) == text()) }
    pub fn set(on: bool) -> Result<(), String> {
        let file = file().ok_or("Your home folder isn’t known.")?;
        if !on { return match std::fs::remove_file(&file) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()), _ => Ok(()) } }
        let text = text().ok_or("This only works when Muntin runs as an app.")?;
        // macOS runs a new download from a place of its own that changes each time.
        if text.contains("/AppTranslocation/") { return Err("Move Muntin to the Applications folder first, and open it from there.".into()) }
        std::fs::create_dir_all(file.parent().unwrap()).and_then(|_| std::fs::write(&file, text)).map_err(|e| e.to_string())
    }
}

/// macOS keeps the menu at the top of the screen. Without it, Command C and V wouldn't work in the window.
#[cfg(target_os = "macos")]
pub fn menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    // Closes the window instead of ending the program, so that unsaved files are asked about.
    let quit = MenuItem::with_id(app, "quit", "Quit Muntin", true, Some("Cmd+Q"))?;
    let line = || P::separator(app);
    Menu::with_items(app, &[
        &Submenu::with_items(app, "Muntin", true, &[&P::about(app, None, None)?, &line()?, &P::hide(app, None)?, &P::hide_others(app, None)?, &P::show_all(app, None)?, &line()?, &quit])?,
        &Submenu::with_items(app, "Edit", true, &[&P::undo(app, None)?, &P::redo(app, None)?, &line()?, &P::cut(app, None)?, &P::copy(app, None)?, &P::paste(app, None)?, &P::select_all(app, None)?])?,
        &Submenu::with_items(app, "Window", true, &[&P::minimize(app, None)?, &P::maximize(app, None)?, &P::fullscreen(app, None)?])?,
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_are_told_apart() {
        let (here, there) = if cfg!(windows) { (["C:\\a", "C:/a"], ["\\\\pc\\a", "//pc/a"]) } else { (["/Users/a", "/tmp"], ["\\\\pc\\a", "//pc/a"]) };
        for p in here { assert!(is_full(p) && !elsewhere(p), "{p}") }
        for p in there { assert!(!is_full(p) && elsewhere(p), "{p}") }
        for p in ["a/b", "../a", "a"] { assert!(!is_full(p) && !elsewhere(p), "{p}") }
    }
    #[cfg(not(windows))]
    #[test]
    fn ending_a_program_ends_what_it_started() {
        let mut c = std::process::Command::new("sh").args(["-c", "trap '' TERM; (tail -f /dev/null) & tail -f /dev/null; true"]).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(500));
        let id = c.id();
        std::thread::spawn(move || c.wait());
        let left = |sys: &mut sysinfo::System| { sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true); sys.processes().values().filter(|p| p.name() == "tail" && p.status() != sysinfo::ProcessStatus::Zombie).count() };
        let mut sys = sysinfo::System::new();
        assert!(left(&mut sys) >= 2);
        end_tree(id);
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert_eq!(left(&mut sys), 0);
        assert!(sys.process(sysinfo::Pid::from_u32(id)).is_none_or(|p| p.status() == sysinfo::ProcessStatus::Zombie));
    }
    #[cfg(not(windows))]
    #[test]
    fn opening_at_login_names_the_app() {
        let t = login::agent(std::path::Path::new("/Applications/A & B/Muntin.app/Contents/MacOS/mtn")).unwrap();
        assert!(t.contains("<string>/Applications/A &amp; B/Muntin.app</string>"));
        assert_eq!(login::agent(std::path::Path::new("/tmp/mtn")), None);
    }
}
