//! Notifications for a phone. The service of its browser's maker carries them, and can't read them:
//! they are encrypted for that one browser (RFC 8291) and signed with this computer's own key (RFC 8292).
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use std::net::{IpAddr, SocketAddr};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ring::{aead, agreement, hmac, rand::{SecureRandom, SystemRandom}, signature::{EcdsaKeyPair, KeyPair, ECDSA_P256_SHA256_FIXED_SIGNING as ES256}};
use serde::{Deserialize, Serialize};
use serde_json::json;

/// What a browser gives out so that it can be notified.
#[derive(Serialize, Deserialize, Clone)]
pub struct Sub { pub endpoint: String, pub p256dh: String, pub auth: String }
pub enum Fail { /// The browser doesn't want them any more.
    Gone, Other(String) }

pub fn decode(text: &str) -> Option<Vec<u8>> { B64.decode(text.trim_end_matches('=')).ok() }
/// Every browser has a service of its own, and they change, so a list would leave some out. But a phone must not make this
/// computer call something in its own network, so an address in there counts for nothing. `Public` checks where a name leads.
pub fn service(endpoint: &str) -> Option<reqwest::Url> {
    let u = reqwest::Url::parse(endpoint).ok()?;
    let host = u.host_str()?;
    let end = host.rsplit_once('.')?.1;
    let named = !host.starts_with('[') && end.starts_with(|c: char| c.is_ascii_alphabetic()) && !["local", "localhost", "internal", "lan", "home", "arpa"].contains(&end) && !host.ends_with(".ts.net");
    (u.scheme() == "https" && u.port().is_none() && u.username().is_empty() && u.password().is_none() && named).then_some(u)
}
/// Whether an address is on the internet, rather than on this computer or in a network around it.
fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => { let [a, b, c, _] = v.octets(); !(v.is_private() || v.is_loopback() || v.is_link_local() || v.is_documentation() || matches!((a, b, c), (0 | 224.., ..) | (100, 64..=127, _) | (192, 0, 0) | (198, 18 | 19, _))) }
        // Only the part that is given out for the internet, without the ways to write an IPv4 address in it.
        IpAddr::V6(v) => v.to_ipv4_mapped().map_or_else(|| { let s = v.segments(); s[0] & 0xe000 == 0x2000 && s[0] != 0x2002 && !(s[0] == 0x2001 && (s[1] == 0 || s[1] == 0xdb8)) }, |v| public(v.into())),
    }
}
/// Looks up names, and leaves out what isn't on the internet. The connection goes to the very address that was checked.
struct Public;
impl Resolve for Public {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found: Vec<SocketAddr> = tokio::net::lookup_host((name.as_str(), 0)).await?.filter(|a| public(a.ip())).collect();
            if found.is_empty() { return Err("The notification service has no address on the internet.".into()) }
            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}
impl Sub {
    pub fn valid(&self) -> bool { self.endpoint.len() < 2000 && service(&self.endpoint).is_some() && decode(&self.p256dh).is_some_and(|k| k.len() == 65 && k[0] == 4) && decode(&self.auth).is_some_and(|a| a.len() == 16) }
}

