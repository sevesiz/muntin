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
use tauri::{Manager, State};

#[derive(Clone, Serialize)]
pub struct Meta { id: String, path: String, title: String, cwd: String, modified: u64, size: u64, used: Option<String>, /** The folder no longer exists. */ gone: bool }
#[derive(Default)]
pub struct Cache(Mutex<HashMap<PathBuf, (u64, u64, Option<Meta>, Option<Option<String>>)>>);

fn read_range(path: &Path, from: u64, len: u64) -> std::io::Result<Vec<u8>> {
    let mut f = File::open(path)?;
    f.seek(SeekFrom::Start(from))?;
    let mut buf = Vec::new();
    f.take(len).read_to_end(&mut buf)?;
    Ok(buf)
}
fn rows(bytes: &[u8]) -> impl DoubleEndedIterator<Item = Value> + '_ {
    bytes.split(|b| *b == b'\n').filter_map(|l| crate::json(l).ok())
}
fn plain(s: &str) -> Option<String> {
    let line = s.trim().lines().next()?.trim();
    (!line.is_empty() && !line.starts_with('<')).then(|| line.chars().take(90).collect())
}

/// Whether Claude Code keeps the sessions of `folder` in the directory `dir`. It cuts long names and adds letters of its own.
fn keeps(dir: &str, folder: &str) -> bool {
    let name = crate::files::project_name(folder);
    if name.len() > 200 { dir.starts_with(&name[..200]) } else { dir == name }
}
/// The folder that a session belongs to, the only one it can be resumed from. Each line names the folder that Claude was in
/// at that moment, and a `cd` in a command changes it. `seen` has the folders found so far, the last one first.
/// `known` keeps what a search of the whole file found.
fn home(path: &Path, seen: &[String], known: &mut Option<Option<String>>) -> Option<String> {
    let dir = path.parent()?.file_name()?.to_string_lossy().into_owned();
    if let Some(c) = seen.iter().find(|c| keeps(&dir, c)) { *known = Some(Some(c.clone())) }
    // A session that moved here can name its folder anywhere.
    let home = known.get_or_insert_with(|| {
        use std::io::BufRead;
        let find = regex::bytes::Regex::new(r#""cwd":("(?:[^"\\]|\\.)*")"#).unwrap();
        let (mut file, mut line, mut last) = (std::io::BufReader::with_capacity(1 << 20, File::open(path).ok()?), Vec::new(), Vec::new());
        while file.read_until(b'\n', &mut line).is_ok_and(|n| n > 0) {
            if let Some(c) = find.captures(&line).map(|c| c[1].to_vec()).filter(|c| *c != last) {
                if let Some(folder) = crate::json::<String>(&c).ok().filter(|f| keeps(&dir, f)) { return Some(folder) }
                last = c;
            }
            line.clear();
        }
        None
    }).clone();
    // Its own worktree works too, and has its files and changes.
    if let Some(h) = &home {
        let inside = Path::new(h).join(".claude").join("worktrees");
        let own = Path::new(seen.first()?).strip_prefix(&inside).ok().and_then(|r| r.components().next()).map(|w| inside.join(w).to_string_lossy().into_owned());
        if let Some(own) = own.filter(|o| crate::is_dir(o)) { return Some(own) }
    }
    // When a folder was renamed, its sessions name only the old one, where they began.
    home.or_else(|| seen.last().cloned())
}

fn meta(path: &Path, modified: u64, size: u64, known: &mut Option<Option<String>>) -> Option<Meta> {
    const PART: u64 = 192 * 1024;
    let tail = read_range(path, size.saturating_sub(PART), PART).ok()?;
    let (mut named, mut generated, mut prompt, mut folders) = (None, None, None, Vec::<String>::new());
    let mut scan = |v: Value| {
        let s = |k: &str| v[k].as_str().map(str::to_owned);
        named = named.take().or_else(|| s("customTitle"));
        generated = generated.take().or_else(|| s("aiTitle"));
        prompt = prompt.take().or_else(|| s("lastPrompt").as_deref().and_then(plain));
        if let Some(c) = v["cwd"].as_str().filter(|c| folders.last().is_none_or(|l| l != c)) { folders.push(c.into()) }
    };
    rows(&tail).rev().for_each(&mut scan);
    // The last message. Claude Code also touches the file when a session is only opened or closed.
    let used = rows(&tail).rev().filter(|v| matches!(v["type"].as_str(), Some("user" | "assistant")) && v["isMeta"] != true)
        .find_map(|v| v["timestamp"].as_str().map(str::to_owned));
    if size > PART { rows(&read_range(path, 0, PART).ok()?).rev().for_each(&mut scan) }
    // Such as when a pasted picture fills the part that was read.
    let first = || rows(&read_range(path, 0, PART).ok()?).filter(|v| v["type"] == "user").find_map(|v| plain(&spoken(&v))).or_else(|| used.is_some().then(|| "Untitled".into()));
    let title = named.or(generated).or(prompt).or_else(first)?;
    Some(Meta {
        id: path.file_stem()?.to_string_lossy().into_owned(), path: path.to_string_lossy().into_owned(),
        title, cwd: home(path, &folders, known)?, modified, size, used, gone: false,
    })
}

#[tauri::command]
pub async fn list_sessions(app: tauri::AppHandle) -> Vec<Meta> { crate::apart(move || list(&app.state::<Cache>())).await }
fn list(cache: &Cache) -> Vec<Meta> {
    let mut out = Vec::new();
    let mut cache = cache.0.lock().unwrap();
    let dirs = std::fs::read_dir(config_dir().join("projects")).into_iter().flatten().flatten();
    for file in dirs.flat_map(|d| std::fs::read_dir(d.path()).into_iter().flatten().flatten()) {
        let path = file.path();
        if path.extension().is_none_or(|e| e != "jsonl") { continue }
        let Ok(m) = std::fs::metadata(&path) else { continue };
        let modified = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
        let entry = cache.entry(path.clone()).or_insert((0, 0, None, None));
        if (entry.0, entry.1) != (modified, m.len()) { let mut known = entry.3.take(); *entry = (modified, m.len(), meta(&path, modified, m.len(), &mut known), known) }
        out.extend(entry.2.clone());
    }
    out.sort_by_key(|m| std::cmp::Reverse(m.modified));
    // A session that moved to another folder has a transcript in both. The newest is the one in use.
    let mut seen = std::collections::HashSet::new();
    out.retain(|m| seen.insert(m.id.clone()));
    let mut there: HashMap<String, bool> = HashMap::new();
    // A folder on another computer can take long to answer, so those aren't looked at.
    for m in &mut out { m.gone = !crate::system::elsewhere(&m.cwd) && !*there.entry(m.cwd.clone()).or_insert_with(|| crate::is_dir(&m.cwd)) }
    out
}

#[derive(Serialize)]
pub struct Live { id: String, mb: u64, ours: bool, behind: bool, away: Option<&'static str>, /// An earlier version of Muntin that it still runs on.
    old: Option<String> }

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
    let busy = if ours.is_empty() { vec![] } else { crate::host::with_commands() };
    known.into_iter().filter_map(|(pid, id)| {
        // A left-over file can name a process id that something else uses now.
        let p = sys.process(sysinfo::Pid::from_u32(pid)).filter(|p| p.name().to_string_lossy().to_lowercase().contains("claude"))?;
        Some(Live { id, mb: p.memory() / 1024 / 1024, ours: ours.contains(&pid), behind: busy.contains(&pid), away: p.parent().and_then(|h| sessions.away(h.as_u32())), old: sessions.older(pid) })
    }).collect()
}

