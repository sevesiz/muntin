//! The small editor, the Git view and command monitors.
use crate::system::{elsewhere, end_tree, is_full, own};
use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, UNIX_EPOCH};

const MAX_FILE: u64 = 2_000_000;
const MAX_LIST: usize = 20_000;
const MAX_OUTPUT: usize = 400_000;
const SKIP: [&str; 9] = [".git", "node_modules", "target", "dist", "build", ".venv", "venv", "__pycache__", ".next"];

/// A file inside `folder`. Links that lead out of it are refused.
fn inside(folder: &str, path: &str) -> Result<PathBuf, String> {
    let root = std::fs::canonicalize(folder).map_err(|e| format!("{folder}: {e}"))?;
    let file = std::fs::canonicalize(root.join(path)).map_err(|e| format!("{path}: {e}"))?;
    if !file.starts_with(&root) { return Err("That file is outside this session’s folder.".into()) }
    Ok(file)
}
fn modified(file: &Path) -> Result<String, String> {
    let t = std::fs::metadata(file).and_then(|m| m.modified()).map_err(|e| e.to_string())?;
    // Text, because JavaScript numbers can't hold nanoseconds.
    Ok(t.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos()).to_string())
}
fn git(folder: &str) -> Command {
    let mut c = Command::new("git");
    // Looking must not take Git's lock either: a commit by Claude at that moment would fail.
    // Opening a folder must not run programs that its Git settings name.
    c.current_dir(folder).args(["-c", "core.quotepath=off", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false", "--no-optional-locks"]).stdin(Stdio::null());
    crate::quiet(&mut c);
    c
}
/// For looking at a folder that may come from anyone. Its settings can also name a program for downloading what a partial clone left out.
pub fn look(folder: &str) -> Command {
    let mut c = git(folder);
    c.env("GIT_NO_LAZY_FETCH", "1").env("GIT_ALLOW_PROTOCOL", "none");
    c
}
/// Turns off every filter for one command. Git runs them to compare a changed file, and .gitattributes with the folder's settings can name any program.
/// The user's own go too: Git LFS, for one, reads more commands from the folder's settings.
pub fn no_filters(c: &mut Command, folder: &str) -> Result<(), String> {
    let o = look(folder).args(["config", "-z", "--name-only", "--get-regexp", r"^filter\."]).output().map_err(|_| "Git isn’t installed.")?;
    // 1: there are none.
    if !matches!(o.status.code(), Some(0 | 1)) { return Err("Git couldn’t read this folder’s settings.".into()) }
    // A name that can't be repeated exactly can't be turned off either.
    let all = String::from_utf8(o.stdout).map_err(|_| "This folder’s Git settings name a filter that can’t be turned off.")?;
    let names: std::collections::BTreeSet<&str> = all.split('\0').filter_map(|k| Some(k.strip_prefix("filter.")?.rsplit_once('.')?.0)).collect();
    // Not with -c, where a name with "=" in it would be cut.
    let mut n: usize = std::env::var("GIT_CONFIG_COUNT").ok().and_then(|n| n.parse().ok()).unwrap_or(0);
    for name in names {
        for (key, value) in [("clean", ""), ("smudge", ""), ("process", ""), ("required", "false")] {
            c.env(format!("GIT_CONFIG_KEY_{n}"), format!("filter.{name}.{key}")).env(format!("GIT_CONFIG_VALUE_{n}"), value);
            n += 1;
        }
    }
    c.env("GIT_CONFIG_COUNT", n.to_string());
    Ok(())
}

#[tauri::command]
pub async fn list_files(folder: String) -> Result<Vec<String>, String> { crate::apart(move || list_files_now(folder)).await }
fn list_files_now(folder: String) -> Result<Vec<String>, String> {
    if !crate::is_dir(&folder) { return Err(format!("{folder} no longer exists.")) }
    if let Ok(o) = look(&folder).args(["ls-files", "-coz", "--exclude-standard"]).output() {
        if o.status.success() {
            let mut files: Vec<String> = String::from_utf8_lossy(&o.stdout).split('\0').filter(|f| !f.is_empty()).take(MAX_LIST).map(str::to_owned).collect();
            files.sort();
            files.dedup();
            return Ok(files);
        }
    }
    let root = PathBuf::from(&folder);
    // Nearest first, so that a very large folder leaves out what is deepest.
    let (mut out, mut dirs) = (Vec::new(), std::collections::VecDeque::from([root.clone()]));
    while let Some(d) = dirs.pop_front() {
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_dir() {
                if !SKIP.contains(&e.file_name().to_string_lossy().as_ref()) { dirs.push_back(e.path()) }
            } else if kind.is_file() {
                if let Ok(p) = e.path().strip_prefix(&root) { out.push(p.to_string_lossy().replace('\\', "/")) }
            }
            if out.len() >= MAX_LIST { out.sort(); return Ok(out) }
        }
    }
    out.sort();
    Ok(out)
}

#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Found { folder: String, path: String }

/// The files that `names` from a conversation mean, for each name. `seen` are files its session worked on.
#[tauri::command]
pub async fn find_files(folder: String, names: Vec<String>, seen: Vec<String>) -> Vec<Vec<Found>> { crate::apart(move || find_files_now(&folder, names, seen)).await }
fn find_files_now(folder: &str, names: Vec<String>, seen: Vec<String>) -> Vec<Vec<Found>> {
    static LISTS: std::sync::Mutex<Vec<(String, Instant, std::sync::Arc<Vec<String>>)>> = std::sync::Mutex::new(vec![]);
    let mut all: Option<std::sync::Arc<Vec<String>>> = None;
    let mut list = || all.get_or_insert_with(|| {
        // One answer asks many times while it is being written.
        let mut l = LISTS.lock().unwrap();
        l.retain(|(_, at, _)| at.elapsed() < Duration::from_secs(20));
        if let Some((.., files)) = l.iter().find(|(f, ..)| f == folder) { return files.clone() }
        let files = std::sync::Arc::new(list_files_now(folder.into()).unwrap_or_default());
        l.push((folder.into(), Instant::now(), files.clone()));
        files
    }).clone();
    // Places the session worked in: folders that came up, and those around its files. The nearest and newest come first.
    let mut around: Option<Vec<PathBuf>> = None;
    let mut around = move |seen: &[String]| around.get_or_insert_with(|| {
        let home = dirs_home();
        let mut out: Vec<PathBuf> = vec![];
        for p in seen.iter().filter_map(|p| full_path(p)) {
            for d in p.ancestors().take(7) {
                // A drive or the user's folder holds everything.
                if d.parent().is_none() || home.as_deref().is_some_and(|h| h.starts_with(d)) { break }
                if !out.iter().any(|x| x == d) && d.is_dir() { out.push(d.into()) }
            }
            if out.len() >= 80 { break }
        }
        out
    }).clone();
    let here = |path: &str| Found { folder: folder.into(), path: path.into() };
    let alone = |p: &Path| p.is_file().then(|| Some(Found { folder: own(&p.parent()?.to_string_lossy()), path: p.file_name()?.to_string_lossy().into() })).flatten();
    names.into_iter().take(500).map(|name| {
        let name = name.replace('\\', "/");
        // Looking at a path on another computer would sign in there.
        if name.len() > 400 || elsewhere(&name) || name.contains('\0') { return vec![] }
        let dir = |p: PathBuf| p.is_dir().then(|| Found { folder: own(&p.components().collect::<PathBuf>().to_string_lossy()), path: String::new() });
        if let Some(p) = full_path(&name) {
            if let Some(d) = dir(p.clone()) { return vec![d] }
            // Inside the folder it is the same file as without the folder in front.
            let root = format!("{}/", folder.replace('\\', "/").trim_end_matches('/')).to_lowercase();
            let text = p.to_string_lossy().replace('\\', "/");
            if p.is_file() && text.to_lowercase().starts_with(&root) && text.is_char_boundary(root.len()) { return vec![here(&text[root.len()..])] }
            return alone(&p).into_iter().collect();
        }
        let name = name.trim_start_matches("./");
        if name.starts_with("../") { return alone(&Path::new(folder).join(name)).into_iter().collect() }
        if name.ends_with('/') { return dir(Path::new(folder).join(name)).or_else(|| around(&seen).iter().find_map(|b| dir(b.join(name)))).into_iter().collect() }
        if Path::new(folder).join(name).is_file() { return vec![here(name)] }
        let low = name.to_lowercase();
        let ends = |f: &str| { let f = f.replace('\\', "/").to_lowercase(); f == low || f.strip_suffix(&low).is_some_and(|r| r.ends_with('/')) };
        let mut mine: Vec<Found> = seen.iter().filter(|f| ends(f) && !elsewhere(f)).filter_map(|f| if is_full(f) { alone(Path::new(f)) } else { Path::new(folder).join(f).is_file().then(|| here(f)) }).collect();
        mine.dedup();
        if mine.is_empty() { mine.extend(around(&seen).iter().find_map(|b| alone(&b.join(name)))) }
        if !mine.is_empty() { mine.truncate(8); return mine }
        let mut hits: Vec<Found> = list().iter().filter(|f| ends(f)).map(|f| here(f)).collect();
        hits.sort_by_key(|f| (f.path.matches('/').count(), f.path.len()));
        hits.truncate(8);
        hits
    }).collect()
}
/// A path on this computer, with ~ for the user's folder. None for one that starts somewhere else.
fn full_path(name: &str) -> Option<PathBuf> {
    let name = name.replace('\\', "/");
    match name.strip_prefix("~/") { Some(rest) => dirs_home().map(|h| h.join(rest)), None => is_full(&name).then(|| PathBuf::from(&name)) }
}
fn dirs_home() -> Option<PathBuf> { std::env::home_dir() }

#[derive(Serialize, Debug, PartialEq)]
pub struct Moved { folder: String, found: usize }

/// Where a folder may have gone that was renamed or moved: near its old place, with files that its sessions worked on, or with its name.
#[tauri::command]
pub async fn find_moved(folder: String, files: Vec<String>) -> Vec<Moved> { crate::apart(move || find_moved_now(&folder, &files)).await }
fn find_moved_now(folder: &str, files: &[String]) -> Vec<Moved> {
    let old = Path::new(folder);
    if elsewhere(folder) || old.is_dir() { return vec![] }
    // The part that is missing can be further up: `old/app` when `old` was renamed.
    let Some(top) = old.ancestors().skip(1).find(|p| p.is_dir()) else { return vec![] };
    let Ok(rest) = old.strip_prefix(top) else { return vec![] };
    let mut parts = rest.components();
    let Some(name) = parts.next() else { return vec![] };
    let below = parts.as_path();
    let dirs = |p: &Path| std::fs::read_dir(p).into_iter().flatten().flatten().take(2000).filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).map(|e| e.path()).filter(|p| !p.file_name().is_some_and(|n| ["node_modules", ".git"].iter().any(|x| n == *x))).collect::<Vec<_>>();
    let beside = dirs(top);
    // Moved into a folder beside it, or into one beside its parent.
    let mut places: Vec<PathBuf> = beside.iter().flat_map(|d| dirs(d)).filter(|d| d.file_name() == Some(name.as_os_str())).collect();
    if top.parent().is_some_and(|p| p.parent().is_some()) { for d in dirs(top.parent().unwrap()) { let p = d.join(name); if p.is_dir() { places.push(p) } } }
    places.extend(beside);
    let mut seen = std::collections::HashSet::new();
    let mut out: Vec<(bool, Moved)> = places.into_iter().map(|p| if below.as_os_str().is_empty() { p } else { p.join(below) }).filter(|p| p.is_dir() && seen.insert(p.clone())).filter_map(|p| {
        let found = files.iter().take(200).filter(|f| !elsewhere(f) && !is_full(f) && !f.contains("..") && p.join(f).is_file()).count();
        let named = p.file_name() == old.file_name() && below.as_os_str().is_empty();
        (found > 0 || named).then(|| (named, Moved { folder: p.to_string_lossy().into_owned(), found }))
    }).collect();
    out.sort_by_key(|(named, m)| (std::cmp::Reverse(m.found), !named));
    out.into_iter().take(5).map(|(_, m)| m).collect()
}

