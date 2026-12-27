//! What the window and the host say to each other: frames with a length, a kind and a body.

use serde_json::Value;
use std::io::{Read, Write};

/// Raised when an older window or host would misunderstand a newer one.
pub const VERSION: u64 = 1;

/// A second handle to a connection. On Windows, programs that are started later would get a plain copy too, and keep the
/// connection open after this one has ended: the other side would wait for a window that is long gone.
pub fn share(stream: &std::net::TcpStream) -> std::io::Result<std::net::TcpStream> {
    let copy = stream.try_clone()?;
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawSocket;
        #[link(name = "kernel32")]
        extern "system" { fn SetHandleInformation(handle: *mut std::ffi::c_void, mask: u32, flags: u32) -> i32; }
        if unsafe { SetHandleInformation(copy.as_raw_socket() as *mut _, 1, 0) } == 0 { return Err(std::io::Error::last_os_error()) }
    }
    Ok(copy)
}

pub enum Frame { Json(Value), Data(String, Vec<u8>) }

pub fn json(v: &Value) -> Vec<u8> { pack(0, &[v.to_string().as_bytes()]) }
/// Terminal output. `tab` is a UUID, so it always takes 36 bytes.
pub fn data(tab: &str, bytes: &[u8]) -> Vec<u8> { pack(1, &[tab.as_bytes(), bytes]) }

fn pack(kind: u8, parts: &[&[u8]]) -> Vec<u8> {
    let len: usize = parts.iter().map(|p| p.len()).sum();
    let mut out = Vec::with_capacity(len + 5);
    out.extend((len as u32).to_le_bytes());
    out.push(kind);
    for p in parts { out.extend(*p) }
    out
}

pub fn read(from: &mut impl Read) -> Option<Frame> {
    let mut head = [0u8; 5];
    from.read_exact(&mut head).ok()?;
    let len = u32::from_le_bytes(head[..4].try_into().unwrap()) as usize;
    if len > 256 << 20 { return None }
    let mut body = vec![0u8; len];
    from.read_exact(&mut body).ok()?;
    if head[4] == 0 { return serde_json::from_slice(&body).ok().map(Frame::Json) }
    if len < 36 { return None }
    let bytes = body.split_off(36);
    Some(Frame::Data(String::from_utf8(body).ok()?, bytes))
}

pub fn write(to: &mut impl Write, frame: &[u8]) -> std::io::Result<()> { to.write_all(frame).and_then(|_| to.flush()) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_started_later_does_not_keep_a_connection() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let one = std::net::TcpStream::connect(l.local_addr().unwrap()).unwrap();
        let (mut other, _) = l.accept().unwrap();
        let two = share(&one).unwrap();
        let mut child = std::process::Command::new(if cfg!(windows) { "ping" } else { "sleep" }).args(if cfg!(windows) { vec!["-n", "4", "127.0.0.1"] } else { vec!["3"] }).stdout(std::process::Stdio::null()).spawn().unwrap();
        drop((one, two));
        other.set_read_timeout(Some(std::time::Duration::from_millis(1500))).unwrap();
        assert_eq!(other.read(&mut [0u8; 8]).expect("the connection should have ended"), 0);
        let _ = child.kill();
        let _ = child.wait();
    }

    #[test]
    fn frames_survive_the_trip() {
        let tab = uuid::Uuid::new_v4().to_string();
        let mut sent = json(&serde_json::json!({ "a": "é\n" }));
        sent.extend(data(&tab, b"\x1b[0m\0"));
        let mut from = &sent[..];
        assert!(matches!(read(&mut from), Some(Frame::Json(v)) if v["a"] == "é\n"));
        assert!(matches!(read(&mut from), Some(Frame::Data(t, b)) if t == tab && b == b"\x1b[0m\0"));
        assert!(read(&mut from).is_none());
    }
}
