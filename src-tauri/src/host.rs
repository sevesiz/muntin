//! `muntin-host --host <file>`: runs the sessions apart from the window, so they go on when it closes or updates.
//!
//! It is a copy of this program under another name, because an update replaces `mtn.exe` and closes everything called that.
//! The file tells a window where to connect. Without a window, sessions finish what they are doing and end after a rest,
//! and the host ends with the last of them.

use crate::{hook, pty, wire};
use portable_pty::{ChildKiller, MasterPty, PtySize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::Path;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

struct Tab {
    input: Sender<Vec<u8>>, resize: Sender<(u16, u16)>, killer: Box<dyn ChildKiller + Send + Sync>, pid: Option<u32>,
    cwd: String, session: String, size: (u16, u16), past: Past, events: Vec<Event>, busy: bool, last: Instant,
    /// How often its background work earned it another rest.
    more: u32,
}
/// `old`: a window has shown it already.
struct Event { body: Value, request: Option<String>, old: bool }

struct State { tabs: HashMap<String, Tab>, window: Option<(u64, Sender<Vec<u8>>)>, conn: Option<TcpStream>, windows: u64, waiting: HashMap<String, TcpStream>, left: Instant }
struct Host { state: Mutex<State>, port: u16, window: String, hooks: String }

/// What a terminal printed, so that a new window can show it. Only the end is kept.
#[derive(Default)]
struct Past { bytes: Vec<u8>, modes: BTreeMap<u32, bool> }
impl Tab {
    /// Ends Claude Code and what it runs, such as commands in the background. Takes a moment, so it goes on by itself.
    fn end(&mut self) {
        let (pid, mut killer) = (self.pid, self.killer.clone_killer());
        std::thread::spawn(move || {
            #[cfg(windows)]
            if let Some(p) = pid { let _ = crate::quiet(std::process::Command::new("taskkill").args(["/PID", &p.to_string(), "/T", "/F"])).output(); }
            let _ = pid;
            let _ = killer.kill();
        });
    }
    /// Claude Code's reply is over, but a command or an agent that it started may still run.
    fn behind(&self, rest: Duration) -> bool {
        let agents = self.events.iter().find_map(|e| e.body["transcript_path"].as_str()).map(|p| Path::new(p).with_extension("").join("subagents"));
        let fresh = |f: std::fs::DirEntry| f.metadata().ok()?.modified().ok()?.elapsed().ok().map(|t| t < rest);
        if agents.and_then(|d| std::fs::read_dir(d).ok()).is_some_and(|d| d.flatten().any(|f| fresh(f) == Some(true))) { return true }
        self.pid.is_some_and(|p| with_commands().contains(&p))
    }
}
/// The processes that run a command. Claude Code runs those in a shell, and its servers without one.
pub fn with_commands() -> Vec<u32> {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes_specifics(sysinfo::ProcessesToUpdate::All, true, sysinfo::ProcessRefreshKind::nothing());
    let shell = |p: &sysinfo::Process| ["bash", "sh", "zsh", "pwsh", "powershell"].contains(&p.name().to_string_lossy().to_lowercase().trim_end_matches(".exe"));
    sys.processes().values().filter(|p| shell(p)).filter_map(|p| Some(p.parent()?.as_u32())).collect()
}
const KEEP: usize = 1 << 20;
impl Past {
    fn add(&mut self, new: &[u8]) {
        self.bytes.extend(new);
        if self.bytes.len() <= 2 * KEEP { return }
        let from = self.bytes.len() - KEEP;
        let cut = self.bytes[from..].iter().position(|b| *b == 0x1b).map_or(from, |i| from + i);
        // Such as the second screen that full-screen programs use.
        for part in self.bytes[..cut].split(|b| *b == 0x1b) {
            let Some(rest) = part.strip_prefix(b"[?") else { continue };
            let Some(end) = rest.iter().position(|b| !(b.is_ascii_digit() || *b == b';')) else { continue };
            let on = match rest[end] { b'h' => true, b'l' => false, _ => continue };
            for n in String::from_utf8_lossy(&rest[..end]).split(';').filter_map(|n| n.parse().ok()) { self.modes.insert(n, on); }
        }
        self.bytes.drain(..cut);
    }
    fn all(&self) -> Vec<u8> {
        let mut out: Vec<u8> = self.modes.iter().filter(|(_, on)| **on).flat_map(|(n, _)| format!("\x1b[?{n}h").into_bytes()).collect();
        out.extend(&self.bytes);
        out
    }
}

impl State {
    fn tell(&self, v: Value) { if let Some((_, w)) = &self.window { let _ = w.send(wire::json(&v)); } }
    /// Keeps what a new window needs to know: the last of each kind, and requests nobody has answered.
    fn log(&mut self, tab: &str, body: &Value, request: Option<&String>) {
        let old = self.window.is_some();
        let Some(t) = self.tabs.get_mut(tab) else { return };
        if let Some(id) = body["session_id"].as_str() { t.session = id.into() }
        t.last = Instant::now();
        let name = |v: &Value| v["hook_event_name"].as_str().unwrap_or_default().to_owned();
        let turn = |n: &str| ["UserPromptSubmit", "Stop", "StopFailure", "Interrupt"].contains(&n);
        let now = name(body);
        match now.as_str() {
            "SessionStart" => t.events.retain(|e| name(&e.body).is_empty()),
            "" => t.events.retain(|e| !name(&e.body).is_empty()),
            "PermissionRequest" => {}
            n if turn(n) => { t.busy = n == "UserPromptSubmit"; t.more = 0; t.events.retain(|e| !turn(&name(&e.body))) }
            _ => return,
        }
        t.events.push(Event { body: body.clone(), request: request.cloned(), old });
    }
    fn settled(&mut self, tab: &str, request: &str) { if let Some(t) = self.tabs.get_mut(tab) { t.events.retain(|e| e.request.as_deref() != Some(request)); } }
}

pub fn run(file: &Path) {
    let Ok(listener) = TcpListener::bind(("127.0.0.1", 0)) else { return };
    let Ok(at) = listener.local_addr() else { return };
    let key = || uuid::Uuid::new_v4().to_string();
    let state = State { tabs: HashMap::new(), window: None, conn: None, windows: 0, waiting: HashMap::new(), left: Instant::now() };
    let host = Arc::new(Host { state: Mutex::new(state), port: at.port(), window: key(), hooks: key() });
    // Sessions are given only the key for hooks, which can't answer requests or type. The window's key keeps out other
    // users and mistakes, not a program of the same user that goes looking for it in this file.
    let about = json!({ "v": wire::VERSION, "pid": std::process::id(), "by": std::env::args().nth(3).and_then(|p| p.parse::<u32>().ok()), "port": host.port, "key": host.window, "exe": std::env::current_exe().unwrap_or_default(), "config": crate::config_dir() });
    let new = file.with_extension("tmp");
    let write = || std::fs::write(&new, about.to_string()).and_then(|_| std::fs::rename(&new, file));
    if write().is_err() { return }
    let accept = host.clone();
    std::thread::spawn(move || for s in listener.incoming().flatten() { let h = accept.clone(); std::thread::spawn(move || { let _ = serve(&h, s); }); });
    let rest = std::env::var("MUNTIN_REST").ok().and_then(|s| s.parse().ok()).map_or(Duration::from_secs(300), Duration::from_secs);
    let mut tick = Instant::now();
    loop {
        std::thread::sleep(Duration::from_millis(500));
        let mut s = host.state.lock().unwrap();
        // The computer slept. That time doesn't count as silence.
        if tick.elapsed() > Duration::from_secs(30) { for t in s.tabs.values_mut() { t.last = Instant::now() } }
        tick = Instant::now();
        if s.window.is_some() { continue }
        // A window that wrongly took this program for gone removed it, and no other could find the sessions.
        if !file.exists() { let _ = write(); }
        if s.tabs.is_empty() { if s.left.elapsed() > Duration::from_secs(if s.windows > 0 { 1 } else { 15 }) { break } else { continue } }
        for t in s.tabs.values_mut() {
            // Claude Code redraws its clock while it works, so a long silence means that it stopped without a word.
            let limit = if t.events.iter().any(|e| e.request.is_some()) { continue } else if t.busy { rest * 12 } else { rest };
            if t.last.elapsed() < limit { continue }
            t.last = Instant::now();
            if !t.busy && t.more < 11 && t.behind(rest) { t.more += 1 } else { t.end() }
        }
    }
    let _ = std::fs::remove_file(file);
    std::process::exit(0);
}

/// `mtn --stop <folder>`: ends every session, before Muntin is uninstalled.
pub fn stop_all(dir: &Path) {
    for file in std::fs::read_dir(dir.join("run")).into_iter().flatten().flatten().map(|f| f.path()) {
        let about: Value = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let Some(port) = about["port"].as_u64().and_then(|p| u16::try_from(p).ok()) else { continue };
        let Ok(mut s) = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2)) else { continue };
        let _ = s.set_read_timeout(Some(Duration::from_secs(3)));
        let _ = writeln!(s, "{}", json!({ "window": about["key"], "stop": true })).and_then(|_| s.read(&mut [0u8; 1]).map(|_| ()));
    }
}

