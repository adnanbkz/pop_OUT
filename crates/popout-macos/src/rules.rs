//! What pop_OUT decides from what macOS says, without asking macOS anything: so it can be tested on
//! any computer.
use std::collections::BTreeMap;

// ---------- presenting ----------

// The bits of NSApplicationPresentationOptions, which AppKit gives for the app in front.
const HIDES_DOCK: usize = 1 << 1;
const HIDES_MENU_BAR: usize = 1 << 3;
const FULL_SCREEN: usize = 1 << 10;

/// A film, a game, slides or a call that fill the screen. An app in full screen is not enough: many
/// people write or code like that all day, and there the pet is welcome. What tells them apart is
/// that a film, slides or a call also ask macOS not to turn the screen off (`kept_awake`). Some
/// slides and games do not use macOS' full screen, but take the Dock and the menu bar away.
pub fn is_presenting(options: usize, kept_awake: bool) -> bool {
    let has = |bits| options & bits == bits;
    has(HIDES_DOCK | HIDES_MENU_BAR) || (has(FULL_SCREEN) && kept_awake)
}

/// Whether the pet can speak from its own window. Not over a presentation, if macOS' notifications
/// can say it instead: macOS knows when to hold them back.
pub fn pet_floats(presenting: bool, notices: bool) -> bool {
    !(presenting && notices)
}

/// Whether the pet's window goes invisible. Over a presentation it is seen only while it says
/// something, and that only happens where there are no notifications to say it.
pub fn pet_steps_aside(presenting: bool, speaking: bool) -> bool {
    presenting && !speaking
}

// ---------- locked ----------

/// Why nobody can be using this session. Each one has its own beginning and end.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Lock {
    screen: bool,
    saver: bool,
    /// Another user of this Mac has the screen.
    away: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LockSignal {
    Locked,
    Unlocked,
    SaverOn,
    SaverOff,
    Away,
    Here,
}

impl Lock {
    pub const fn new() -> Self {
        Self {
            screen: false,
            saver: false,
            away: false,
        }
    }

    pub fn is_locked(self) -> bool {
        self.screen || self.saver || self.away
    }

    pub fn hear(&mut self, signal: LockSignal) {
        match signal {
            LockSignal::Locked => self.screen = true,
            // Nobody unlocks a screen with the saver on it.
            LockSignal::Unlocked => (self.screen, self.saver) = (false, false),
            LockSignal::SaverOn => self.saver = true,
            LockSignal::SaverOff => self.saver = false,
            LockSignal::Away => self.away = true,
            LockSignal::Here => self.away = false,
        }
    }

    /// Whether to ask macOS if the screen is still locked, now that an app has come to the front.
    /// The signals of the lock are not in Apple's documentation: if one got lost, the clock would
    /// stay stopped for ever.
    pub fn is_worth_checking(self) -> bool {
        self.screen
    }
}

// ---------- the app in front ----------

/// What the main window was told last of the app in front. macOS says some things twice (an app and
/// then its window), and only changes are passed on.
pub struct Told<T>(Option<T>);

impl<T: PartialEq> Told<T> {
    pub const fn new() -> Self {
        Self(None)
    }

    /// Whether to tell it.
    pub fn is_news(&mut self, now: T) -> bool {
        let news = self.0.as_ref() != Some(&now);
        self.0 = Some(now);
        news
    }

    /// The main window asked and got this, and it goes by the last thing it hears. If that is not
    /// what it was told, the next word is news whatever it says, also that the one it was told is back.
    pub fn answered(&mut self, answer: &T) {
        if self.0.as_ref() != Some(answer) {
            self.0 = None;
        }
    }
}

// ---------- putting an app away ----------

