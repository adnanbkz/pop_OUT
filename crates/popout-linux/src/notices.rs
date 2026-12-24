//! What a notification says and when it goes, apart from how it is sent (`session_bus.rs`).
use crate::{Notice, NOTICE_OPEN};
use std::time::{Duration, Instant};

/// The name the servers give to a click outside the buttons.
const CLICK: &str = "default";

/// What the server of this desktop understands.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Server {
    pub buttons: bool,
    /// It reads tags in the text (`<b>`), so a page called "<b>" would make it bold, or vanish.
    pub tags: bool,
}

impl Server {
    pub fn of(capabilities: &[String]) -> Server {
        let has = |name: &str| capabilities.iter().any(|other| other == name);
        Server {
            buttons: has("actions"),
            tags: has("body-markup"),
        }
    }

    pub fn text(&self, text: &str) -> String {
        // It travels as text that ends in a zero, so one in the middle would cut it.
        let text = text.replace('\0', "");
        if !self.tags {
            return text;
        }
        text.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    }

    /// Pairs of what to answer and what it says. The first is for a click outside the buttons, and
    /// no server shows it as one.
    pub fn actions(&self, buttons: &[(String, String)]) -> Vec<String> {
        if !self.buttons {
            return Vec::new();
        }
        [(CLICK.to_string(), "pop_OUT".to_string())]
            .iter()
            .chain(buttons)
            .flat_map(|(id, label)| [id.clone(), label.replace('\0', "")])
            .collect()
    }
}

/// What a press means to who showed the notification.
pub fn answer(pressed: &str) -> &str {
    if pressed == CLICK {
        NOTICE_OPEN
    } else {
        pressed
    }
}

/// The ones that are there, by the number the server gave them. `C` is what to do with an answer.
pub struct Shown<C>(Vec<One<C>>);

struct One<C> {
    id: u32,
    tag: String,
    /// Who has it: the name the bus gave to the server that showed it.
    server: String,
    until: Instant,
    on_click: C,
}

impl<C> Default for Shown<C> {
    fn default() -> Self {
        Shown(Vec::new())
    }
}

impl<C> Shown<C> {
    /// The number of the one to replace; 0, as the servers want it, if there is none.
    pub fn with_tag(&self, tag: &str) -> u32 {
        self.0
            .iter()
            .find(|one| one.tag == tag)
            .map_or(0, |one| one.id)
    }

    pub fn put(&mut self, id: u32, server: &str, notice: &Notice, on_click: C, now: Instant) {
        self.0.retain(|one| one.tag != notice.tag && one.id != id);
        self.0.push(One {
            id,
            tag: notice.tag.clone(),
            server: server.to_string(),
            // A week at most: more would not fit in a clock that started long ago.
            until: now + Duration::from_secs(notice.seconds.min(7 * 24 * 3600)),
            on_click,
        });
    }

    /// Forgets it and says what to do with its answers, once: servers close it after a press.
    pub fn take(&mut self, id: u32) -> Option<C> {
        let at = self.0.iter().position(|one| one.id == id)?;
        Some(self.0.swap_remove(at).on_click)
    }

    /// That server is gone, with all it showed. Not the ones of the next: many desktops start theirs
    /// with the first notification, so the word that there is one comes after what it shows.
    pub fn forget(&mut self, server: &str) {
        self.0.retain(|one| one.server != server);
    }

    /// The ones that have been there long enough.
    pub fn expired(&self, now: Instant) -> Vec<u32> {
        let old = self.0.iter().filter(|one| one.until <= now);
        old.map(|one| one.id).collect()
    }

    /// How long until the next one has to go. None: nothing to wait for.
    pub fn next(&self, now: Instant) -> Option<Duration> {
        let next = self.0.iter().map(|one| one.until).min()?;
        Some(next.saturating_duration_since(now))
    }

