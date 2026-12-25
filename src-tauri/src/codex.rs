//! Runs Codex's app-server, the interface OpenAI made for other windows. What the lines mean is up to src/lib/codex.svelte.ts.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{ipc::Channel, AppHandle, Emitter, Manager, State};

struct Server { child: Child, stdin: Option<Sender<String>>, n: u32 }
#[derive(Default)]
pub struct Codex(Mutex<(Option<Server>, u32)>);

impl Codex {
    /// Without input the server ends by itself, and ends the commands that it runs.
    pub fn close(&self) {
        let Some(mut s) = self.0.lock().unwrap().0.take() else { return };
        drop(s.stdin.take());
        let end = Instant::now() + Duration::from_millis(1500);
        while Instant::now() < end {
            if !matches!(s.child.try_wait(), Ok(None)) { return }
            std::thread::sleep(Duration::from_millis(30));
        }
        let _ = s.child.kill();
    }
}

fn codex_exe() -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    dirs.extend(std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("npm")));
    dirs.iter().filter(|d| d.is_absolute()).find_map(|d| find_in(d))
}

/// npm puts only a script on PATH. The program itself is in a package for this kind of computer, a few folders down.
fn find_in(dir: &Path) -> Option<PathBuf> {
    let name = if cfg!(windows) { "codex.exe" } else { "codex" };
    if cfg!(windows) && dir.join(name).is_file() { return Some(dir.join(name)) }
    let package = dir.join("node_modules/@openai/codex");
    let inside = |p: &Path| -> Vec<PathBuf> { std::fs::read_dir(p).map(|d| d.flatten().map(|e| e.path()).collect()).unwrap_or_default() };
    let mut builds = vec![package.clone()];
    builds.extend(inside(&package.join("node_modules/@openai")));
    builds.extend(inside(&dir.join("node_modules/@openai")).into_iter().filter(|p| *p != package));
    let found = builds.iter().flat_map(|b| inside(&b.join("vendor"))).flat_map(|v| [v.join("bin").join(name), v.join("codex").join(name)]).find(|f| f.is_file());
    found.or_else(|| (!cfg!(windows)).then(|| dir.join(name)).filter(|f| f.is_file()))
}

/// Where Codex keeps its sessions.
pub fn home() -> Option<PathBuf> { std::env::var_os("CODEX_HOME").filter(|d| !d.is_empty()).map(PathBuf::from).or_else(|| Some(std::env::home_dir()?.join(".codex"))) }

#[tauri::command(async)]
pub fn codex_found() -> bool { codex_exe().is_some() }

/// Starts the server. Each line it writes goes to `on_line`, and `codex-exit` says that it ended.
#[tauri::command(async)]
pub fn codex_start(app: AppHandle, codex: State<'_, Codex>, on_line: Channel<String>) -> Result<(), String> {
    codex.close();
    let exe = codex_exe().ok_or("Codex isn’t installed.")?;
    let mut cmd = Command::new(exe);
    cmd.arg("app-server").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(home) = std::env::home_dir() { cmd.current_dir(home); }
    let mut child = crate::quiet(&mut cmd).spawn().map_err(|e| format!("Codex didn’t start. {e}"))?;
    let (stdin, out, err) = (child.stdin.take(), child.stdout.take().ok_or("no output")?, child.stderr.take().ok_or("no output")?);
    // Codex may take its time to read, which must not hold up anything else.
    let (put, lines_in) = channel::<String>();
    if let Some(mut pipe) = stdin { std::thread::spawn(move || for l in lines_in { if pipe.write_all(l.as_bytes()).and_then(|_| pipe.flush()).is_err() { break } }); }
    let n = {
        let mut held = codex.0.lock().unwrap();
        held.1 += 1;
        let n = held.1;
        held.0 = Some(Server { child, stdin: Some(put), n });
        n
    };
    // Read all the time, or a full pipe would stop the server. Only a line that names a problem can explain its end.
    let why = std::sync::Arc::new(Mutex::new(String::new()));
    let heard = why.clone();
    std::thread::spawn(move || {
        for l in lines(err) { let low = l.to_lowercase(); if ["error", "panic", "failed"].iter().any(|w| low.contains(w)) { *heard.lock().unwrap() = l } }
    });
    std::thread::spawn(move || for line in lines(out) { if on_line.send(line).is_err() { break } });
    // A command that it started can keep its output open, so the process itself is watched.
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(300));
        let codex = app.state::<Codex>();
        let mut held = codex.0.lock().unwrap();
        // One that was replaced ends without a word.
        let Some(s) = held.0.as_mut().filter(|s| s.n == n) else { return };
        if matches!(s.child.try_wait(), Ok(None)) { continue }
        held.0 = None;
        drop(held);
        let _ = app.emit("codex-exit", why.lock().unwrap().clone());
        return;
    });
    Ok(())
}

fn lines(from: impl std::io::Read) -> impl Iterator<Item = String> {
    BufReader::new(from).split(b'\n').map_while(Result::ok).map(|l| String::from_utf8_lossy(&l).trim_end().to_owned())
}

#[tauri::command(async)]
pub fn codex_send(codex: State<'_, Codex>, line: String) -> Result<(), String> {
    let held = codex.0.lock().unwrap();
    let stdin = held.0.as_ref().and_then(|s| s.stdin.as_ref()).ok_or("Codex isn’t running.")?;
    stdin.send(format!("{line}\n")).map_err(|_| "Codex isn’t running.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_program_is_found_inside_the_npm_package() {
        let d = std::env::temp_dir().join(format!("muntin-{}", uuid::Uuid::new_v4()));
        let name = if cfg!(windows) { "codex.exe" } else { "codex" };
        let bin = d.join("node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin");
        std::fs::create_dir_all(&bin).unwrap();
        assert_eq!(find_in(&d), None);
        std::fs::write(bin.join(name), "").unwrap();
        assert_eq!(find_in(&d), Some(bin.join(name)));
        std::fs::remove_dir_all(d).unwrap();
    }
}
