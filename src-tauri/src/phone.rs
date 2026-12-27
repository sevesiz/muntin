//! Muntin on the phone: a small web server that only the user's own Tailscale network reaches.
//! The window knows the conversations. This passes a phone's questions on to it, after checking who asks.
use axum::{
    body::Bytes,
    extract::{ConnectInfo, Query, Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{ipc::Channel, AppHandle, Manager};
use tokio::sync::{oneshot, watch};

const PORT: u16 = 7468;
const COOKIE: &str = "muntin";
/// A code can be used once, and not for long.
const CODE_LIFE: Duration = Duration::from_secs(300);
const TRIES: u8 = 5;
/// How long a phone's question for news stays open before it asks again.
const HOLD: Duration = Duration::from_secs(25);
const MAX_FILE: u64 = 60_000_000;
const MAX_TEXT: usize = 2_000_000;

#[derive(Serialize, Deserialize, Clone)]
struct Device { id: String, name: String, /// Only a hash of its key is kept.
    key: String, added: u64, used: u64,
    /// It may also reply and answer requests. Only the computer can turn this on.
    #[serde(default)] act: bool }
struct Code { hash: String, at: Instant, tries: u8 }

pub struct Phone(Arc<Shared>);
struct Shared {
    file: Mutex<Option<PathBuf>>,
    devices: Mutex<Vec<Device>>,
    code: Mutex<Option<Code>>,
    /// The window that answers, and what it still has to answer.
    window: Mutex<Option<Channel<Value>>>,
    asked: Mutex<HashMap<String, oneshot::Sender<Value>>>,
    /// What the overview shows. The number changes with it.
    state: watch::Sender<(u64, String)>,
    running: Mutex<Option<(SocketAddr, tauri::async_runtime::JoinHandle<()>)>>,
    app: Mutex<Option<AppHandle>>,
}
impl Default for Phone {
    fn default() -> Self {
        Self(Arc::new(Shared {
            file: Mutex::default(), devices: Mutex::default(), code: Mutex::default(), window: Mutex::default(), asked: Mutex::default(),
            // Never the same number as before a restart.
            state: watch::Sender::new((now(), String::new())), running: Mutex::default(), app: Mutex::default(),
        }))
    }
}

fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64) }
fn hash(text: &str) -> String { Sha256::digest(text.as_bytes()).iter().map(|b| format!("{b:02x}")).collect() }
/// 244 random bits.
fn secret() -> String { format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple()) }

struct Who { name: String, act: bool }
impl Shared {
    fn save(&self) {
        let Some(file) = self.file.lock().unwrap().clone() else { return };
        // Held until it is written, so an older list never replaces one from which a right was just taken.
        let list = self.devices.lock().unwrap();
        let new = file.with_extension("new");
        if let Err(e) = serde_json::to_vec_pretty(&*list).map_err(std::io::Error::from).and_then(|t| std::fs::write(&new, t)).and_then(|()| std::fs::rename(&new, &file)) { eprintln!("phone devices: {e}") }
    }
    fn tell(&self, v: Value) -> bool { self.window.lock().unwrap().as_ref().is_some_and(|w| w.send(v).is_ok()) }
    /// The device whose key came with a request.
    fn who(&self, headers: &HeaderMap) -> Option<Who> {
        let key = headers.get_all(header::COOKIE).iter().filter_map(|c| c.to_str().ok()).flat_map(|c| c.split(';')).find_map(|c| c.trim().strip_prefix(COOKIE)?.strip_prefix('='))?;
        // Compared as hashes, so how long it takes says nothing about the key.
        let key = hash(key);
        let mut list = self.devices.lock().unwrap();
        let d = list.iter_mut().find(|d| d.key == key)?;
        let (who, stale) = (Who { name: d.name.clone(), act: d.act }, now().saturating_sub(d.used) > 600_000);
        d.used = now();
        drop(list);
        if stale { self.save() }
        Some(who)
    }
    /// Trades the code from the screen for a key.
    fn pair(&self, code: &str, name: &str) -> Option<(Device, String)> {
        let mut c = self.code.lock().unwrap();
        let open = c.as_mut()?;
        if open.at.elapsed() > CODE_LIFE || open.tries >= TRIES { *c = None; return None }
        if open.hash != hash(code) { open.tries += 1; return None }
        *c = None;
        let (key, name) = (secret(), name.chars().filter(|c| !c.is_control()).take(40).collect::<String>());
        let d = Device { id: uuid::Uuid::new_v4().to_string(), name: if name.trim().is_empty() { "Phone".into() } else { name.trim().into() }, key: hash(&key), added: now(), used: now(), act: false };
        self.devices.lock().unwrap().push(d.clone());
        self.save();
        Some((d, key))
    }
    async fn ask(&self, mut v: Value) -> Result<Value, StatusCode> {
        let id = uuid::Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();
        v["id"] = json!(id);
        self.asked.lock().unwrap().insert(id.clone(), tx);
        let sent = self.tell(v);
        let got = if sent { tokio::time::timeout(Duration::from_secs(20), rx).await.ok().and_then(Result::ok) } else { None };
        self.asked.lock().unwrap().remove(&id);
        got.ok_or(StatusCode::GATEWAY_TIMEOUT)
    }
}