fn serve(host: &Arc<Host>, stream: TcpStream) -> Option<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let _ = stream.set_nodelay(true);
    let mut reader = BufReader::new(wire::share(&stream).ok()?);
    let mut line = String::new();
    // Hook input can carry a whole file, but never without limit.
    reader.by_ref().take(64 << 20).read_line(&mut line).ok()?;
    let msg: Value = serde_json::from_str(&line).ok()?;
    if msg["window"] == host.window && msg["stop"] == true { act(host, &json!({ "do": "stop" })); let mut s = stream; let _ = writeln!(s); return Some(()) }
    if msg["window"] == host.window { return window(host, stream, reader, msg["take"] == true) }
    if msg["token"] == host.hooks { return event(host, stream, reader, msg) }
    None
}

fn event(host: &Host, stream: TcpStream, mut reader: BufReader<TcpStream>, msg: Value) -> Option<()> {
    let (tab, id) = (msg["tab"].as_str()?, uuid::Uuid::new_v4().to_string());
    if msg["call"].is_object() {
        let mut s = host.state.lock().unwrap();
        if s.window.is_none() { hook::reply(stream, &json!({ "ok": false, "text": "The Muntin window is closed." })); return Some(()) }
        s.waiting.insert(id.clone(), stream);
        s.tell(json!({ "on": "call", "tab": tab, "call": msg["call"], "request": id }));
        drop(s);
        hook::until_closed(&mut reader);
        host.state.lock().unwrap().waiting.remove(&id);
        return Some(())
    }
    let body = &msg["event"];
    let request = (body["hook_event_name"] == "PermissionRequest").then_some(&id);
    {
        let mut s = host.state.lock().unwrap();
        if request.is_some() { s.waiting.insert(id.clone(), stream); }
        s.log(tab, body, request);
        s.tell(json!({ "on": "hook", "tab": tab, "event": body, "request": request }));
    }
    if request.is_some() {
        hook::until_closed(&mut reader);
        let mut s = host.state.lock().unwrap();
        s.waiting.remove(&id);
        s.settled(tab, &id);
        s.tell(json!({ "on": "hook-closed", "tab": tab, "request": id }));
    }
    Some(())
}

