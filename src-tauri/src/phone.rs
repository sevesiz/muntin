//! Muntin on the phone: a small web server that only the user's own Tailscale network reaches.
//! The window knows the conversations. This passes a phone's questions on to it, after checking who asks.
use crate::{push, tls};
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
const SECURE_PORT: u16 = 7469;
const COOKIE: &str = "muntin";
/// A code can be used once, and not for long.
const CODE_LIFE: Duration = Duration::from_secs(300);
const TRIES: u8 = 5;
/// How long a phone's question for news stays open before it asks again.
const HOLD: Duration = Duration::from_secs(25);
const MAX_FILE: u64 = 60_000_000;
/// The phone makes its pictures smaller than this.
const MAX_PICTURE: usize = 10_000_000;
const MOST_PICTURES: usize = 10;
const MAX_TEXT: usize = 2_000_000;

#[derive(Serialize, Deserialize, Clone)]
struct Device { id: String, name: String, /// Only a hash of its key is kept.
    key: String, added: u64, used: u64,
    /// It may also reply and answer requests. Only the computer can turn this on.
    #[serde(default)] act: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")] push: Option<Wish> }
/// How a device wants to be notified.
#[derive(Serialize, Deserialize, Clone)]
struct Wish { #[serde(flatten)] sub: push::Sub, /// Also when a session is done.
    #[serde(default)] done: bool }
struct Code { hash: String, at: Instant, tries: u8 }

/// The same page over HTTPS. Browsers allow notifications only there.
struct Secure { addr: SocketAddr, host: String, cert: Arc<Mutex<Arc<rustls::ServerConfig>>>, task: tauri::async_runtime::JoinHandle<()> }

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
    secure: Mutex<Option<Secure>>,
    signer: Mutex<Option<Arc<push::Signer>>>,
    app: Mutex<Option<AppHandle>>,
}
impl Default for Phone {
    fn default() -> Self {
        Self(Arc::new(Shared {
            file: Mutex::default(), devices: Mutex::default(), code: Mutex::default(), window: Mutex::default(), asked: Mutex::default(),
            // Never the same number as before a restart.
            state: watch::Sender::new((now(), String::new())), running: Mutex::default(), secure: Mutex::default(), signer: Mutex::default(), app: Mutex::default(),
        }))
    }
}

fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64) }
fn hash(text: &str) -> String { Sha256::digest(text.as_bytes()).iter().map(|b| format!("{b:02x}")).collect() }
/// Short enough to type: 60 random bits, for five tries within five minutes.
fn typed() -> String {
    let c: Vec<char> = uuid::Uuid::new_v4().as_bytes().iter().enumerate().filter(|(i, _)| ![6, 7, 8, 9].contains(i)).map(|(_, b)| b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[(b & 31) as usize] as char).collect();
    c.chunks(4).map(|p| p.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}
/// However it was typed.
fn plain(code: &str) -> String { code.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_uppercase()).collect() }
/// 244 random bits.
fn secret() -> String { format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple()) }

