//! Going back to the work window and putting another one away. X11 and Wayland do each step their own
//! way ([`Windows`]); when a step may be done, and in which order, is decided once, here.
use crate::names::is_shell;
use crate::WentBack;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// How long a desktop may take to bring a window to the front. After that it is a "no": most of them
/// then make the window's button blink instead.
const PATIENCE: Duration = Duration::from_millis(400);

/// The windows of other apps, by a number that is theirs while they are open.
pub trait Windows {
    /// The one in front: its number and its app, as in [`crate::Front::app`].
    fn in_front(&self) -> Option<(u64, String)>;
    /// The app of a window, or None if it was closed.
    fn app_of(&self, window: u64) -> Option<String>;
    /// Each of these asks the desktop and does not wait. False if it cannot even be asked.
    fn activate(&self, window: u64) -> bool;
    fn minimize(&self, window: u64) -> bool;
    fn close(&self, window: u64) -> bool;
    /// Waits until something changes in front, for this long at most.
    fn wait_for_change(&self, at_most: Duration);
}

/// The last window that was work. Only in memory: its number and its app, never its title.
#[derive(Default)]
pub struct Work(Mutex<Option<(u64, String)>>);

impl Work {
    pub fn remember(&self, windows: &(impl Windows + ?Sized)) {
        let Some(front) = windows.in_front().filter(|(_, app)| !is_shell(app)) else {
            return;
        };
        *self.0.lock().unwrap() = Some(front);
    }

    /// The window, if it is still open. The desktop may give the number of a closed one to
    /// another, so the app has to be the same too.
    fn window(&self, windows: &(impl Windows + ?Sized)) -> Option<u64> {
        let (window, app) = self.0.lock().unwrap().clone()?;
        (windows.app_of(window)? == app).then_some(window)
    }

    pub fn go_back(&self, windows: &(impl Windows + ?Sized)) -> WentBack {
        let Some(work) = self.window(windows) else {
            return WentBack::Gone;
        };
        let is_there = || windows.in_front().is_some_and(|(front, _)| front == work);
        if is_there() {
            return WentBack::Same;
        }
        if !windows.activate(work) {
            return WentBack::Refused;
        }
        let start = Instant::now();
        loop {
            if is_there() {
                return WentBack::Done;
            }
            let waited = start.elapsed();
            if waited >= PATIENCE {
                return WentBack::Refused;
            }
            windows.wait_for_change(PATIENCE - waited);
        }
    }