#[tauri::command(async)]
pub fn is_folder(path: String) -> bool { crate::is_dir(&path) }

/// Claude Code's name for the folder that holds what belongs to a project.
pub fn project_name(folder: &str) -> String { folder.encode_utf16().map(|c| char::from_u32(c.into()).filter(char::is_ascii_alphanumeric).unwrap_or('-')).collect() }
fn project(folder: &str) -> Option<PathBuf> {
    let name = project_name(folder);
    // It shortens longer names in a way of its own.
    (name.len() <= 200).then(|| crate::config_dir().join("projects").join(name))
}
/// Where Claude Code keeps its own notes about a folder.
pub fn memory_dir(folder: &str) -> Option<PathBuf> { project(folder).map(|p| p.join("memory")) }
/// Notes that Claude Code kept for a folder go along when the folder has moved. Nothing is replaced, and the old ones stay.
#[tauri::command(async)]
pub fn move_memory(from: String, to: String) -> Result<u32, String> {
    if Path::new(&from).is_dir() { return Err(format!("{from} still exists.")) }
    if !Path::new(&to).is_dir() { return Err(format!("There is no folder {to}.")) }
    let (Some(a), Some(b)) = (project(&from), project(&to)) else { return Ok(0) };
    Ok(copy_notes(&a.join("memory"), &b.join("memory")))
}
fn copy_notes(a: &Path, b: &Path) -> u32 {
    // Notes about the new place already exist, and a mix of both could be wrong.
    if std::fs::read_dir(b).is_ok_and(|mut d| d.next().is_some()) { return 0 }
    let mut n = 0;
    for f in std::fs::read_dir(a).into_iter().flatten().flatten().filter(|f| f.file_type().is_ok_and(|t| t.is_file())) {
        if std::fs::create_dir_all(b).is_ok() && std::fs::copy(f.path(), b.join(f.file_name())).is_ok() { n += 1 }
    }
    n
}

