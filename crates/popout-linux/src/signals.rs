//! The last word: when a session ends, or somebody stops pop_OUT from a terminal, Linux sends it a
//! signal, and without an answer the program is gone at once with the minutes of the session.
use crate::hub::Hub;
use std::io::Read;
use std::os::fd::{IntoRawFd, RawFd};
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicI32, Ordering};

const ENDINGS: [libc::c_int; 3] = [libc::SIGTERM, libc::SIGHUP, libc::SIGINT];

/// Where the handler rings. A plain number, because almost nothing else is allowed inside one.
static BELL: AtomicI32 = AtomicI32::new(-1);

extern "C" fn ring(signal: libc::c_int) {
    let bell: RawFd = BELL.load(Ordering::Relaxed);
    let signal = signal as u8;
    // SAFETY: write() is one of the few functions allowed in a signal handler. The byte is alive
    // during the call, and the socket is never closed.
    unsafe { libc::write(bell, (&raw const signal).cast(), 1) };
}

pub fn listen(hub: &'static Hub) {
    let Ok((bell, mut ear)) = UnixStream::pair() else {
        return;
    };
    BELL.store(bell.into_raw_fd(), Ordering::Relaxed);
    let listening = std::thread::Builder::new()
        .name("signals".into())
        .spawn(move || {
            let mut signal = [0];
            if ear.read_exact(&mut signal).is_ok() {
                hub.end_session();
                hub.say_goodbye();
                end_by(signal[0].into());
            }
        })
        .is_ok();
    if !listening {
        return;
    }
    for signal in ENDINGS {
        let handler = ring as extern "C" fn(libc::c_int);
        // SAFETY: the handler only does what is allowed in one. A signal somebody chose to ignore
        // (`nohup` does it with SIGHUP) stays ignored.
        unsafe {
            if libc::signal(signal, handler as libc::sighandler_t) == libc::SIG_IGN {
                libc::signal(signal, libc::SIG_IGN);
            }
        }
    }
}

/// Ends as if nobody had listened, so that who sent the signal sees what it expects.
pub fn end_by(signal: libc::c_int) {
    // SAFETY: both only change what this program does with this signal, and send it to itself.
    unsafe {
        libc::signal(signal, libc::SIG_DFL);
        libc::kill(libc::getpid(), signal);
    }
}