    /// Only the window in front, and only if it still is one of `app`: between the moment the rules
    /// decided and now, the user may have gone somewhere else.
    pub fn put_away(&self, windows: &(impl Windows + ?Sized), app: &str, close: bool) -> bool {
        let app = app.trim().to_lowercase();
        let Some((window, _)) = windows
            .in_front()
            .filter(|(_, front)| !is_shell(front) && *front == app)
        else {
            return false;
        };
        let done = if close {
            windows.close(window)
        } else {
            windows.minimize(window)
        };
        if done {
            if let Some(work) = self.window(windows).filter(|work| *work != window) {
                windows.activate(work);
            }
        }
        done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// A desktop with some windows, which writes down what it was asked.
    #[derive(Default)]
    struct Desk {
        open: RefCell<Vec<(u64, &'static str)>>,
        front: RefCell<Option<u64>>,
        asked: RefCell<Vec<String>>,
        /// It lets apps bring windows to the front.
        allows: bool,
        /// The change is only seen after waiting.
        is_slow: bool,
        cannot_minimize: bool,
    }

    impl Desk {
        fn with(open: &[(u64, &'static str)], front: u64) -> Desk {
            Desk {
                open: RefCell::new(open.to_vec()),
                front: RefCell::new(Some(front)),
                allows: true,
                ..Desk::default()
            }
        }
        fn asked(&self) -> Vec<String> {
            self.asked.take()
        }
        fn note(&self, what: &str, window: u64) {
            self.asked.borrow_mut().push(format!("{what} {window}"));
        }
        fn go_to(&self, window: u64) {
            *self.front.borrow_mut() = Some(window);
        }
    }

    impl Windows for Desk {
        fn in_front(&self) -> Option<(u64, String)> {
            let front = (*self.front.borrow())?;
            Some((front, self.app_of(front)?))
        }
        fn app_of(&self, window: u64) -> Option<String> {
            let open = self.open.borrow();
            open.iter()
                .find(|(id, _)| *id == window)
                .map(|(_, app)| app.to_string())
        }
        fn activate(&self, window: u64) -> bool {
            self.note("activate", window);
            if self.allows && !self.is_slow {
                self.go_to(window);
            }
            true
        }
        fn minimize(&self, window: u64) -> bool {
            self.note("minimize", window);
            !self.cannot_minimize
        }
        fn close(&self, window: u64) -> bool {
            self.note("close", window);
            true
        }
        fn wait_for_change(&self, at_most: Duration) {
            assert!(at_most <= PATIENCE);
            if self.is_slow && self.allows {
                self.go_to(1);
            } else {
                std::thread::sleep(at_most);
            }
        }
    }

    const CODE_AND_STEAM: &[(u64, &str)] = &[(1, "code.exe"), (2, "steam.exe")];

    #[test]
    fn it_goes_back_to_the_work_window() {
        let desk = Desk::with(CODE_AND_STEAM, 1);
        let work = Work::default();
        assert_eq!(work.go_back(&desk), WentBack::Gone, "none yet");
        work.remember(&desk);
        assert_eq!(work.go_back(&desk), WentBack::Same);
        assert_eq!(desk.asked(), [""; 0], "nothing to ask for");
        desk.go_to(2);
        assert_eq!(work.go_back(&desk), WentBack::Done);
        assert_eq!(desk.asked(), ["activate 1"]);
    }

    #[test]
    fn a_slow_desktop_is_waited_for_and_one_that_refuses_is_believed() {
        let mut desk = Desk::with(CODE_AND_STEAM, 1);
        let work = Work::default();
        work.remember(&desk);
        desk.go_to(2);
        desk.is_slow = true;
        assert_eq!(work.go_back(&desk), WentBack::Done);
        desk.go_to(2);
        desk.allows = false;
        let start = Instant::now();
        assert_eq!(work.go_back(&desk), WentBack::Refused);
        assert!(
            start.elapsed() < PATIENCE * 3,
            "the window of pop_OUT waits meanwhile"
        );
    }

    #[test]
    fn a_closed_window_is_gone_even_if_another_got_its_number() {
        let desk = Desk::with(CODE_AND_STEAM, 1);
        let work = Work::default();
        work.remember(&desk);
        desk.go_to(2);
        *desk.open.borrow_mut() = vec![(2, "steam.exe")];
        assert_eq!(work.go_back(&desk), WentBack::Gone);
        *desk.open.borrow_mut() = vec![(1, "firefox.exe"), (2, "steam.exe")];
        assert_eq!(work.go_back(&desk), WentBack::Gone);
        assert_eq!(desk.asked(), [""; 0]);
    }

    #[test]
    fn pop_out_and_the_desktop_are_never_the_work() {
        let desk = Desk::with(
            &[
                (1, "code.exe"),
                (2, "pop_out.exe"),
                (3, "explorer.exe"),
                (4, ""),
            ],
            1,
        );
        let work = Work::default();
        work.remember(&desk);
        for other in [2, 3, 4, 9] {
            desk.go_to(other);
            work.remember(&desk);
            assert_eq!(work.window(&desk), Some(1), "{other}");
        }
    }

    #[test]
    fn only_the_app_the_rules_meant_is_put_away() {
        let desk = Desk::with(CODE_AND_STEAM, 1);
        let work = Work::default();
        work.remember(&desk);
        assert!(
            !work.put_away(&desk, "steam.exe", true),
            "the user is already back at work"
        );
        assert_eq!(desk.asked(), [""; 0]);
        desk.go_to(2);
        assert!(work.put_away(&desk, " Steam.exe", false));
        assert_eq!(
            desk.asked(),
            ["minimize 2", "activate 1"],
            "and the work comes to the front"
        );
        desk.go_to(2);
        assert!(work.put_away(&desk, "steam.exe", true));
        assert_eq!(desk.asked(), ["close 2", "activate 1"]);
    }

    #[test]
    fn pop_out_and_the_desktop_are_never_put_away() {
        for name in ["pop_out.exe", "explorer.exe", "lockapp.exe", ""] {
            let desk = Desk::with(&[(1, name)], 1);
            for close in [true, false] {
                assert!(!Work::default().put_away(&desk, name, close), "{name}");
            }
            assert_eq!(desk.asked(), [""; 0]);
        }
    }

    #[test]
    fn what_was_not_done_is_not_said_to_be() {
        let mut desk = Desk::with(CODE_AND_STEAM, 1);
        let work = Work::default();
        work.remember(&desk);
        desk.go_to(2);
        desk.cannot_minimize = true;
        assert!(!work.put_away(&desk, "steam.exe", false));
        assert_eq!(desk.asked(), ["minimize 2"]);
        // With no work window to go to, it is still put away.
        assert!(Work::default().put_away(&desk, "steam.exe", true));
        assert_eq!(desk.asked(), ["close 2"]);
    }
}