/// The key by which the services know this computer.
pub struct Signer(EcdsaKeyPair);
impl Signer {
    pub fn load(file: &std::path::Path) -> Result<Self, String> {
        let rng = SystemRandom::new();
        let read = |b: &[u8]| EcdsaKeyPair::from_pkcs8(&ES256, b, &rng).map(Self);
        if let Some(k) = std::fs::read(file).ok().and_then(|b| read(&b).ok()) { return Ok(k) }
        let new = EcdsaKeyPair::generate_pkcs8(&ES256, &rng).map_err(|e| e.to_string())?;
        std::fs::write(file, new.as_ref()).map_err(|e| e.to_string())?;
        read(new.as_ref()).map_err(|e| e.to_string())
    }
    pub fn public(&self) -> String { B64.encode(self.0.public_key().as_ref()) }
    fn header(&self, to: &reqwest::Url, now: u64) -> Result<String, String> {
        // `sub` names the program, not who uses it.
        let claims = json!({ "aud": to.origin().ascii_serialization(), "exp": now + 12 * 3600, "sub": "https://github.com/sevesiz/muntin" });
        let text = format!("{}.{}", B64.encode(r#"{"typ":"JWT","alg":"ES256"}"#), B64.encode(claims.to_string()));
        let sign = self.0.sign(&SystemRandom::new(), text.as_bytes()).map_err(|e| e.to_string())?;
        Ok(format!("vapid t={text}.{}, k={}", B64.encode(sign.as_ref()), self.public()))
    }
}

fn mac(key: &[u8], parts: &[&[u8]]) -> hmac::Tag { let mut c = hmac::Context::with_key(&hmac::Key::new(hmac::HMAC_SHA256, key)); for p in parts { c.update(p) } c.sign() }
/// The key and nonce that both sides reach.
fn derive(shared: &[u8], auth: &[u8], theirs: &[u8], ours: &[u8], salt: &[u8]) -> ([u8; 16], [u8; 12]) {
    let input = mac(mac(auth, &[shared]).as_ref(), &[b"WebPush: info\0", theirs, ours, &[1]]);
    let prk = mac(salt, &[input.as_ref()]);
    let (key, nonce) = (mac(prk.as_ref(), &[b"Content-Encoding: aes128gcm\0\x01"]), mac(prk.as_ref(), &[b"Content-Encoding: nonce\0\x01"]));
    (key.as_ref()[..16].try_into().unwrap(), nonce.as_ref()[..12].try_into().unwrap())
}
fn seal(text: &[u8], shared: &[u8], auth: &[u8], theirs: &[u8], ours: &[u8], salt: &[u8; 16]) -> Option<Vec<u8>> {
    let (key, nonce) = derive(shared, auth, theirs, ours, salt);
    // One record, which ends with a 2.
    let mut data = [text, &[2]].concat();
    aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &key).ok()?).seal_in_place_append_tag(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut data).ok()?;
    Some([&salt[..], &4096u32.to_be_bytes(), &[ours.len() as u8], ours, &data].concat())
}
fn encrypt(sub: &Sub, text: &str) -> Option<Vec<u8>> {
    let (rng, theirs, auth) = (SystemRandom::new(), decode(&sub.p256dh)?, decode(&sub.auth)?);
    let mine = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).ok()?;
    let ours = mine.compute_public_key().ok()?;
    let mut salt = [0; 16];
    rng.fill(&mut salt).ok()?;
    agreement::agree_ephemeral(mine, &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, &theirs), |s| seal(text.as_bytes(), s, &auth, &theirs, ours.as_ref(), &salt)).ok()?
}