#[derive(Serialize, Debug)]
pub struct FileText { text: String, modified: String, eol: &'static str, bom: bool }

/// `text` always uses \n. `eol` says what the file uses: lf, crlf or mixed.
#[tauri::command(async)]
pub fn read_file(folder: String, path: String) -> Result<FileText, String> {
    let file = inside(&folder, &path)?;
    let size = std::fs::metadata(&file).map_err(|e| e.to_string())?.len();
    if size > MAX_FILE { return Err("This file is larger than 2 MB. Open it in another editor.".into()) }
    let modified = modified(&file)?;
    let raw = std::fs::read(&file).map_err(|e| e.to_string())?;
    if raw.contains(&0) { return Err("This isn’t a text file.".into()) }
    let text = String::from_utf8(raw).map_err(|_| "This file isn’t saved as UTF-8, so editing it here could damage it.".to_string())?;
    let bom = text.starts_with('\u{feff}');
    let (all, crlf) = (text.matches('\n').count(), text.matches("\r\n").count());
    let eol = if crlf == 0 { "lf" } else if crlf == all { "crlf" } else { "mixed" };
    Ok(FileText { text: text.trim_start_matches('\u{feff}').replace("\r\n", "\n"), modified, eol, bom })
}

/// The contents of a file inside `folder`, as they are.
pub fn bytes(folder: &str, path: &str, max: u64) -> Result<Vec<u8>, String> {
    let file = inside(folder, path)?;
    let meta = std::fs::metadata(&file).map_err(|e| e.to_string())?;
    if !meta.is_file() { return Err("This isn’t a file.".into()) }
    if meta.len() > max { return Err(format!("This file is larger than {} MB.", max / 1_000_000)) }
    std::fs::read(&file).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn read_picture(folder: String, path: String) -> Result<tauri::ipc::Response, String> { crate::apart(move || bytes(&folder, &path, 30_000_000)).await.map(tauri::ipc::Response::new) }

/// Written beside the file and then exchanged, so that a full disk or a crash can't leave half of it.
fn save(file: &Path, bytes: &[u8]) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "kernel32")]
        extern "system" { fn ReplaceFileW(old: *const u16, new: *const u16, backup: *const u16, flags: u32, a: *mut u8, b: *mut u8) -> i32; }
        let new = file.with_file_name(format!(".{}.tmp", uuid::Uuid::new_v4()));
        if std::fs::write(&new, bytes).is_ok() {
            let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
            let (a, b) = (wide(file), wide(&new));
            // SAFETY: both paths end with a zero and outlive the call, and the other pointers may be null.
            // Unlike a rename, this keeps the file's permissions.
            if unsafe { ReplaceFileW(a.as_ptr(), b.as_ptr(), std::ptr::null(), 0, std::ptr::null_mut(), std::ptr::null_mut()) } != 0 { return Ok(()) }
        }
        let _ = std::fs::remove_file(&new);
    }
    #[cfg(not(windows))]
    {
        let new = file.with_file_name(format!(".{}.tmp", uuid::Uuid::new_v4()));
        let done = std::fs::write(&new, bytes).and_then(|_| std::fs::set_permissions(&new, std::fs::metadata(file)?.permissions())).and_then(|_| std::fs::rename(&new, file));
        if done.is_ok() { return Ok(()) }
        let _ = std::fs::remove_file(&new);
    }
    std::fs::write(file, bytes)
}

