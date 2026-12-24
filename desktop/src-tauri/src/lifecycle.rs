// Graceful exit: give the UI a moment to bank and save the running focus session before
// the process ends, so quitting from the tray (or closing the window with "minimize to
// tray" off) never loses the minutes in progress.
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Mutex,
};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// How long to wait for the UI. Saving is a tiny local file write, so this is generous;
/// a hung page can't keep the app from quitting.
pub const SAVE_TIMEOUT: Duration = Duration::from_millis(1500);

#[derive(Default)]
pub struct ExitGate {
    waiter: Mutex<Option<mpsc::Sender<()>>>,
    exiting: AtomicBool,
}

/// Ask the main window to bank and save the running session. The receiver fires when the
/// UI calls `exit_ready`.
fn ask_ui_to_save<R: Runtime>(app: &AppHandle<R>) -> mpsc::Receiver<()> {
    let (tx, rx) = mpsc::channel();
    if let Ok(mut waiter) = app.state::<ExitGate>().waiter.lock() {
        *waiter = Some(tx);
    }
    let _ = app.emit_to("main", "app-exiting", ());
    rx
}

/// Called by the UI (through the `exit_ready` command) once the session is saved.
pub fn ui_saved(gate: &ExitGate) {
    if let Ok(mut waiter) = gate.waiter.lock() {
        if let Some(tx) = waiter.take() {
            let _ = tx.send(());
        }
    }
}

/// pop_OUT is on its way out, or the whole computer is.
pub fn is_closing<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.state::<ExitGate>().exiting.load(Ordering::SeqCst) || crate::platform::computer_is_closing()
}

/// There is no page left to save anything: from now on pop_OUT only ends.
pub fn close_at_once<R: Runtime>(app: &AppHandle<R>) {
    app.state::<ExitGate>().exiting.store(true, Ordering::SeqCst);
}

/// Quit the app after the UI has saved (or after SAVE_TIMEOUT). Safe to call twice.
pub fn request_graceful_exit<R: Runtime>(app: &AppHandle<R>) {
    if app.state::<ExitGate>().exiting.swap(true, Ordering::SeqCst) {
        return;
    }
    // Feels instant to the user while the save finishes in the background.
    for label in ["main", "overlay"] {
        if let Some(win) = app.get_webview_window(label) {
            let _ = win.hide();
        }
    }
    let rx = ask_ui_to_save(app);
    let app = app.clone();
    // Wait off the main thread: the UI's save goes through a command that runs on it.
    std::thread::spawn(move || {
        let _ = rx.recv_timeout(SAVE_TIMEOUT);
        if let Ok(dir) = app.path().app_data_dir() {
            let _ = crate::platform::shield::clear_os_shield(&dir);
        }
        app.exit(0);
    });
}

/// The system is ending the session (shutdown, restart, sign-out): let the UI save, waiting here
/// on the system-monitor thread (never the main thread) for at most SAVE_TIMEOUT. The system may
/// end the process right after, so this does not try to exit on its own.
pub fn save_before_shutdown<R: Runtime>(app: &AppHandle<R>) {
    let rx = ask_ui_to_save(app);
    let _ = rx.recv_timeout(SAVE_TIMEOUT);
}
