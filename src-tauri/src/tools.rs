//! Tools and skills that let Claude use this window. Both are added on the command line of the sessions
//! that Muntin starts, so nothing is written to the user's Claude Code settings.

use crate::hook;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;

/// Changing only what is on screen, these run without a permission prompt.
const NAMES: [&str; 6] = ["show_file", "show_changes", "list_sessions", "add_todos", "suggest_sessions", "notify"];

const PLUGIN: [(&str, &str); 5] = [
    (".claude-plugin/plugin.json", include_str!("../plugin/.claude-plugin/plugin.json")),
    ("skills/window/SKILL.md", include_str!("../plugin/skills/window/SKILL.md")),
    ("skills/split/SKILL.md", include_str!("../plugin/skills/split/SKILL.md")),
    ("skills/handoff/SKILL.md", include_str!("../plugin/skills/handoff/SKILL.md")),
    ("skills/tour/SKILL.md", include_str!("../plugin/skills/tour/SKILL.md")),
];

/// Writes the skills to Muntin's own data folder.
pub fn write_plugin(dir: &Path) -> std::io::Result<()> {
    for (name, text) in PLUGIN {
        let file = dir.join(name);
        if std::fs::read_to_string(&file).is_ok_and(|old| old == text) { continue }
        std::fs::create_dir_all(file.parent().unwrap())?;
        std::fs::write(file, text)?;
    }
    Ok(())
}

pub fn allowed() -> Vec<String> { NAMES.iter().map(|n| format!("mcp__muntin__{n}")).collect() }

/// Claude Code fills in the variable, so the token never appears on a command line.
pub fn mcp_config(exe: &str) -> Value {
    json!({ "mcpServers": { "muntin": { "command": exe, "args": ["--tools"], "env": { (hook::ENV): format!("${{{}}}", hook::ENV) } } } })
}

fn list() -> Value {
    let text = |about: &str| json!({ "type": "string", "description": about });
    let tool = |name: &str, about: &str, properties: Value, required: &[&str]| json!({ "name": name, "description": about, "inputSchema": { "type": "object", "properties": properties, "required": required } });
    json!([
        tool("show_file", "Opens a file of this folder next to the conversation in the Muntin window.", json!({ "path": text("Path in this session's folder"), "line": { "type": "integer", "minimum": 1 }, "note": text("One sentence shown above the file") }), &["path"]),
        tool("show_changes", "Opens the uncommitted Git changes of this folder next to the conversation.", json!({}), &[]),
        tool("list_sessions", "Lists the user's other open Claude Code sessions: title, folder, status, current work and changed files.", json!({}), &[]),
        tool("add_todos", "Adds items to the user's to-do list for this folder.", json!({ "items": { "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": 20 } }), &["items"]),
        tool("suggest_sessions", "Offers new sessions in this folder to the user. They start only if the user presses Start.", json!({ "sessions": { "type": "array", "minItems": 1, "maxItems": 6, "items": { "type": "object", "required": ["title", "prompt"], "properties": {
            "title": text("A few words"), "prompt": text("The first message. The new session sees nothing else of this conversation."),
            "model": { "type": "string", "enum": ["fable", "opus", "sonnet", "haiku"], "description": "Leave out to use the user's default" },
            "worktree": { "type": "boolean", "description": "Work in its own Git worktree" } } } } }), &["sessions"]),
        tool("notify", "Shows the user a short message in Muntin.", json!({ "text": text("One or two sentences") }), &["text"]),
    ])
}

/// Answers one message of the Model Context Protocol. Notifications get no answer.
fn respond(msg: &Value, call: impl Fn(&Value) -> Result<String, String>) -> Option<Value> {
    let id = msg.get("id")?;
    let result = match msg["method"].as_str().unwrap_or("") {
        "initialize" => json!({ "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"), "capabilities": { "tools": {} }, "serverInfo": { "name": "muntin", "version": env!("CARGO_PKG_VERSION") } }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": list() }),
        "tools/call" => {
            let r = call(&msg["params"]);
            json!({ "isError": r.is_err(), "content": [{ "type": "text", "text": r.unwrap_or_else(|e| e) }] })
        }
        other => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("Unknown method {other}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

fn ask_window(params: &Value) -> Result<String, String> {
    let gone = || "The Muntin window didn’t answer.".to_string();
    let answer = hook::ask(json!({ "call": { "name": params["name"], "arguments": params["arguments"] } })).ok_or_else(gone)?;
    let answer: Value = serde_json::from_str(&answer).map_err(|_| gone())?;
    let text = answer["text"].as_str().unwrap_or_default().to_string();
    if answer["ok"] == true { Ok(text) } else { Err(text) }
}

/// `mtn --tools`: a tool server that Claude Code runs for one session, on standard input and output.
pub fn serve() {
    let mut out = std::io::stdout().lock();
    for line in BufReader::new(std::io::stdin()).lines() {
        let Ok(line) = line else { break };
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(answer) = respond(&msg, ask_window) {
            if writeln!(out, "{answer}").and_then(|_| out.flush()).is_err() { break }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_tool_server_follows_the_protocol() {
        let call = |p: &Value| if p["name"] == "notify" { Ok("Shown.".to_string()) } else { Err("No.".to_string()) };
        let ask = |m: Value| respond(&m, call);
        assert_eq!(ask(json!({ "id": 0, "method": "initialize", "params": { "protocolVersion": "2025-03-26" } })).unwrap()["result"]["protocolVersion"], "2025-03-26");
        assert!(ask(json!({ "method": "notifications/initialized" })).is_none());
        let tools = ask(json!({ "id": 1, "method": "tools/list" })).unwrap();
        let names: Vec<&str> = tools["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(names, NAMES);
        assert_eq!(ask(json!({ "id": "a", "method": "tools/call", "params": { "name": "notify" } })).unwrap()["result"]["isError"], false);
        assert_eq!(ask(json!({ "id": 2, "method": "tools/call", "params": { "name": "x" } })).unwrap()["result"]["isError"], true);
        assert_eq!(ask(json!({ "id": 3, "method": "nope" })).unwrap()["error"]["code"], -32601);
    }
    #[test]
    fn skills_have_the_header_claude_code_needs() {
        for (name, text) in PLUGIN.iter().filter(|(n, _)| n.ends_with(".md")) {
            let head = text.replace('\r', "");
            let head = head.strip_prefix("---\n").and_then(|t| t.split_once("\n---\n")).expect(name).0.to_string();
            assert!(head.contains(&format!("name: {}\n", name.split('/').nth(1).unwrap())) && head.contains("\ndescription: "), "{name}");
        }
    }
}
