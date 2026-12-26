//! The window's side of `host.rs`: starts a host for its sessions, and takes over hosts that an earlier window left.

use crate::{is_dir, wire};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Write;
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{sync_channel, SyncSender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

struct Link { out: Mutex<TcpStream>, replies: Mutex<HashMap<u64, SyncSender<Value>>>, next: AtomicU64, exe: PathBuf, port: u16, open: Mutex<bool> }
enum Sink { Live(Channel<InvokeResponseBody>), Held(Vec<wire::Frame>) }
struct Tab { link: Arc<Link>, pid: Option<u32>, sink: Sink }
#[derive(Default)]
pub struct Sessions { links: Mutex<Vec<Arc<Link>>>, tabs: Mutex<HashMap<String, Tab>> }
/// Where the skills are, if they could be written.
pub struct Plugin(pub Option<PathBuf>);

/// Muntin's own folder. Tests use another one, so that they can't reach the sessions of a window in use.
pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(d) = std::env::var_os("MUNTIN_DATA") { return Ok(d.into()) }
    app.path().app_local_data_dir().map_err(|e| e.to_string())
}

impl Link {
    fn send(&self, frame: &[u8]) -> Result<(), String> { wire::write(&mut *self.out.lock().unwrap(), frame).map_err(|_| "The program that runs this session has ended.".into()) }
    fn tell(&self, v: Value) -> Result<(), String> { self.send(&wire::json(&v)) }
    fn ask(&self, mut v: Value) -> Result<Value, String> {
        let (id, (put, got)) = (self.next.fetch_add(1, Ordering::Relaxed), sync_channel(1));
        v["id"] = json!(id);
        self.replies.lock().unwrap().insert(id, put);
        let answer = self.tell(v).and_then(|_| got.recv_timeout(Duration::from_secs(30)).map_err(|_| "The session didn’t start in time.".to_string()));
        self.replies.lock().unwrap().remove(&id);
        let answer = answer?;
        match answer["err"].as_str() { Some(e) => Err(e.into()), None => Ok(answer["ok"].clone()) }
    }
}

impl Sessions {
    pub fn pids(&self) -> Vec<u32> { self.tabs.lock().unwrap().values().filter_map(|t| t.pid).collect() }
    fn link(&self, tab: &str) -> Result<Arc<Link>, String> { self.tabs.lock().unwrap().get(tab).map(|t| t.link.clone()).ok_or_else(|| "This session isn’t running.".into()) }
}