/// Tailscale's program knows whether it is connected and which address is its own. Guessing from the address alone could pick an internet provider's.
fn tailscale() -> Result<(Ipv4Addr, String), String> {
    let name = if cfg!(windows) { "tailscale.exe" } else { "tailscale" };
    let mut places: Vec<PathBuf> = std::env::var_os("ProgramFiles").map(|p| PathBuf::from(p).join("Tailscale").join(name)).into_iter().collect();
    places.push("/Applications/Tailscale.app/Contents/MacOS/Tailscale".into());
    places.extend(std::env::var_os("PATH").iter().flat_map(std::env::split_paths).filter(|d| d.is_absolute()).map(|d| d.join(name)));
    let exe = places.into_iter().find(|p| p.is_file()).ok_or("missing")?;
    let out = crate::quiet(std::process::Command::new(exe).args(["status", "--json", "--peers=false"])).output().map_err(|e| e.to_string())?;
    read_status(&serde_json::from_slice(&out.stdout).map_err(|_| "off")?)
}
fn read_status(v: &Value) -> Result<(Ipv4Addr, String), String> {
    if v["BackendState"] != "Running" { return Err("off".into()) }
    let ip = v["Self"]["TailscaleIPs"].as_array().into_iter().flatten().filter_map(|i| i.as_str()?.parse().ok()).find(ours).ok_or("off")?;
    Ok((ip, v["Self"]["HostName"].as_str().unwrap_or("This computer").into()))
}
/// 100.64.0.0/10, where Tailscale's addresses are.
fn ours(ip: &Ipv4Addr) -> bool { ip.octets()[0] == 100 && ip.octets()[1] & 0xc0 == 64 }

#[derive(Serialize)]
pub struct Info { address: String, computer: String }

