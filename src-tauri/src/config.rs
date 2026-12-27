//! Claude Code's default settings, in its own settings files. Only the settings listed here can be read or changed.

use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

const KEYS: [&str; 9] = ["model", "effortLevel", "permissions.defaultMode", "outputStyle", "language", "autoMemoryEnabled", "remoteControlAtStartup", "cleanupPeriodDays", "attribution"];

/// Claude Code saves effort for each model: `modelSettings.<model>.effortLevel`. `skillOverrides.<skill>` hides a skill.
fn known(key: &str) -> bool {
    KEYS.contains(&key) || key.strip_prefix("skillOverrides.").is_some_and(|s| !s.is_empty() && !s.contains('.')) || key.strip_prefix("modelSettings.").and_then(|k| k.strip_suffix(".effortLevel")).is_some_and(|m| m.starts_with("claude-") && !m.contains('.'))
}

/// Settings for one folder go to the file that Claude Code keeps for you alone, not the one shared through Git.
pub fn file(folder: Option<&str>) -> Result<PathBuf, String> {
    match folder {
        None => Ok(crate::config_dir().join("settings.json")),
        Some(f) if crate::is_dir(f) => Ok(Path::new(f).join(".claude").join("settings.local.json")),
        Some(f) => Err(format!("{f} no longer exists.")),
    }
}

pub fn load(path: &Path) -> Result<Map<String, Value>, String> {
    let text = match std::fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Map::new()),
        Err(e) => return Err(format!("{}: {e}", path.display())),
    };
    let text = text.trim_start_matches('\u{feff}');
    if text.trim().is_empty() { return Ok(Map::new()) }
    // Never replace a file that can't be read: it may hold settings that a repair would keep.
    serde_json::from_str(text).map_err(|e| format!("{} isn’t valid JSON, so Muntin left it alone: {e}", path.display()))
}

fn pick(all: &Map<String, Value>) -> Value {
    let all = Value::Object(all.clone());
    let models = all["modelSettings"].as_object().into_iter().flat_map(|m| m.keys()).map(|m| format!("modelSettings.{m}.effortLevel")).filter(|k| known(k));
    let skills = all["skillOverrides"].as_object().into_iter().flat_map(|m| m.keys()).map(|s| format!("skillOverrides.{s}")).filter(|k| known(k));
    KEYS.iter().map(|k| k.to_string()).chain(models).chain(skills).filter_map(|k| { let v = k.split('.').try_fold(&all, |v, part| v.get(part))?.clone(); Some((k, v)) }).collect::<Map<_, _>>().into()
}

fn change(all: &mut Map<String, Value>, key: &str, value: Value) -> Result<(), String> {
    let Some((group, name)) = key.split_once('.') else {
        if value.is_null() { all.shift_remove(key); } else { all.insert(key.into(), value); }
        return Ok(())
    };
    if value.is_null() && !all.contains_key(group) { return Ok(()) }
    let inner = all.entry(group).or_insert_with(|| json!({})).as_object_mut().ok_or(format!("“{group}” in the settings file isn’t what Muntin expected."))?;
    change(inner, name, value)?;
    if inner.is_empty() { all.shift_remove(group); }
    Ok(())
}

pub fn save(path: &Path, all: &Map<String, Value>) -> Result<(), String> {
    let fail = |e: std::io::Error| format!("{}: {e}", path.display());
    // A settings file may be a link into a folder of dotfiles, which should stay a link.
    let real = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let dir = real.parent().ok_or("No folder for the settings file.")?;
    std::fs::create_dir_all(dir).map_err(fail)?;
    let new = dir.join(format!(".settings-{}.tmp", uuid::Uuid::new_v4()));
    let text = serde_json::to_string_pretty(all).map_err(|e| e.to_string())? + "\n";
    // Written beside it and then moved, so that Claude Code never reads half a file.
    std::fs::write(&new, text).and_then(|_| std::fs::rename(&new, &real)).map_err(|e| { let _ = std::fs::remove_file(&new); fail(e) })
}

/// What each file says: `user` for every folder, `shared` and `folder` for this one. The last one that has a value wins.
#[tauri::command(async)]
pub fn read_config(folder: Option<String>) -> Result<Value, String> {
    let mut out = json!({ "user": pick(&load(&file(None)?)?), "shared": {}, "folder": {} });
    if let Some(f) = folder.filter(|f| crate::is_dir(f)) {
        out["shared"] = pick(&load(&Path::new(&f).join(".claude").join("settings.json"))?);
        out["folder"] = pick(&load(&file(Some(&f))?)?);
    }
    Ok(out)
}