/// Serves one window at a time. A second one gets sessions of its own, unless its user wants these there (`take`).
fn window(host: &Arc<Host>, mut stream: TcpStream, mut reader: BufReader<TcpStream>, take: bool) -> Option<()> {
    let (out, frames) = channel::<Vec<u8>>();
    let me = {
        let mut s = host.state.lock().unwrap();
        if take && s.window.take().is_some() { if let Some(c) = s.conn.take() { let _ = c.shutdown(Shutdown::Both); } }
        if s.window.is_some() { let _ = wire::write(&mut stream, &wire::json(&json!({ "on": "busy" }))); return None }
        let tabs: Vec<Value> = s.tabs.iter().map(|(id, t)| json!({ "tab": id, "pid": t.pid, "cwd": t.cwd, "session": t.session, "cols": t.size.0, "rows": t.size.1, "busy": t.busy })).collect();
        let _ = out.send(wire::json(&json!({ "on": "hello", "tabs": tabs })));
        for (id, t) in s.tabs.iter_mut() {
            let _ = out.send(wire::data(id, &t.past.all()));
            for e in t.events.iter_mut() { let _ = out.send(wire::json(&json!({ "on": "hook", "tab": id, "event": e.body, "request": e.request, "old": e.old }))); e.old = true; }
        }
        s.windows += 1;
        s.window = Some((s.windows, out.clone()));
        s.conn = wire::share(&stream).ok();
        s.windows
    };
    let end = wire::share(&stream).ok();
    std::thread::spawn(move || { for f in frames { if wire::write(&mut stream, &f).is_err() { break } } let _ = stream.shutdown(Shutdown::Both); });
    if reader.get_ref().set_read_timeout(None).is_ok() {
        while let Some(f) = wire::read(&mut reader) {
            match f {
                wire::Frame::Data(tab, bytes) => { if let Some(t) = host.state.lock().unwrap().tabs.get(&tab) { let _ = t.input.send(bytes); } }
                wire::Frame::Json(v) if v["do"] == "open" => {
                    let (h, out) = (host.clone(), out.clone());
                    std::thread::spawn(move || { let r = open(&h, &v); let _ = out.send(wire::json(&match r { Ok(pid) => json!({ "re": v["id"], "ok": pid, "tab": v["tab"] }), Err(e) => json!({ "re": v["id"], "err": e }) })); });
                }
                wire::Frame::Json(v) => { let r = act(host, &v); if v["id"].is_u64() { let _ = out.send(wire::json(&json!({ "re": v["id"], "ok": r }))); } }
            }
        }
    }
    if let Some(e) = end { let _ = e.shutdown(Shutdown::Both); }
    let mut s = host.state.lock().unwrap();
    if s.window.as_ref().is_some_and(|w| w.0 == me) {
        s.window = None;
        s.left = Instant::now();
        for t in s.tabs.values_mut() { t.last = Instant::now(); t.more = 0 }
    }
    Some(())
}