/// Whether to count on an app that was asked to hide. macOS can answer no and hide it all the same: on
/// GitHub's Mac a Calculator that had just opened went away, and the pet said nothing. So a no only
/// counts from an app that cannot be hidden: one that has quit, or that is not in the Dock.
pub fn goes_away(answered: bool, has_quit: bool, in_the_dock: bool) -> bool {
    answered || (in_the_dock && !has_quit)
}

// ---------- notifications ----------

/// The notifications that should be there now, one for each tag. macOS takes its time between being
/// asked for one and showing it, and the user can be back at work by then: whoever is about to show one
/// looks here first. `C` is what to do with an answer.
pub struct Shown<C> {
    last: u64,
    by_tag: BTreeMap<String, (u64, C)>,
}

impl<C> Shown<C> {
    pub const fn new() -> Self {
        Self {
            last: 0,
            by_tag: BTreeMap::new(),
        }
    }

    /// Takes the place of the one with the same tag. Each has its own number, so that what is still
    /// on its way for an old one does nothing to the new.
    pub fn put(&mut self, tag: &str, on_click: C) -> u64 {
        self.last += 1;
        self.by_tag.insert(tag.to_string(), (self.last, on_click));
        self.last
    }

    /// Whether this very one should be there.
    pub fn is_wanted(&self, tag: &str, number: u64) -> bool {
        self.by_tag.get(tag).is_some_and(|(now, _)| *now == number)
    }

    /// Whether any with this tag should.
    pub fn has(&self, tag: &str) -> bool {
        self.by_tag.contains_key(tag)
    }

    pub fn take(&mut self, tag: &str) -> Option<C> {
        self.by_tag.remove(tag).map(|(_, on_click)| on_click)
    }
}

// ---------- quitting ----------

/// The four letters macOS writes in the request to quit when it is not the user quitting this app
/// but the Mac turning off, restarting or signing out.
pub fn is_end_of_session(reason: u32) -> bool {
    [b"logo", b"rlgo", b"rest", b"rrst", b"shut", b"rsdn"]
        .iter()
        .any(|code| u32::from_be_bytes(**code) == reason)
}

// ---------- screens ----------

/// A screen as AppKit gives it: in points, up from the bottom left corner of the main one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Screen {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// Real pixels in a point: 2 on most Macs.
    pub scale: f64,
}

/// The middle of `here` in real pixels, down from the top left corner of the main screen, which is
/// the first of `all`. None when the screens have different scales: Tauri multiplies the place of
/// each window by the scale of the screen it is on, so the pet would walk to the wrong place. It
/// speaks from where it is then.
pub fn middle(here: Screen, all: &[Screen]) -> Option<(i32, i32)> {
    let main = all.first()?;
    if all.iter().any(|screen| screen.scale != here.scale) {
        return None;
    }
    let x = here.x + here.width / 2.0;
    let y = main.height - (here.y + here.height / 2.0);
    Some(((x * here.scale) as i32, (y * here.scale) as i32))
}

// ---------- shortcuts ----------

/// Where the letters are on an American keyboard: macOS numbers the keys by their place.
const PLACES: [u16; 26] = [
    0x00, 0x0b, 0x08, 0x02, 0x0e, 0x03, 0x05, 0x04, 0x22, 0x26, 0x28, 0x25, 0x2e, 0x2d, 0x1f, 0x23,
    0x0c, 0x0f, 0x01, 0x11, 0x20, 0x09, 0x0d, 0x07, 0x10, 0x06,
];

/// The key that writes this letter. `writes` tells what a key writes on this keyboard: P is in
/// another place on a Dvorak one.
pub fn key_for(letter: char, writes: impl Fn(u16) -> Option<char>) -> Option<u16> {
    let letter = letter.to_ascii_lowercase();
    // The part of the keyboard with letters and signs. The numbers on the right come after.
    let on_this_one = (0..0x33).find(|key| writes(*key) == Some(letter));
    on_this_one.or_else(|| {
        let place = u32::from(letter).checked_sub(u32::from('a'))?;
        PLACES.get(place as usize).copied()
    })
}

