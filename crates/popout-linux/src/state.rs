//! What is known of the desktop, put together from who knows each part: the screen (X11 or Wayland),
//! the message buses and the variables of the session. No system in it: `hub.rs` keeps it up to date.
use crate::desktop::Desktop;
use crate::names::is_shell;
use crate::{Abilities, Front, OpenApp, Sees};

/// What the connection to the screen can do.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ScreenCan {
    pub sees: Sees,
    pub idle: bool,
    pub minimize: bool,
    pub hotkeys: bool,
    /// Windows can be see-through. If not, the pet would stand in a black box.
    pub blends: bool,
    /// A panel with room for icons of the old kind (X11 only).
    pub old_tray: bool,
}

/// What the message bus of the session says there is.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BusCan {
    pub notices: bool,
    pub buttons: bool,
    pub idle: bool,
    /// A panel that shows icons.
    pub panel: bool,
    /// systemd starts what is in the autostart folder, on desktops that do not do it themselves.
    pub autostart: bool,
}

/// `tray_library` is only asked with a panel to use it in: looking for it loads it.
pub fn abilities(
    desktop: &Desktop,
    has_home: bool,
    screen: ScreenCan,
    bus: BusCan,
    tray_library: impl Fn() -> bool,
) -> Abilities {
    // Every action is on a window of another app, so it needs to see them.
    let windows = screen.sees != Sees::Nothing;
    // An icon of the old kind inside a Wayland session would float loose on the screen.
    let panel = bus.panel || (screen.old_tray && !desktop.wayland);
    Abilities {
        sees: screen.sees,
        idle: screen.idle || bus.idle,
        floating_pet: desktop.draws_with_x11
            && if desktop.wayland {
                desktop.places_xwayland()
            } else {
                screen.blends
            },
        tray: panel && tray_library(),
        autostart: has_home && (desktop.starts_apps_at_sign_in() || bus.autostart),
        put_away: windows && screen.minimize,
        close_apps: windows,
        go_back: windows,
        hotkeys: screen.hotkeys,
        notices: bus.notices,
        notice_buttons: bus.notices && bus.buttons,
    }
}

/// Who says the screen is locked. Desktops tell it in different places, some in both.
#[derive(Clone, Copy, Debug)]
pub enum Lock {
    /// The sign-in service (logind).
    Login,
    /// The screen saver.
    Saver,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Locks([bool; 2]);

impl Locks {
    /// True if with this it locked or unlocked: the second to say it adds nothing.
    pub fn set(&mut self, by: Lock, locked: bool) -> bool {
        let before = self.locked();
        self.0[by as usize] = locked;
        self.locked() != before
    }