fn act(host: &Host, v: &Value) -> bool {
    let mut s = host.state.lock().unwrap();
    let tab = v["tab"].as_str().unwrap_or_default();
    match v["do"].as_str().unwrap_or_default() {
        "resize" => {
            let (Some(cols), Some(rows), Some(t)) = (v["cols"].as_u64(), v["rows"].as_u64(), s.tabs.get_mut(tab)) else { return false };
            t.size = (cols as u16, rows as u16);
            t.resize.send(t.size).is_ok()
        }
        "close" => s.tabs.get_mut(tab).map(Tab::end).is_some(),
        // To save memory, so never while a command or an agent goes on.
        "rest" => s.tabs.get_mut(tab).is_some_and(|t| { let ok = !t.busy && !t.events.iter().any(|e| e.request.is_some()) && !t.behind(Duration::from_secs(300)); if ok { t.end() } ok }),
        "stop" => { for t in s.tabs.values_mut() { t.end() } true }
        "answer" => {
            let request = v["request"].as_str().unwrap_or_default();
            let Some(stream) = s.waiting.remove(request) else { return false };
            for t in s.tabs.values_mut() { t.events.retain(|e| e.request.as_deref() != Some(request)) }
            drop(s);
            hook::reply(stream, &v["answer"])
        }
        _ => false,
    }
}

/// Owns the terminal until nothing can resize it any more. Of several sizes that wait, only the last counts.
fn resizer(master: Box<dyn MasterPty + Send>) -> Sender<(u16, u16)> {
    let (to, sizes) = channel::<(u16, u16)>();
    std::thread::spawn(move || while let Ok(mut size) = sizes.recv() {
        while let Ok(next) = sizes.try_recv() { size = next }
        let _ = master.resize(PtySize { rows: size.1, cols: size.0, pixel_width: 0, pixel_height: 0 });
    });
    to
}

