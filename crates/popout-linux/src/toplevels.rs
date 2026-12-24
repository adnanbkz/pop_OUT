//! The list of windows a wlroots desktop tells, kept up to date. It has no Wayland in it, so that it
//! can be tested on any computer: each window is a number, and `wayland.rs` knows which one is which.
use std::collections::BTreeMap;

/// What the desktop says of a window, besides its app and title.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct States {
    pub minimized: bool,
    pub in_front: bool,
    pub full_screen: bool,
}

impl States {
    /// The protocol sends a list of numbers of 4 bytes, one per state that is true. New ones may
    /// come some day, and half a number at the end is not one.
    pub fn from_bytes(bytes: &[u8]) -> States {
        let has = |state: u32| {
            let (numbers, _half) = bytes.as_chunks::<4>();
            numbers.contains(&state.to_ne_bytes())
        };
        States {
            minimized: has(1),
            in_front: has(2),
            full_screen: has(3),
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Toplevel {
    pub app_id: String,
    /// In memory while the window is open, like the rest: the rules need it to know the page.
    pub title: String,
    pub states: States,
    /// The screens it is on, the newest last.
    pub screens: Vec<u32>,
    /// When it came to the front, counted in changes. None if it is not there.
    since: Option<u64>,
}

/// Changes come in pieces and count only when the desktop says "done", or a window would for a moment
/// have the title of one page and the state of another.
#[derive(Default)]
pub struct Toplevels {
    windows: BTreeMap<u64, (Toplevel, Pending)>,
    changes: u64,
}

#[derive(Default)]
struct Pending {
    app_id: Option<String>,
    title: Option<String>,
    states: Option<States>,
}

impl Toplevels {
    pub fn added(&mut self, id: u64) {
        self.windows.entry(id).or_default();
    }

    pub fn closed(&mut self, id: u64) {
        self.windows.remove(&id);
    }

    pub fn clear(&mut self) {
        self.windows.clear();
    }

    fn pending(&mut self, id: u64) -> Option<&mut Pending> {
        self.windows.get_mut(&id).map(|(_, pending)| pending)
    }

    pub fn app_id(&mut self, id: u64, app_id: String) {
        if let Some(pending) = self.pending(id) {
            pending.app_id = Some(app_id);
        }
    }

    pub fn title(&mut self, id: u64, title: String) {
        if let Some(pending) = self.pending(id) {
            pending.title = Some(title);
        }
    }

    pub fn states(&mut self, id: u64, states: States) {
        if let Some(pending) = self.pending(id) {
            pending.states = Some(states);
        }
    }

    pub fn entered(&mut self, id: u64, screen: u32) {
        if let Some((window, _)) = self.windows.get_mut(&id) {
            window.screens.retain(|other| *other != screen);
            window.screens.push(screen);
        }
    }

    pub fn left(&mut self, id: u64, screen: u32) {
        if let Some((window, _)) = self.windows.get_mut(&id) {
            window.screens.retain(|other| *other != screen);
        }
    }

    pub fn done(&mut self, id: u64) {
        let Some((window, pending)) = self.windows.get_mut(&id) else {
            return;
        };
        if let Some(app_id) = pending.app_id.take() {
            window.app_id = app_id;
        }
        if let Some(title) = pending.title.take() {
            window.title = title;
        }
        if let Some(states) = pending.states.take() {
            window.states = states;
            if !states.in_front {
                window.since = None;
            } else if window.since.is_none() {
                self.changes += 1;
                window.since = Some(self.changes);
            }
        }
    }

    pub fn get(&self, id: u64) -> Option<&Toplevel> {
        self.windows.get(&id).map(|(window, _)| window)
    }

    /// The window in front. There can be one for each screen: the last that came is where the user is.
    pub fn front(&self) -> Option<(u64, &Toplevel)> {
        self.all()
            .filter(|(_, window)| window.since.is_some())
            .max_by_key(|(_, window)| window.since)
    }

    pub fn all(&self) -> impl Iterator<Item = (u64, &Toplevel)> {
        self.windows.iter().map(|(id, (window, _))| (*id, window))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FRONT: States = States {
        minimized: false,
        in_front: true,
        full_screen: false,
    };
    const BEHIND: States = States {
        minimized: false,
        in_front: false,
        full_screen: false,
    };

    fn open(windows: &mut Toplevels, id: u64, app: &str, states: States) {
        windows.added(id);
        windows.app_id(id, app.into());
        windows.title(id, format!("title of {app}"));
        windows.states(id, states);
        windows.done(id);
    }

    fn front(windows: &Toplevels) -> Option<&str> {
        windows.front().map(|(_, window)| window.app_id.as_str())
    }

    #[test]
    fn the_states_are_read_from_the_numbers_of_the_protocol() {
        let bytes = |numbers: &[u32]| {
            numbers
                .iter()
                .flat_map(|n| n.to_ne_bytes())
                .collect::<Vec<u8>>()
        };
        assert_eq!(States::from_bytes(&bytes(&[0, 2])), FRONT);
        assert_eq!(
            States::from_bytes(&bytes(&[2, 3])),
            States {
                full_screen: true,
                ..FRONT
            }
        );
        assert_eq!(
            States::from_bytes(&bytes(&[1])),
            States {
                minimized: true,
                ..BEHIND
            }
        );
        assert_eq!(States::from_bytes(&bytes(&[9, 0])), BEHIND);
        assert_eq!(States::from_bytes(&[]), BEHIND);
        let mut cut = bytes(&[0]);
        cut.push(2);
        assert_eq!(States::from_bytes(&cut), BEHIND);
    }

    #[test]
    fn changes_count_only_when_they_are_complete() {
        let mut windows = Toplevels::default();
        windows.added(1);
        windows.app_id(1, "editor".into());
        windows.states(1, FRONT);
        assert_eq!(front(&windows), None);
        windows.done(1);
        assert_eq!(front(&windows), Some("editor"));
        windows.title(1, "Chapter 2".into());
        assert_eq!(windows.get(1).unwrap().title, "");
        windows.done(1);
        assert_eq!(windows.get(1).unwrap().title, "Chapter 2");
        assert_eq!(
            front(&windows),
            Some("editor"),
            "a new title says nothing of who is in front"
        );
    }

    #[test]
    fn the_last_window_that_came_to_the_front_wins() {
        let mut windows = Toplevels::default();
        open(&mut windows, 1, "editor", FRONT);
        open(&mut windows, 2, "browser", FRONT);
        assert_eq!(front(&windows), Some("browser"));
        // The state is told again with each change: the editor did not come back by that.
        windows.states(
            1,
            States {
                full_screen: true,
                ..FRONT
            },
        );
        windows.done(1);
        assert_eq!(front(&windows), Some("browser"));
        windows.states(2, BEHIND);
        windows.done(2);
        assert_eq!(front(&windows), Some("editor"));
        windows.closed(1);
        assert_eq!(front(&windows), None, "an empty desktop");
    }

    #[test]
    fn it_knows_the_screen_of_a_window_that_moves() {
        let mut windows = Toplevels::default();
        open(&mut windows, 1, "editor", FRONT);
        windows.entered(1, 40);
        windows.entered(1, 50);
        windows.entered(1, 40);
        assert_eq!(windows.get(1).unwrap().screens, [50, 40]);
        windows.left(1, 40);
        assert_eq!(windows.get(1).unwrap().screens, [50]);
    }

    #[test]
    fn nothing_is_kept_of_a_closed_window_and_unknown_ones_are_ignored() {
        let mut windows = Toplevels::default();
        open(&mut windows, 1, "editor", FRONT);
        windows.closed(1);
        for id in [1, 9] {
            windows.app_id(id, "ghost".into());
            windows.title(id, "ghost".into());
            windows.states(id, FRONT);
            windows.entered(id, 1);
            windows.left(id, 1);
            windows.done(id);
        }
        assert_eq!(windows.all().count(), 0);
        open(&mut windows, 2, "a", FRONT);
        windows.clear();
        assert_eq!(windows.front(), None);
    }
}
