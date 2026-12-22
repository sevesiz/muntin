//! Reads the transcripts and the list of running sessions that Claude Code keeps on disk.
//! Neither format is documented, so everything here treats a missing or odd value as “unknown”.
//! What the lines mean is decided in one place: src/lib/transcript.ts.

use crate::{config_dir, link::Sessions};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::State;

#[derive(Clone, Serialize)]
pub struct Meta { id: String, path: String, title: String, cwd: String, modified: u64, size: u64, used: Option<String> }
#[derive(Default)]
pub struct Cache(Mutex<HashMap<PathBuf, (u64, u64, Option<Meta>)>>);

fn read_range(path: &Path, from: u64, len: u64) -> std::io::Result<Vec<u8>> {
    let mut f = File::open(path)?;
    f.seek(SeekFrom::Start(from))?;
    let mut buf = Vec::new();
    f.take(len).read_to_end(&mut buf)?;
    Ok(buf)
}
fn rows(bytes: &[u8]) -> impl DoubleEndedIterator<Item = Value> + '_ {
    bytes.split(|b| *b == b'\n').filter_map(|l| serde_json::from_slice(l).ok())
}
fn plain(s: &str) -> Option<String> {
    let line = s.trim().lines().next()?.trim();
    (!line.is_empty() && !line.starts_with('<')).then(|| line.chars().take(90).collect())
}

fn meta(path: &Path, modified: u64, size: u64) -> Option<Meta> {
    const PART: u64 = 192 * 1024;
    let tail = read_range(path, size.saturating_sub(PART), PART).ok()?;
    let (mut named, mut generated, mut prompt, mut cwd) = (None, None, None, None);
    let mut scan = |v: Value| {
        let s = |k: &str| v[k].as_str().map(str::to_owned);
        named = named.take().or_else(|| s("customTitle"));
        generated = generated.take().or_else(|| s("aiTitle"));
        prompt = prompt.take().or_else(|| s("lastPrompt").as_deref().and_then(plain));
        cwd = cwd.take().or_else(|| s("cwd"));
    };
    rows(&tail).rev().for_each(&mut scan);
    // The last message. Claude Code also touches the file when a session is only opened or closed.
    let used = rows(&tail).rev().filter(|v| matches!(v["type"].as_str(), Some("user" | "assistant")) && v["isMeta"] != true)
        .find_map(|v| v["timestamp"].as_str().map(str::to_owned));
    if size > PART { rows(&read_range(path, 0, PART).ok()?).for_each(&mut scan) }
    Some(Meta {
        id: path.file_stem()?.to_string_lossy().into_owned(), path: path.to_string_lossy().into_owned(),
        title: named.or(generated).or(prompt)?, cwd: cwd?, modified, size, used,
    })
}

#[tauri::command(async)]
pub fn list_sessions(cache: State<'_, Cache>) -> Vec<Meta> {
    let mut out = Vec::new();
    let mut cache = cache.0.lock().unwrap();
    let dirs = std::fs::read_dir(config_dir().join("projects")).into_iter().flatten().flatten();
    for file in dirs.flat_map(|d| std::fs::read_dir(d.path()).into_iter().flatten().flatten()) {
        let path = file.path();
        if path.extension().is_none_or(|e| e != "jsonl") { continue }
        let Ok(m) = std::fs::metadata(&path) else { continue };
        let modified = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
        let entry = cache.entry(path.clone()).or_insert((0, 0, None));
        if (entry.0, entry.1) != (modified, m.len()) { *entry = (modified, m.len(), meta(&path, modified, m.len())) }
        out.extend(entry.2.clone());
    }
    out.sort_by_key(|m| std::cmp::Reverse(m.modified));
    // A session that moved to another folder has a transcript in both. The newest is the one in use.
    let mut seen = std::collections::HashSet::new();
    out.retain(|m| seen.insert(m.id.clone()));
    out
}

#[derive(Serialize)]
pub struct Live { id: String, mb: u64, ours: bool }

