//! Claude Code reports events by running `muntin --hook`, which passes them to the host over loopback.
//! For a permission request the connection stays open until a window answers. If the user answers in
//! the terminal instead, Claude Code stops the hook, the connection drops, and the window is told.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::time::Duration;

pub const ENV: &str = "MUNTIN_HOOK"; // port:token:tab

/// Sends a message to the host that runs this session.
fn send(mut msg: Value) -> Option<TcpStream> {
    let env = std::env::var(ENV).ok()?;
    let mut parts = env.splitn(3, ':');
    let (port, token, tab) = (parts.next()?.parse::<u16>().ok()?, parts.next()?, parts.next()?);
    let mut stream = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2)).ok()?;
    msg["token"] = json!(token);
    msg["tab"] = json!(tab);
    writeln!(stream, "{msg}").ok()?;
    Some(stream)
}

/// Sends a message and waits for the window's answer, at most that many seconds.
pub fn ask(msg: Value, most: u64) -> Option<String> {
    let stream = send(msg)?;
    stream.set_read_timeout(Some(Duration::from_secs(most))).ok()?;
    let mut answer = String::new();
    BufReader::new(stream).read_line(&mut answer).ok()?;
    (!answer.is_empty()).then_some(answer)
}

pub fn client() {
    // Any failure here must be silent: Claude Code then carries on as if Muntin weren't there.
    let _ = (|| -> Option<()> {
        let mut input = String::new();
        std::io::stdin().read_to_string(&mut input).ok()?;
        let event: Value = crate::json(input.as_bytes()).ok()?;
        let stream = send(json!({ "event": event }))?;
        if event["hook_event_name"] == "PermissionRequest" {
            let mut answer = String::new();
            BufReader::new(stream).read_line(&mut answer).ok()?;
            print!("{}", answer.trim());
        }
        Some(())
    })();
}

/// Sends the answer and ends the connection.
pub fn reply(mut stream: TcpStream, answer: &Value) -> bool {
    let sent = writeln!(stream, "{answer}").is_ok();
    let _ = stream.shutdown(Shutdown::Both);
    sent
}

/// Waits, for as long as it takes, until either side closes the connection.
/// The time limit must be lifted on the reader itself: on Windows a cloned socket keeps its own.
pub fn until_closed(reader: &mut BufReader<TcpStream>) {
    if reader.get_ref().set_read_timeout(None).is_ok() { let _ = reader.read(&mut [0u8; 1]); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn a_request_waits_longer_than_the_read_limit() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let hook = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (stream, _) = listener.accept().unwrap();
        stream.set_read_timeout(Some(Duration::from_millis(100))).unwrap();
        let mut reader = BufReader::new(stream.try_clone().unwrap());
        let waiting = std::thread::spawn(move || until_closed(&mut reader));
        std::thread::sleep(Duration::from_millis(500));
        assert!(!waiting.is_finished());
        drop(hook);
        waiting.join().unwrap();
    }
}
