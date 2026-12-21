//! The small editor, the Git view and command monitors.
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
    // Opening a folder must not run programs that its Git settings name.
    c.current_dir(folder).args(["-c", "core.quotepath=off", "-c", "core.fsmonitor=false"]).stdin(Stdio::null());
    crate::quiet(&mut c);
    c
}

#[tauri::command(async)]
pub fn list_files(folder: String) -> Result<Vec<String>, String> {
    if !crate::is_dir(&folder) { return Err(format!("{folder} no longer exists.")) }
    if let Ok(o) = git(&folder).args(["ls-files", "-coz", "--exclude-standard"]).output() {
        if o.status.success() {
            let mut files: Vec<String> = String::from_utf8_lossy(&o.stdout).split('\0').filter(|f| !f.is_empty()).take(MAX_LIST).map(str::to_owned).collect();
            files.sort();
            files.dedup();
            return Ok(files);
        }
    }
    let root = PathBuf::from(&folder);
    let (mut out, mut dirs) = (Vec::new(), vec![root.clone()]);
    while let Some(d) = dirs.pop() {
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_dir() {
                if !SKIP.contains(&e.file_name().to_string_lossy().as_ref()) { dirs.push(e.path()) }
            } else if kind.is_file() {
                if let Ok(p) = e.path().strip_prefix(&root) { out.push(p.to_string_lossy().replace('\\', "/")) }
            }
            if out.len() >= MAX_LIST { out.sort(); return Ok(out) }
        }
    }
    out.sort();
    Ok(out)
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

/// Fails with "changed" when the file is no longer the version that was opened.
#[tauri::command(async)]
pub fn write_file(folder: String, path: String, text: String, eol: String, bom: bool, expected: Option<String>) -> Result<String, String> {
    let file = inside(&folder, &path)?;
    if expected.is_some_and(|e| modified(&file).ok() != Some(e)) { return Err("changed".into()) }
    let mut out = if eol == "crlf" { text.replace('\n', "\r\n") } else { text };
    if bom { out.insert(0, '\u{feff}') }
    std::fs::write(&file, out).map_err(|e| e.to_string())?;
    modified(&file)
}

#[tauri::command(async)]
pub fn file_modified(folder: String, path: String) -> Result<String, String> { modified(&inside(&folder, &path)?) }

#[derive(Serialize)]
pub struct Changes { repo: bool, branch: String, diff: String, untracked: Vec<String>, cut: bool }

#[tauri::command(async)]
pub fn git_changes(folder: String) -> Result<Changes, String> {
    let run = |args: &[&str]| git(&folder).args(args).output().map(|o| (o.status.success(), String::from_utf8_lossy(&o.stdout).into_owned())).map_err(|_| "Git isn’t installed.".to_string());
    if !run(&["rev-parse", "--is-inside-work-tree"])?.0 { return Ok(Changes { repo: false, branch: String::new(), diff: String::new(), untracked: vec![], cut: false }) }
    let branch = run(&["branch", "--show-current"])?.1.trim().to_owned();
    // Before the first commit, compare with Git's empty tree.
    let base = if run(&["rev-parse", "--verify", "-q", "HEAD"])?.0 { "HEAD" } else { "4b825dc642cb6eb9a060e54bf8d69288fbee4904" };
    let mut diff = run(&["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--relative", base])?.1;
    let cut = diff.len() > MAX_OUTPUT;
    if cut { let mut at = MAX_OUTPUT; while !diff.is_char_boundary(at) { at -= 1 } diff.truncate(at) }
    let untracked = run(&["ls-files", "-oz", "--exclude-standard"])?.1.split('\0').filter(|f| !f.is_empty()).take(500).map(str::to_owned).collect();
    Ok(Changes { repo: true, branch, diff, untracked, cut })
}

/// Most tools write UTF-8. Those built into Windows use its older code page, such as 949 for Korean.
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
#[tauri::command(async)]
pub fn run_command(folder: String, command: String) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    if !crate::is_dir(&folder) { return Err(format!("{folder} no longer exists.")) }
    let mut c = Command::new("cmd");
    crate::quiet(&mut c).raw_arg(format!("/d /s /c \"{command}\"")).current_dir(&folder).stdin(Stdio::null());
    let (mut pipe, write) = std::io::pipe().map_err(|e| e.to_string())?;
    c.stdout(write.try_clone().map_err(|e| e.to_string())?).stderr(write);
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    drop(c); // Closes our end of the pipe, so reading ends when the command does.
    let reader = std::thread::spawn(move || {
        let (mut keep, mut buf) = (Vec::new(), [0u8; 8192]);
        while let Ok(n) = pipe.read(&mut buf) { if n == 0 { break } if keep.len() < 64_000 { keep.extend_from_slice(&buf[..n]) } }
        keep
    });
    let start = Instant::now();
    while child.try_wait().map_err(|e| e.to_string())?.is_none() {
        if start.elapsed() > Duration::from_secs(30) {
            // End what the command started too, not only cmd itself.
            let _ = crate::quiet(Command::new("taskkill").args(["/PID", &child.id().to_string(), "/T", "/F"])).output();
            let _ = child.wait();
            return Err("Stopped after 30 seconds.".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    Ok(reader.join().unwrap_or_default().split_inclusive(|b| *b == b'\n').map(decode).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf { let d = std::env::temp_dir().join(format!("muntin-test-{}", uuid::Uuid::new_v4())); std::fs::create_dir_all(&d).unwrap(); d }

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
        assert_eq!(run_command(f.clone(), "echo \"a b\"& type utf8.txt".into()).unwrap().replace("\r\n", "\n"), "\"a b\"\n한글\n");
        // cmd itself writes ?? when Windows' code page has no Korean, as on an English system.
        assert!(["한글", "??"].contains(&run_command(f.clone(), "echo 한글".into()).unwrap().trim()));
        assert!(!run_command(f, "no-such-program-here".into()).unwrap().is_empty());
        std::fs::remove_dir_all(d).unwrap();
    }
}
