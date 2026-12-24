// The system's notifications ("toasts" on Windows) for when the desktop pet is hidden or cannot be
// there: the nudge, milestones and "goal reached" then come through the system itself, which also
// reads them to screen readers and holds them during Do not disturb. Shown and handled on this
// computer; nothing leaves it. This file says what one may have, builds Windows' XML for it and reads
// back which button was pressed (any OS, testable); platform/ shows it.
use serde::Deserialize;
use std::time::Duration;

/// The buttons a toast may have, as the main window names them. Anything else is dropped, so the
/// page can never make a toast do something the app doesn't handle.
pub const TOAST_ACTIONS: [&str; 5] = ["take-back", "break5", "allow-once", "resume", "stop"];
/// Clicking the toast itself (not a button) opens the main window.
pub const TOAST_OPEN: &str = "open";

/// The tag of the one that says why pop_OUT closes by itself. It has to stay when pop_OUT is gone.
pub const LAST_WORDS: &str = "closed";

#[derive(Debug, Clone, Deserialize)]
pub struct ToastButton {
    pub id: String,
    pub label: String,
}

/// A notification, as the main window asks for it.
#[derive(Debug, Clone)]
pub struct Notice {
    /// One on screen per tag: a new nudge replaces the last one.
    pub tag: String,
    pub title: String,
    pub text: String,
    pub buttons: Vec<ToastButton>,
    pub silent: bool,
}

impl Notice {
    pub fn lifetime(&self) -> Duration {
        toast_lifetime(&self.tag)
    }
}

/// The buttons a notification really gets: known ones, with something written on them, three at most.
pub fn known_buttons(buttons: &[ToastButton]) -> Vec<&ToastButton> {
    buttons
        .iter()
        .filter(|b| TOAST_ACTIONS.contains(&b.id.as_str()) && !b.label.trim().is_empty())
        .take(3)
        .collect()
}

/// Escape text for an XML attribute or element.
#[cfg(any(windows, test))]
pub fn escape_xml(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            // Control characters aren't allowed in XML 1.0; a title could contain one.
            c if (c as u32) < 0x20 && c != '\n' && c != '\t' => {}
            c => out.push(c),
        }
    }
    out
}

/// The toast: who's talking, what they say, up to three known buttons, and the sound (or none).
#[cfg(any(windows, test))]
pub fn toast_xml(title: &str, text: &str, buttons: &[ToastButton], silent: bool) -> String {
    let mut xml = format!(
        "<toast launch=\"{TOAST_OPEN}\" activationType=\"foreground\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual>",
        escape_xml(title),
        escape_xml(text)
    );
    let known = known_buttons(buttons);
    if !known.is_empty() {
        xml.push_str("<actions>");
        for b in known {
            xml.push_str(&format!(
                "<action content=\"{}\" arguments=\"{}\" activationType=\"foreground\"/>",
                escape_xml(&b.label),
                escape_xml(&b.id)
            ));
        }
        xml.push_str("</actions>");
    }
    if silent {
        xml.push_str("<audio silent=\"true\"/>");
    }
    xml.push_str("</toast>");
    xml
}

/// How long a toast stays in Action Center, or in the list other systems keep. A nudge can name a
/// page from its window title, which pop_OUT never keeps on disk, so the system shouldn't keep it for
/// days either. pop_OUT takes a nudge away as soon as it is answered; this covers a crash, or a
/// notification nobody looked at.
pub fn toast_lifetime(tag: &str) -> Duration {
    match tag {
        "nudge" => Duration::from_secs(10 * 60),
        _ => Duration::from_secs(60 * 60),
    }
}

/// Windows' clock for `since_unix_epoch + lifetime`: 100 ns steps since 1 January 1601 (UTC).
#[cfg(any(windows, test))]
pub fn windows_time_after(since_unix_epoch: Duration, lifetime: Duration) -> i64 {
    const UNIX_EPOCH_IN_WINDOWS_TICKS: i64 = 116_444_736_000_000_000;
    let ticks = since_unix_epoch.saturating_add(lifetime).as_nanos() / 100;
    UNIX_EPOCH_IN_WINDOWS_TICKS.saturating_add(i64::try_from(ticks).unwrap_or(i64::MAX))
}

/// What a click on the toast means, or None for anything unexpected.
pub fn toast_action(arguments: &str) -> Option<&'static str> {
    if arguments == TOAST_OPEN {
        return Some(TOAST_OPEN);
    }
    TOAST_ACTIONS.iter().copied().find(|a| *a == arguments)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn button(id: &str, label: &str) -> ToastButton {
        ToastButton { id: id.into(), label: label.into() }
    }

    #[test]
    fn a_nudge_toast_has_the_pets_words_and_its_answers() {
        let xml = toast_xml(
            "Pip",
            "YouTube? Back to \"Report\" <now> & then",
            &[button("take-back", "I'm back on it"), button("break5", "5 min break"), button("allow-once", "Allow this session")],
            false,
        );
        assert!(xml.starts_with("<toast launch=\"open\""));
        assert!(xml.contains("<text>Pip</text><text>YouTube? Back to &quot;Report&quot; &lt;now&gt; &amp; then</text>"));
        assert!(xml.contains("<action content=\"I&apos;m back on it\" arguments=\"take-back\""));
        assert!(xml.contains("arguments=\"break5\""));
        assert!(xml.contains("arguments=\"allow-once\""));
        assert!(!xml.contains("<audio"), "Windows' own sound when sounds are on");
    }

    #[test]
    fn only_known_buttons_and_at_most_three() {
        let xml = toast_xml(
            "Pip",
            "Hi",
            &[
                button("run:calc.exe", "Evil"),
                button("take-back", "A"),
                button("break5", "B"),
                button("allow-once", ""),
                button("take-back", "C"),
                button("break5", "D"),
            ],
            true,
        );
        assert!(!xml.contains("calc"));
        assert_eq!(xml.matches("<action ").count(), 3);
        assert!(xml.ends_with("<audio silent=\"true\"/></toast>"));
        assert!(!toast_xml("Pip", "Goal reached!", &[], false).contains("<actions>"));
    }

    #[test]
    fn notifications_leave_action_center_on_their_own() {
        // A nudge goes within minutes; good news can wait a little longer.
        assert_eq!(toast_lifetime("nudge"), Duration::from_secs(600));
        assert_eq!(toast_lifetime("news"), Duration::from_secs(3600));
        // 1 January 1970 is 11 644 473 600 s after 1 January 1601.
        assert_eq!(windows_time_after(Duration::ZERO, Duration::ZERO), 116_444_736_000_000_000);
        // 13 December 2026, 10:00 UTC, plus ten minutes.
        let now = Duration::from_secs(1_797_156_000);
        assert_eq!(
            windows_time_after(now, toast_lifetime("nudge")),
            (11_644_473_600 + 1_797_156_000 + 600) * 10_000_000
        );
        assert_eq!(windows_time_after(Duration::MAX, Duration::MAX), i64::MAX);
    }

    #[test]
    fn clicks_map_back_to_known_commands_only() {
        assert_eq!(toast_action("take-back"), Some("take-back"));
        assert_eq!(toast_action("allow-once"), Some("allow-once"));
        assert_eq!(toast_action("resume"), Some("resume"));
        assert_eq!(toast_action("stop"), Some("stop"));
        assert_eq!(toast_action("open"), Some("open"));
        assert_eq!(toast_action("quit"), None);
        assert_eq!(escape_xml("a\u{1}b"), "ab");
    }
}