/// Fails with "changed" when the file is no longer the version that was opened.
#[tauri::command(async)]
pub fn write_file(folder: String, path: String, text: String, eol: String, bom: bool, expected: Option<String>) -> Result<String, String> {
    let file = inside(&folder, &path)?;
    if expected.is_some_and(|e| modified(&file).ok() != Some(e)) { return Err("changed".into()) }
    let mut out = if eol == "crlf" { text.replace('\n', "\r\n") } else { text };
    if bom { out.insert(0, '\u{feff}') }
    save(&file, out.as_bytes()).map_err(|e| e.to_string())?;
    modified(&file)
}

#[tauri::command(async)]
pub fn file_modified(folder: String, path: String) -> Result<String, String> { modified(&inside(&folder, &path)?) }

#[derive(Serialize)]
pub struct Changes { repo: bool, branch: String, diff: String, untracked: Vec<String>, cut: bool }

#[tauri::command]
pub async fn git_changes(folder: String) -> Result<Changes, String> { crate::apart(move || git_changes_now(folder)).await }
fn git_changes_now(folder: String) -> Result<Changes, String> {
    let run = |args: &[&str]| look(&folder).args(args).output().map(|o| (o.status.success(), String::from_utf8_lossy(&o.stdout).into_owned())).map_err(|_| "Git isn’t installed.".to_string());
    if !run(&["rev-parse", "--is-inside-work-tree"])?.0 { return Ok(Changes { repo: false, branch: String::new(), diff: String::new(), untracked: vec![], cut: false }) }
    let branch = run(&["branch", "--show-current"])?.1.trim().to_owned();
    // Before the first commit, compare with Git's empty tree.
    let base = if run(&["rev-parse", "--verify", "-q", "HEAD"])?.0 { "HEAD" } else { "4b825dc642cb6eb9a060e54bf8d69288fbee4904" };
    let mut show = look(&folder);
    no_filters(&mut show, &folder)?;
    // Looking inside a submodule would run Git there, with that folder's settings.
    let o = show.args(["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--ignore-submodules=dirty", "--relative", base]).output().map_err(|e| e.to_string())?;
    if !o.status.success() { return Err(String::from_utf8_lossy(&o.stderr).trim().to_owned()) }
    let mut diff = real_changes(&String::from_utf8_lossy(&o.stdout));
    let cut = diff.len() > MAX_OUTPUT;
    if cut { let mut at = MAX_OUTPUT; while !diff.is_char_boundary(at) { at -= 1 } diff.truncate(at) }
    let untracked = run(&["ls-files", "-oz", "--exclude-standard"])?.1.split('\0').filter(|f| !f.is_empty()).take(500).map(str::to_owned).collect();
    Ok(Changes { repo: true, branch, diff, untracked, cut })
}