/// Hosts run from a copy, which an update of Muntin leaves alone. Its folder is named after the version it came from.
fn host_exe(dir: &Path) -> Result<PathBuf, String> {
    let own = std::env::current_exe().map_err(|e| e.to_string())?;
    let m = std::fs::metadata(&own).map_err(|e| e.to_string())?;
    let time = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
    let home = dir.join("host").join(format!("{}-{}-{time}", env!("CARGO_PKG_VERSION"), m.len()));
    let exe = home.join(if cfg!(windows) { "muntin-host.exe" } else { "muntin-host" });
    if !exe.is_file() {
        let new = home.join(format!("{}.tmp", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&home).and_then(|_| copy(&own, &new)).map_err(|e| e.to_string())?;
        // Another window may have been faster.
        if std::fs::rename(&new, &exe).is_err() { let _ = std::fs::remove_file(&new); if !exe.is_file() { return Err("Muntin couldn’t prepare the program that runs sessions.".into()) } }
    }
    Ok(exe)
}

#[cfg(windows)]
fn copy(from: &Path, to: &Path) -> std::io::Result<()> { std::fs::copy(from, to).map(drop) }
/// Only the contents: the mark of a download would come along, and macOS could refuse to run the copy.
#[cfg(not(windows))]
fn copy(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::write(to, std::fs::read(from)?)?;
    std::fs::set_permissions(to, std::fs::Permissions::from_mode(0o755))
}

/// Removes copies that older versions left. One in use can't be deleted, and stays until later.
pub fn tidy(dir: &Path) {
    let Ok(mine) = host_exe(dir) else { return };
    // Only Windows refuses to delete a program that runs, and its sessions still need it for their hooks.
    let used: Vec<PathBuf> = if cfg!(windows) { vec![] } else {
        std::fs::read_dir(dir.join("run")).into_iter().flatten().flatten().filter_map(|f| serde_json::from_slice::<Value>(&std::fs::read(f.path()).ok()?).ok())
            .filter(|a| a["pid"].as_u64().is_some_and(|p| alive(p as u32, "muntin-host"))).filter_map(|a| Some(Path::new(a["exe"].as_str()?).parent()?.to_owned())).collect()
    };
    for d in std::fs::read_dir(dir.join("host")).into_iter().flatten().flatten().map(|d| d.path()).filter(|d| Some(d.as_path()) != mine.parent() && !used.contains(d)) {
        for f in std::fs::read_dir(&d).into_iter().flatten().flatten() { let _ = std::fs::remove_file(f.path()); }
        let _ = std::fs::remove_dir(&d);
    }
}

/// Why a host can't be used now. One that is only slow keeps its file, or nothing could find it again.
enum No { Busy, Slow, Gone }

fn alive(pid: u32, name: &str) -> bool {
    let (pid, mut sys) = (sysinfo::Pid::from_u32(pid), sysinfo::System::new());
    sys.refresh_processes_specifics(sysinfo::ProcessesToUpdate::Some(&[pid]), true, sysinfo::ProcessRefreshKind::nothing());
    sys.process(pid).is_some_and(|p| p.name().to_string_lossy().contains(name))
}

fn connect(app: &AppHandle, about: &Value) -> Result<(Arc<Link>, Vec<Value>), No> {
    // Version 0.1.8 didn't save the process id.
    let slow = match about["pid"].as_u64() { Some(p) if !alive(p as u32, "muntin-host") => return Err(No::Gone), Some(_) => || No::Slow, None => || No::Gone };
    let port = about["port"].as_u64().and_then(|p| u16::try_from(p).ok()).ok_or(No::Gone)?;
    let mut stream = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2)).map_err(|_| slow())?;
    let _ = stream.set_nodelay(true);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    writeln!(stream, "{}", json!({ "window": about["key"] })).map_err(|_| slow())?;
    let mut from = std::io::BufReader::new(stream.try_clone().map_err(|_| slow())?);
    let Some(wire::Frame::Json(hello)) = wire::read(&mut from) else { return Err(slow()) };
    if hello["on"] != "hello" { return Err(No::Busy) }
    let _ = from.get_ref().set_read_timeout(None);
    let link = Arc::new(Link { out: Mutex::new(stream), replies: Mutex::default(), next: AtomicU64::new(1), exe: about["exe"].as_str().unwrap_or_default().into(), port, open: Mutex::new(true) });
    let tabs = hello["tabs"].as_array().cloned().unwrap_or_default();
    let sessions = app.state::<Sessions>();
    for t in &tabs {
        let Some(id) = t["tab"].as_str() else { continue };
        sessions.tabs.lock().unwrap().insert(id.into(), Tab { link: link.clone(), pid: t["pid"].as_u64().map(|p| p as u32), sink: Sink::Held(vec![]) });
    }
    sessions.links.lock().unwrap().push(link.clone());
    let (app, l) = (app.clone(), link.clone());
    std::thread::spawn(move || {
        while let Some(f) = wire::read(&mut from) { arrived(&app, &l, f) }
        // Without the host its sessions are gone too.
        *l.open.lock().unwrap() = false;
        l.replies.lock().unwrap().clear();
        let sessions = app.state::<Sessions>();
        sessions.links.lock().unwrap().retain(|x| !Arc::ptr_eq(x, &l));
        let gone: Vec<String> = sessions.tabs.lock().unwrap().iter().filter(|(_, t)| Arc::ptr_eq(&t.link, &l)).map(|(id, _)| id.clone()).collect();
        for tab in gone { arrived(&app, &l, wire::Frame::Json(json!({ "on": "tab-exit", "tab": tab, "code": 1 }))) }
    });
    Ok((link, tabs))
}

fn arrived(app: &AppHandle, link: &Link, frame: wire::Frame) {
    if let wire::Frame::Json(v) = &frame {
        if let Some(id) = v["re"].as_u64() { 
            match (link.replies.lock().unwrap().remove(&id), v["tab"].as_str()) {
                (Some(r), _) => { let _ = r.send(v.clone()); }
                // It started after the window had given up on it, and nobody would ever see it.
                (None, Some(tab)) => { let _ = link.tell(json!({ "do": "close", "tab": tab })); }
                _ => {}
            }
            return
        }
    }
    let sessions = app.state::<Sessions>();
    let mut tabs = sessions.tabs.lock().unwrap();
    let id = match &frame { wire::Frame::Data(t, _) => t.clone(), wire::Frame::Json(v) => v["tab"].as_str().unwrap_or_default().to_owned() };
    let Some(t) = tabs.get_mut(&id) else { return };
    match &mut t.sink {
        Sink::Held(h) => h.push(frame),
        Sink::Live(c) => { let c = c.clone(); if show(app, &c, frame) { tabs.remove(&id); } }
    }
}
/// True when the session has ended.
fn show(app: &AppHandle, to: &Channel<InvokeResponseBody>, frame: wire::Frame) -> bool {
    match frame {
        wire::Frame::Data(_, bytes) => { let _ = to.send(InvokeResponseBody::Raw(bytes)); false }
        wire::Frame::Json(v) => {
            let on = v["on"].as_str().unwrap_or_default().to_owned();
            if ["hook", "hook-closed", "call", "tab-exit"].contains(&on.as_str()) { let _ = app.emit(&on, v); }
            on == "tab-exit"
        }
    }
}

