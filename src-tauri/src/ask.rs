//! Asks Claude Code what its own screens show, as data. A process of its own answers and ends again. It never gets a message, so no model is called.

use crate::config::{file, load, ONE};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

/// The only questions that pass. None of them runs a tool or talks to a model.
const ASKS: [&str; 6] = ["initialize", "get_context_usage", "get_hooks_listing", "get_status", "list_permission_rules", "mcp_status"];

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Answers {
    /// One for each question: `{ "ok": … }` or `{ "error": … }`.
    answers: Vec<Value>,
    /// The folder isn't trusted yet, so nothing of its own was read.
    untrusted: bool,
    /// Servers in the folder's `.mcp.json` that you haven't approved. They weren't started.
    unapproved: Vec<String>,
}

fn json_file(p: &Path) -> Value { std::fs::read(p).ok().and_then(|b| serde_json::from_slice(b.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&b)).ok()).unwrap_or_default() }
fn state_file() -> std::path::PathBuf {
    match std::env::var_os("CLAUDE_CONFIG_DIR") { Some(d) => Path::new(&d).join(".claude.json"), None => std::env::home_dir().unwrap_or_default().join(".claude.json") }
}
fn same(key: &str, folder: &Path) -> bool {
    let flat = |s: &str| { let s = s.replace('\\', "/"); let s = s.trim_end_matches('/').to_owned(); if cfg!(windows) { s.to_lowercase() } else { s } };
    flat(key) == flat(&folder.to_string_lossy())
}
fn names(v: &Value) -> impl Iterator<Item = &str> { v.as_array().into_iter().flatten().filter_map(Value::as_str) }

/// What Claude Code would ask about before it uses this folder: whether it is trusted, and which of its servers aren't approved.
/// Without a terminal, Claude Code skips both questions.
fn doubts(folder: &Path, state: &Value, user: &Value) -> (bool, Vec<String>) {
    let entries: Vec<&Value> = state["projects"].as_object().into_iter().flatten().filter(|(k, _)| folder.ancestors().any(|a| same(k, a))).map(|(_, v)| v).collect();
    let trusted = entries.iter().any(|e| e["hasTrustDialogAccepted"] == true);
    let own = |f: &str| json_file(&folder.join(".claude").join(f));
    let settings = [user.clone(), own("settings.json"), own("settings.local.json")];
    if settings.iter().any(|s| s["enableAllProjectMcpServers"] == true) { return (trusted, vec![]) }
    let approved: Vec<&str> = entries.iter().copied().chain(&settings).flat_map(|v| names(&v["enabledMcpjsonServers"])).collect();
    let mut waiting: Vec<String> = folder.ancestors().flat_map(|a| json_file(&a.join(".mcp.json"))["mcpServers"].as_object().into_iter().flat_map(|m| m.keys().cloned()).collect::<Vec<_>>())
        .filter(|n| !approved.contains(&n.as_str())).collect();
    waiting.sort();
    waiting.dedup();
    (trusted, waiting)
}

fn claude(folder: &str) -> Result<Command, String> {
    let exe = crate::claude_exe().ok_or("Claude Code isn’t installed, or isn’t on PATH.")?;
    if !crate::is_dir(folder) { return Err(format!("The folder {folder} no longer exists.")) }
    let mut c = Command::new(exe);
    crate::quiet(&mut c).current_dir(folder).stdout(Stdio::piped()).stderr(Stdio::piped());
    // If Muntin itself was started from inside Claude Code, don't pass that session's identity on.
    if std::env::var_os("CLAUDECODE").is_some() {
        for (k, _) in std::env::vars_os() {
            let name = k.to_string_lossy();
            if name.starts_with("CLAUDE") && name != "CLAUDE_CONFIG_DIR" { c.env_remove(&k); }
        }
    }
    Ok(c)
}