    pub fn locked(&self) -> bool {
        self.0.contains(&true)
    }
}

/// Behind the lock there is nobody working, and what was open is nobody's business.
pub fn behind_the_lock(front: Front, locked: bool) -> Front {
    if !locked {
        return front;
    }
    Front {
        sees: front.sees,
        locked: true,
        idle_seconds: front.idle_seconds,
        ..Front::default()
    }
}

/// Whether it is worth telling. Time away changes always and is not news.
pub fn is_news(front: &Front, told: Option<&Front>) -> bool {
    told.is_none_or(|told| {
        Front {
            idle_seconds: told.idle_seconds,
            ..front.clone()
        } != *told
    })
}

/// The main window asked and got `answer`, and it goes by the last thing it hears. If that is not what
/// it was told, the next word is news whatever it says, also that the one it was told is back.
pub fn answered(told: &mut Option<Front>, answer: &Front) {
    if is_news(answer, told.as_ref()) {
        *told = None;
    }
}

/// Each app once, by name, without pop_OUT nor the desktop.
pub fn open_list(windows: impl IntoIterator<Item = (String, String)>) -> Vec<OpenApp> {
    let mut list: Vec<OpenApp> = Vec::new();
    for (app, title) in windows {
        if !is_shell(&app) && !list.iter().any(|open| open.app == app) {
            list.push(OpenApp { app, title });
        }
    }
    list.sort_by(|a, b| a.app.cmp(&b.app));
    list
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::desktop::tests::env;

    const X11: ScreenCan = ScreenCan {
        sees: Sees::Titles,
        idle: true,
        minimize: true,
        hotkeys: true,
        blends: true,
        old_tray: false,
    };
    const BUS: BusCan = BusCan {
        notices: true,
        buttons: true,
        idle: false,
        panel: true,
        autostart: false,
    };

    fn desktop(name: &str, kind: &str, backend: &str) -> Desktop {
        Desktop::read(env(&[
            ("XDG_CURRENT_DESKTOP", name),
            ("XDG_SESSION_TYPE", kind),
            ("DISPLAY", ":0"),
            ("GDK_BACKEND", backend),
        ]))
    }

    fn yes() -> bool {
        true
    }

    #[test]
    fn everything_works_on_a_common_x11_desktop() {
        let can = abilities(&desktop("XFCE", "x11", ""), true, X11, BUS, yes);
        let all = Abilities {
            sees: Sees::Titles,
            idle: true,
            floating_pet: true,
            tray: true,
            autostart: true,
            put_away: true,
            close_apps: true,
            go_back: true,
            hotkeys: true,
            notices: true,
            notice_buttons: true,
        };
        assert_eq!(can, all);
    }

    #[test]
    fn gnome_on_wayland_is_an_honest_timer_with_a_pet() {
        let bus = BusCan {
            idle: true,
            panel: false,
            ..BUS
        };
        let can = abilities(
            &desktop("ubuntu:GNOME", "wayland", "x11"),
            true,
            ScreenCan::default(),
            bus,
            yes,
        );
        assert_eq!(can.sees, Sees::Nothing);
        assert!(!can.go_back && !can.put_away && !can.close_apps && !can.hotkeys && !can.tray);
        assert!(can.idle && can.floating_pet && can.autostart && can.notices && can.notice_buttons);
    }

    #[test]
    fn sway_sees_the_apps_but_the_pet_cannot_float() {
        let screen = ScreenCan {
            sees: Sees::Titles,
            idle: true,
            ..ScreenCan::default()
        };
        let can = abilities(&desktop("sway", "wayland", "x11"), true, screen, BUS, yes);
        assert!(can.go_back && can.close_apps);
        assert!(!can.floating_pet && !can.put_away && !can.hotkeys && !can.autostart);
        let with_systemd = BusCan {
            autostart: true,
            ..BUS
        };
        assert!(
            abilities(
                &desktop("sway", "wayland", "x11"),
                true,
                screen,
                with_systemd,
                yes
            )
            .autostart
        );
        assert!(
            !abilities(
                &desktop("sway", "wayland", "x11"),
                false,
                screen,
                with_systemd,
                yes
            )
            .autostart,
            "nowhere to write it"
        );
    }

    #[test]
    fn nothing_is_promised_when_nobody_answers() {
        // No session bus, and the screen connection was lost.
        let can = abilities(
            &desktop("i3", "x11", ""),
            true,
            ScreenCan::default(),
            BusCan::default(),
            yes,
        );
        assert_eq!(can, Abilities::default());
        assert_eq!(
            abilities(
                &Desktop::default(),
                false,
                ScreenCan::default(),
                BusCan::default(),
                yes
            ),
            Abilities::default()
        );
    }

    #[test]
    fn the_pet_needs_x11_and_see_through_windows() {
        let floats =
            |desktop: Desktop, screen| abilities(&desktop, true, screen, BUS, yes).floating_pet;
        assert!(
            !floats(
                desktop("i3", "x11", ""),
                ScreenCan {
                    blends: false,
                    ..X11
                }
            ),
            "a pet in a black box"
        );
        assert!(
            !floats(desktop("KDE", "wayland", "wayland"), X11),
            "the user chose Wayland"
        );
        assert!(floats(
            desktop("KDE", "wayland", "x11"),
            ScreenCan::default()
        ));
    }

    #[test]
    fn an_icon_needs_a_panel_and_the_library_that_draws_it() {
        let can = |desktop: Desktop, screen, bus, library: fn() -> bool| {
            abilities(&desktop, true, screen, bus, library).tray
        };
        let no_panel = BusCan {
            panel: false,
            ..BUS
        };
        let old = ScreenCan {
            old_tray: true,
            ..X11
        };
        assert!(!can(desktop("KDE", "x11", ""), X11, BUS, || false));
        assert!(can(desktop("XFCE", "x11", ""), old, no_panel, yes));
        assert!(!can(desktop("KDE", "wayland", "x11"), old, no_panel, yes));
        // Without a panel nobody even looks for it.
        assert!(!can(desktop("GNOME", "x11", ""), X11, no_panel, || panic!(
            "loaded for nothing"
        )));
    }

    #[test]
    fn a_lock_told_twice_is_one() {
        let mut locks = Locks::default();
        assert!(!locks.set(Lock::Login, false));
        assert!(locks.set(Lock::Saver, true));
        assert!(!locks.set(Lock::Login, true));
        assert!(!locks.set(Lock::Saver, false), "one of them is still on");
        assert!(locks.locked());
        assert!(locks.set(Lock::Login, false));
        assert!(!locks.locked());
    }

    #[test]
    fn nothing_is_said_of_what_is_behind_the_lock() {
        let front = Front {
            sees: Sees::Titles,
            app: "firefox.exe".into(),
            title: "A secret".into(),
            idle_seconds: 9,
            ..Front::default()
        };
        assert_eq!(behind_the_lock(front.clone(), false), front);
        let locked = behind_the_lock(front, true);
        assert!(locked.locked && locked.app.is_empty() && locked.title.is_empty());
        assert_eq!((locked.sees, locked.idle_seconds), (Sees::Titles, 9));
    }

    #[test]
    fn only_changes_are_told() {
        let front = |title: &str, idle_seconds| Front {
            title: title.into(),
            idle_seconds,
            ..Front::default()
        };
        assert!(is_news(&front("a", 0), None));
        assert!(!is_news(&front("a", 5), Some(&front("a", 0))));
        assert!(is_news(&front("b", 0), Some(&front("a", 0))));
        assert!(is_news(
            &Front {
                sees: Sees::Titles,
                ..front("a", 0)
            },
            Some(&front("a", 0))
        ));
    }

    #[test]
    fn going_back_to_a_window_is_news_after_asking_about_another() {
        let front = |app: &str, idle_seconds| Front {
            app: app.into(),
            is_self: app == "pop_out.exe",
            idle_seconds,
            ..Front::default()
        };
        let (work, ours) = (front("code.exe", 0), front("pop_out.exe", 0));
        let mut told = Some(work.clone());
        answered(&mut told, &front("code.exe", 7));
        assert!(!is_news(&work, told.as_ref()), "it got what it knew");
        // pop_OUT is in front for a moment, a session starts and asks, and the work is back before
        // the thread of the screen has looked.
        answered(&mut told, &ours);
        assert!(
            is_news(&work, told.as_ref()),
            "or the session would go on \"between windows\""
        );
        let mut told = None;
        answered(&mut told, &ours);
        assert!(
            is_news(&work, told.as_ref()),
            "asked before anything was told"
        );
    }

    #[test]
    fn the_list_of_open_apps_has_each_one_once() {
        let windows = [
            ("firefox.exe", "One"),
            ("pop_out.exe", "pop_OUT"),
            ("explorer.exe", "Files"),
            ("", "?"),
            ("code.exe", "main.rs"),
            ("firefox.exe", "Two"),
        ];
        let list = open_list(windows.map(|(app, title)| (app.to_string(), title.to_string())));
        let seen: Vec<_> = list
            .iter()
            .map(|open| (open.app.as_str(), open.title.as_str()))
            .collect();
        assert_eq!(seen, [("code.exe", "main.rs"), ("firefox.exe", "One")]);
    }
}