fn spawn(app: &AppHandle) -> Result<Arc<Link>, String> {
    let dir = data_dir(app)?;
    let (exe, run) = (host_exe(&dir)?, dir.join("run"));
    std::fs::create_dir_all(&run).map_err(|e| e.to_string())?;
    let file = run.join(format!("{}.json", uuid::Uuid::new_v4()));
    let start = |apart: bool| {
        let mut cmd = std::process::Command::new(&exe);
        // In Muntin's own folder, so that it doesn't keep another one from being moved.
        cmd.arg("--host").arg(&file).arg(std::process::id().to_string()).current_dir(&dir).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        crate::quiet(&mut cmd);
        #[cfg(windows)]
        if apart { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000 | 0x0100_0000); }
        // A group of its own, so that Ctrl C in the terminal that opened Muntin doesn't reach the sessions.
        #[cfg(unix)]
        if apart { use std::os::unix::process::CommandExt; cmd.process_group(0); }
        cmd.spawn().map(|mut c| { if cfg!(unix) { std::thread::spawn(move || c.wait()); } })
    };
    // Some programs end everything that they started. Where leaving that group isn't allowed, sessions end with the window as before.
    start(true).or_else(|_| start(false)).map_err(|e| format!("Muntin couldn’t start the program that runs sessions. {e}"))?;
    let end = Instant::now() + Duration::from_secs(15);
    while Instant::now() < end {
        if let Some(about) = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) {
            if let Ok((link, _)) = connect(app, &about) { return Ok(link) }
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    Err("The program that runs sessions didn’t answer.".into())
}

static STARTING: Mutex<()> = Mutex::new(());
fn own(app: &AppHandle) -> Result<Arc<Link>, String> {
    let _one = STARTING.lock().unwrap();
    let exe = host_exe(&data_dir(app)?)?;
    let found = app.state::<Sessions>().links.lock().unwrap().iter().find(|l| l.exe == exe && *l.open.lock().unwrap()).cloned();
    found.map_or_else(|| spawn(app), Ok)
}

/// Sessions that went on without a window, which this one takes over.
#[tauri::command]
pub async fn adopt_tabs(app: AppHandle, first: bool) -> Vec<Value> { crate::apart(move || adopt(app, first)).await }
fn adopt(app: AppHandle, first: bool) -> Vec<Value> {
    // A host that starts now is ours already.
    let Ok(_one) = STARTING.try_lock() else { return vec![] };
    let Ok(dir) = data_dir(&app) else { return vec![] };
    let mut out = vec![];
    for file in std::fs::read_dir(dir.join("run")).into_iter().flatten().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "json")) {
        let Some(about) = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else { continue };
        if about["v"] != wire::VERSION || about["config"] != json!(crate::config_dir()) { continue }
        // Another window has just started it, and is about to connect.
        let new = std::fs::metadata(&file).and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|e| e < Duration::from_secs(20)));
        if new && about["by"].as_u64().is_some_and(|p| p as u32 != std::process::id() && alive(p as u32, "mtn")) { continue }
        if app.state::<Sessions>().links.lock().unwrap().iter().any(|l| about["port"] == l.port) { continue }
        // The window before this one may still be closing.
        for i in if first { 0..8 } else { 7..8 } {
            match connect(&app, &about) {
                Ok((_, tabs)) => { out.extend(tabs); break }
                Err(No::Gone) => { let _ = std::fs::remove_file(&file); break }
                Err(No::Busy) if i < 7 => std::thread::sleep(Duration::from_millis(150)),
                Err(_) => break,
            }
        }
    }
    if first { let _ = std::thread::Builder::new().spawn(move || tidy(&dir)); }
    out
}

