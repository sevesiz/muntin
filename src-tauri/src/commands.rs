//! Skills and commands that the user, a project or a plugin adds to Claude Code, for the list behind "/".
use serde::Serialize;
use std::path::{Path, PathBuf};

const MAX: usize = 400;

#[derive(Serialize, Debug, PartialEq)]
pub struct Added { name: String, does: String }

/// One value from the header of a Markdown file. A block value gives its first line.
fn field(head: &str, key: &str) -> Option<String> {
    let mut lines = head.lines();
    let v = lines.find_map(|l| l.strip_prefix(key)?.strip_prefix(':'))?.trim();
    let v = if v.is_empty() || v.starts_with(['|', '>']) { lines.next().unwrap_or_default().trim() } else { v };
    let v = v.trim_matches(['"', '\'']);
    (!v.is_empty()).then(|| v.to_owned())
}

fn read(file: &Path, name: String, out: &mut Vec<Added>) {
    use std::io::Read;
    let mut text = Vec::new();
    if std::fs::File::open(file).and_then(|f| f.take(8192).read_to_end(&mut text)).is_err() { return }
    let text = String::from_utf8_lossy(&text).replace('\r', "");
    let head = text.strip_prefix("---\n").and_then(|t| t.split_once("\n---")).map_or("", |(h, _)| h);
    if field(head, "user-invocable").as_deref() == Some("false") || out.iter().any(|a| a.name == name) { return }
    let does = field(head, "description").unwrap_or_default().chars().take(160).collect();
    out.push(Added { name, does });
}

fn entries(dir: &Path) -> Vec<PathBuf> {
    let mut all: Vec<_> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    all.sort();
    all
}
fn stem(p: &Path) -> String { p.file_stem().unwrap_or_default().to_string_lossy().into_owned() }

/// `prefix` is empty, or a plugin's name and a colon.
fn scan(root: &Path, prefix: &str, out: &mut Vec<Added>) {
    for d in entries(&root.join("skills")) {
        let file = d.join("SKILL.md");
        if file.is_file() { read(&file, format!("/{prefix}{}", d.file_name().unwrap_or_default().to_string_lossy()), out) }
    }
    for f in entries(&root.join("commands")) {
        if f.is_dir() {
            for g in entries(&f) { if g.extension().is_some_and(|e| e == "md") { read(&g, format!("/{prefix}{}:{}", stem(&f), stem(&g)), out) } }
        } else if f.extension().is_some_and(|e| e == "md") { read(&f, format!("/{prefix}{}", stem(&f)), out) }
    }
}

fn plugins(config: &Path) -> Vec<(String, PathBuf)> {
    let json = |p: PathBuf| -> serde_json::Value { std::fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default() };
    let (list, settings) = (json(config.join("plugins").join("installed_plugins.json")), json(config.join("settings.json")));
    let Some(all) = list["plugins"].as_object() else { return vec![] };
    all.iter().filter(|(id, _)| settings["enabledPlugins"][id.as_str()] != false)
        .filter_map(|(id, at)| Some((id.split('@').next()?.to_owned(), PathBuf::from(at[0]["installPath"].as_str()?)))).collect()
}

#[tauri::command(async)]
pub fn list_commands(folder: String) -> Vec<Added> {
    let (mut out, config) = (vec![], crate::config_dir());
    if crate::is_dir(&folder) { scan(&Path::new(&folder).join(".claude"), "", &mut out) }
    scan(&config, "", &mut out);
    for (name, at) in plugins(&config) { scan(&at, &format!("{name}:"), &mut out) }
    out.truncate(MAX);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skills_and_commands_are_found_with_what_they_do() {
        let root = std::env::temp_dir().join(format!("muntin-commands-{}", uuid::Uuid::new_v4()));
        for (p, text) in [
            ("skills/hello/SKILL.md", "---\r\nname: hello\r\ndescription: \"Say hello\"\r\n---\r\nHi"),
            ("skills/quiet/SKILL.md", "---\ndescription: Hidden\nuser-invocable: false\n---\n"),
            ("commands/ship.md", "No header"),
            ("commands/db/reset.md", "---\ndescription: >\n  Empty the tables\n---\n"),
        ] {
            let f = root.join(p);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(f, text).unwrap();
        }
        let mut out = vec![];
        scan(&root, "x:", &mut out);
        let got: Vec<_> = out.iter().map(|a| (a.name.as_str(), a.does.as_str())).collect();
        assert_eq!(got, [("/x:hello", "Say hello"), ("/x:db:reset", "Empty the tables"), ("/x:ship", "")]);
        std::fs::remove_dir_all(root).unwrap();
    }
}
