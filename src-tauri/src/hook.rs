//! Claude Code reports events by running `muntin --hook`, which passes them to the app over loopback.
//! For a permission request the connection stays open until the app answers. If the user answers in
//! the terminal instead, Claude Code stops the hook, the connection drops, and the app is told.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

pub const ENV: &str = "MUNTIN_HOOK"; // port:token:tab
/// These need a choice that only the terminal can show.
const TERMINAL_ONLY: [&str; 2] = ["AskUserQuestion", "ExitPlanMode"];

/// Sends a message to the window that started this session.
fn send(mut msg: Value) -> Option<TcpStream> {
    let env = std::env::var(ENV).ok()?;
    let mut parts = env.splitn(3, ':');
    let (port, token, tab) = (parts.next()?.parse::<u16>().ok()?, parts.next()?, parts.next()?);
    let mut stream = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2)).ok()?;
    msg["token"] = json!(token);
    msg["tab"] = json!(tab);
    writeln!(stream, "{msg}").ok()?;
    Some(stream)
}

/// Sends a message and waits a few seconds for the window's answer.
pub fn ask(msg: Value) -> Option<String> {
    let stream = send(msg)?;
    stream.set_read_timeout(Some(Duration::from_secs(10))).ok()?;
    let mut answer = String::new();
    BufReader::new(stream).read_line(&mut answer).ok()?;
    (!answer.is_empty()).then_some(answer)
}

pub fn client() {
    // Any failure here must be silent: Claude Code then carries on as if Muntin weren't there.
    let _ = (|| -> Option<()> {
        let mut input = String::new();
        std::io::stdin().read_to_string(&mut input).ok()?;
        let event: Value = serde_json::from_str(&input).ok()?;
        let stream = send(json!({ "event": event }))?;
        if event["hook_event_name"] == "PermissionRequest" {
            let mut answer = String::new();
            BufReader::new(stream).read_line(&mut answer).ok()?;
            print!("{}", answer.trim());
        }
        Some(())
    })();
}

type Waiting = Arc<Mutex<HashMap<String, TcpStream>>>;
pub struct Server { port: u16, token: String, waiting: Waiting }

impl Server {
    pub fn start(app: AppHandle) -> std::io::Result<Self> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let server = Server { port: listener.local_addr()?.port(), token: uuid::Uuid::new_v4().to_string(), waiting: Waiting::default() };
        let (token, waiting) = (server.token.clone(), server.waiting.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (app, token, waiting) = (app.clone(), token.clone(), waiting.clone());
                std::thread::spawn(move || { let _ = serve(app, &token, waiting, stream); });
            }
        });
        Ok(server)
    }
    pub fn env(&self, tab: &str) -> String { format!("{}:{}:{tab}", self.port, self.token) }
}

fn serve(app: AppHandle, token: &str, waiting: Waiting, stream: TcpStream) -> Option<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    // Hook input can carry a whole file, but never without limit.
    reader.by_ref().take(64 << 20).read_line(&mut line).ok()?;
    let msg: Value = serde_json::from_str(&line).ok()?;
    if msg["token"] != token { return None }
    let id = uuid::Uuid::new_v4().to_string();
    if msg["call"].is_object() {
        waiting.lock().unwrap().insert(id.clone(), stream.try_clone().ok()?);
        app.emit("call", json!({ "tab": msg["tab"], "call": msg["call"], "request": id })).ok()?;
        until_closed(&mut reader);
        waiting.lock().unwrap().remove(&id);
        return Some(())
    }
    let event = &msg["event"];
    let tool = event["tool_name"].as_str().unwrap_or("");
    let asks = event["hook_event_name"] == "PermissionRequest";
    let answerable = asks && !TERMINAL_ONLY.contains(&tool);
    if answerable { waiting.lock().unwrap().insert(id.clone(), stream.try_clone().ok()?); }
    app.emit("hook", json!({ "tab": msg["tab"], "event": event, "request": answerable.then_some(&id) })).ok()?;
    if answerable {
        until_closed(&mut reader);
        waiting.lock().unwrap().remove(&id);
        app.emit("hook-closed", json!({ "tab": msg["tab"], "request": id })).ok()?;
    }
    Some(())
}

/// Waits, for as long as it takes, until either side closes the connection.
/// The time limit must be lifted on the reader itself: on Windows a cloned socket keeps its own.
fn until_closed(reader: &mut BufReader<TcpStream>) {
    if reader.get_ref().set_read_timeout(None).is_ok() { let _ = reader.read(&mut [0u8; 1]); }
}

/// `rules` are the suggestions Claude Code sent with the request, returned unchanged for “Always allow”.
#[tauri::command]
pub fn answer_permission(server: State<'_, Server>, request: String, allow: bool, rules: Option<Value>) -> bool {
    let Some(mut stream) = server.waiting.lock().unwrap().remove(&request) else { return false };
    let mut decision = json!({ "behavior": if allow { "allow" } else { "deny" } });
    if allow { if let Some(r) = rules { decision["updatedPermissions"] = r } } else { decision["message"] = json!("The user denied this in Muntin.") }
    let out = json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": decision } });
    let sent = writeln!(stream, "{out}").is_ok();
    let _ = stream.shutdown(Shutdown::Both);
    sent
}

/// The window's answer to one of the tools in `tools.rs`.
#[tauri::command]
pub fn answer_call(server: State<'_, Server>, request: String, ok: bool, text: String) {
    let Some(mut stream) = server.waiting.lock().unwrap().remove(&request) else { return };
    let _ = writeln!(stream, "{}", json!({ "ok": ok, "text": text }));
    let _ = stream.shutdown(Shutdown::Both);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_waits_longer_than_the_read_limit() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let hook = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (stream, _) = listener.accept().unwrap();
        stream.set_read_timeout(Some(Duration::from_millis(100))).unwrap();
        let mut reader = BufReader::new(stream.try_clone().unwrap());
        let waiting = std::thread::spawn(move || until_closed(&mut reader));
        std::thread::sleep(Duration::from_millis(500));
        assert!(!waiting.is_finished());
        drop(hook);
        waiting.join().unwrap();
    }
}
