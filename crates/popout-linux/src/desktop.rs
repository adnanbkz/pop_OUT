//! Which desktop this is, read once from the variables it sets, and what follows from that alone.
//! Desktops differ in what they allow, and few of them can be asked: where there is no question to
//! ask, the ones known to work are listed, and any other counts as "no".

/// Reads one environment variable.
pub trait Env: Fn(&str) -> Option<String> {}
impl<F: Fn(&str) -> Option<String>> Env for F {}

/// Desktops that start what is in the autostart folder. Others (Sway, i3, Hyprland...) leave it to
/// the user, unless systemd does it there.
const AUTOSTARTS: [&str; 17] = [
    "gnome",
    "kde",
    "xfce",
    "mate",
    "cinnamon",
    "x-cinnamon",
    "lxqt",
    "lxde",
    "budgie",
    "pantheon",
    "unity",
    "deepin",
    "dde",
    "cosmic",
    "enlightenment",
    "ukui",
    "trinity",
];

/// Wayland desktops that let a window of XWayland choose its place, which is how the pet floats.
/// Sway is not one: it puts such windows back in the middle each time they move.
const PLACES_XWAYLAND: [&str; 10] = [
    "gnome",
    "kde",
    "cinnamon",
    "x-cinnamon",
    "budgie",
    "pantheon",
    "unity",
    "hyprland",
    "labwc",
    "wayfire",
];

/// wlroots desktops where a minimized window can be brought back: they have a panel, or minimizing
/// at all. On Sway a minimized window simply stays, so the button would lie.
const MINIMIZES: [&str; 2] = ["labwc", "wayfire"];

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Desktop {
    /// In small letters, from the most to the least exact: "ubuntu", "gnome".
    names: Vec<String>,
    /// The session draws with Wayland. X11 can be there too, for older apps (XWayland).
    pub wayland: bool,
    /// The X11 screen, if it is on this computer.
    pub x11: Option<String>,
    /// Our own windows are drawn with X11.
    pub draws_with_x11: bool,
}

impl Desktop {
    pub fn read(env: impl Env) -> Desktop {
        let get = |name: &str| env(name).filter(|value| !value.trim().is_empty());
        let names = [
            "XDG_CURRENT_DESKTOP",
            "XDG_SESSION_DESKTOP",
            "DESKTOP_SESSION",
        ]
        .into_iter()
        .find_map(get)
        .unwrap_or_default()
        .split(':')
        .map(|name| name.trim().to_lowercase())
        .filter(|name| !name.is_empty())
        .collect();
        let has_socket = get("WAYLAND_DISPLAY").is_some() || get("WAYLAND_SOCKET").is_some();
        let wayland = match get("XDG_SESSION_TYPE").as_deref() {
            // A Wayland window inside an X11 session (someone trying Sway in a window, say) can
            // leave its variable behind: the session is still X11.
            Some("x11") => false,
            Some("wayland") => true,
            _ => has_socket,
        };
        // Only a screen of this computer: through SSH it can be another one's.
        let x11 = get("DISPLAY").filter(|name| name.starts_with(':') || name.starts_with("unix:"));
        let draws_with_x11 = match get("GDK_BACKEND")
            .as_deref()
            .and_then(|list| list.split(',').next())
        {
            Some("x11") => true,
            Some("wayland") => false,
            _ => !wayland,
        };
        Desktop {
            names,
            wayland,
            draws_with_x11: draws_with_x11 && x11.is_some(),
            x11,
        }
    }

    fn is_one_of(&self, list: &[&str]) -> bool {
        self.names.iter().any(|name| list.contains(&name.as_str()))
    }

    pub fn is_gnome(&self) -> bool {
        self.is_one_of(&["gnome", "ubuntu", "gnome-classic", "gnome-flashback"])
    }

    pub fn starts_apps_at_sign_in(&self) -> bool {
        self.is_one_of(&AUTOSTARTS)
    }

    /// On Wayland. On X11 any window may choose its place.
    pub fn places_xwayland(&self) -> bool {
        self.is_one_of(&PLACES_XWAYLAND)
    }

    pub fn minimizes(&self) -> bool {
        self.is_one_of(&MINIMIZES)
    }
}

/// See [`crate::choose_display`].
pub fn choose_display(env: impl Env) -> Option<&'static str> {
    if env("GDK_BACKEND").is_some_and(|value| !value.trim().is_empty()) {
        return None;
    }
    let desktop = Desktop::read(env);
    (desktop.wayland && desktop.x11.is_some()).then_some("x11")
}

/// Window managers of X11 that say they can minimize but have nowhere to show it, so a window put
/// away would be lost. By the name they give themselves.
const LOSES_MINIMIZED: [&str; 12] = [
    "i3",
    "bspwm",
    "dwm",
    "xmonad",
    "qtile",
    "herbstluftwm",
    "spectrwm",
    "leftwm",
    "ratpoison",
    "stumpwm",
    "notion",
    "lg3d",
];

