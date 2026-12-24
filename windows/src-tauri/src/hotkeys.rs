// Global keyboard shortcuts (opt-in): pause/resume, close the pet's bubble, start the last task.
// The system registers them (on Windows its own RegisterHotKey, see win32.rs), so nothing reads the
// keyboard: it tells us only when one of these exact combinations is pressed. Off by default,
// because a global combination takes those keys away from every other app (Ctrl+Alt+B/P/F are used
// by some editors, and Ctrl+Alt is AltGr on many keyboards).

/// The keys held down with the letter. On a Mac they are called Control and Option.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Combo {
    CtrlAlt,
    CtrlAltShift,
}

/// Hotkey id, the letter (on Windows, also its virtual-key code) and what it does (a
/// "tray-command" the main window already understands).
pub const HOTKEYS: [(i32, u32, &str); 3] = [
    (1, b'P' as u32, "toggle-pause"),
    (2, b'B' as u32, "dismiss-bubble"),
    (3, b'F' as u32, "start:0"),
];

/// The keys for a setting value, or None when shortcuts are off (or unknown).
pub fn combo_for(mode: &str) -> Option<Combo> {
    match mode {
        "ctrl-alt-shift" => Some(Combo::CtrlAltShift),
        "ctrl-alt" => Some(Combo::CtrlAlt),
        _ => None,
    }
}

/// Windows' MOD_* flags (winuser.h) for them.
#[cfg(any(windows, test))]
pub fn windows_modifiers(combo: Combo) -> u32 {
    const MOD_ALT: u32 = 0x0001;
    const MOD_CONTROL: u32 = 0x0002;
    const MOD_SHIFT: u32 = 0x0004;
    // Holding the keys down fires once, not over and over.
    const MOD_NOREPEAT: u32 = 0x4000;
    let shift = if combo == Combo::CtrlAltShift { MOD_SHIFT } else { 0 };
    MOD_CONTROL | MOD_ALT | shift | MOD_NOREPEAT
}

/// What a pressed hotkey id does.
#[cfg(any(windows, test))]
pub fn action_for(id: i32) -> Option<&'static str> {
    HOTKEYS
        .iter()
        .find(|(hid, _, _)| *hid == id)
        .map(|(_, _, action)| *action)
}

/// The actions whose bit is set in `failed_mask` (bit n = HOTKEYS[n] couldn't be registered,
/// usually because another app already owns that combination).
pub fn failed_actions(failed_mask: u32) -> Vec<String> {
    HOTKEYS
        .iter()
        .enumerate()
        .filter(|(i, _)| failed_mask & (1 << i) != 0)
        .map(|(_, (_, _, action))| (*action).to_string())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts_are_off_unless_the_user_picks_a_combination() {
        assert_eq!(combo_for("off"), None);
        assert_eq!(combo_for(""), None);
        assert_eq!(combo_for("ctrl-alt-del"), None);
        assert_eq!(combo_for("ctrl-alt").map(windows_modifiers), Some(0x4003));
        assert_eq!(combo_for("ctrl-alt-shift").map(windows_modifiers), Some(0x4007));
    }

    #[test]
    fn each_hotkey_maps_to_a_command_the_main_window_knows() {
        assert_eq!(action_for(1), Some("toggle-pause"));
        assert_eq!(action_for(2), Some("dismiss-bubble"));
        assert_eq!(action_for(3), Some("start:0"));
        assert_eq!(action_for(9), None);
        assert_eq!(failed_actions(0), Vec::<String>::new());
        assert_eq!(failed_actions(0b101), vec!["toggle-pause", "start:0"]);
    }
}