/// Without a refreshed index, Git also lists files that were only saved again. They have a heading and nothing below it.
fn real_changes(diff: &str) -> String {
    let mut out = String::with_capacity(diff.len());
    let mut head: Option<&str> = None;
    for l in diff.split_inclusive('\n') {
        if l.starts_with("diff --git ") { head = Some(l); continue }
        if let Some(h) = head.take() { out.push_str(h) }
        out.push_str(l);
    }
    out
}

/// Most tools write UTF-8. Those built into Windows use its older code page, such as 949 for Korean.
#[cfg(not(windows))]
fn decode(line: &[u8]) -> String { String::from_utf8_lossy(line).into_owned() }
#[cfg(windows)]
fn decode(line: &[u8]) -> String {
    #[link(name = "kernel32")]
    extern "system" { fn MultiByteToWideChar(page: u32, flags: u32, from: *const u8, len: i32, to: *mut u16, max: i32) -> i32; }
    if let Ok(s) = std::str::from_utf8(line) { return s.to_owned() }
    let mut wide = vec![0u16; line.len()];
    // SAFETY: a line has at most as many UTF-16 units as bytes, and both lengths are passed.
    let n = unsafe { MultiByteToWideChar(1, 0, line.as_ptr(), line.len() as i32, wide.as_mut_ptr(), wide.len() as i32) };
    String::from_utf16_lossy(&wide[..n.max(0) as usize])
}