/// Passes on what arrived so far, and everything from now on.
#[tauri::command(async)]
pub fn follow_tab(app: AppHandle, sessions: State<'_, Sessions>, tab: String, on_data: Channel<InvokeResponseBody>) {
    let mut tabs = sessions.tabs.lock().unwrap();
    let Some(t) = tabs.get_mut(&tab) else { return };
    let Sink::Held(held) = std::mem::replace(&mut t.sink, Sink::Live(on_data.clone())) else { return };
    let mut ended = false;
    for f in held { ended |= show(&app, &on_data, f) }
    if ended { tabs.remove(&tab); }
}

#[tauri::command]
pub async fn open_tab(app: AppHandle, tab: String, start: Value, cols: u16, rows: u16, on_data: Channel<InvokeResponseBody>) -> Result<(), String> {
    crate::apart(move || open(app, tab, start, cols, rows, on_data)).await
}
fn open(app: AppHandle, tab: String, start: Value, cols: u16, rows: u16, on_data: Channel<InvokeResponseBody>) -> Result<(), String> {
    let (sessions, plugin) = (app.state::<Sessions>(), app.state::<Plugin>());
    if !start["cwd"].as_str().is_some_and(is_dir) { return Err(format!("The folder {} no longer exists.", start["cwd"].as_str().unwrap_or_default())) }
    let link = own(&app)?;
    sessions.tabs.lock().unwrap().insert(tab.clone(), Tab { link: link.clone(), pid: None, sink: Sink::Live(on_data) });
    let pid = link.ask(json!({ "do": "open", "tab": tab, "start": start, "cols": cols, "rows": rows, "plugin": plugin.0 })).inspect_err(|_| { sessions.tabs.lock().unwrap().remove(&tab); })?;
    if let Some(t) = sessions.tabs.lock().unwrap().get_mut(&tab) { t.pid = pid.as_u64().map(|p| p as u32); }
    Ok(())
}

#[tauri::command(async)]
pub fn write_tab(sessions: State<'_, Sessions>, tab: String, data: String) -> Result<(), String> { sessions.link(&tab)?.send(&wire::data(&tab, data.as_bytes())) }
#[tauri::command(async)]
pub fn resize_tab(sessions: State<'_, Sessions>, tab: String, cols: u16, rows: u16) { if let Ok(l) = sessions.link(&tab) { let _ = l.tell(json!({ "do": "resize", "tab": tab, "cols": cols, "rows": rows })); } }
#[tauri::command(async)]
pub fn close_tab(sessions: State<'_, Sessions>, tab: String) { if let Ok(l) = sessions.link(&tab) { let _ = l.tell(json!({ "do": "close", "tab": tab })); } }
/// Ends a session that nothing runs in any more. False when something does.
#[tauri::command(async)]
pub fn rest_tab(sessions: State<'_, Sessions>, tab: String) -> bool { sessions.link(&tab).is_ok_and(|l| l.ask(json!({ "do": "rest", "tab": tab })).is_ok_and(|ok| ok == true)) }
/// Ends every session of this window.
#[tauri::command(async)]
pub fn stop_tabs(sessions: State<'_, Sessions>) { for l in sessions.links.lock().unwrap().clone() { let _ = l.ask(json!({ "do": "stop" })); } }

/// Requests have ids of their own, so every host can be asked. Only the one that holds it says yes.
fn answer(sessions: &Sessions, request: &str, answer: Value) -> bool {
    let links = sessions.links.lock().unwrap().clone();
    links.iter().any(|l| l.ask(json!({ "do": "answer", "request": request, "answer": answer })).is_ok_and(|ok| ok == true))
}
/// `rules` are the suggestions Claude Code sent with the request, returned unchanged for “Always allow”.
#[tauri::command(async)]
pub fn answer_permission(sessions: State<'_, Sessions>, request: String, allow: bool, rules: Option<Value>, input: Option<Value>, message: Option<String>) -> bool {
    let mut decision = json!({ "behavior": if allow { "allow" } else { "deny" } });
    if allow {
        if let Some(r) = rules { decision["updatedPermissions"] = r }
        // Questions and plans need their input back, with the answers in it.
        if let Some(i) = input { decision["updatedInput"] = i }
    } else { decision["message"] = json!(message.as_deref().unwrap_or("The user denied this in Muntin.")) }
    answer(&sessions, &request, json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": decision } }))
}
/// The window's answer to one of the tools in `tools.rs`.
#[tauri::command(async)]
pub fn answer_call(sessions: State<'_, Sessions>, request: String, ok: bool, text: String) { answer(&sessions, &request, json!({ "ok": ok, "text": text })); }