/// Sessions that have a process now, in Muntin or in any other terminal.
#[tauri::command(async)]
pub fn live_sessions(sessions: State<'_, Sessions>) -> Vec<Live> {
    let ours = sessions.pids();
    let known: Vec<(u32, String)> = std::fs::read_dir(config_dir().join("sessions")).into_iter().flatten().flatten()
        .filter(|f| f.path().extension().is_some_and(|e| e == "json"))
        .filter_map(|f| serde_json::from_slice::<Value>(&std::fs::read(f.path()).ok()?).ok())
        .filter_map(|v| Some((v["pid"].as_u64()? as u32, v["sessionId"].as_str()?.to_owned()))).collect();
    let pids: Vec<_> = known.iter().map(|k| sysinfo::Pid::from_u32(k.0)).collect();
    let mut sys = sysinfo::System::new();
    sys.refresh_processes_specifics(sysinfo::ProcessesToUpdate::Some(&pids), true, sysinfo::ProcessRefreshKind::nothing().with_memory());
    known.into_iter().filter_map(|(pid, id)| {
        // A left-over file can name a process id that something else uses now.
        let p = sys.process(sysinfo::Pid::from_u32(pid)).filter(|p| p.name().to_string_lossy().to_lowercase().contains("claude"))?;
        Some(Live { id, mb: p.memory() / 1024 / 1024, ours: ours.contains(&pid) })
    }).collect()
}

fn millis(m: &std::fs::Metadata) -> u64 { m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64) }

#[derive(Serialize)]
pub struct Agent { id: String, path: String, name: String, kind: String, model: Option<String>, finished: bool, age: u64 }