/// Runs a command that the user typed for a monitor.
#[tauri::command]
pub async fn run_command(folder: String, command: String) -> Result<String, String> { crate::apart(move || run_command_now(folder, command)).await }
fn run_command_now(folder: String, command: String) -> Result<String, String> {
    if !crate::is_dir(&folder) { return Err(format!("{folder} no longer exists.")) }
    #[cfg(windows)]
    let mut c = { use std::os::windows::process::CommandExt; let mut c = Command::new("cmd"); c.raw_arg(format!("/d /s /c \"{command}\"")); c };
    #[cfg(not(windows))]
    let mut c = { let mut c = Command::new("/bin/sh"); c.args(["-c", &command]); c };
    crate::quiet(&mut c).current_dir(&folder).stdin(Stdio::null());
    let (mut pipe, write) = std::io::pipe().map_err(|e| e.to_string())?;
    c.stdout(write.try_clone().map_err(|e| e.to_string())?).stderr(write);
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    drop(c); // Closes our end of the pipe, so reading ends when the command does.
    let kept = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
    let (keep, (done, ended)) = (kept.clone(), std::sync::mpsc::channel::<()>());
    std::thread::spawn(move || {
        let _done = done;
        let mut buf = [0u8; 8192];
        while let Ok(n) = pipe.read(&mut buf) { if n == 0 { break } let mut k = keep.lock().unwrap(); if k.len() < 64_000 { k.extend_from_slice(&buf[..n]) } }
    });
    let start = Instant::now();
    while child.try_wait().map_err(|e| e.to_string())?.is_none() {
        if start.elapsed() > Duration::from_secs(30) {
            // End what the command started too, not only the shell itself.
            end_tree(child.id());
            let _ = child.wait();
            return Err("Stopped after 30 seconds.".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    // Something that the command left running can keep the output open.
    let _ = ended.recv_timeout(Duration::from_secs(1));
    let all = std::mem::take(&mut *kept.lock().unwrap());
    Ok(all.split_inclusive(|b| *b == b'\n').map(decode).collect())
}

/// A Git worktree with a branch of its own, for a session that must not touch the files of others. Claude Code makes its own; this one is for Codex.
#[tauri::command(async)]
pub fn add_worktree(folder: String, name: String) -> Result<String, String> {
    // Not in Documents, which is often synced, and not in Muntin's data, which an uninstall may remove.
    let home = std::env::var_os("MUNTIN_HOME").map(PathBuf::from).or_else(|| std::env::home_dir().map(|d| d.join(".muntin"))).ok_or("Your home folder isn’t known.")?;
    make_worktree(&home.join("worktrees"), &folder, &name).map(|p| p.to_string_lossy().into_owned())
}
fn make_worktree(home: &Path, folder: &str, name: &str) -> Result<PathBuf, String> {
    let run = |args: &[&str]| -> Result<String, String> {
        let o = git(folder).args(args).output().map_err(|_| "Git isn’t installed.")?;
        if o.status.success() { Ok(String::from_utf8_lossy(&o.stdout).trim().to_owned()) } else { Err(String::from_utf8_lossy(&o.stderr).trim().to_owned()) }
    };
    let top = run(&["rev-parse", "--show-toplevel"]).map_err(|_| "This folder isn’t in a Git repository, so it can’t have a worktree.")?;
    if run(&["rev-parse", "--verify", "-q", "HEAD"]).is_err() { return Err("A worktree needs a first commit in this repository.".into()) }
    let inside = run(&["rev-parse", "--show-prefix"])?;
    let words: String = name.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let words = words.split('-').filter(|w| !w.is_empty()).take(5).collect::<Vec<_>>().join("-");
    let id = &uuid::Uuid::new_v4().simple().to_string()[..6];
    let short = if words.is_empty() { id.to_owned() } else { format!("{}-{id}", words.chars().take(30).collect::<String>()) };
    let repo = Path::new(&top).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "repo".into());
    std::fs::create_dir_all(home).map_err(|e| e.to_string())?;
    let dir = home.join(format!("{repo}-{short}"));
    run(&["worktree", "add", "-b", &format!("muntin/{short}"), &dir.to_string_lossy(), "HEAD"])?;
    // The same folder within the repository, unless Git doesn't know it yet.
    let there = if inside.is_empty() { dir.clone() } else { dir.join(inside.trim_end_matches('/').replace('/', std::path::MAIN_SEPARATOR_STR)) };
    Ok(if there.is_dir() { there } else { dir })
}

fn images() -> PathBuf { std::env::temp_dir().join("muntin-images") }
/// Keeps a picture for a message, which names its file.
pub fn keep_image(bytes: &[u8]) -> Result<PathBuf, String> {
    let ext = match bytes {
        [0x89, b'P', b'N', b'G', ..] => "png",
        [0xff, 0xd8, ..] => "jpg",
        [b'G', b'I', b'F', ..] => "gif",
        [b'R', b'I', b'F', b'F', ..] => "webp",
        _ => return Err("That image type isn’t supported.".into()),
    };
    std::fs::create_dir_all(images()).map_err(|e| e.to_string())?;
    let file = images().join(format!("{}.{ext}", uuid::Uuid::new_v4()));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    Ok(file)
}
/// The file of a picture that was kept under this name.
pub fn kept_image(name: &str) -> Option<PathBuf> {
    let (id, ext) = name.split_once('.')?;
    if uuid::Uuid::parse_str(id).is_err() || !["png", "jpg", "gif", "webp"].contains(&ext) { return None }
    Some(images().join(name)).filter(|p| p.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_worktree_has_its_own_branch_and_opens_the_same_folder() {
        let d = std::env::temp_dir().join(format!("muntin-{}", uuid::Uuid::new_v4()));
        let (repo, home) = (d.join("My app"), d.join("home"));
        std::fs::create_dir_all(repo.join("web")).unwrap();
        let text = |p: &Path| p.to_string_lossy().into_owned();
        let run = |args: &[&str]| assert!(git(&text(&repo)).args(["-c", "user.name=t", "-c", "user.email=t@t"]).args(args).output().unwrap().status.success(), "{args:?}");
        assert!(make_worktree(&home, &text(&repo), "x").unwrap_err().contains("isn’t in a Git repository"));
        run(&["init", "-q"]);
        assert!(make_worktree(&home, &text(&repo), "x").unwrap_err().contains("first commit"));
        std::fs::write(repo.join("web/a.txt"), "a").unwrap();
        run(&["add", "."]);
        run(&["commit", "-qm", "one"]);
        let (one, two) = (make_worktree(&home, &text(&repo.join("web")), "-b: 새 버튼 / Fix `it`!").unwrap(), make_worktree(&home, &text(&repo), "Fix it").unwrap());
        assert!(one.ends_with("web") && one.join("a.txt").is_file() && one.starts_with(&home), "{one:?}");
        assert!(one.parent().unwrap().file_name().unwrap().to_string_lossy().starts_with("My app-b-fix-it-"), "{one:?}");
        assert_ne!(one.parent(), Some(two.as_path()));
        let branch = git(&text(&two)).args(["branch", "--show-current"]).output().unwrap();
        assert!(String::from_utf8_lossy(&branch.stdout).starts_with("muntin/fix-it-"));
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn looking_at_changes_runs_no_program_of_the_folder() {
        let d = temp();
        let text = |p: &Path| p.to_string_lossy().replace('\\', "/");
        let run = |at: &Path, args: &[&str]| { let o = git(&text(at)).args(["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false"]).args(args).output().unwrap(); assert!(o.status.success(), "{args:?} {}", String::from_utf8_lossy(&o.stderr)) };
        let (repo, sub, ran) = (d.join("repo"), d.join("repo/sub"), d.join("ran"));
        std::fs::create_dir_all(&sub).unwrap();
        for at in [&sub, &repo] {
            run(at, &["init", "-q"]);
            for f in ["a.one", "a.two", "a.three"] { std::fs::write(at.join(f), "old\n").unwrap() }
            run(at, &["add", "."]);
            run(at, &["commit", "-qm", "one"]);
        }
        // One with "=" in its name, one that is required, and one that stays running.
        for at in [&sub, &repo] {
            let mut c = std::fs::read_to_string(at.join(".git/config")).unwrap();
            for (name, key) in [("x=y", "clean"), ("need", "clean"), ("Long.One", "process")] { c += &format!("[filter \"{name}\"]\n\t{key} = \"echo {} >> '{}'; cat\"\n\trequired = {}\n", if at == &sub { "sub" } else { "top" }, text(&ran), name == "need") }
            std::fs::write(at.join(".git/config"), c).unwrap();
            std::fs::write(at.join(".gitattributes"), "*.one filter=x=y\n*.two filter=need\n*.three filter=Long.One\n").unwrap();
            for f in ["a.one", "a.two", "a.three"] { std::fs::write(at.join(f), "new\n").unwrap() }
        }
        let c = git_changes_now(text(&repo)).unwrap();
        assert!(!ran.exists(), "ran: {:?}", std::fs::read_to_string(&ran));
        assert_eq!(c.diff.matches("+new").count(), 3, "{}", c.diff);
        // Git itself does run them, so the test above says something.
        let _ = git(&text(&repo)).args(["diff", "HEAD"]).output();
        let all = std::fs::read_to_string(&ran).unwrap();
        assert!(all.contains("top") && all.contains("sub"), "{all}");
        std::fs::remove_dir_all(d).unwrap();
    }

    fn temp() -> PathBuf { let d = std::env::temp_dir().join(format!("muntin-test-{}", uuid::Uuid::new_v4())); std::fs::create_dir_all(&d).unwrap(); d }

    #[test]
    fn files_that_were_only_saved_again_are_left_out() {
        assert_eq!(real_changes("diff --git a/a b/a\ndiff --git a/b b/b\nindex 1..2\n+x\ndiff --git a/c b/c\n"), "diff --git a/b b/b\nindex 1..2\n+x\n");
    }
    #[test]
    fn a_command_that_leaves_something_running_still_answers() {
        let t = Instant::now();
        let out = run_command_now(temp().to_string_lossy().into_owned(), if cfg!(windows) { "echo hi& start /b ping -n 9 127.0.0.1" } else { "echo hi; sleep 9 &" }.into()).unwrap();
        assert!(out.starts_with("hi") && t.elapsed() < Duration::from_secs(6));
    }
    #[test]
    fn saving_keeps_line_endings_and_bom() {
        let d = temp(); let f = d.to_string_lossy().into_owned();
        std::fs::write(d.join("a.txt"), "\u{feff}one\r\ntwo\r\n").unwrap();
        let r = read_file(f.clone(), "a.txt".into()).unwrap();
        assert_eq!((r.text.as_str(), r.eol, r.bom), ("one\ntwo\n", "crlf", true));
        write_file(f, "a.txt".into(), "one\n둘\n".into(), r.eol.into(), r.bom, Some(r.modified)).unwrap();
        assert_eq!(std::fs::read_to_string(d.join("a.txt")).unwrap(), "\u{feff}one\r\n둘\r\n");
        std::fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn a_file_changed_elsewhere_is_not_overwritten() {
        let d = temp(); let f = d.to_string_lossy().into_owned();
        std::fs::write(d.join("a.txt"), "mine").unwrap();
        assert_eq!(write_file(f, "a.txt".into(), "x".into(), "lf".into(), false, Some("1".into())).unwrap_err(), "changed");
        assert_eq!(std::fs::read_to_string(d.join("a.txt")).unwrap(), "mine");
        std::fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn a_name_in_a_conversation_leads_to_its_file() {
        let d = temp();
        for f in ["README.md", "docs/plan.md", "a/README.md", "a/notes.md", "b/notes.md"] { let p = d.join(f); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(p, "x").unwrap() }
        let root = d.to_string_lossy().to_string();
        let ask = |name: &str, seen: &[&str]| find_files_now(&root, vec![name.into()], seen.iter().map(|s| s.to_string()).collect()).remove(0).into_iter().map(|f| if f.folder == root { f.path } else { format!("{}|{}", f.folder, f.path) }).collect::<Vec<_>>();
        assert_eq!(ask("README.md", &[]), ["README.md"], "the one nearest to where the session runs");
        assert_eq!(ask("plan.md", &[]), ["docs/plan.md"]);
        assert_eq!(ask("notes.md", &[]), ["a/notes.md", "b/notes.md"]);
        assert_eq!(ask("notes.md", &["b/notes.md"]), ["b/notes.md"], "the one it worked on");
        assert_eq!(ask(&format!("{root}\\docs\\plan.md"), &[]), ["docs/plan.md"]);
        assert!(ask("nothing.md", &[]).is_empty() && ask("//127.0.0.1/c$/x.md", &[]).is_empty() && ask("\\\\127.0.0.1\\c$\\x.md", &[]).is_empty());
        let out = temp();
        std::fs::write(out.join("far.md"), "x").unwrap();
        assert_eq!(ask(&out.join("far.md").to_string_lossy(), &[]), [format!("{}|far.md", out.to_string_lossy())]);
        // Another folder that came up in the work, by itself or through a file below it.
        std::fs::create_dir_all(out.join("my hunt/reports")).unwrap(); std::fs::create_dir_all(out.join("my hunt/poc/repro")).unwrap();
        for f in ["my hunt/reports/mail.md", "my hunt/poc/run.py"] { std::fs::write(out.join(f), "x").unwrap() }
        let (hunt, run) = (out.join("my hunt").to_string_lossy().to_string(), out.join("my hunt/poc/run.py").to_string_lossy().to_string());
        for seen in [&hunt, &format!("{hunt}\\"), &run] {
            assert_eq!(ask("reports\\mail.md", &[seen]), [own(&format!("{hunt}/reports|mail.md"))]);
            assert_eq!(ask("poc\\repro\\", &[seen]), [own(&format!("{hunt}/poc/repro|"))]);
        }
        assert_eq!(ask(&format!("{hunt}\\"), &[]), [format!("{hunt}|")]);
        assert_eq!(ask("docs/", &[]), [own(&format!("{root}/docs|"))]);
        assert!(ask("reports/mail.md", &[]).is_empty());
    }
    #[test]
    fn a_renamed_or_moved_folder_is_found_by_its_files() {
        let d = temp();
        let (all, d) = (d.clone(), d.join("dev"));
        let make = |p: &str| { let f = d.join(p); std::fs::create_dir_all(f.parent().unwrap()).unwrap(); std::fs::write(f, "x").unwrap() };
        for f in ["new-name/src/a.ts", "new-name/src/b.ts", "other/src/a.ts", "empty/readme", "group/old/x", "new-name/sub/c.ts"] { make(f) }
        let at = |p: &str| d.join(p).to_string_lossy().into_owned();
        let ask = |p: &str, files: &[&str]| find_moved_now(&at(p), &files.iter().map(|f| f.to_string()).collect::<Vec<_>>()).into_iter().map(|m| (m.folder.replace(&at(""), "").replace('\\', "/"), m.found)).collect::<Vec<_>>();
        assert_eq!(ask("old", &["src/a.ts", "src/b.ts", "../secret", "C:/x"]), [("new-name".into(), 2), ("other".into(), 1), ("group/old".into(), 0)]);
        assert_eq!(ask("gone/sub", &["c.ts"]), [("new-name/sub".into(), 1)]);
        assert!(ask("other", &["src/a.ts"]).is_empty(), "it is still there");
        assert!(find_moved_now("//127.0.0.1/c$/x", &[]).is_empty());
        std::fs::remove_dir_all(all).unwrap();
    }
    #[test]
    fn notes_follow_a_folder_but_replace_nothing() {
        let d = temp(); let (a, b) = (d.join("a"), d.join("b"));
        std::fs::create_dir_all(&a).unwrap(); std::fs::write(a.join("MEMORY.md"), "old").unwrap();
        assert_eq!(copy_notes(&a, &b), 1);
        std::fs::write(b.join("MEMORY.md"), "new").unwrap();
        assert_eq!((copy_notes(&a, &b), std::fs::read_to_string(b.join("MEMORY.md")).unwrap()), (0, "new".into()));
        assert!(project("C:\\dev\\my app_이름").unwrap().ends_with("C--dev-my-app---"));
        std::fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn files_outside_the_folder_and_binaries_are_refused() {
        let d = temp(); std::fs::create_dir(d.join("in")).unwrap();
        std::fs::write(d.join("secret.txt"), "x").unwrap();
        std::fs::write(d.join("in/pic"), [1, 0, 2]).unwrap();
        let f = d.join("in").to_string_lossy().into_owned();
        assert!(read_file(f.clone(), "../secret.txt".into()).unwrap_err().contains("outside"));
        assert!(read_file(f, "pic".into()).unwrap_err().contains("text file"));
        std::fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn commands_report_output_and_errors() {
        let d = temp(); let f = d.to_string_lossy().into_owned();
        std::fs::write(d.join("utf8.txt"), "한글\n").unwrap();
        let show = if cfg!(windows) { "echo \"a b\"& type utf8.txt" } else { "echo '\"a b\"'; cat utf8.txt" };
        assert_eq!(run_command_now(f.clone(), show.into()).unwrap().replace("\r\n", "\n"), "\"a b\"\n한글\n");
        // cmd itself writes ?? when Windows' code page has no Korean, as on an English system.
        assert!(["한글", "??"].contains(&run_command_now(f.clone(), "echo 한글".into()).unwrap().trim()));
        assert!(!run_command_now(f, "no-such-program-here".into()).unwrap().is_empty());
        std::fs::remove_dir_all(d).unwrap();
    }
}