/// TLS needs to know who does its arithmetic. The updater sets the same one.
#[allow(deprecated)] // It has no protection against quantum computers yet. What it sends is encrypted already.
pub fn ready() { if rustls::crypto::CryptoProvider::get_default().is_none() { let _ = rustls::crypto::ring::default_provider().install_default(); } }
/// `topic`: a newer one with the same takes the place of one that wasn't delivered yet.
pub async fn send(signer: &Signer, sub: &Sub, text: &str, topic: &str, now: u64) -> Result<(), Fail> {
    let to = service(&sub.endpoint).ok_or(Fail::Gone)?;
    let body = encrypt(sub, text).ok_or(Fail::Gone)?;
    let auth = signer.header(&to, now).map_err(Fail::Other)?;
    ready();
    let other = |e: reqwest::Error| Fail::Other(e.without_url().to_string());
    // A proxy would look up the name itself, so only services that are known may go through one.
    let known = to.host_str().is_some_and(|h| ["fcm.googleapis.com", "updates.push.services.mozilla.com"].contains(&h) || [".push.apple.com", ".notify.windows.com"].iter().any(|e| h.ends_with(e)));
    let client = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(std::time::Duration::from_secs(20));
    let client = if known { client } else { client.no_proxy().dns_resolver(Public) }.build().map_err(other)?;
    let res = client.post(to).header("authorization", auth).header("content-encoding", "aes128gcm").header("content-type", "application/octet-stream")
        .header("ttl", "3600").header("urgency", "high").header("topic", topic).body(body).send().await.map_err(other)?;
    match res.status().as_u16() { 200..=299 => Ok(()), 404 | 410 => Err(Fail::Gone), n => Err(Fail::Other(format!("The notification service answered {n}."))) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The example in RFC 8291.
    #[test]
    fn it_encrypts_as_the_standard_says() {
        let d = |t: &str| decode(t).unwrap();
        let ours = d("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
        let theirs = d("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4");
        let out = seal(b"When I grow up, I want to be a watermelon", &d("kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs"), &d("BTBZMqHH6r4Tts7J_aSIgg"), &theirs, &ours, &d("DGv6ra1nlYgDCS1FRnbzlw").try_into().unwrap()).unwrap();
        assert_eq!(B64.encode(out), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
    }
    #[test]
    fn only_the_browser_it_is_for_can_read_it() {
        let rng = SystemRandom::new();
        let phone = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).unwrap();
        let public = phone.compute_public_key().unwrap();
        let sub = Sub { endpoint: "https://fcm.googleapis.com/x".into(), p256dh: B64.encode(public.as_ref()), auth: B64.encode([7; 16]) };
        assert!(sub.valid());
        let out = encrypt(&sub, "hello").unwrap();
        let (salt, ours, data) = (&out[..16], &out[21..86], &out[86..]);
        let (key, nonce) = agreement::agree_ephemeral(phone, &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, ours), |s| derive(s, &[7; 16], public.as_ref(), ours, salt)).unwrap();
        let mut data = data.to_vec();
        let text = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &key).unwrap()).open_in_place(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut data).unwrap();
        assert_eq!(text, b"hello\x02");
    }
    #[test]
    fn it_calls_nothing_in_its_own_network() {
        for ok in ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/a", "https://updates.push.services.mozilla.com/wpush/v2/a", "https://wns2-x.notify.windows.com/w/?token=a", "https://push.example.net/a"] { assert!(service(ok).is_some(), "{ok}") }
        for no in ["http://fcm.googleapis.com/a", "https://127.0.0.1/a", "https://2130706433/a", "https://0x7f.1/a", "https://[::1]/a", "https://localhost/a", "https://printer/a", "https://printer.local/a", "https://printer.local./a", "https://pc.tail1.ts.net/a", "https://fcm.googleapis.com:8443/a", "https://a@fcm.googleapis.com/a", "file:///c:/a"] { assert!(service(no).is_none(), "{no}") }
        for ok in ["142.250.1.1", "2a00:1450::1", "::ffff:142.250.1.1"] { assert!(public(ok.parse().unwrap()), "{ok}") }
        for no in ["127.0.0.1", "10.1.1.1", "192.168.0.1", "172.20.0.1", "169.254.169.254", "100.100.1.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd7a:115c::1", "::ffff:10.0.0.1", "::7f00:1", "64:ff9b::a00:1", "2002:a00:1::", "ff02::1"] { assert!(!public(no.parse().unwrap()), "{no}") }
    }
    #[test]
    fn a_name_that_leads_home_is_refused() {
        let look = |n: &str| tauri::async_runtime::block_on(Public.resolve(n.parse().unwrap())).map(|a| a.count());
        assert!(look("localhost").is_err());
    }
    #[test]
    fn the_signature_holds_and_the_key_stays() {
        let file = std::env::temp_dir().join(format!("muntin-push-{}", uuid::Uuid::new_v4()));
        let s = Signer::load(&file).unwrap();
        assert_eq!(Signer::load(&file).unwrap().public(), s.public());
        std::fs::remove_file(&file).unwrap();
        let h = s.header(&service("https://web.push.apple.com/abc").unwrap(), 1000).unwrap();
        let (t, k) = h.strip_prefix("vapid t=").unwrap().split_once(", k=").unwrap();
        let (text, sign) = t.rsplit_once('.').unwrap();
        ring::signature::UnparsedPublicKey::new(&ring::signature::ECDSA_P256_SHA256_FIXED, decode(k).unwrap()).verify(text.as_bytes(), &decode(sign).unwrap()).unwrap();
        let claims: serde_json::Value = serde_json::from_slice(&decode(text.split_once('.').unwrap().1).unwrap()).unwrap();
        assert_eq!((claims["aud"].as_str(), claims["exp"].as_u64()), (Some("https://web.push.apple.com"), Some(44_200)));
    }
}
