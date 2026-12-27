//! HTTPS for the phone's page, with the certificate that Tailscale gets for this computer's name.
use axum::{extract::connect_info::Connected, serve::{IncomingStream, Listener}};
use rustls::{pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer}, ServerConfig};
use std::{io, net::SocketAddr, sync::{Arc, Mutex}, time::Duration};
use tokio::{net::{TcpListener, TcpStream}, sync::{mpsc, Semaphore}};
use tokio_rustls::{server::TlsStream, TlsAcceptor};

/// The address that a request came from.
#[derive(Clone, Copy)]
pub struct From(pub SocketAddr);
impl Connected<IncomingStream<'_, TcpListener>> for From { fn connect_info(s: IncomingStream<'_, TcpListener>) -> Self { Self(*s.remote_addr()) } }
impl Connected<IncomingStream<'_, Tls>> for From { fn connect_info(s: IncomingStream<'_, Tls>) -> Self { Self(*s.remote_addr()) } }

/// `pem`: the certificates and their key, in any order.
#[allow(deprecated)] // It has no protection against quantum computers yet. Tailscale encrypts the way there as well.
pub fn config(pem: &[u8]) -> Result<Arc<ServerConfig>, String> {
    let certs = CertificateDer::pem_slice_iter(pem).collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    let key = PrivateKeyDer::from_pem_slice(pem).map_err(|e| e.to_string())?;
    let c = ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider())).with_safe_default_protocol_versions().map_err(|e| e.to_string())?;
    c.with_no_client_auth().with_single_cert(certs, key).map(Arc::new).map_err(|e| e.to_string())
}

/// Connections that have finished their handshake. It can be given a new certificate while it runs.
pub struct Tls { addr: SocketAddr, done: mpsc::Receiver<(TlsStream<TcpStream>, SocketAddr)> }
pub fn listen(tcp: TcpListener, config: Arc<Mutex<Arc<ServerConfig>>>) -> io::Result<Tls> {
    let addr = tcp.local_addr()?;
    let (tx, done) = mpsc::channel(16);
    tokio::spawn(async move {
        // One that dawdles doesn't hold up the others, and there can't be too many of them.
        let room = Arc::new(Semaphore::new(64));
        loop {
            let (io, from) = tokio::select! { got = tcp.accept() => match got { Ok(g) => g, Err(_) => { tokio::time::sleep(Duration::from_millis(500)).await; continue } }, () = tx.closed() => return };
            let Ok(seat) = room.clone().acquire_owned().await else { return };
            let (tx, acceptor) = (tx.clone(), TlsAcceptor::from(config.lock().unwrap().clone()));
            tokio::spawn(async move {
                if let Ok(Ok(io)) = tokio::time::timeout(Duration::from_secs(10), acceptor.accept(io)).await { let _ = tx.send((io, from)).await; }
                drop(seat);
            });
        }
    });
    Ok(Tls { addr, done })
}
impl Listener for Tls {
    type Io = TlsStream<TcpStream>;
    type Addr = SocketAddr;
    async fn accept(&mut self) -> (Self::Io, SocketAddr) { match self.done.recv().await { Some(c) => c, None => std::future::pending().await } }
    fn local_addr(&self) -> io::Result<SocketAddr> { Ok(self.addr) }
}