fn millis(m: &std::fs::Metadata) -> u64 { m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64) }

#[derive(Serialize)]
pub struct Agent { id: String, path: String, name: String, kind: String, model: Option<String>, finished: bool, age: u64 }

/// The agents that a session started, newest first.
#[tauri::command]
pub async fn list_agents(path: String) -> Vec<Agent> { crate::apart(move || list_agents_now(path)).await }
fn list_agents_now(path: String) -> Vec<Agent> {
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
pub struct Used { day: String, folder: String, model: String, session: String, codex: bool, replies: u32, output: u64, input: u64, cached: u64 }
/// One reply: what it counts for, and its tokens.
#[derive(Clone, Copy)]
struct Reply { of: u32, output: u32, input: u32, cached: u32 }
#[derive(Clone, PartialEq, Eq, Hash)]
struct Of { day: String, folder: String, model: String, session: String, codex: bool }
/// What the lines of a Codex session said last, which holds for the token counts after them.
#[derive(Clone, Default)]
struct Turn { session: String, folder: String, model: String, id: String }
#[derive(Default)]
struct Known { at: u64, replies: HashMap<u64, Reply>, turn: Turn }
/// What was counted so far. Transcripts only grow, so each is read once and then only where it is new.
#[derive(Default)]
pub struct Book { of: Vec<Of>, find: HashMap<Of, u32>, files: HashMap<PathBuf, Known> }
#[derive(Default)]
pub struct History(Mutex<Book>);

struct Counted { id: u64, of: Of, output: u64, input: u64, cached: u64 }
fn hash(of: impl std::hash::Hash) -> u64 {
    use std::hash::Hasher;
    let mut h = std::hash::DefaultHasher::new();
    of.hash(&mut h);
    h.finish()
}
/// Goes through the whole lines from `from` on that `find` matches, and tells how far they went.
fn each_line(path: &Path, from: u64, find: &str, mut on: impl FnMut(&[u8])) -> u64 {
    use std::io::BufRead;
    let mut at = from;
    let Ok(mut f) = File::open(path) else { return at };
    if f.seek(SeekFrom::Start(from)).is_err() { return at }
    let mut file = std::io::BufReader::with_capacity(1 << 20, f);
    let find = regex::bytes::Regex::new(find).unwrap();
    let mut line = Vec::new();
    while file.read_until(b'\n', &mut line).is_ok_and(|n| n > 0) && line.ends_with(b"\n") {
        at += line.len() as u64;
        if find.is_match(&line) { on(&line) }
        line.clear();
    }
    at
}
/// The replies in a transcript of Claude Code from `from` on, and how far whole lines went.
fn count(path: &Path, from: u64, shift: i64) -> (u64, Vec<Counted>) {
    #[derive(serde::Deserialize)]
    struct Line { timestamp: String, #[serde(default)] cwd: String, message: Message }
    #[derive(serde::Deserialize)]
    struct Message { id: String, #[serde(default)] model: String, usage: Usage }
    #[derive(serde::Deserialize)]
    struct Usage { #[serde(default)] input_tokens: u64, #[serde(default)] output_tokens: u64, #[serde(default)] cache_creation_input_tokens: u64, #[serde(default)] cache_read_input_tokens: u64 }
    // An agent's transcript is in a folder of the session that started it.
    let own = path.parent().filter(|p| p.ends_with("subagents")).and_then(Path::parent).unwrap_or(path);
    let session = own.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let mut out = vec![];
    let at = each_line(path, from, r#""type":"assistant""#, |line| {
        let Some(l) = crate::json::<Line>(line).ok().filter(|l| !l.message.model.starts_with('<')) else { return };
        let Some(day) = local_day(&l.timestamp, shift) else { return };
        let u = l.message.usage;
        out.push(Counted { id: hash(l.message.id), of: Of { day, folder: l.cwd, model: l.message.model, session: session.clone(), codex: false }, output: u.output_tokens, input: u.input_tokens + u.cache_creation_input_tokens, cached: u.cache_read_input_tokens });
    });
    (at, out)
}
/// The same for Codex, which writes the tokens of each reply on a line of their own.
fn count_codex(path: &Path, from: u64, shift: i64, turn: &mut Turn) -> (u64, Vec<Counted>) {
    let mut out = vec![];
    let at = each_line(path, from, r#""(?:session_meta|turn_context|token_count)""#, |line| {
        let Ok(v) = crate::json::<Value>(line) else { return };
        let p = &v["payload"];
        let set = |to: &mut String, from: &Value| if let Some(s) = from.as_str() { *to = s.into() };
        match (v["type"].as_str(), p["type"].as_str()) {
            // An agent names the session that started it.
            (Some("session_meta"), _) => { set(&mut turn.session, if p["session_id"].is_string() { &p["session_id"] } else { &p["id"] }); set(&mut turn.folder, &p["cwd"]) }
            (Some("turn_context"), _) => { set(&mut turn.model, &p["model"]); set(&mut turn.id, &p["turn_id"]) }
            (_, Some("token_count")) => {
                let (u, all) = (&p["info"]["last_token_usage"], &p["info"]["total_token_usage"]);
                let n = |k: &str| u[k].as_u64().unwrap_or(0);
                let Some(day) = v["timestamp"].as_str().and_then(|t| local_day(t, shift)).filter(|_| n("input_tokens") + n("output_tokens") > 0) else { return };
                // The same count can be written again, and a copy of the session repeats the ones before it.
                let id = hash((&turn.id, all.to_string()));
                out.push(Counted { id, of: Of { day, folder: turn.folder.clone(), model: turn.model.clone(), session: turn.session.clone(), codex: true }, output: n("output_tokens"), input: n("input_tokens").saturating_sub(n("cached_input_tokens")), cached: n("cached_input_tokens") });
            }
            _ => {}
        }
    });
    (at, out)
}
impl Book {
    fn add(&mut self, path: &Path, (at, new): (u64, Vec<Counted>), afresh: bool, turn: Turn) {
        let small = |n: u64| u32::try_from(n).unwrap_or(u32::MAX);
        let mut held = if afresh { HashMap::new() } else { self.files.remove(path).unwrap_or_default().replies };
        // A reply is saved in several lines that repeat its totals. The last one is complete.
        for c in new {
            let of = *self.find.entry(c.of).or_insert_with_key(|k| { self.of.push(k.clone()); self.of.len() as u32 - 1 });
            held.insert(c.id, Reply { of, output: small(c.output), input: small(c.input), cached: small(c.cached) });
        }
        self.files.insert(path.to_path_buf(), Known { at, replies: held, turn });
    }
    /// A copy of a session repeats the messages before it, which are counted once, for the first of the files.
    fn sum<'a>(&self, files: impl Iterator<Item = &'a PathBuf>) -> Vec<Used> {
        let (mut seen, mut sum) = (std::collections::HashSet::new(), HashMap::<u32, Used>::new());
        for (id, r) in files.filter_map(|f| self.files.get(f)).flat_map(|f| &f.replies) {
            if !seen.insert(*id) { continue }
            let Of { day, folder, model, session, codex } = self.of[r.of as usize].clone();
            let t = sum.entry(r.of).or_insert_with(|| Used { day, folder, model, session, codex, ..Default::default() });
            t.replies += 1; t.output += u64::from(r.output); t.input += u64::from(r.input); t.cached += u64::from(r.cached);
        }
        sum.into_values().collect()
    }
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
#[tauri::command]
pub async fn usage_history(app: tauri::AppHandle, days: u64, shift: i64, codex: bool) -> Vec<Used> { crate::apart(move || used(&app.state::<History>(), days, shift, codex)).await }
fn used(history: &History, days: u64, shift: i64, codex: bool) -> Vec<Used> {
    let since = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64).saturating_sub(days * 86_400_000);
    let projects = std::fs::read_dir(config_dir().join("projects")).into_iter().flatten().flatten();
    let inside = |d: PathBuf| std::fs::read_dir(d).into_iter().flatten().flatten().map(|f| f.path());
    let rollouts = codex.then(crate::codex::home).flatten().map(|h| {
        let mut list: Vec<PathBuf> = inside(h.join("archived_sessions")).collect();
        for y in inside(h.join("sessions")) { for m in inside(y) { for d in inside(m) { list.extend(inside(d)) } } }
        list
    }).unwrap_or_default();
    let mut files: Vec<_> = projects.flat_map(|d| inside(d.path())).flat_map(|p| if p.is_dir() { inside(p.join("subagents")).collect() } else { vec![p] }).map(|p| (p, false)).chain(rollouts.into_iter().map(|p| (p, true)))
        .filter(|(p, _)| p.extension().is_some_and(|e| e == "jsonl"))
        .filter_map(|(p, codex)| { let m = std::fs::metadata(&p).ok()?; (millis(&m) >= since).then(|| (p, m.len(), codex, m.created().ok())) }).collect();
    files.sort_by(|a, b| a.3.cmp(&b.3));
    let next = std::sync::atomic::AtomicUsize::new(0);
    std::thread::scope(|s| for _ in 0..4 {
        s.spawn(|| while let Some((p, size, codex, _)) = files.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
            let was = history.0.lock().unwrap().files.get(p).map(|f| (f.at, f.turn.clone()));
            if was.as_ref().is_some_and(|w| w.0 == *size) { continue }
            let (from, mut turn) = was.filter(|w| w.0 < *size).map_or((None, Turn::default()), |w| (Some(w.0), w.1));
            let new = if *codex { count_codex(p, from.unwrap_or(0), shift, &mut turn) } else { count(p, from.unwrap_or(0), shift) };
            history.0.lock().unwrap().add(p, new, from.is_none(), turn);
        });
    });
    let book = history.0.lock().unwrap();
    book.sum(files.iter().map(|f| &f.0))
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
#[tauri::command]
pub async fn search_sessions(query: String) -> Result<Vec<Hit>, String> { crate::apart(move || search_sessions_now(query)).await }
fn search_sessions_now(query: String) -> Result<Vec<Hit>, String> {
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
#[tauri::command]
pub async fn read_transcript(path: String, from: Option<u64>, tail: u64) -> Result<Chunk, String> { crate::apart(move || read_transcript_now(path, from, tail)).await }
fn read_transcript_now(path: String, from: Option<u64>, tail: u64) -> Result<Chunk, String> {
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
        match crate::json::<Value>(line) { Ok(v) => out.extend(slim(v, agent)), Err(_) => bad += 1 }
    }
    newest_pictures(&mut out, 20);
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
            if b["type"] == "tool_result" { b["content"] = result(b["content"].take()) }
        }
    }
    Some(Value::Object(keep))
}
/// The text of a result, and its pictures after it.
fn result(c: Value) -> Value {
    let (mut pictures, rest): (Vec<Value>, Vec<Value>) = match c { Value::Array(a) => a.into_iter().partition(|b| b["type"] == "image" && b["source"]["type"] == "base64"), c => return result_text(&c).into() };
    let text = result_text(&Value::Array(rest));
    if pictures.is_empty() { return text.into() }
    pictures.insert(0, json!({ "type": "text", "text": text }));
    pictures.into()
}
/// Each can take megabytes, so only the newest go to the window.
fn newest_pictures(rows: &mut [Value], mut room: usize) {
    for r in rows.iter_mut().rev() {
        for b in r.pointer_mut("/message/content").and_then(Value::as_array_mut).into_iter().flatten().rev().filter(|b| b["type"] == "tool_result") {
            for p in b["content"].as_array_mut().into_iter().flatten().rev().filter(|p| p["type"] == "image") {
                if room == 0 { *p = json!({ "type": "text", "text": "[image]" }) } else { room -= 1 }
            }
        }
    }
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
        let mut book = Book::default();
        let sum = |b: &Book, files: &[PathBuf]| { let u = b.sum(files.iter()); (u.len(), u[0].replies, u[0].output, u[0].input, u[0].cached) };
        book.add(&f, count(&f, 0, 0), true, Turn::default());
        assert_eq!(sum(&book, &[f.clone()]), (1, 1, 30, 2, 7));
        // Only what is new gets read, and half a line waits for its end.
        let at = book.files[&f].at;
        let more = row(5).replace("m1", "m2");
        std::fs::write(&f, format!("{}\n{}\n{{broken\n{more}\n{}", row(1), row(30), &more[..40])).unwrap();
        book.add(&f, count(&f, at, 0), false, Turn::default());
        assert_eq!(sum(&book, &[f.clone()]), (1, 2, 35, 4, 14));
        // A copy of the session has the same replies.
        let copy = f.with_extension("copy");
        std::fs::copy(&f, &copy).unwrap();
        book.add(&copy, count(&copy, 0, 0), true, Turn::default());
        assert_eq!(sum(&book, &[f.clone(), copy.clone()]), (1, 2, 35, 4, 14));
        for f in [f, copy] { std::fs::remove_file(f).unwrap(); }
    }

    #[test]
    fn codex_replies_are_counted_once_and_for_their_session() {
        let f = std::env::temp_dir().join(format!("muntin-{}.jsonl", uuid::Uuid::new_v4()));
        let head = |id: &str| json!({ "timestamp": "2026-12-22T01:00:00Z", "type": "session_meta", "payload": { "id": id, "session_id": id, "cwd": "C:\\a" } });
        let turn = |id: &str, model: &str| json!({ "timestamp": "2026-12-22T01:00:00Z", "type": "turn_context", "payload": { "turn_id": id, "model": model } });
        let tokens = |all: u64| json!({ "timestamp": "2026-12-22T01:00:00Z", "type": "event_msg", "payload": { "type": "token_count", "info": { "total_token_usage": { "total_tokens": all }, "last_token_usage": { "input_tokens": 100, "cached_input_tokens": 60, "output_tokens": 10 } } } });
        let write = |f: &Path, rows: &[Value]| std::fs::write(f, rows.iter().map(|r| format!("{r}\n")).collect::<String>()).unwrap();
        let (mut book, mut at) = (Book::default(), Turn::default());
        // Written twice, and once without numbers.
        let empty = json!({ "timestamp": "2026-12-22T01:00:00Z", "type": "event_msg", "payload": { "type": "token_count", "info": null } });
        let mut rows = vec![head("s1"), turn("t1", "luna"), empty, tokens(110), tokens(110)];
        write(&f, &rows);
        let new = count_codex(&f, 0, 0, &mut at);
        book.add(&f, new, true, at);
        // The part that is new doesn't name the session or the model again.
        rows.push(tokens(220));
        write(&f, &rows);
        let mut at = book.files[&f].turn.clone();
        let new = count_codex(&f, book.files[&f].at, 0, &mut at);
        book.add(&f, new, false, at);
        let sum = |files: &[PathBuf]| { let mut u = book.sum(files.iter()); u.sort_by(|a, b| a.session.cmp(&b.session)); u.into_iter().map(|u| (u.session, u.model, u.replies, u.output, u.input, u.cached)).collect::<Vec<_>>() };
        assert_eq!(sum(&[f.clone()]), [("s1".into(), "luna".into(), 2, 20, 80, 120)]);
        // A copy adds only what is new in it.
        let copy = f.with_extension("copy");
        rows[0] = head("s2");
        rows.extend([turn("t2", "luna"), tokens(330)]);
        write(&copy, &rows);
        let mut at = Turn::default();
        let new = count_codex(&copy, 0, 0, &mut at);
        book.add(&copy, new, true, at);
        let sum = |files: &[PathBuf]| { let mut u = book.sum(files.iter()); u.sort_by(|a, b| a.session.cmp(&b.session)); u.into_iter().map(|u| (u.session, u.replies)).collect::<Vec<_>>() };
        assert_eq!(sum(&[f.clone(), copy.clone()]), [("s1".into(), 2), ("s2".into(), 1)]);
        for f in [f, copy] { std::fs::remove_file(f).unwrap(); }
    }

    #[test]
    fn a_session_was_last_used_at_its_last_message() {
        let f = std::env::temp_dir().join(format!("muntin-{}.jsonl", uuid::Uuid::new_v4()));
        let row = |kind: &str, hour: u32, more: &str| format!(r#"{{"type":"{kind}","timestamp":"2026-12-22T{hour:02}:00:00Z","cwd":"C:\\a","customTitle":"t"{more}}}"#);
        let mut text = [row("user", 1, ""), row("assistant", 2, ""), row("user", 3, r#","isMeta":true"#), row("system", 4, "")].join("\n");
        std::fs::write(&f, &text).unwrap();
        let short = meta(&f, 9, text.len() as u64, &mut None).unwrap().used;
        // The message is out of reach of the part that is read from the end.
        text += &format!("\n{}", row("system", 5, &format!(r#","pad":"{}""#, "x".repeat(400_000))));
        text += &format!("\n{}", row("system", 6, ""));
        std::fs::write(&f, &text).unwrap();
        let long = meta(&f, 9, text.len() as u64, &mut None).unwrap().used;
        std::fs::remove_file(&f).unwrap();
        assert_eq!((short.as_deref(), long), (Some("2026-12-22T02:00:00Z"), None));
    }

    #[test]
    fn a_session_belongs_to_the_folder_that_keeps_it() {
        let root = std::env::temp_dir().join(format!("muntin-{}", uuid::Uuid::new_v4()));
        let text = |p: &Path| p.to_string_lossy().into_owned();
        let (own, away) = (root.join("own 폴더"), root.join("away"));
        let trees = own.join(".claude").join("worktrees");
        std::fs::create_dir_all(trees.join("w").join("src")).unwrap();
        let dir = root.join(crate::files::project_name(&text(&own)));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("a.jsonl");
        let row = |cwd: &Path, pad: usize| json!({ "type": "user", "timestamp": "2026-12-22T01:00:00Z", "cwd": text(cwd), "customTitle": "t", "pad": "x".repeat(pad) }).to_string();
        let go = |rows: &[String]| { let all = rows.join("\n"); std::fs::write(&f, &all).unwrap(); meta(&f, 9, all.len() as u64, &mut None).unwrap().cwd };
        assert_eq!(go(&[row(&own, 0), row(&away, 0)]), text(&own));
        assert_eq!(go(&[row(&own, 0), row(&own.join("src"), 0)]), text(&own));
        assert_eq!(go(&[row(&own, 0), row(&trees.join("w").join("src"), 0)]), text(&trees.join("w")));
        assert_eq!(go(&[row(&own, 0), row(&trees.join("removed"), 0)]), text(&own));
        // It moved here from another folder, and names this one only in the middle.
        let far = || (0..5).map(|_| row(&away, 60_000));
        assert_eq!(go(&far().chain([row(&own, 0)]).chain(far()).collect::<Vec<_>>()), text(&own));
        // The folder was renamed.
        assert_eq!(go(&[row(&root.join("old"), 0), row(&away, 0)]), text(&root.join("old")));
        std::fs::remove_dir_all(root).unwrap();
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
    fn only_the_newest_pictures_are_passed_on() {
        let row = |n: u32| slim(json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "content": [{ "type": "image", "source": { "type": "base64", "data": n } }, { "type": "text", "text": "ok" }] }] } }), false).unwrap();
        let mut rows = vec![row(1), json!({ "type": "user", "message": { "content": "hi" } }), json!({ "type": "link" }), row(2)];
        newest_pictures(&mut rows, 1);
        let at = |i: usize| rows[i]["message"]["content"][0]["content"].clone();
        assert_eq!(at(0), json!([{ "type": "text", "text": "ok" }, { "type": "text", "text": "[image]" }]));
        assert_eq!(at(3)[1]["source"]["data"], 2);
        assert_eq!(rows[2], json!({ "type": "link" }), "nothing is added to a row");
    }
    #[test]
    fn unknown_blocks_survive() {
        let a = slim(json!({ "type": "assistant", "message": { "content": [{ "type": "hologram", "data": 7 }] } }), false).unwrap();
        assert_eq!(a["message"]["content"][0], json!({ "type": "hologram", "data": 7 }));
    }
}
