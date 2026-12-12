// Windows notifications ("toasts") for when the desktop pet is hidden: the nudge, milestones and
// "goal reached" then come through Windows itself, which also reads them to screen readers and
// holds them during Do not disturb. Shown and handled on this PC by Windows; nothing leaves it.
// This file builds the toast's XML and reads back which button was pressed (any OS, testable);
// platform/toast.rs shows it (Windows only).
use serde::Deserialize;

/// The buttons a toast may have, as the main window names them. Anything else is dropped, so the
/// page can never make a toast do something the app doesn't handle.
pub const TOAST_ACTIONS: [&str; 3] = ["dismiss", "break5", "allow-once"];
/// Clicking the toast itself (not a button) opens the main window.
pub const TOAST_OPEN: &str = "open";

#[derive(Debug, Clone, Deserialize)]
pub struct ToastButton {
    pub id: String,
    pub label: String,
}

/// Escape text for an XML attribute or element.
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
pub fn toast_xml(title: &str, text: &str, buttons: &[ToastButton], silent: bool) -> String {
    let mut xml = format!(
        "<toast launch=\"{TOAST_OPEN}\" activationType=\"foreground\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual>",
        escape_xml(title),
        escape_xml(text)
    );
    let known: Vec<&ToastButton> = buttons
        .iter()
        .filter(|b| TOAST_ACTIONS.contains(&b.id.as_str()) && !b.label.trim().is_empty())
        .take(3)
        .collect();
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
            &[button("dismiss", "I'm back on it"), button("break5", "5 min break"), button("allow-once", "Allow this session")],
            false,
        );
        assert!(xml.starts_with("<toast launch=\"open\""));
        assert!(xml.contains("<text>Pip</text><text>YouTube? Back to &quot;Report&quot; &lt;now&gt; &amp; then</text>"));
        assert!(xml.contains("<action content=\"I&apos;m back on it\" arguments=\"dismiss\""));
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
                button("dismiss", "A"),
                button("break5", "B"),
                button("allow-once", ""),
                button("dismiss", "C"),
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
    fn clicks_map_back_to_known_commands_only() {
        assert_eq!(toast_action("dismiss"), Some("dismiss"));
        assert_eq!(toast_action("allow-once"), Some("allow-once"));
        assert_eq!(toast_action("open"), Some("open"));
        assert_eq!(toast_action("quit"), None);
        assert_eq!(escape_xml("a\u{1}b"), "ab");
    }
}