/// One change at a time, so that none is lost.
pub static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Changes one setting and leaves the rest of the file as it is. `null` goes back to the default.
#[tauri::command(async)]
pub fn write_config(folder: Option<String>, key: String, value: Value) -> Result<(), String> {
    if !known(&key) { return Err(format!("Muntin doesn’t change “{key}”.")) }
    let _one = ONE.lock().unwrap();
    let path = file(folder.as_deref())?;
    let mut all = load(&path)?;
    change(&mut all, &key, value)?;
    save(&path, &all)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_setting_changes_and_the_rest_stays() {
        let dir = std::env::temp_dir().join(format!("muntin-config-{}", uuid::Uuid::new_v4()));
        let path = dir.join("settings.json");
        assert!(load(&path).unwrap().is_empty());
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&path, "\u{feff}{\"zeta\":1,\"permissions\":{\"allow\":[\"Bash(ls)\"]},\"model\":\"opus\",\"alpha\":{\"b\":2,\"a\":1}}").unwrap();
        let mut all = load(&path).unwrap();
        change(&mut all, "permissions.defaultMode", json!("plan")).unwrap();
        change(&mut all, "model", Value::Null).unwrap();
        save(&path, &all).unwrap();
        let text = std::fs::read_to_string(&path).unwrap();
        assert_eq!(text.split_whitespace().collect::<String>(), "{\"zeta\":1,\"permissions\":{\"allow\":[\"Bash(ls)\"],\"defaultMode\":\"plan\"},\"alpha\":{\"b\":2,\"a\":1}}");
        assert_eq!(pick(&load(&path).unwrap()), json!({ "permissions.defaultMode": "plan" }));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn everything_the_window_offers_can_be_saved() {
        let list = include_str!("../../src/lib/settings.svelte.ts").split_once("claudeSettings: ClaudeSetting[] = [").unwrap().1.split_once("\n]").unwrap().0;
        let keys: Vec<&str> = list.split("{ key: '").skip(1).map(|s| s.split('\'').next().unwrap()).collect();
        assert_eq!(keys.len(), KEYS.len());
        for k in keys { assert!(known(k), "{k}") }
    }
    #[test]
    fn effort_is_saved_beside_what_a_model_already_has() {
        let Value::Object(mut all) = json!({ "modelSettings": { "claude-a": { "autoCompactWindow": 1 } } }) else { unreachable!() };
        change(&mut all, "modelSettings.claude-a.effortLevel", json!("low")).unwrap();
        change(&mut all, "modelSettings.claude-b.effortLevel", json!("high")).unwrap();
        assert_eq!(pick(&all), json!({ "modelSettings.claude-a.effortLevel": "low", "modelSettings.claude-b.effortLevel": "high" }));
        change(&mut all, "modelSettings.claude-a.effortLevel", Value::Null).unwrap();
        change(&mut all, "modelSettings.claude-b.effortLevel", Value::Null).unwrap();
        assert_eq!(Value::Object(all.clone()), json!({ "modelSettings": { "claude-a": { "autoCompactWindow": 1 } } }));
        change(&mut all, "skillOverrides.x:tidy", json!("off")).unwrap();
        assert_eq!(pick(&all), json!({ "skillOverrides.x:tidy": "off" }));
        assert!(!known("hooks") && !known("modelSettings.claude-a.maxEffortLevel") && !known("permissions.allow"));
    }
    #[test]
    fn an_emptied_group_goes_and_a_broken_file_is_refused() {
        let mut all = Map::new();
        change(&mut all, "permissions.defaultMode", Value::Null).unwrap();
        change(&mut all, "permissions.defaultMode", json!("auto")).unwrap();
        change(&mut all, "permissions.defaultMode", Value::Null).unwrap();
        assert!(all.is_empty());
        let path = std::env::temp_dir().join(format!("muntin-broken-{}.json", uuid::Uuid::new_v4()));
        std::fs::write(&path, "{ \"model\": \"opus\", // mine\n }").unwrap();
        assert!(load(&path).unwrap_err().contains("left it alone"));
        std::fs::remove_file(path).unwrap();
    }
}
