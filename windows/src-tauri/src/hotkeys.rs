// Global keyboard shortcuts (opt-in): pause/resume, close the pet's bubble, start the last task.
// They're registered with Windows' own RegisterHotKey on the system thread (see win32.rs), so
// nothing reads the keyboard: Windows tells us only when one of these exact combinations is
// pressed. Off by default, because a global combination takes those keys away from every other
// app (Ctrl+Alt+B/P/F are used by some editors, and Ctrl+Alt is AltGr on many keyboards).

/// Windows' MOD_* flags (winuser.h), kept here so the choice can be tested on any OS.
const MOD_ALT: u32 = 0x0001;
const MOD_CONTROL: u32 = 0x0002;
const MOD_SHIFT: u32 = 0x0004;
/// Holding the keys down fires once, not over and over.
const MOD_NOREPEAT: u32 = 0x4000;

/// Hotkey id, virtual-key code (the letter) and what it does (a "tray-command" the main
/// window already understands).
pub const HOTKEYS: [(i32, u32, &str); 3] = [
    (1, b'P' as u32, "toggle-pause"),
    (2, b'B' as u32, "dismiss-bubble"),
    (3, b'F' as u32, "start:0"),
];

/// The modifier flags for a setting value, or None when shortcuts are off (or unknown).
pub fn modifiers_for(mode: &str) -> Option<u32> {
    match mode {
        "ctrl-alt-shift" => Some(MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT),
        "ctrl-alt" => Some(MOD_CONTROL | MOD_ALT | MOD_NOREPEAT),
        _ => None,
    }
}

/// What a pressed hotkey id does.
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
        assert_eq!(modifiers_for("off"), None);
        assert_eq!(modifiers_for(""), None);
        assert_eq!(modifiers_for("ctrl-alt-del"), None);
        assert_eq!(modifiers_for("ctrl-alt"), Some(0x4003));
        assert_eq!(modifiers_for("ctrl-alt-shift"), Some(0x4007));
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