    pub fn all(&self) -> Vec<u32> {
        self.0.iter().map(|one| one.id).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(capabilities: &[&str]) -> Server {
        Server::of(
            &capabilities
                .iter()
                .map(|c| c.to_string())
                .collect::<Vec<_>>(),
        )
    }

    fn notice(tag: &str, seconds: u64) -> Notice {
        Notice {
            tag: tag.into(),
            title: "Mofle".into(),
            text: "?".into(),
            buttons: vec![("take-back".into(), "Ya vuelvo".into())],
            silent: false,
            seconds,
        }
    }

    #[test]
    fn a_page_title_cannot_draw_in_the_notification() {
        let page = "<a href='x'>R&D</a> > \"plan\"";
        assert_eq!(
            server(&["body", "body-markup"]).text(page),
            "&lt;a href='x'&gt;R&amp;D&lt;/a&gt; &gt; \"plan\""
        );
        assert_eq!(
            server(&["body"]).text(page),
            page,
            "a server without tags would show the codes"
        );
        assert_eq!(server(&[]).text("a\0b"), "ab");
    }

    #[test]
    fn buttons_only_go_to_who_can_show_them() {
        let buttons = notice("nudge", 1).buttons;
        assert_eq!(server(&["body"]).actions(&buttons), [""; 0]);
        assert_eq!(
            server(&["actions"]).actions(&buttons),
            ["default", "pop_OUT", "take-back", "Ya vuelvo"]
        );
        assert_eq!(
            server(&["actions"]).actions(&[]),
            ["default", "pop_OUT"],
            "a click still opens the window"
        );
        assert_eq!(answer("default"), "open");
        assert_eq!(answer("break5"), "break5");
    }

    #[test]
    fn a_new_one_takes_the_place_of_the_last_with_its_tag() {
        let now = Instant::now();
        let mut shown = Shown::default();
        assert_eq!(shown.with_tag("nudge"), 0);
        shown.put(7, ":1.5", &notice("nudge", 600), "a", now);
        shown.put(8, ":1.5", &notice("news", 3600), "b", now);
        assert_eq!((shown.with_tag("nudge"), shown.with_tag("news")), (7, 8));
        shown.put(7, ":1.5", &notice("nudge", 600), "c", now);
        assert_eq!(shown.take(7), Some("c"));
        assert_eq!(shown.take(7), None, "it answers once");
        assert_eq!(shown.all(), [8]);
    }

    #[test]
    fn a_server_that_has_just_started_keeps_what_it_shows() {
        let now = Instant::now();
        let mut shown = Shown::default();
        shown.put(1, ":1.5", &notice("news", 3600), "a", now);
        // The first one left; the next notification started another, and only then comes the word.
        shown.put(1, ":1.9", &notice("nudge", 600), "b", now);
        shown.put(2, ":1.5", &notice("old", 600), "c", now);
        shown.forget(":1.5");
        assert_eq!(shown.all(), [1]);
        shown.forget("");
        assert_eq!(
            shown.with_tag("nudge"),
            1,
            "before the first there was nobody"
        );
        assert_eq!(shown.take(1), Some("b"), "and its button still answers");
    }

    #[test]
    fn it_goes_when_its_time_is_over() {
        let now = Instant::now();
        let mut shown = Shown::default();
        assert_eq!(shown.next(now), None, "nothing to wake up for");
        shown.put(1, ":1.5", &notice("news", 3600), (), now);
        shown.put(2, ":1.5", &notice("nudge", 600), (), now);
        assert_eq!(shown.next(now), Some(Duration::from_secs(600)));
        assert_eq!(shown.expired(now), [0; 0]);
        let later = now + Duration::from_secs(601);
        assert_eq!(shown.expired(later), [2]);
        assert_eq!(shown.next(later), Some(Duration::ZERO));
        shown.take(2);
        assert_eq!(shown.next(later), Some(Duration::from_secs(2999)));
        shown.put(3, ":1.5", &notice("endless", u64::MAX), (), now);
        assert!(shown.next(now).is_some());
    }
}