/// Lets it end by itself, so that it can end the servers it started.
fn finish(mut child: Child) {
    drop(child.stdin.take());
    let end = Instant::now() + Duration::from_secs(4);
    while Instant::now() < end { if let Ok(Some(_)) = child.try_wait() { return } std::thread::sleep(Duration::from_millis(40)) }
    let _ = child.kill();
    let _ = child.wait();
}
/// Reads to the end on a thread, so that a full pipe can't hold the program up.
fn drain(r: impl Read + Send + 'static) -> std::thread::JoinHandle<String> {
    std::thread::spawn(move || { let mut b = vec![]; let _ = BufReader::new(r).read_to_end(&mut b); String::from_utf8_lossy(&b).into_owned() })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ask {
    folder: String,
    asks: Vec<String>,
    model: Option<String>,
    /// Connect the MCP servers.
    #[serde(default)] servers: bool,
    /// Turn a server on or off first.
    turn: Option<(String, bool)>,
}

#[tauri::command]
pub async fn ask_claude(ask: Ask, plugin: tauri::State<'_, crate::link::Plugin>) -> Result<Answers, String> {
    let plugin = plugin.0.clone();
    crate::apart(move || ask_now(&ask, plugin.as_deref())).await
}

fn ask_now(ask: &Ask, plugin: Option<&Path>) -> Result<Answers, String> {
    if let Some(a) = ask.asks.iter().find(|a| !ASKS.contains(&a.as_str())) { return Err(format!("Muntin doesn’t ask for “{a}”.")) }
    let (trusted, unapproved) = doubts(Path::new(&ask.folder), &json_file(&state_file()), &json_file(&crate::config_dir().join("settings.json")));
    let mut c = claude(&ask.folder)?;
    c.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence"]);
    c.args(["--settings", &json!({ "disableAllHooks": true, "disabledMcpjsonServers": unapproved }).to_string()]);
    if !trusted { c.args(["--setting-sources", "user"]); }
    if !ask.servers || !trusted { c.arg("--strict-mcp-config"); }
    if let Some(p) = plugin { c.arg("--plugin-dir").arg(p); }
    if let Some(m) = &ask.model {
        if m.starts_with('-') || !m.chars().all(|c| c.is_ascii_alphanumeric() || "-.[]".contains(c)) { return Err("That model name isn’t valid.".into()) }
        c.args(["--model", m]);
    }
    let mut child = c.stdin(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let errors = drain(child.stderr.take().unwrap());
    let (say, heard) = std::sync::mpsc::channel();
    let out = BufReader::new(child.stdout.take().unwrap());
    std::thread::spawn(move || for l in out.lines().map_while(Result::ok) { if say.send(l).is_err() { break } });
    let answers = talk(child.stdin.as_mut().unwrap(), &heard, ask, Duration::from_secs(if ask.servers { 45 } else { 25 }));
    finish(child);
    match answers {
        Ok(answers) => Ok(Answers { answers, untrusted: !trusted, unapproved: if trusted { unapproved } else { vec![] } }),
        Err(e) => { let said = errors.join().unwrap_or_default(); Err(said.lines().rfind(|l| !l.trim().is_empty()).map_or(e, |l| l.trim().chars().take(300).collect())) }
    }
}

fn talk(to: &mut impl Write, heard: &std::sync::mpsc::Receiver<String>, ask: &Ask, most: Duration) -> Result<Vec<Value>, String> {
    let gone = |e: std::io::Error| format!("Claude Code didn’t answer: {e}");
    let mut send = |id: String, request: Value| writeln!(to, "{}", json!({ "type": "control_request", "request_id": id, "request": request })).and_then(|_| to.flush()).map_err(gone);
    let body = |a: &str| if a == "get_context_usage" { json!({ "subtype": a, "detail": "summary" }) } else { json!({ "subtype": a }) };
    let (start, mut out) = (Instant::now(), vec![Value::Null; ask.asks.len()]);
    if let Some((name, on)) = &ask.turn { send("turn".into(), json!({ "subtype": "mcp_toggle", "serverName": name, "enabled": on }))?; }
    for (i, a) in ask.asks.iter().enumerate() { send(i.to_string(), body(a))?; }
    let mut turned = ask.turn.is_none();
    while !turned || out.iter().any(Value::is_null) {
        let left = most.checked_sub(start.elapsed()).ok_or("Claude Code didn’t answer in time.")?;
        let line = heard.recv_timeout(left).map_err(|e| if e == std::sync::mpsc::RecvTimeoutError::Timeout { "Claude Code didn’t answer in time." } else { "Claude Code ended without an answer." })?;
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        if v["type"] != "control_response" { continue }
        let r = &v["response"];
        let (id, failed) = (r["request_id"].as_str().unwrap_or_default(), r["subtype"] == "error");
        if id == "turn" { if failed { return Err(r["error"].as_str().unwrap_or("That didn’t work.").into()) } turned = true; continue }
        let Some(i) = id.parse::<usize>().ok().filter(|i| *i < out.len()) else { continue };
        // Servers connect one after another. One that takes long is shown as it is.
        let busy = ask.servers && ask.asks[i] == "mcp_status" && r["response"]["mcpServers"].as_array().is_some_and(|l| l.iter().any(|s| s["status"] == "pending"));
        if busy && start.elapsed() < Duration::from_secs(15) { std::thread::sleep(Duration::from_millis(300)); send(i.to_string(), body(&ask.asks[i]))?; continue }
        out[i] = if failed { json!({ "error": r["error"] }) } else { json!({ "ok": r["response"] }) };
    }
    Ok(out)
}

/// Runs one of Claude Code's own subcommands and gives what it printed.
fn run(folder: &str, args: &[&str], most: Duration) -> Result<String, String> {
    let mut child = claude(folder)?.args(args).stdin(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    let (out, err, end) = (drain(child.stdout.take().unwrap()), drain(child.stderr.take().unwrap()), Instant::now() + most);
    let status = loop {
        if let Some(s) = child.try_wait().map_err(|e| e.to_string())? { break s }
        if Instant::now() > end { let _ = child.kill(); let _ = child.wait(); return Err("This took too long, so it was stopped.".into()) }
        std::thread::sleep(Duration::from_millis(40));
    };
    let (out, err) = (out.join().unwrap_or_default(), err.join().unwrap_or_default());
    if status.success() { return Ok(out) }
    let all = if err.trim().is_empty() { out } else { err };
    Err(all.trim().trim_start_matches(['✘', '✗', ' ']).chars().take(600).collect())
}
/// A name goes to a command line, where one that starts with a dash would be read as an option.
fn plain(name: &str) -> Result<&str, String> { if name.is_empty() || name.starts_with('-') || name.contains(char::is_control) { Err("That name isn’t valid.".into()) } else { Ok(name) } }

/// The plugins that count in this folder, and with `more` what the marketplaces offer.
#[tauri::command]
pub async fn claude_plugins(folder: String, more: bool) -> Result<Value, String> {
    crate::apart(move || {
        let read = |args: &[&str]| run(&folder, args, Duration::from_secs(60)).and_then(|t| serde_json::from_str::<Value>(&t).map_err(|_| "Claude Code answered in a way that Muntin doesn’t know.".to_owned()));
        if !more { return read(&["plugin", "list", "--json"]).map(|v| installed(v, &folder)) }
        let (all, places) = std::thread::scope(|s| { let a = s.spawn(|| read(&["plugin", "list", "--json", "--available"])); (a.join().unwrap(), read(&["plugin", "marketplace", "list", "--json"])) });
        // Thousands of them, so only what is shown goes on.
        let offers: Vec<Value> = all?["available"].as_array().into_iter().flatten().map(|p| json!({ "id": p["pluginId"], "name": p["name"], "does": p["description"], "from": p["marketplaceName"] })).collect();
        Ok(json!({ "offers": offers, "places": places.unwrap_or(json!([])) }))
    }).await
}
fn installed(all: Value, folder: &str) -> Value {
    all.as_array().into_iter().flatten().filter(|p| p["projectPath"].as_str().is_none_or(|at| same(at, Path::new(folder)))).cloned().collect()
}

#[tauri::command]
pub async fn change_plugin(folder: String, act: String, id: String, scope: Option<String>) -> Result<(), String> {
    crate::apart(move || {
        let id = plain(&id)?;
        let mut args = match act.as_str() {
            "install" | "uninstall" | "enable" | "disable" | "update" => vec!["plugin", &act, id],
            "add-place" => vec!["plugin", "marketplace", "add", id],
            "remove-place" => vec!["plugin", "marketplace", "remove", id],
            "update-place" => vec!["plugin", "marketplace", "update", id],
            _ => return Err(format!("Muntin doesn’t know “{act}”.")),
        };
        if let Some(s) = &scope {
            if !["user", "project", "local"].contains(&s.as_str()) { return Err("That scope isn’t valid.".into()) }
            args.extend(["--scope", s]);
        }
        run(&folder, &args, Duration::from_secs(180)).map(drop)
    }).await
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Memory { path: String, kind: &'static str, size: u64 }

/// The files that Claude Code reads at the start of a session in this folder. Without a message it doesn't say which.
#[tauri::command(async)]
pub fn memory_files(folder: String) -> Vec<Memory> { memory(Path::new(&folder), &crate::config_dir(), crate::files::memory_dir(&folder).as_deref()) }
fn memory(folder: &Path, config: &Path, notes: Option<&Path>) -> Vec<Memory> {
    fn rules(dir: &Path, deep: u8, out: &mut Vec<std::path::PathBuf>) {
        let mut all: Vec<_> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
        all.sort();
        for p in all { if p.is_dir() { if deep > 0 { rules(&p, deep - 1, out) } } else if p.extension().is_some_and(|e| e == "md") { out.push(p) } }
    }
    let mut found: Vec<(std::path::PathBuf, &'static str)> = vec![(config.join("CLAUDE.md"), "All your folders")];
    let mut more = vec![];
    rules(&config.join("rules"), 3, &mut more);
    found.extend(more.drain(..).map(|p| (p, "All your folders")));
    for at in folder.ancestors() {
        let whose = if at == folder { "This folder" } else { "A folder above" };
        // Your own settings folder can stand above this one, and is listed already.
        if at.join(".claude") != config { found.push((at.join(".claude").join("CLAUDE.md"), whose)); rules(&at.join(".claude").join("rules"), 3, &mut more) }
        found.extend([(at.join("CLAUDE.md"), whose), (at.join("CLAUDE.local.md"), "Only you")]);
        found.extend(more.drain(..).map(|p| (p, whose)));
    }
    if let Some(d) = notes { found.push((d.join("MEMORY.md"), "Claude’s own notes")) }
    found.into_iter().filter_map(|(p, kind)| { let m = std::fs::metadata(&p).ok().filter(|m| m.is_file())?; Some(Memory { path: p.to_string_lossy().into_owned(), kind, size: m.len() }) }).collect()
}

/// Opens the browser, and ends when the sign-in is done.
#[tauri::command]
pub async fn mcp_sign_in(folder: String, name: String) -> Result<(), String> {
    crate::apart(move || run(&folder, &["mcp", "login", plain(&name)?], Duration::from_secs(300)).map(drop)).await
}

/// Adds or removes one permission rule in a settings file: `user`, `shared` or `folder`.
#[tauri::command(async)]
pub fn change_rule(folder: String, place: String, list: String, rule: String, add: bool) -> Result<(), String> {
    let path = match place.as_str() {
        "user" => file(None)?,
        "folder" => file(Some(&folder))?,
        "shared" if crate::is_dir(&folder) => Path::new(&folder).join(".claude").join("settings.json"),
        _ => return Err("Muntin can’t change rules there.".into()),
    };
    let rule = rule.trim();
    if !["allow", "ask", "deny"].contains(&list.as_str()) || rule.is_empty() || rule.contains(char::is_control) { return Err("That rule isn’t valid.".into()) }
    let _one = ONE.lock().unwrap();
    let mut all = load(&path)?;
    put_rule(&mut all, &list, rule, add)?;
    crate::config::save(&path, &all)
}
fn put_rule(all: &mut Map<String, Value>, list: &str, rule: &str, add: bool) -> Result<(), String> {
    let odd = "“permissions” in the settings file isn’t what Muntin expected.";
    let rules = all.entry("permissions").or_insert_with(|| json!({})).as_object_mut().ok_or(odd)?.entry(list).or_insert_with(|| json!([])).as_array_mut().ok_or(odd)?;
    let has = rules.iter().any(|r| r == rule);
    if add && !has { rules.push(rule.into()) }
    if !add {
        if !has { return Err("This rule isn’t in the file any more.".into()) }
        rules.retain(|r| r != rule);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_folder_is_trusted_with_the_ones_above_it_and_its_servers_need_a_yes() {
        let root = std::env::temp_dir().join(format!("muntin-ask-{}", uuid::Uuid::new_v4()));
        let folder = root.join("app");
        std::fs::create_dir_all(folder.join(".claude")).unwrap();
        std::fs::write(root.join(".mcp.json"), r#"{"mcpServers":{"above":{}}}"#).unwrap();
        std::fs::write(folder.join(".mcp.json"), r#"{"mcpServers":{"yes":{},"no":{}}}"#).unwrap();
        let key = root.to_string_lossy().replace('\\', "/");
        let state = |trust: bool| json!({ "projects": { key.clone(): { "hasTrustDialogAccepted": trust, "enabledMcpjsonServers": ["yes"] }, "/elsewhere": { "hasTrustDialogAccepted": true, "enabledMcpjsonServers": ["no"] } } });
        assert_eq!(doubts(&folder, &state(true), &Value::Null), (true, vec!["above".into(), "no".into()]));
        assert_eq!(doubts(&folder, &state(false), &Value::Null).0, false);
        assert_eq!(doubts(&folder, &Value::Null, &Value::Null), (false, vec!["above".into(), "no".into(), "yes".into()]));
        assert_eq!(doubts(&folder, &state(true), &json!({ "enableAllProjectMcpServers": true })), (true, vec![]));
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn answers_are_matched_and_servers_get_time() {
        let ask = |asks: &[&str], servers, turn| Ask { folder: String::new(), asks: asks.iter().map(|a| a.to_string()).collect(), model: None, servers, turn };
        let go = |a: &Ask, lines: &[Value]| {
            let (tx, rx) = std::sync::mpsc::channel();
            for l in lines { tx.send(l.to_string()).unwrap() }
            drop(tx);
            let mut sent = vec![];
            let r = talk(&mut sent, &rx, a, Duration::from_secs(5));
            (r, String::from_utf8(sent).unwrap().lines().count())
        };
        let ok = |id: &str, r: Value| json!({ "type": "control_response", "response": { "subtype": "success", "request_id": id, "response": r } });
        let no = |id: &str| json!({ "type": "control_response", "response": { "subtype": "error", "request_id": id, "error": "Unsupported" } });
        assert_eq!(go(&ask(&["initialize", "get_status"], false, None), &[json!({ "type": "system" }), no("1"), ok("0", json!(7))]), (Ok(vec![json!({ "ok": 7 }), json!({ "error": "Unsupported" })]), 2));
        let servers = |s: &str| ok("0", json!({ "mcpServers": [{ "name": "a", "status": s }] }));
        let (r, sent) = go(&ask(&["mcp_status"], true, Some(("a".into(), true))), &[ok("turn", Value::Null), servers("pending"), servers("connected")]);
        assert_eq!((r.unwrap()[0]["ok"]["mcpServers"][0]["status"].as_str(), sent), (Some("connected"), 3));
        assert_eq!(go(&ask(&["mcp_status"], true, Some(("a".into(), true))), &[no("turn")]).0, Err("Unsupported".into()));
        assert!(go(&ask(&["get_status"], false, None), &[]).0.unwrap_err().contains("ended"));
    }
    #[test]
    fn a_rule_goes_in_once_and_out_again() {
        let Value::Object(mut all) = json!({ "model": "opus", "permissions": { "allow": ["Bash(ls)"], "defaultMode": "plan" } }) else { unreachable!() };
        for _ in 0..2 { put_rule(&mut all, "deny", "Read(.env)", true).unwrap() }
        put_rule(&mut all, "allow", "Bash(ls)", false).unwrap();
        assert_eq!(Value::Object(all.clone()), json!({ "model": "opus", "permissions": { "allow": [], "defaultMode": "plan", "deny": ["Read(.env)"] } }));
        assert!(put_rule(&mut all, "allow", "Bash(ls)", false).is_err());
        assert!(plain("--yes").is_err() && plain("a@b").is_ok());
    }
    #[test]
    fn memory_files_are_found_where_claude_code_looks() {
        let root = std::env::temp_dir().join(format!("muntin-ask-{}", uuid::Uuid::new_v4()));
        let (config, folder) = (root.join(".claude"), root.join("app"));
        for p in [".claude/CLAUDE.md", ".claude/rules/a.md", "CLAUDE.md", "app/CLAUDE.md", "app/.claude/rules/ui/b.md", "app/.claude/rules/no.txt", "notes/MEMORY.md"] {
            std::fs::create_dir_all(root.join(p).parent().unwrap()).unwrap();
            std::fs::write(root.join(p), "hi").unwrap();
        }
        let got: Vec<_> = memory(&folder, &config, Some(&root.join("notes"))).into_iter().filter(|m| m.path.starts_with(&*root.to_string_lossy())).map(|m| (m.path[root.to_string_lossy().len() + 1..].replace('\\', "/"), m.kind)).collect();
        assert_eq!(got.iter().map(|(p, k)| (p.as_str(), *k)).collect::<Vec<_>>(), [(".claude/CLAUDE.md", "All your folders"), (".claude/rules/a.md", "All your folders"), ("app/CLAUDE.md", "This folder"), ("app/.claude/rules/ui/b.md", "This folder"), ("CLAUDE.md", "A folder above"), ("notes/MEMORY.md", "Claude’s own notes")]);
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn plugins_of_other_folders_stay_out() {
        let all = json!([{ "id": "a" }, { "id": "b", "projectPath": "/x/app/" }, { "id": "c", "projectPath": "/y" }]);
        assert_eq!(installed(all, "/x/app").as_array().unwrap().iter().map(|p| p["id"].as_str().unwrap()).collect::<Vec<_>>(), ["a", "b"]);
    }
}