// ---------- away ----------

/// Whether somebody touched the computer after we began to wait, `waited` seconds ago.
pub fn is_back(idle: f64, waited: f64) -> bool {
    idle < waited
}

/// Whole seconds. macOS answers with something huge or odd if nothing was ever touched.
pub fn whole_seconds(seconds: f64) -> u64 {
    if seconds.is_finite() {
        seconds.max(0.0) as u64
    } else {
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AUTO_HIDES_BOTH: usize = 1 << 0 | 1 << 2;

    #[test]
    fn a_film_or_slides_are_a_presentation_and_code_in_full_screen_is_not() {
        let full_screen = FULL_SCREEN | AUTO_HIDES_BOTH;
        assert!(is_presenting(full_screen, true), "a film, a call");
        assert!(!is_presenting(full_screen, false), "writing or coding");
        assert!(is_presenting(HIDES_DOCK | HIDES_MENU_BAR, false), "slides");
        assert!(!is_presenting(0, true), "a video in a window");
        assert!(!is_presenting(AUTO_HIDES_BOTH, true), "a tidy desk");
        assert!(!is_presenting(HIDES_DOCK, false));
    }

    #[test]
    fn over_a_presentation_the_pet_is_seen_only_if_nothing_else_can_speak() {
        assert!(pet_floats(false, true));
        assert!(pet_floats(true, false), "no notifications: it speaks");
        assert!(!pet_floats(true, true));
        assert!(pet_steps_aside(true, false));
        assert!(!pet_steps_aside(true, true));
        assert!(!pet_steps_aside(false, false));
    }

    #[test]
    fn it_is_locked_while_there_is_any_reason() {
        let mut lock = Lock::new();
        assert!(!lock.is_locked());
        lock.hear(LockSignal::SaverOn);
        assert!(lock.is_locked());
        assert!(!lock.is_worth_checking());
        lock.hear(LockSignal::Locked);
        lock.hear(LockSignal::SaverOff);
        assert!(lock.is_locked(), "the saver went, the password is asked");
        assert!(lock.is_worth_checking());
        lock.hear(LockSignal::Unlocked);
        assert!(!lock.is_locked());
        lock.hear(LockSignal::Away);
        lock.hear(LockSignal::Unlocked);
        assert!(lock.is_locked(), "another user has the screen");
        lock.hear(LockSignal::Here);
        assert_eq!(lock, Lock::default());
    }

    #[test]
    fn unlocking_ends_a_saver_that_never_said_so() {
        let mut lock = Lock::new();
        lock.hear(LockSignal::SaverOn);
        lock.hear(LockSignal::Locked);
        lock.hear(LockSignal::Unlocked);
        assert!(!lock.is_locked());
    }

    #[test]
    fn going_back_to_an_app_is_news_after_asking_about_another() {
        let mut told = Told::new();
        assert!(told.is_news("code.exe"));
        assert!(!told.is_news("code.exe"), "the app and then its window");
        told.answered(&"code.exe");
        assert!(!told.is_news("code.exe"), "it got what it knew");
        // A session starts from pop_OUT's window and asks before macOS has announced it.
        told.answered(&"pop_out.exe");
        assert!(
            told.is_news("code.exe"),
            "or it would go on \"between windows\""
        );
        assert!(told.is_news("notes.exe"));
    }

    #[test]
    fn an_app_that_can_be_hidden_goes_away_whatever_macos_answers() {
        assert!(goes_away(true, false, true));
        assert!(goes_away(false, false, true), "a Calculator still opening");
        assert!(!goes_away(false, true, true), "it has quit");
        assert!(!goes_away(false, false, false), "it cannot be hidden");
    }

    #[test]
    fn turning_the_mac_off_is_not_quitting_the_app() {
        for code in [b"logo", b"rlgo", b"rest", b"rrst", b"shut", b"rsdn"] {
            assert!(is_end_of_session(u32::from_be_bytes(*code)));
        }
        assert!(!is_end_of_session(u32::from_be_bytes(*b"quia")));
        assert!(!is_end_of_session(0), "Quit in the Dock says no reason");
    }

    fn screen(x: f64, y: f64, width: f64, height: f64, scale: f64) -> Screen {
        Screen {
            x,
            y,
            width,
            height,
            scale,
        }
    }

    #[test]
    fn the_middle_of_a_screen_is_counted_from_the_top_in_real_pixels() {
        let main = screen(0.0, 0.0, 1440.0, 900.0, 2.0);
        assert_eq!(middle(main, &[main]), Some((1440, 900)));
        // On its left, bottoms level: 540 points up is 360 down from the top of the main one.
        let left = screen(-1920.0, 0.0, 1920.0, 1080.0, 2.0);
        assert_eq!(middle(left, &[main, left]), Some((-1920, 720)));
        // Above the main one.
        let above = screen(0.0, 900.0, 1440.0, 900.0, 2.0);
        assert_eq!(middle(above, &[main, above]), Some((1440, -900)));
    }

    #[test]
    fn screens_of_different_scales_have_no_middle_we_can_walk_to() {
        let main = screen(0.0, 0.0, 1440.0, 900.0, 2.0);
        let other = screen(1440.0, 0.0, 1920.0, 1080.0, 1.0);
        assert_eq!(middle(other, &[main, other]), None);
        assert_eq!(middle(main, &[main, other]), None);
        assert_eq!(middle(main, &[]), None);
    }

    #[test]
    fn a_letter_is_looked_for_on_this_keyboard_first() {
        // On a Dvorak keyboard, P is where an American one has R.
        let dvorak = |key| (key == 0x0f).then_some('p');
        assert_eq!(key_for('P', dvorak), Some(0x0f));
        assert_eq!(
            key_for('B', dvorak),
            Some(0x0b),
            "not found: its usual place"
        );
        assert_eq!(key_for('P', |_| None), Some(0x23));
        assert_eq!(key_for('F', |_| None), Some(0x03));
        assert_eq!(key_for('Z', |_| None), Some(0x06));
        assert_eq!(key_for('4', |_| None), None);
        assert_eq!(key_for('ñ', |_| None), None);
    }

    #[test]
    fn no_two_letters_share_a_key() {
        let mut places = PLACES.to_vec();
        places.sort();
        places.dedup();
        assert_eq!(places.len(), 26);
    }

    #[test]
    fn back_means_touched_after_we_began_to_wait() {
        assert!(!is_back(210.0, 30.0), "away since before");
        assert!(is_back(4.0, 30.0));
        assert_eq!(whole_seconds(61.9), 61);
        assert_eq!(whole_seconds(-1.0), 0);
        assert_eq!(whole_seconds(f64::INFINITY), 0);
        assert_eq!(whole_seconds(f64::NAN), 0);
    }

    #[test]
    fn a_notification_taken_away_before_it_is_up_never_comes() {
        let mut shown = Shown::new();
        let first = shown.put("nudge", "a");
        assert!(shown.is_wanted("nudge", first) && !shown.has("news"));
        // They are back at work, and macOS had not shown it yet.
        assert_eq!(shown.take("nudge"), Some("a"));
        assert!(!shown.is_wanted("nudge", first) && !shown.has("nudge"));
        assert_eq!(shown.take("nudge"), None, "it answers once");
        // The next one, while the first is still on its way.
        let second = shown.put("nudge", "b");
        assert!(!shown.is_wanted("nudge", first), "it would cover the new");
        assert!(shown.is_wanted("nudge", second) && shown.has("nudge"));
        let third = shown.put("nudge", "c");
        assert!(!shown.is_wanted("nudge", second) && shown.is_wanted("nudge", third));
        assert_eq!(shown.take("nudge"), Some("c"));
    }
}