struct Who { id: String, name: String, act: bool }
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
        let (who, stale) = (Who { id: d.id.clone(), name: d.name.clone(), act: d.act }, now().saturating_sub(d.used) > 600_000);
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
        if open.hash != hash(&plain(code)) { open.tries += 1; return None }
        *c = None;
        let (key, name) = (secret(), name.chars().filter(|c| !c.is_control()).take(40).collect::<String>());
        let d = Device { id: uuid::Uuid::new_v4().to_string(), name: if name.trim().is_empty() { "Phone".into() } else { name.trim().into() }, key: hash(&key), added: now(), used: now(), act: false, push: None };
        self.devices.lock().unwrap().push(d.clone());
        self.save();
        Some((d, key))
    }
    /// Made when a phone first wants notifications. Every phone's wish holds only for this key.
    fn signer(&self) -> Result<Arc<push::Signer>, String> {
        let mut s = self.signer.lock().unwrap();
        if let Some(s) = s.as_ref() { return Ok(s.clone()) }
        let file = self.file.lock().unwrap().clone().ok_or("off")?.with_file_name("phone-push.key");
        Ok(s.insert(Arc::new(push::Signer::load(&file)?)).clone())
    }
    fn wish(&self, id: &str, wish: Option<Wish>) {
        if let Some(d) = self.devices.lock().unwrap().iter_mut().find(|d| d.id == id) { d.push = wish }
        self.save();
    }
    async fn notify(&self, id: &str, sub: &push::Sub, text: &str, topic: &str) -> Result<(), String> {
        let signer = self.signer()?;
        push::send(&signer, sub, text, topic, now() / 1000).await.map_err(|e| match e {
            push::Fail::Gone => { self.wish(id, None); "This phone no longer takes notifications. Turn them on again.".into() }
            push::Fail::Other(e) => e,
        })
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
fn tailscale() -> Result<Net, String> {
    let out = crate::quiet(program()?.args(["status", "--json", "--peers=false"])).output().map_err(|e| e.to_string())?;
    read_status(&serde_json::from_slice(&out.stdout).map_err(|_| "off")?)
}
fn program() -> Result<std::process::Command, String> {
    // Tests put a stand-in there, so that they ask for no certificate.
    if let Some(p) = std::env::var_os("MUNTIN_TAILSCALE") { return Ok(std::process::Command::new(p)) }
    let name = if cfg!(windows) { "tailscale.exe" } else { "tailscale" };
    let mut places: Vec<PathBuf> = std::env::var_os("ProgramFiles").map(|p| PathBuf::from(p).join("Tailscale").join(name)).into_iter().collect();
    places.push("/Applications/Tailscale.app/Contents/MacOS/Tailscale".into());
    places.extend(std::env::var_os("PATH").iter().flat_map(std::env::split_paths).filter(|d| d.is_absolute()).map(|d| d.join(name)));
    let mut c = std::process::Command::new(places.into_iter().find(|p| p.is_file()).ok_or("missing")?);
    // On a Mac the app and the command are one program, which would open the app otherwise.
    if cfg!(target_os = "macos") { c.env("TAILSCALE_BE_CLI", "1"); }
    Ok(c)
}
/// The certificate and its key for this computer's name. Tailscale keeps them, and renews them in time when it is asked again.
fn certificate(name: &str) -> Result<Vec<u8>, String> {
    let out = crate::quiet(program()?.args(["cert", "--min-validity", "240h", "--cert-file", "-", "--key-file", "-", name])).output().map_err(|e| e.to_string())?;
    if out.status.success() { return Ok(out.stdout) }
    let why = String::from_utf8_lossy(&out.stderr).trim().to_owned();
    Err(if why.is_empty() { "Tailscale gave no certificate.".into() } else { why })
}
/// `name`: the whole name in the user's network. `https`: certificates are turned on there.
#[derive(Debug, PartialEq)]
struct Net { ip: Ipv4Addr, computer: String, name: String, https: bool }
fn read_status(v: &Value) -> Result<Net, String> {
    if v["BackendState"] != "Running" { return Err("off".into()) }
    let ip = v["Self"]["TailscaleIPs"].as_array().into_iter().flatten().filter_map(|i| i.as_str()?.parse().ok()).find(ours).ok_or("off")?;
    let name = v["Self"]["DNSName"].as_str().unwrap_or_default().trim_end_matches('.').to_ascii_lowercase();
    let https = !name.is_empty() && v["CertDomains"].as_array().is_some_and(|l| l.iter().any(|d| d.as_str().is_some_and(|d| d.eq_ignore_ascii_case(&name))));
    Ok(Net { ip, computer: v["Self"]["HostName"].as_str().unwrap_or("This computer").into(), name, https })
}
/// 100.64.0.0/10, where Tailscale's addresses are.
fn ours(ip: &Ipv4Addr) -> bool { ip.octets()[0] == 100 && ip.octets()[1] & 0xc0 == 64 }

#[derive(Serialize)]
pub struct Info { address: String, computer: String, name: String }

/// Opens the server. Errors: `missing` and `off` for Tailscale, `busy` when another window already has it.
#[tauri::command]
pub async fn phone_start(app: AppHandle, on_ask: Channel<Value>) -> Result<Info, String> {
    let shared = app.state::<Phone>().0.clone();
    let Net { ip, computer, name, .. } = crate::apart(tailscale).await?;
    let addr = SocketAddr::new(IpAddr::V4(ip), PORT);
    let info = Info { address: addr.to_string(), computer, name };
    *shared.window.lock().unwrap() = Some(on_ask);
    // The page of this window was loaded again, or Tailscale has the same address as before.
    if shared.running.lock().unwrap().as_ref().is_some_and(|(a, h)| *a == addr && !h.inner().is_finished()) { return Ok(info) }
    stop(&shared);
    let file = crate::link::data_dir(&app)?.join("phone.json");
    *shared.devices.lock().unwrap() = std::fs::read(&file).ok().and_then(|t| serde_json::from_slice(&t).ok()).unwrap_or_default();
    *shared.file.lock().unwrap() = Some(file);
    *shared.app.lock().unwrap() = Some(app);
    let listener = tokio::net::TcpListener::bind(addr).await.map_err(|e| if e.kind() == std::io::ErrorKind::AddrInUse { "busy".into() } else { e.to_string() })?;
    let service = router(shared.clone(), addr.to_string(), "http").into_make_service_with_connect_info::<tls::From>();
    let task = tauri::async_runtime::spawn(async move { if let Err(e) = axum::serve(listener, service).await { eprintln!("phone: {e}") } });
    *shared.running.lock().unwrap() = Some((addr, task));
    Ok(info)
}
/// Opens the page over HTTPS too, or gives it a renewed certificate, or closes it. Errors: `nohttps` when the user's network has certificates off, or Tailscale's words.
#[tauri::command]
pub async fn phone_secure(app: AppHandle, on: bool) -> Result<String, String> {
    let shared = app.state::<Phone>().0.clone();
    if !on { shut(&shared); return Ok(String::new()) }
    let net = crate::apart(tailscale).await?;
    if !net.https { shut(&shared); return Err("nohttps".into()) }
    let (addr, host, name) = (SocketAddr::new(IpAddr::V4(net.ip), SECURE_PORT), format!("{}:{SECURE_PORT}", net.name), net.name);
    let config = tls::config(&crate::apart(move || certificate(&name)).await?)?;
    if let Some(s) = shared.secure.lock().unwrap().as_ref().filter(|s| s.addr == addr && s.host == host && !s.task.inner().is_finished()) { *s.cert.lock().unwrap() = config; return Ok(host) }
    shut(&shared);
    let tcp = tokio::net::TcpListener::bind(addr).await.map_err(|e| if e.kind() == std::io::ErrorKind::AddrInUse { "busy".into() } else { e.to_string() })?;
    let cert = Arc::new(Mutex::new(config));
    let listener = tls::listen(tcp, cert.clone()).map_err(|e| e.to_string())?;
    let service = router(shared.clone(), host.clone(), "https").into_make_service_with_connect_info::<tls::From>();
    let task = tauri::async_runtime::spawn(async move { if let Err(e) = axum::serve(listener, service).await { eprintln!("phone: {e}") } });
    *shared.secure.lock().unwrap() = Some(Secure { addr, host: host.clone(), cert, task });
    Ok(host)
}
fn shut(shared: &Shared) { if let Some(s) = shared.secure.lock().unwrap().take() { s.task.abort() } }
/// Tells the phones that want it. `needs`: a session waits for the user. Otherwise it is done.
#[tauri::command]
pub async fn phone_notify(app: AppHandle, session: String, title: String, body: String, needs: bool) {
    let shared = app.state::<Phone>().0.clone();
    let list: Vec<(String, push::Sub)> = shared.devices.lock().unwrap().iter().filter_map(|d| d.push.as_ref().filter(|w| needs || w.done).map(|w| (d.id.clone(), w.sub.clone()))).collect();
    let (text, topic) = (json!({ "title": title, "body": body, "session": session }).to_string(), hash(&session)[..32].to_owned());
    for (id, sub) in list {
        let (shared, text, topic) = (shared.clone(), text.clone(), topic.clone());
        tauri::async_runtime::spawn(async move { if let Err(e) = shared.notify(&id, &sub, &text, &topic).await { eprintln!("phone notification: {e}") } });
    }
}
fn stop(shared: &Shared) {
    shut(shared);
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
    let base = phone.0.secure.lock().unwrap().as_ref().map_or_else(|| format!("http://{addr}"), |s| format!("https://{}", s.host));
    let code = typed();
    *phone.0.code.lock().unwrap() = Some(Code { hash: hash(&plain(&code)), at: Instant::now(), tries: 0 });
    // After #, so it is never part of a request or a log.
    Ok(format!("{base}/#pair={code}"))
}
#[derive(Serialize)]
pub struct Known { id: String, name: String, added: u64, used: u64, act: bool, push: bool }
#[tauri::command(async)]
pub fn phone_devices(phone: tauri::State<'_, Phone>) -> Vec<Known> { phone.0.devices.lock().unwrap().iter().map(|d| Known { id: d.id.clone(), name: d.name.clone(), added: d.added, used: d.used, act: d.act, push: d.push.is_some() }).collect() }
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
struct Site { shared: Arc<Shared>, /// How it is called in requests.
    host: String, scheme: &'static str }

fn router(shared: Arc<Shared>, host: String, scheme: &'static str) -> Router {
    let site = Site { shared, host, scheme };
    let inside = Router::new()
        .route("/api/state", get(state))
        .route("/api/ask", post(question))
        .route("/api/file", get(file))
        .route("/api/picture", post(picture).layer(axum::extract::DefaultBodyLimit::max(MAX_PICTURE)))
        .route("/api/push", get(wishes).post(wish).delete(unwish))
        .route("/api/push/test", post(try_push))
        .layer(middleware::from_fn_with_state(site.clone(), known));
    Router::new().route("/api/pair", post(pair)).merge(inside).fallback(get(page))
        .layer(axum::extract::DefaultBodyLimit::max(200_000))
        .layer(middleware::from_fn_with_state(site.clone(), guard)).with_state(site)
}

/// For every request: it comes from the Tailscale network, is meant for this address, and no other site sent it.
async fn guard(State(site): State<Site>, ConnectInfo(tls::From(from)): ConnectInfo<tls::From>, req: Request, next: Next) -> Response {
    let (origin, called) = {
        let text = |h: header::HeaderName| req.headers().get(h).and_then(|v| v.to_str().ok()).map(str::to_owned);
        (text(header::ORIGIN), text(header::HOST))
    };
    let near = match from.ip() { IpAddr::V4(ip) => ours(&ip) || ip.is_loopback() && site.host.starts_with("127.0.0.1:"), _ => false };
    let same = origin.is_none_or(|o| o == format!("{}://{}", site.scheme, site.host));
    if !near || called.as_deref() != Some(&site.host) || !same { return StatusCode::FORBIDDEN.into_response() }
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    for (k, v) in [("x-content-type-options", "nosniff"), ("referrer-policy", "no-referrer"), ("x-frame-options", "DENY"), ("cross-origin-resource-policy", "same-origin")] { h.insert(k, HeaderValue::from_static(v)); }
    h.entry(header::CACHE_CONTROL).or_insert(HeaderValue::from_static("no-store"));
    h.entry(header::CONTENT_SECURITY_POLICY).or_insert(HeaderValue::from_static("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"));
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
    let cookie = format!("{COOKIE}={key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000{}", if site.scheme == "https" { "; Secure" } else { "" });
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
        Some("send" | "answer" | "back" | "hurry" | "stop") if who.act => {}
        Some("send" | "answer" | "back" | "hurry" | "stop") => return StatusCode::FORBIDDEN.into_response(),
        _ => return StatusCode::BAD_REQUEST.into_response(),
    }
    // A phone knows only the names of its pictures, so it can't have any other file read.
    if v["what"] == "send" {
        let names: Vec<&str> = v["pictures"].as_array().into_iter().flatten().map(|n| n.as_str().unwrap_or_default()).collect();
        if names.len() > MOST_PICTURES { return StatusCode::BAD_REQUEST.into_response() }
        let Some(paths) = names.into_iter().map(crate::files::kept_image).collect::<Option<Vec<_>>>() else { return Json(json!({ "error": "A picture is no longer on the computer. Remove it, and add it again." })).into_response() };
        v["pictures"] = json!(paths);
    }
    // Whatever the phone wrote there.
    v["by"] = json!(who.name);
    match site.shared.ask(v).await { Ok(a) => Json(a).into_response(), Err(e) => e.into_response() }
}

/// Keeps a picture for a message that follows, which names it.
async fn picture(State(site): State<Site>, headers: HeaderMap, body: Bytes) -> Response {
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    if !who.act { return StatusCode::FORBIDDEN.into_response() }
    match crate::apart(move || crate::files::keep_image(&body)).await {
        Ok(p) => Json(json!({ "name": p.file_name().map(|n| n.to_string_lossy()) })).into_response(),
        Err(e) => (StatusCode::UNPROCESSABLE_ENTITY, e).into_response(),
    }
}

async fn wishes(State(site): State<Site>, headers: HeaderMap) -> Response {
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    let done = site.shared.devices.lock().unwrap().iter().find(|d| d.id == who.id).and_then(|d| d.push.as_ref().map(|w| w.done));
    match site.shared.signer() { Ok(s) => Json(json!({ "key": s.public(), "on": done.is_some(), "done": done.unwrap_or(false) })).into_response(), Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e).into_response() }
}
async fn wish(State(site): State<Site>, headers: HeaderMap, Json(w): Json<Wish>) -> Response {
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    if !w.sub.valid() { let at = reqwest::Url::parse(&w.sub.endpoint).ok().and_then(|u| u.host_str().map(|h| h.chars().take(80).collect::<String>())).unwrap_or_default(); return (StatusCode::UNPROCESSABLE_ENTITY, format!("Muntin can’t use the notification service of this browser. {at}")).into_response() }
    site.shared.wish(&who.id, Some(w));
    site.shared.tell(json!({ "what": "devices" }));
    StatusCode::NO_CONTENT.into_response()
}
async fn unwish(State(site): State<Site>, headers: HeaderMap) -> Response {
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    site.shared.wish(&who.id, None);
    site.shared.tell(json!({ "what": "devices" }));
    StatusCode::NO_CONTENT.into_response()
}
async fn try_push(State(site): State<Site>, headers: HeaderMap) -> Response {
    let Some(who) = site.shared.who(&headers) else { return StatusCode::UNAUTHORIZED.into_response() };
    let Some(sub) = site.shared.devices.lock().unwrap().iter().find(|d| d.id == who.id).and_then(|d| d.push.as_ref().map(|w| w.sub.clone())) else { return StatusCode::NOT_FOUND.into_response() };
    let text = json!({ "title": "Muntin", "body": "Notifications work on this phone." }).to_string();
    match site.shared.notify(&who.id, &sub, &text, "test").await { Ok(()) => StatusCode::NO_CONTENT.into_response(), Err(e) => (StatusCode::BAD_GATEWAY, e).into_response() }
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
    if path == "sw.js" { return ([(header::CONTENT_TYPE, "text/javascript")], include_str!("../../src/phone/sw.js")).into_response() }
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
        let status = |state: &str, ip: &str| read_status(&json!({ "BackendState": state, "Self": { "HostName": "Desk", "DNSName": "Desk.tail1.ts.net.", "TailscaleIPs": ["fd7a::1", ip] }, "CertDomains": if state == "Running" { json!(["desk.tail1.ts.net"]) } else { Value::Null } }));
        assert_eq!(status("Running", "100.101.1.2").unwrap(), Net { ip: Ipv4Addr::new(100, 101, 1, 2), computer: "Desk".into(), name: "desk.tail1.ts.net".into(), https: true });
        assert!(status("Stopped", "100.101.1.2").is_err());
        for ip in ["100.10.1.2", "100.128.0.1", "192.168.0.2", "0.0.0.0"] { assert!(status("Running", ip).is_err(), "{ip}") }
    }

    #[test]
    fn a_code_works_once_and_not_after_many_tries() {
        let p = Phone::default().0;
        let set = |c: &str, at: Instant| *p.code.lock().unwrap() = Some(Code { hash: hash(&plain(c)), at, tries: 0 });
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
        let long = typed();
        assert_eq!((long.len(), plain(&long).len(), plain(&long.to_lowercase().replace('-', " "))), (14, 12, plain(&long)));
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
        rt.spawn(axum::serve(listener, router(p.clone(), addr.to_string(), "http").into_make_service_with_connect_info::<tls::From>()).into_future());
        let say = |head: &str, host: &str, more: &str, body: &str| {
            let mut s = std::net::TcpStream::connect(addr).unwrap();
            write!(s, "{head} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{more}\r\n{body}", body.len()).unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        let (host, code) = (addr.to_string(), |r: &str| r[9..12].to_owned());
        for path in ["GET /api/state", "GET /api/file?session=a&name=b", "GET /api/push", "POST /api/push/test", "DELETE /api/push"] { assert_eq!(code(&say(path, &host, "", "")), "401") }
        assert_eq!(code(&say("POST /api/ask", &host, "", "{}")), "401");
        assert_eq!(code(&say("POST /api/pair", &host, "", r#"{"code":"x"}"#)), "403");
        *p.code.lock().unwrap() = Some(Code { hash: hash("X"), at: Instant::now(), tries: 0 });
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
        // Notifications go to a service on the internet, and nowhere in the computer's own network.
        let key = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
        let wish = |to: &str| code(&say("POST /api/push", &host, &cookie, &json!({ "endpoint": to, "p256dh": key, "auth": "BTBZMqHH6r4Tts7J_aSIgg", "done": true }).to_string()));
        assert_eq!(wish("https://127.0.0.1/x"), "422");
        assert!(p.devices.lock().unwrap()[0].push.is_none());
        assert_eq!(wish("https://web.push.apple.com/x"), "204");
        assert!(p.devices.lock().unwrap()[0].push.as_ref().is_some_and(|w| w.done));
        assert_eq!(code(&say("DELETE /api/push", &host, &cookie, "")), "204");
        assert!(p.devices.lock().unwrap()[0].push.is_none());
        // It only reads until the computer allows more.
        for what in ["send", "answer", "back", "hurry", "stop"] {
            let ask = || code(&say("POST /api/ask", &host, &cookie, &format!(r#"{{"what":"{what}","session":"a"}}"#)));
            p.devices.lock().unwrap()[0].act = false;
            assert_eq!(ask(), "403");
            p.devices.lock().unwrap()[0].act = true;
            assert_eq!(ask(), "504");
        }
        // Pictures, too. A message can name only those.
        p.devices.lock().unwrap()[0].act = false;
        assert_eq!(code(&say("POST /api/picture", &host, &cookie, "GIF89a")), "403");
        p.devices.lock().unwrap()[0].act = true;
        assert_eq!(code(&say("POST /api/picture", &host, "", "GIF89a")), "401");
        assert_eq!(code(&say("POST /api/picture", &host, &cookie, "MZ, a program")), "422");
        assert_eq!(code(&say("POST /api/picture", &host, &cookie, &format!("GIF89a{}", " ".repeat(300_000)))), "200");
        assert_eq!(code(&say("POST /api/ask", &host, &cookie, &format!(r#"{{"what":"send","text":"{}"}}"#, " ".repeat(300_000)))), "413");
        let got = say("POST /api/picture", &host, &cookie, "GIF89a");
        let name = serde_json::from_str::<Value>(got.lines().last().unwrap()).unwrap()["name"].as_str().unwrap().to_owned();
        let kept = crate::files::kept_image(&name).unwrap();
        for bad in ["../secret.png", "C:/Windows/win.ini", "", &format!("{name}/../x.gif"), &name.replace(".gif", ".png")] { assert!(say("POST /api/ask", &host, &cookie, &json!({ "what": "send", "pictures": [name, bad] }).to_string()).contains("no longer"), "{bad}") }
        // The window hears the name that this server knows.
        let (tx, rx) = std::sync::mpsc::channel();
        *p.window.lock().unwrap() = Some(Channel::new(move |b| { let _ = tx.send(b.deserialize::<Value>().unwrap()); Ok(()) }));
        let got = std::thread::scope(|s| {
            s.spawn(|| say("POST /api/ask", &host, &cookie, &json!({ "what": "send", "by": "The boss", "id": "x", "pictures": [name] }).to_string()));
            let v = rx.recv().unwrap();
            let _ = p.asked.lock().unwrap().remove(v["id"].as_str().unwrap()).unwrap().send(json!({}));
            v
        });
        assert_eq!((got["by"].as_str(), got["id"] == "x", &got["pictures"]), (Some("P"), false, &json!([kept])));
        std::fs::remove_file(kept).unwrap();
        p.devices.lock().unwrap().clear();
        assert_eq!(code(&say("GET /api/state", &host, &cookie, "")), "401");
    }

    #[test]
    fn the_page_comes_over_https() {
        let made = rcgen::generate_simple_self_signed(vec!["localhost".to_owned()]).unwrap();
        // As Tailscale prints them, one after the other.
        let config = tls::config(format!("{}{}", made.cert.pem(), made.signing_key.serialize_pem()).as_bytes()).unwrap();
        assert!(tls::config(b"nothing").is_err());
        let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap();
        push::ready();
        rt.block_on(async {
            let tcp = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let (addr, p) = (tcp.local_addr().unwrap(), Phone::default().0);
            tokio::spawn(axum::serve(tls::listen(tcp, Arc::new(Mutex::new(config))).unwrap(), router(p.clone(), addr.to_string(), "https").into_make_service_with_connect_info::<tls::From>()).into_future());
            // Someone who never finishes the handshake holds up nobody.
            let _idle = tokio::net::TcpStream::connect(addr).await.unwrap();
            let web = reqwest::Client::builder().danger_accept_invalid_certs(true).build().unwrap();
            assert_eq!(web.get(format!("https://{addr}/sw.js")).send().await.unwrap().headers()["content-type"], "text/javascript");
            assert_eq!(web.get(format!("https://{addr}/api/state")).send().await.unwrap().status(), 401);
            *p.code.lock().unwrap() = Some(Code { hash: hash("X"), at: Instant::now(), tries: 0 });
            let pair = |from: String| web.post(format!("https://{addr}/api/pair")).header("origin", from).header("content-type", "application/json").body(r#"{"code":"x"}"#).send();
            assert_eq!(pair(format!("http://{addr}")).await.unwrap().status(), 403);
            assert!(pair(format!("https://{addr}")).await.unwrap().headers()["set-cookie"].to_str().unwrap().ends_with("; Secure"));
        });
    }
}