/// Opens the server. Errors: `missing` and `off` for Tailscale, `busy` when another window already has it.
#[tauri::command]
pub async fn phone_start(app: AppHandle, on_ask: Channel<Value>) -> Result<Info, String> {
    let shared = app.state::<Phone>().0.clone();
    let (ip, computer) = crate::apart(tailscale).await?;
    let addr = SocketAddr::new(IpAddr::V4(ip), PORT);
    let info = Info { address: addr.to_string(), computer };
    *shared.window.lock().unwrap() = Some(on_ask);
    // The page of this window was loaded again, or Tailscale has the same address as before.
    if shared.running.lock().unwrap().as_ref().is_some_and(|(a, h)| *a == addr && !h.inner().is_finished()) { return Ok(info) }
    stop(&shared);
    let file = crate::link::data_dir(&app)?.join("phone.json");
    *shared.devices.lock().unwrap() = std::fs::read(&file).ok().and_then(|t| serde_json::from_slice(&t).ok()).unwrap_or_default();
    *shared.file.lock().unwrap() = Some(file);
    *shared.app.lock().unwrap() = Some(app);
    let listener = tokio::net::TcpListener::bind(addr).await.map_err(|e| if e.kind() == std::io::ErrorKind::AddrInUse { "busy".into() } else { e.to_string() })?;
    let service = router(shared.clone(), addr).into_make_service_with_connect_info::<SocketAddr>();
    let task = tauri::async_runtime::spawn(async move { if let Err(e) = axum::serve(listener, service).await { eprintln!("phone: {e}") } });
    *shared.running.lock().unwrap() = Some((addr, task));
    Ok(info)
}
fn stop(shared: &Shared) {
    if let Some((_, task)) = shared.running.lock().unwrap().take() { task.abort() }
    *shared.code.lock().unwrap() = None;
}
#[tauri::command]
pub async fn phone_stop(app: AppHandle) {
    let shared = app.state::<Phone>().0.clone();
    stop(&shared);
    // What still waits gets no answer.
    *shared.window.lock().unwrap() = None;
    shared.state.send_replace((now(), String::new()));
}
/// The address with a fresh code in it. It replaces the one before.
#[tauri::command(async)]
pub fn phone_code(phone: tauri::State<'_, Phone>) -> Result<String, String> {
    let addr = phone.0.running.lock().unwrap().as_ref().map(|r| r.0).ok_or("off")?;
    let code = secret();
    *phone.0.code.lock().unwrap() = Some(Code { hash: hash(&code), at: Instant::now(), tries: 0 });
    // After #, so it is never part of a request or a log.
    Ok(format!("http://{addr}/#pair={code}"))
}
#[derive(Serialize)]
pub struct Known { id: String, name: String, added: u64, used: u64, act: bool }
#[tauri::command(async)]
pub fn phone_devices(phone: tauri::State<'_, Phone>) -> Vec<Known> { phone.0.devices.lock().unwrap().iter().map(|d| Known { id: d.id.clone(), name: d.name.clone(), added: d.added, used: d.used, act: d.act }).collect() }
/// Lets a device reply and answer requests, or only read.
#[tauri::command(async)]
pub fn phone_act(phone: tauri::State<'_, Phone>, id: String, on: bool) {
    if let Some(d) = phone.0.devices.lock().unwrap().iter_mut().find(|d| d.id == id) { d.act = on }
    phone.0.save();
    // It hears of it now.
    phone.0.state.send_modify(|s| s.0 += 1);
}
#[tauri::command(async)]
pub fn phone_remove(phone: tauri::State<'_, Phone>, id: String) {
    phone.0.devices.lock().unwrap().retain(|d| d.id != id);
    phone.0.save();
    // Its open question ends now instead of getting one more answer.
    phone.0.state.send_modify(|s| s.0 += 1);
}
/// What the overview shows now.
#[tauri::command(async)]
pub fn phone_push(phone: tauri::State<'_, Phone>, state: String) { phone.0.state.send_if_modified(|s| { let new = s.1 != state; if new { *s = (s.0 + 1, state) } new }); }
#[tauri::command(async)]
pub fn phone_reply(phone: tauri::State<'_, Phone>, id: String, answer: Value) { if let Some(tx) = phone.0.asked.lock().unwrap().remove(&id) { let _ = tx.send(answer); } }

#[derive(Clone)]
struct Site { shared: Arc<Shared>, addr: SocketAddr }

fn router(shared: Arc<Shared>, addr: SocketAddr) -> Router {
    let site = Site { shared, addr };
    let inside = Router::new()
        .route("/api/state", get(state))
        .route("/api/ask", post(question))
        .route("/api/file", get(file))
        .layer(middleware::from_fn_with_state(site.clone(), known));
    Router::new().route("/api/pair", post(pair)).merge(inside).fallback(get(page))
        .layer(axum::extract::DefaultBodyLimit::max(200_000))
        .layer(middleware::from_fn_with_state(site.clone(), guard)).with_state(site)
}

/// For every request: it comes from the Tailscale network, is meant for this address, and no other site sent it.
async fn guard(State(site): State<Site>, ConnectInfo(from): ConnectInfo<SocketAddr>, req: Request, next: Next) -> Response {
    let host = site.addr.to_string();
    let (origin, called) = {
        let text = |h: header::HeaderName| req.headers().get(h).and_then(|v| v.to_str().ok()).map(str::to_owned);
        (text(header::ORIGIN), text(header::HOST))
    };
    let near = match from.ip() { IpAddr::V4(ip) => ours(&ip) || ip.is_loopback() && site.addr.ip().is_loopback(), _ => false };
    let same = origin.is_none_or(|o| o == format!("http://{host}"));
    if !near || called.as_deref() != Some(&host) || !same { return StatusCode::FORBIDDEN.into_response() }
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    for (k, v) in [("x-content-type-options", "nosniff"), ("referrer-policy", "no-referrer"), ("x-frame-options", "DENY"), ("cross-origin-resource-policy", "same-origin")] { h.insert(k, HeaderValue::from_static(v)); }
    h.entry(header::CACHE_CONTROL).or_insert(HeaderValue::from_static("no-store"));
    h.entry(header::CONTENT_SECURITY_POLICY).or_insert(HeaderValue::from_static("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"));
    res
}
/// Everything about sessions is only for devices that were added on the computer.
async fn known(State(site): State<Site>, req: Request, next: Next) -> Response {
    if site.shared.who(req.headers()).is_none() { return StatusCode::UNAUTHORIZED.into_response() }
    next.run(req).await
}

#[derive(Deserialize)]
struct Pairing { code: String, #[serde(default)] name: String }
async fn pair(State(site): State<Site>, Json(p): Json<Pairing>) -> Response {
    let Some((device, key)) = site.shared.pair(&p.code, &p.name) else { return StatusCode::FORBIDDEN.into_response() };
    site.shared.tell(json!({ "what": "paired", "name": device.name }));
    // Only this server gets it back, and no script can read it.
    let cookie = format!("{COOKIE}={key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000");
    ([(header::SET_COOKIE, cookie)], StatusCode::NO_CONTENT).into_response()
}

#[derive(Deserialize)]
struct After { after: Option<u64>, /// The session that is on the phone's screen.
    open: Option<String> }
/// The overview, as soon as it differs from what the phone has.
async fn state(State(site): State<Site>, Query(q): Query<After>, headers: HeaderMap) -> Response {
    site.shared.tell(json!({ "what": "here", "open": q.open }));
    let mut news = site.shared.state.subscribe();
    let ready = |s: &(u64, String)| Some(s.0) != q.after && !s.1.is_empty();
    let got = tokio::time::timeout(HOLD, news.wait_for(ready)).await.ok().and_then(Result::ok).map(|s| s.clone());
    // It may have been removed while it waited.
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    match got { Some((n, s)) => ([(header::CONTENT_TYPE, "application/json")], format!(r#"{{"n":{n},"act":{},"state":{s}}}"#, who.act)).into_response(), None => StatusCode::NO_CONTENT.into_response() }
}
async fn question(State(site): State<Site>, headers: HeaderMap, Json(mut v): Json<Value>) -> Response {
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    if !v.is_object() { return StatusCode::BAD_REQUEST.into_response() }
    match v["what"].as_str() {
        Some("session" | "want" | "picture" | "find") => {}
        Some("send" | "answer") if who.act => {}
        Some("send" | "answer") => return StatusCode::FORBIDDEN.into_response(),
        _ => return StatusCode::BAD_REQUEST.into_response(),
    }
    // Whatever the phone wrote there.
    v["by"] = json!(who.name);
    match site.shared.ask(v).await { Ok(a) => Json(a).into_response(), Err(e) => e.into_response() }
}

/// A file that a conversation names. The window decides which file on disk that is, if any.
async fn file(State(site): State<Site>, Query(q): Query<HashMap<String, String>>) -> Response {
    let place = match site.shared.ask(json!({ "what": "place", "session": q.get("session"), "name": q.get("name"), "pick": q.get("pick") })).await { Ok(p) => p, Err(e) => return e.into_response() };
    let (Some(folder), Some(path)) = (place["folder"].as_str().map(str::to_owned), place["path"].as_str().map(str::to_owned)) else { return StatusCode::NOT_FOUND.into_response() };
    let name = Path::new(&path).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    match crate::apart(move || crate::files::bytes(&folder, &path, MAX_FILE)).await {
        Ok(b) => serve_file(&name, b, q.contains_key("save")),
        Err(e) => (StatusCode::UNPROCESSABLE_ENTITY, e).into_response(),
    }
}
fn serve_file(name: &str, bytes: Vec<u8>, save: bool) -> Response {
    let end = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    let (kind, mime) = match end.as_str() {
        "png" => ("image", "image/png"), "jpg" | "jpeg" => ("image", "image/jpeg"), "gif" => ("image", "image/gif"), "webp" => ("image", "image/webp"),
        "avif" => ("image", "image/avif"), "bmp" => ("image", "image/bmp"), "ico" => ("image", "image/x-icon"), "svg" => ("image", "image/svg+xml"),
        "pdf" => ("pdf", "application/pdf"),
        // Never as a page: a file's scripts would run with this device's access.
        _ if bytes.len() <= MAX_TEXT && !bytes.contains(&0) && std::str::from_utf8(&bytes).is_ok() => ("text", "text/plain; charset=utf-8"),
        _ => ("other", "application/octet-stream"),
    };
    let mut res = Response::new(axum::body::Body::from(Bytes::from(bytes)));
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static(mime));
    h.insert("x-kind", HeaderValue::from_static(kind));
    if kind != "pdf" { h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; style-src 'unsafe-inline'; sandbox")); }
    let how = if save || kind == "other" { "attachment" } else { "inline" };
    let escaped: String = name.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    if let Ok(v) = HeaderValue::from_str(&format!("{how}; filename*=UTF-8''{escaped}")) { h.insert(header::CONTENT_DISPOSITION, v); }
    res
}

/// The page itself. It holds nothing private, so it needs no key.
async fn page(State(site): State<Site>, req: Request) -> Response {
    let path = req.uri().path().trim_start_matches('/').to_owned();
    if path == "manifest.webmanifest" {
        let m = json!({ "name": "Muntin", "short_name": "Muntin", "start_url": "/", "display": "standalone", "background_color": "#ffffff", "theme_color": "#ffffff", "icons": [{ "src": "/icon.png", "sizes": "512x512", "type": "image/png" }] });
        return ([(header::CONTENT_TYPE, "application/manifest+json")], m.to_string()).into_response();
    }
    if path == "icon.png" { return ([(header::CONTENT_TYPE, "image/png")], include_bytes!("../icons/icon.png").as_slice()).into_response() }
    let want = if path.is_empty() { "phone.html".to_owned() } else if path.starts_with("assets/") { path.clone() } else { return StatusCode::NOT_FOUND.into_response() };
    let Some(app) = site.shared.app.lock().unwrap().clone() else { return StatusCode::NOT_FOUND.into_response() };
    let Some(a) = app.asset_resolver().get(want) else { return StatusCode::NOT_FOUND.into_response() };
    let mut res = a.bytes.into_response();
    if let Ok(v) = HeaderValue::from_str(&a.mime_type) { res.headers_mut().insert(header::CONTENT_TYPE, v); }
    // Their names change with their contents.
    if !path.is_empty() { res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=31536000, immutable")); }
    res
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::future::IntoFuture;
    use std::io::{Read, Write};

    #[test]
    fn only_an_address_of_a_connected_tailscale_is_used() {
        let status = |state: &str, ip: &str| read_status(&json!({ "BackendState": state, "Self": { "HostName": "Desk", "TailscaleIPs": ["fd7a::1", ip] } }));
        assert_eq!(status("Running", "100.101.1.2").unwrap(), (Ipv4Addr::new(100, 101, 1, 2), "Desk".into()));
        assert!(status("Stopped", "100.101.1.2").is_err());
        for ip in ["100.10.1.2", "100.128.0.1", "192.168.0.2", "0.0.0.0"] { assert!(status("Running", ip).is_err(), "{ip}") }
    }

    #[test]
    fn a_code_works_once_and_not_after_many_tries() {
        let p = Phone::default().0;
        let set = |c: &str, at: Instant| *p.code.lock().unwrap() = Some(Code { hash: hash(c), at, tries: 0 });
        assert!(p.pair("a", "x").is_none());
        set("a", Instant::now());
        let (d, key) = p.pair("a", " My\n phone ").unwrap();
        assert_eq!(d.name, "My phone");
        assert!(!d.act, "a new phone only reads");
        assert!(!serde_json::to_string(&d).unwrap().contains(&key), "the key itself is never kept");
        assert!(p.pair("a", "x").is_none());
        set("b", Instant::now());
        for _ in 0..TRIES { assert!(p.pair("c", "x").is_none()) }
        assert!(p.pair("b", "x").is_none());
        if let Some(old) = Instant::now().checked_sub(CODE_LIFE + Duration::from_secs(1)) { set("d", old); assert!(p.pair("d", "x").is_none()) }
        let with = |c: String| { let mut h = HeaderMap::new(); h.insert(header::COOKIE, c.parse().unwrap()); p.who(&h).map(|w| w.name) };
        assert_eq!(with(format!("other=1; muntin={key}")), Some("My phone".into()));
        assert_eq!(with(format!("xmuntin={key}")), None);
        assert_eq!(with("muntin=".into()), None);
    }

    #[test]
    fn a_file_is_never_served_as_a_page() {
        let kind = |n: &str, b: &[u8]| { let r = serve_file(n, b.to_vec(), false); (r.headers()["x-kind"].to_str().unwrap().to_owned(), r.headers()[header::CONTENT_TYPE].to_str().unwrap().to_owned(), r.headers()[header::CONTENT_DISPOSITION].to_str().unwrap().to_owned()) };
        assert_eq!(kind("a.html", b"<script>"), ("text".into(), "text/plain; charset=utf-8".into(), "inline; filename*=UTF-8''a.html".into()));
        assert_eq!(kind("a.zip", &[1, 0, 2]).2, "attachment; filename*=UTF-8''a.zip");
        assert_eq!(kind("가 \"b\".PNG", b"x").2, "inline; filename*=UTF-8''%EA%B0%80%20%22b%22.PNG");
        assert!(serve_file("a.svg", b"<svg/>".to_vec(), false).headers()[header::CONTENT_SECURITY_POLICY].to_str().unwrap().contains("sandbox"));
    }

    /// Talks to a real server on this computer.
    #[test]
    fn strangers_get_nothing() {
        let p = Phone::default().0;
        let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap();
        let listener = rt.block_on(tokio::net::TcpListener::bind("127.0.0.1:0")).unwrap();
        let addr = listener.local_addr().unwrap();
        rt.spawn(axum::serve(listener, router(p.clone(), addr).into_make_service_with_connect_info::<SocketAddr>()).into_future());
        let say = |head: &str, host: &str, more: &str, body: &str| {
            let mut s = std::net::TcpStream::connect(addr).unwrap();
            write!(s, "{head} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{more}\r\n{body}", body.len()).unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        let (host, code) = (addr.to_string(), |r: &str| r[9..12].to_owned());
        for path in ["GET /api/state", "GET /api/file?session=a&name=b"] { assert_eq!(code(&say(path, &host, "", "")), "401") }
        assert_eq!(code(&say("POST /api/ask", &host, "", "{}")), "401");
        assert_eq!(code(&say("POST /api/pair", &host, "", r#"{"code":"x"}"#)), "403");
        *p.code.lock().unwrap() = Some(Code { hash: hash("x"), at: Instant::now(), tries: 0 });
        // Another site, or another name for this address, can't use the code either.
        assert_eq!(code(&say("POST /api/pair", "evil.example", "", r#"{"code":"x"}"#)), "403");
        assert_eq!(code(&say("POST /api/pair", &host, "Origin: http://evil.example\r\n", r#"{"code":"x"}"#)), "403");
        let got = say("POST /api/pair", &host, "", r#"{"code":"x","name":"P"}"#);
        assert_eq!(code(&got), "204");
        let line = got.lines().find(|l| l.to_lowercase().starts_with("set-cookie:")).unwrap();
        assert!(line.contains("HttpOnly") && line.contains("SameSite=Strict"));
        let cookie = format!("Cookie: {}\r\n", line.split_once(": ").unwrap().1.split(';').next().unwrap());
        p.state.send_replace((7, r#"{"a":1}"#.into()));
        assert!(say("GET /api/state?after=3", &host, &cookie, "").ends_with(r#"{"n":7,"act":false,"state":{"a":1}}"#));
        // Nothing answers without a window, and a phone can't ask what only the server may.
        assert_eq!(code(&say("POST /api/ask", &host, &cookie, r#"{"what":"session"}"#)), "504");
        assert_eq!(code(&say("POST /api/ask", &host, &cookie, r#"{"what":"place"}"#)), "400");
        // It only reads until the computer allows more.
        for what in ["send", "answer"] {
            let ask = || code(&say("POST /api/ask", &host, &cookie, &format!(r#"{{"what":"{what}","session":"a"}}"#)));
            p.devices.lock().unwrap()[0].act = false;
            assert_eq!(ask(), "403");
            p.devices.lock().unwrap()[0].act = true;
            assert_eq!(ask(), "504");
        }
        // The window hears the name that this server knows.
        let (tx, rx) = std::sync::mpsc::channel();
        *p.window.lock().unwrap() = Some(Channel::new(move |b| { let _ = tx.send(b.deserialize::<Value>().unwrap()); Ok(()) }));
        let got = std::thread::scope(|s| {
            s.spawn(|| say("POST /api/ask", &host, &cookie, r#"{"what":"send","by":"The boss","id":"x"}"#));
            let v = rx.recv().unwrap();
            let _ = p.asked.lock().unwrap().remove(v["id"].as_str().unwrap()).unwrap().send(json!({}));
            v
        });
        assert_eq!((got["by"].as_str(), got["id"] == "x"), (Some("P"), false));
        p.devices.lock().unwrap().clear();
        assert_eq!(code(&say("GET /api/state", &host, &cookie, "")), "401");
    }
}