/// The agents that a session started, newest first.
#[tauri::command(async)]
pub fn list_agents(path: String) -> Vec<Agent> {
    let (Ok(root), Ok(file)) = (std::fs::canonicalize(config_dir().join("projects")), std::fs::canonicalize(&path)) else { return vec![] };
    if !file.starts_with(root) { return vec![] }
    let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    let mut files: Vec<_> = std::fs::read_dir(Path::new(&path).with_extension("").join("subagents")).into_iter().flatten().flatten()
        .filter(|f| f.path().extension().is_some_and(|e| e == "jsonl")).filter_map(|f| Some((millis(&f.metadata().ok()?), f.path()))).collect();
    files.sort_by_key(|f| std::cmp::Reverse(f.0));
    files.truncate(60);
    files.into_iter().filter_map(|(at, path)| {
        let about: Value = std::fs::read(path.with_extension("meta.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let s = |k: &str| about[k].as_str().map(str::to_owned);
        let kind = s("agentType").unwrap_or_else(|| "agent".into());
        Some(Agent {
            id: path.file_stem()?.to_string_lossy().into_owned(), path: path.to_string_lossy().into_owned(),
            name: s("description").unwrap_or_else(|| kind.clone()), kind, model: s("model"), finished: about["finished"] == true, age: now.saturating_sub(at),
        })
    }).collect()
}

#[derive(Clone, Default, Serialize)]
pub struct Used { day: String, folder: String, model: String, replies: u32, output: u64, input: u64, cached: u64 }
#[derive(Default)]
pub struct History(Mutex<HashMap<PathBuf, (u64, Vec<Used>)>>);

/// What one transcript used, per local day, folder and model.
fn used(path: &Path, shift: i64) -> Vec<Used> {
    use std::io::BufRead;
    #[derive(serde::Deserialize)]
    struct Line { timestamp: String, #[serde(default)] cwd: String, message: Message }
    #[derive(serde::Deserialize)]
    struct Message { id: String, #[serde(default)] model: String, usage: Usage }
    #[derive(serde::Deserialize)]
    struct Usage { #[serde(default)] input_tokens: u64, #[serde(default)] output_tokens: u64, #[serde(default)] cache_creation_input_tokens: u64, #[serde(default)] cache_read_input_tokens: u64 }
    let Ok(f) = File::open(path) else { return vec![] };
    let mut file = std::io::BufReader::with_capacity(1 << 20, f);
    let find = regex::bytes::Regex::new(r#""type":"assistant""#).unwrap();
    // A reply is saved in several lines that repeat its totals. The last one is complete.
    let (mut line, mut replies) = (Vec::new(), HashMap::<String, Line>::new());
    while file.read_until(b'\n', &mut line).is_ok_and(|n| n > 0) {
        if find.is_match(&line) {
            if let Some(l) = serde_json::from_slice::<Line>(&line).ok().filter(|l| !l.message.model.starts_with('<')) { replies.insert(l.message.id.clone(), l); }
        }
        line.clear();
    }
    let mut sum = HashMap::<(String, String, String), Used>::new();
    for l in replies.into_values() {
        let Some(day) = local_day(&l.timestamp, shift) else { continue };
        let u = sum.entry((day.clone(), l.cwd.clone(), l.message.model.clone())).or_insert_with(|| Used { day, folder: l.cwd, model: l.message.model, ..Default::default() });
        u.replies += 1;
        u.output += l.message.usage.output_tokens;
        u.input += l.message.usage.input_tokens + l.message.usage.cache_creation_input_tokens;
        u.cached += l.message.usage.cache_read_input_tokens;
    }
    sum.into_values().collect()
}

/// The date of a UTC time such as 2026-12-22T06:48:00.000Z, `shift` minutes east of UTC.
fn local_day(utc: &str, shift: i64) -> Option<String> {
    let n = |r: std::ops::Range<usize>| utc.get(r)?.parse::<i64>().ok();
    let (y, m, d) = (n(0..4)?, n(5..7)?, n(8..10)?);
    // Days since 1970, after Howard Hinnant's civil calendar algorithms.
    let (yy, mm) = if m > 2 { (y, m - 3) } else { (y - 1, m + 9) };
    let era = yy.div_euclid(400);
    let yoe = yy - era * 400;
    let days = era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + (153 * mm + 2) / 5 + d - 1 - 719_468;
    let z = (days * 1440 + n(11..13)? * 60 + n(14..16)? + shift).div_euclid(1440) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    Some(format!("{:04}-{:02}-{:02}", yoe + era * 400 + i64::from(m <= 2), m, doy - (153 * mp + 2) / 5 + 1))
}

/// Tokens used in the last `days` days, from the transcripts on this computer. Deleted transcripts are not counted.
#[tauri::command(async)]
pub fn usage_history(history: State<'_, History>, days: u64, shift: i64) -> Vec<Used> {
    let since = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64).saturating_sub(days * 86_400_000);
    let projects = std::fs::read_dir(config_dir().join("projects")).into_iter().flatten().flatten();
    let inside = |d: PathBuf| std::fs::read_dir(d).into_iter().flatten().flatten().map(|f| f.path());
    let files: Vec<(PathBuf, u64)> = projects.flat_map(|d| inside(d.path())).flat_map(|p| if p.is_dir() { inside(p.join("subagents")).collect() } else { vec![p] })
        .filter(|p| p.extension().is_some_and(|e| e == "jsonl"))
        .filter_map(|p| { let m = std::fs::metadata(&p).ok()?; (millis(&m) >= since).then(|| (p, m.len())) }).collect();
    let next = std::sync::atomic::AtomicUsize::new(0);
    std::thread::scope(|s| for _ in 0..4 {
        s.spawn(|| while let Some((p, size)) = files.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
            if history.0.lock().unwrap().get(p).is_some_and(|h| h.0 == *size) { continue }
            let u = used(p, shift);
            history.0.lock().unwrap().insert(p.clone(), (*size, u));
        });
    });
    let done = history.0.lock().unwrap();
    let mut sum = HashMap::<(&str, &str, &str), Used>::new();
    for u in files.iter().filter_map(|f| done.get(&f.0)).flat_map(|h| &h.1) {
        let t = sum.entry((&u.day, &u.folder, &u.model)).or_insert_with(|| Used { day: u.day.clone(), folder: u.folder.clone(), model: u.model.clone(), ..Default::default() });
        t.replies += u.replies; t.output += u.output; t.input += u.input; t.cached += u.cached;
    }
    sum.into_values().collect()
}

#[tauri::command(async)]
pub fn find_transcript(id: String) -> Option<String> {
    uuid::Uuid::parse_str(&id).ok()?;
    std::fs::read_dir(config_dir().join("projects")).ok()?.flatten().map(|d| d.path().join(format!("{id}.jsonl"))).find(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned())
}

#[derive(Serialize)]
pub struct Hit { id: String, text: String }

/// The part of a transcript line that was said by you or by Claude.
fn spoken(v: &Value) -> String {
    if v["isMeta"] == true || !matches!(v["type"].as_str(), Some("user" | "assistant")) { return String::new() }
    match &v["message"]["content"] {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}
fn find_last(path: &Path, raw: &regex::bytes::Regex, exact: &regex::Regex) -> Option<String> {
    use std::io::BufRead;
    let mut file = std::io::BufReader::with_capacity(1 << 20, std::fs::File::open(path).ok()?);
    let (mut line, mut found) = (Vec::new(), None);
    while file.read_until(b'\n', &mut line).ok()? > 0 {
        if raw.is_match(&line) {
            let said = serde_json::from_slice::<Value>(&line).map(|v| spoken(&v)).unwrap_or_default();
            if let Some(m) = exact.find(&said) {
                let from = said[..m.start()].char_indices().rev().nth(50).map_or(0, |(i, _)| i);
                let part: String = said[from..].chars().take(170).collect();
                found = Some(part.split_whitespace().collect::<Vec<_>>().join(" "));
            }
        }
        line.clear();
    }
    found
}

/// Sessions where the text was said, with the last place it appears.
#[tauri::command(async)]
pub fn search_sessions(query: String) -> Result<Vec<Hit>, String> {
    let exact = regex::RegexBuilder::new(&regex::escape(&query)).case_insensitive(true).build().map_err(|e| e.to_string())?;
    // In the file, quotes and backslashes are escaped.
    let json = serde_json::to_string(&query).map_err(|e| e.to_string())?;
    let raw = regex::bytes::RegexBuilder::new(&regex::escape(&json[1..json.len() - 1])).case_insensitive(true).build().map_err(|e| e.to_string())?;
    let files: Vec<_> = std::fs::read_dir(config_dir().join("projects")).into_iter().flatten().flatten()
        .flat_map(|d| std::fs::read_dir(d.path()).into_iter().flatten().flatten()).map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "jsonl")).collect();
    let next = std::sync::atomic::AtomicUsize::new(0);
    let hits = std::sync::Mutex::new(Vec::new());
    std::thread::scope(|s| for _ in 0..4 {
        s.spawn(|| while let Some(p) = files.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
            if let (Some(text), Some(id)) = (find_last(p, &raw, &exact), p.file_stem()) { hits.lock().unwrap().push(Hit { id: id.to_string_lossy().into_owned(), text }) }
        });
    });
    Ok(hits.into_inner().unwrap())
}

#[derive(Serialize)]
pub struct Chunk { rows: Vec<Value>, start: u64, end: u64, bad: u32 }

/// Whole lines from `from` to the end of the file, or from the last `tail` bytes when `from` is not given.
#[tauri::command(async)]
pub fn read_transcript(path: String, from: Option<u64>, tail: u64) -> Result<Chunk, String> {
    let root = std::fs::canonicalize(config_dir().join("projects")).map_err(|e| e.to_string())?;
    // A new session has no file until its first message is saved.
    if !Path::new(&path).exists() { return Ok(Chunk { rows: vec![], start: 0, end: 0, bad: 0 }) }
    let path = std::fs::canonicalize(path).map_err(|e| e.to_string())?;
    if !path.starts_with(root) { return Err("That file isn’t a Claude Code transcript.".into()) }
    // An agent's own transcript is all side chain. In a session's, side chains are noise.
    let agent = path.components().any(|c| c.as_os_str() == "subagents");
    let size = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
    let mut start = from.filter(|f| *f <= size).unwrap_or(size.saturating_sub(tail));
    let bytes = read_range(&path, start, size - start).map_err(|e| e.to_string())?;
    let mut body = &bytes[..];
    if from.is_none() && start > 0 {
        let cut = body.iter().position(|b| *b == b'\n').map_or(body.len(), |i| i + 1);
        start += cut as u64;
        body = &body[cut..];
    }
    // A last line without a newline is still being written.
    body = &body[..body.iter().rposition(|b| *b == b'\n').map_or(0, |i| i + 1)];
    let (mut out, mut bad) = (Vec::new(), 0);
    for line in body.split(|b| *b == b'\n').filter(|l| !l.is_empty()) {
        match serde_json::from_slice::<Value>(line) { Ok(v) => out.extend(slim(v, agent)), Err(_) => bad += 1 }
    }
    Ok(Chunk { rows: out, start, end: start + body.len() as u64, bad })
}

/// Drops the bulk the window never shows, and keeps the links between rows.
fn slim(mut v: Value, agent: bool) -> Option<Value> {
    let kind = v["type"].as_str()?.to_owned();
    if v["isSidechain"] == true && !agent { return None }
    if kind == "bridge-session" { return Some(json!({ "type": kind, "bridgeSessionId": v["bridgeSessionId"] })) }
    if kind == "queue-operation" { return Some(json!({ "type": kind, "operation": v["operation"], "content": v["content"] })) }
    let queued = kind == "attachment" && v["attachment"]["type"] == "queued_command";
    let wanted = matches!(kind.as_str(), "user" | "assistant" | "ai-title" | "custom-title") || queued || matches!(v["subtype"].as_str(), Some("compact_boundary" | "bridge_status"));
    if !wanted { return v.get("uuid").is_some().then(|| json!({ "type": "link", "uuid": v["uuid"], "parentUuid": v["parentUuid"] })) }
    let mut keep = Map::new();
    for k in ["type", "subtype", "uuid", "parentUuid", "timestamp", "isMeta", "isCompactSummary", "isApiErrorMessage", "origin", "aiTitle", "customTitle", "attachment", "message", "url"] {
        if let Some(x) = v.get_mut(k) { keep.insert(k.into(), x.take()); }
    }
    if let Some(m) = keep.get_mut("message") {
        *m = json!({ "content": m["content"].take() });
        for b in m["content"].as_array_mut().into_iter().flatten() {
            if b["type"] == "thinking" { *b = json!({ "type": "thinking" }) }
            if b["type"] == "tool_result" { b["content"] = result_text(&b["content"]).into() }
        }
    }
    Some(Value::Object(keep))
}
fn result_text(c: &Value) -> String {
    let text = match c {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().map(|b| b["text"].as_str().map_or_else(|| format!("[{}]", b["type"].as_str().unwrap_or("content")), str::to_owned)).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    };
    const MAX: usize = 12_000;
    if text.chars().count() <= MAX { return text }
    format!("{}\n… shortened by Muntin. The terminal has the full output.", text.chars().take(MAX).collect::<String>())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn days_follow_the_local_clock() {
        assert_eq!(local_day("2026-12-31T20:00:00.000Z", 540).unwrap(), "2027-01-01");
        assert_eq!(local_day("2028-03-01T02:00:00Z", -300).unwrap(), "2028-02-29");
        assert_eq!(local_day("bad", 0), None);
    }

    #[test]
    fn a_reply_saved_in_parts_is_counted_once() {
        let f = std::env::temp_dir().join(format!("muntin-{}.jsonl", uuid::Uuid::new_v4()));
        let row = |out: u32| format!(r#"{{"type":"assistant","timestamp":"2026-12-22T01:00:00Z","cwd":"C:\\a","message":{{"id":"m1","model":"x","usage":{{"input_tokens":2,"output_tokens":{out},"cache_read_input_tokens":7}}}}}}"#);
        std::fs::write(&f, format!("{}\n{}\n{{broken\n", row(1), row(30))).unwrap();
        let u = used(&f, 0);
        std::fs::remove_file(&f).unwrap();
        assert_eq!((u.len(), u[0].replies, u[0].output, u[0].input, u[0].cached), (1, 1, 30, 2, 7));
    }

    #[test]
    fn a_session_was_last_used_at_its_last_message() {
        let f = std::env::temp_dir().join(format!("muntin-{}.jsonl", uuid::Uuid::new_v4()));
        let row = |kind: &str, hour: u32, more: &str| format!(r#"{{"type":"{kind}","timestamp":"2026-12-22T{hour:02}:00:00Z","cwd":"C:\\a","customTitle":"t"{more}}}"#);
        let mut text = [row("user", 1, ""), row("assistant", 2, ""), row("user", 3, r#","isMeta":true"#), row("system", 4, "")].join("\n");
        std::fs::write(&f, &text).unwrap();
        let short = meta(&f, 9, text.len() as u64).unwrap().used;
        // The message is out of reach of the part that is read from the end.
        text += &format!("\n{}", row("system", 5, &format!(r#","pad":"{}""#, "x".repeat(400_000))));
        text += &format!("\n{}", row("system", 6, ""));
        std::fs::write(&f, &text).unwrap();
        let long = meta(&f, 9, text.len() as u64).unwrap().used;
        std::fs::remove_file(&f).unwrap();
        assert_eq!((short.as_deref(), long), (Some("2026-12-22T02:00:00Z"), None));
    }

    #[test]
    fn search_finds_what_was_said_and_not_tool_output() {
        let f = std::env::temp_dir().join(format!("muntin-{}.jsonl", uuid::Uuid::new_v4()));
        std::fs::write(&f, concat!(r#"{"type":"user","message":{"content":[{"type":"tool_result","content":"hidden Needle"}]}}"#, "\n", r#"{"type":"assistant","message":{"content":[{"type":"text","text":"한글 the \"needle\" here"}]}}"#, "\n")).unwrap();
        let go = |q: &str| find_last(&f, &regex::bytes::RegexBuilder::new(&regex::escape(serde_json::to_string(q).unwrap().trim_matches('"'))).case_insensitive(true).build().unwrap(), &regex::RegexBuilder::new(&regex::escape(q)).case_insensitive(true).build().unwrap());
        assert_eq!(go("NEEDLE").unwrap(), "한글 the \"needle\" here");
        assert_eq!(go("한글").unwrap(), "한글 the \"needle\" here");
        assert!(go("hidden").is_none());
        std::fs::remove_file(f).unwrap();
    }
    #[test]
    fn slim_keeps_links_and_drops_bulk() {
        let link = slim(json!({ "type": "attachment", "uuid": "a", "parentUuid": "b", "attachment": { "type": "environment", "x": 1 } }), false).unwrap();
        assert_eq!(link, json!({ "type": "link", "uuid": "a", "parentUuid": "b" }));
        assert!(slim(json!({ "type": "api-request-blob", "message": {} }), false).is_none());
        assert!(slim(json!({ "type": "user", "isSidechain": true, "message": {} }), false).is_none());
        assert!(slim(json!({ "type": "user", "isSidechain": true, "message": {} }), true).is_some());
        let u = slim(json!({ "type": "user", "toolUseResult": "big", "message": { "content": [{ "type": "tool_result", "tool_use_id": "t", "content": [{ "type": "text", "text": "ok" }, { "type": "image" }] }] } }), false).unwrap();
        assert!(u.get("toolUseResult").is_none());
        assert_eq!(u["message"]["content"][0]["content"], "ok\n[image]");
    }
    #[test]
    fn unknown_blocks_survive() {
        let a = slim(json!({ "type": "assistant", "message": { "content": [{ "type": "hologram", "data": 7 }] } }), false).unwrap();
        assert_eq!(a["message"]["content"][0], json!({ "type": "hologram", "data": 7 }));
    }
}