fn open(host: &Arc<Host>, v: &Value) -> Result<Option<u32>, String> {
    let tab = v["tab"].as_str().and_then(|t| uuid::Uuid::parse_str(t).ok()).ok_or("That tab isn’t valid.")?.to_string();
    let start: pty::Start = serde_json::from_value(v["start"].clone()).map_err(|e| e.to_string())?;
    let size = (v["cols"].as_u64().unwrap_or(120) as u16, v["rows"].as_u64().unwrap_or(36) as u16);
    let plugin = v["plugin"].as_str().map(Path::new);
    let pty::Running { master, mut writer, mut reader, mut child } = pty::run(&start, plugin, &format!("{}:{}:{tab}", host.port, host.hooks), size)?;
    let (input, typed) = channel::<Vec<u8>>();
    let pid = child.process_id();
    // Windows can hold up a resize until someone reads the terminal's output, and reading needs the lock. So it must never happen under it.
    let resize = resizer(master);
    let entry = Tab { input, resize, killer: child.clone_killer(), pid, cwd: start.cwd.clone(), session: start.id(), size, past: Past::default(), events: vec![], busy: start.prompt.is_some(), last: Instant::now(), more: 0 };
    host.state.lock().unwrap().tabs.insert(tab.clone(), entry);
    // Typing can wait until Claude Code reads it, so it must not hold up anything else.
    std::thread::spawn(move || for b in typed { if writer.write_all(&b).and_then(|_| writer.flush()).is_err() { break } });
    let (h, id) = (host.clone(), tab.clone());
    let (read_all, drained) = channel::<()>();
    std::thread::spawn(move || {
        let _end = read_all;
        let mut buf = [0u8; 16 * 1024];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 { break }
            let mut s = h.state.lock().unwrap();
            if let Some(t) = s.tabs.get_mut(&id) { t.past.add(&buf[..n]); t.last = Instant::now(); }
            if let Some((_, w)) = &s.window { let _ = w.send(wire::data(&id, &buf[..n])); }
        }
    });
    let h = host.clone();
    std::thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
        // This also closes the terminal, which lets out its last output, such as why Claude Code ended.
        let gone = h.state.lock().unwrap().tabs.remove(&tab);
        drop(gone);
        let _ = drained.recv_timeout(Duration::from_secs(2));
        let mut s = h.state.lock().unwrap();
        s.left = Instant::now();
        s.tell(json!({ "on": "tab-exit", "tab": tab, "code": code }));
    });
    Ok(pid)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_long_past_keeps_its_end_and_its_modes() {
        let mut p = Past::default();
        p.add(b"\x1b[?1049h\x1b[?25l\x1b[?25h\x1b[?2004;1004h");
        p.add(b"\x1b[?2004l");
        for i in 0..40 { p.add(format!("\x1b[1mline {i}{}", " ".repeat(80_000)).as_bytes()) }
        let all = p.all();
        assert!(all.len() < 3 * KEEP && all.starts_with(b"\x1b[?25h\x1b[?1004h\x1b[?1049h\x1b[1mline "));
        assert!(String::from_utf8(all).unwrap().trim_end().ends_with("line 39"));
    }
    #[test]
    fn a_new_window_learns_only_what_still_matters() {
        let mut s = State { tabs: HashMap::new(), window: None, conn: None, windows: 0, waiting: HashMap::new(), left: Instant::now() };
        #[derive(Debug)] struct Not;
        impl ChildKiller for Not { fn kill(&mut self) -> std::io::Result<()> { Ok(()) } fn clone_killer(&self) -> Box<dyn ChildKiller + Send + Sync> { Box::new(Not) } }
        s.tabs.insert("t".into(), Tab { input: channel().0, resize: channel().0, killer: Box::new(Not), pid: None, cwd: String::new(), session: "a".into(), size: (1, 1), past: Past::default(), events: vec![], busy: false, last: Instant::now(), more: 0 });
        let ev = |n: &str| json!({ "hook_event_name": n, "session_id": "b" });
        s.log("t", &json!({ "version": 1 }), None);
        for n in ["SessionStart", "UserPromptSubmit", "Notification"] { s.log("t", &ev(n), None) }
        assert!(s.tabs["t"].busy && s.tabs["t"].session == "b");
        s.log("t", &ev("PermissionRequest"), Some(&"r".into()));
        s.log("t", &ev("Stop"), None);
        s.log("t", &json!({ "version": 2 }), None);
        let left = |s: &State| s.tabs["t"].events.iter().map(|e| e.body["hook_event_name"].as_str().unwrap_or("status").to_owned()).collect::<Vec<_>>();
        assert_eq!(left(&s), ["SessionStart", "PermissionRequest", "Stop", "status"]);
        s.settled("t", "r");
        assert_eq!(left(&s), ["SessionStart", "Stop", "status"]);
        assert!(!s.tabs["t"].busy);
    }
}