pub fn brings_minimized_back(window_manager: &str) -> bool {
    let name = window_manager.trim().to_lowercase();
    !name.is_empty() && !LOSES_MINIMIZED.contains(&name.as_str())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// An environment made of these variables only.
    pub fn env<'a>(vars: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        |name| {
            vars.iter()
                .find(|(n, _)| *n == name)
                .map(|(_, value)| value.to_string())
        }
    }

    const GNOME: &[(&str, &str)] = &[
        ("XDG_CURRENT_DESKTOP", "ubuntu:GNOME"),
        ("XDG_SESSION_TYPE", "wayland"),
        ("WAYLAND_DISPLAY", "wayland-0"),
        ("DISPLAY", ":0"),
    ];

    fn with<'a>(
        more: &[(&'a str, &'a str)],
        base: &[(&'a str, &'a str)],
    ) -> Vec<(&'a str, &'a str)> {
        more.iter().chain(base).copied().collect()
    }

    #[test]
    fn the_pet_floats_through_xwayland_unless_the_user_chose() {
        assert_eq!(choose_display(env(GNOME)), Some("x11"));
        assert_eq!(
            choose_display(env(&with(&[("GDK_BACKEND", "wayland")], GNOME))),
            None
        );
        assert_eq!(
            choose_display(env(&with(&[("GDK_BACKEND", "")], GNOME))),
            Some("x11")
        );
        // No XWayland, or one of another computer.
        assert_eq!(choose_display(env(&with(&[("DISPLAY", "")], GNOME))), None);
        assert_eq!(
            choose_display(env(&with(&[("DISPLAY", "localhost:10.0")], GNOME))),
            None
        );
        // Plain X11, and nothing at all.
        assert_eq!(
            choose_display(env(&[("DISPLAY", ":0"), ("XDG_SESSION_TYPE", "x11")])),
            None
        );
        assert_eq!(choose_display(env(&[])), None);
    }

    #[test]
    fn the_session_says_what_draws_it() {
        let desktop = Desktop::read(env(GNOME));
        assert!(desktop.wayland && desktop.is_gnome());
        assert_eq!(desktop.x11.as_deref(), Some(":0"));
        assert!(!desktop.draws_with_x11, "GTK chooses Wayland by itself");
        assert!(Desktop::read(env(&with(&[("GDK_BACKEND", "x11")], GNOME))).draws_with_x11);
        assert!(Desktop::read(env(&with(&[("GDK_BACKEND", "x11,wayland")], GNOME))).draws_with_x11);

        let old = Desktop::read(env(&[("DISPLAY", ":0"), ("DESKTOP_SESSION", "xfce")]));
        assert!(!old.wayland && old.draws_with_x11 && old.starts_apps_at_sign_in());
        // Sway tried in a window of an X11 session.
        assert!(
            !Desktop::read(env(&[
                ("XDG_SESSION_TYPE", "x11"),
                ("WAYLAND_DISPLAY", "wayland-1"),
                ("DISPLAY", ":0")
            ]))
            .wayland
        );
        // Started from a terminal that lost most variables.
        assert!(Desktop::read(env(&[("WAYLAND_DISPLAY", "wayland-1")])).wayland);
        assert_eq!(Desktop::read(env(&[])), Desktop::default());
        // Nothing to draw with: no pet, whatever GDK_BACKEND says.
        assert!(!Desktop::read(env(&[("GDK_BACKEND", "x11")])).draws_with_x11);
    }

    #[test]
    fn only_desktops_known_to_do_something_are_said_to_do_it() {
        let named = |name: &str| Desktop::read(env(&[("XDG_CURRENT_DESKTOP", name)]));
        for name in [
            "GNOME",
            "KDE",
            "XFCE",
            "X-Cinnamon",
            "ubuntu:GNOME",
            "Budgie:GNOME",
            "LXQt",
            "COSMIC",
        ] {
            assert!(named(name).starts_apps_at_sign_in(), "{name}");
        }
        for name in ["sway", "i3", "Hyprland", "river", "", "something new"] {
            assert!(!named(name).starts_apps_at_sign_in(), "{name}");
        }
        assert!(named("KDE").places_xwayland() && named("Hyprland").places_xwayland());
        assert!(!named("sway").places_xwayland() && !named("niri").places_xwayland());
        assert!(named("labwc:wlroots").minimizes() && !named("sway").minimizes());
    }

    #[test]
    fn a_window_is_not_minimized_where_it_could_not_be_brought_back() {
        for name in [
            "GNOME Shell",
            "KWin",
            "Xfwm4",
            "Openbox",
            "Mutter (Muffin)",
            "Marco",
        ] {
            assert!(brings_minimized_back(name), "{name}");
        }
        for name in ["i3", "bspwm", "dwm", "LG3D", ""] {
            assert!(!brings_minimized_back(name), "{name}");
        }
    }
}
