//! The arithmetic of X11: which key is a letter, which bits of a state matter, times of 64 bits in
//! two halves and which screen holds a point. No X11 in it, so it is tested on any computer.

pub const SHIFT: u16 = 1;
pub const CAPS_LOCK: u16 = 1 << 1;
pub const CTRL: u16 = 1 << 2;
pub const ALT: u16 = 1 << 3;

const NUM_LOCK_KEY: u32 = 0xff7f;

/// The keys of the keyboard: which signs each one writes.
pub struct Keyboard {
    /// The number of the first key.
    pub first: u8,
    /// How many signs are told for each key.
    pub per_key: u8,
    pub signs: Vec<u32>,
}

impl Keyboard {
    fn keys(&self) -> impl Iterator<Item = (u8, &[u32])> {
        let per_key = usize::from(self.per_key).max(1);
        (self.first..=u8::MAX).zip(self.signs.chunks_exact(per_key))
    }

    /// The key with this letter, where the user reads it: on a French keyboard, not where it would
    /// be on an American one. On a keyboard without Latin letters it is by place, as its owner is
    /// used to with every other program.
    pub fn key_of(&self, letter: char) -> Option<u8> {
        let small = u32::from(letter.to_ascii_lowercase());
        let capital = u32::from(letter.to_ascii_uppercase());
        let is_it = |sign: &u32| *sign == small || *sign == capital;
        let find = |matches: &dyn Fn(&[u32]) -> bool| {
            self.keys()
                .find(|(_, signs)| matches(signs))
                .map(|(key, _)| key)
        };
        find(&|signs| signs.first().is_some_and(is_it))
            .or_else(|| find(&|signs| signs.iter().any(is_it)))
            // The numbers Linux gives these places on every keyboard.
            .or(match letter.to_ascii_uppercase() {
                'P' => Some(33),
                'B' => Some(56),
                'F' => Some(41),
                _ => None,
            })
    }

    /// The bit that says NumLock is on. It changes from one computer to another. `modifiers` are the
    /// keys of the eight bits, `per_modifier` for each.
    pub fn num_lock(&self, modifiers: &[u8], per_modifier: u8) -> u16 {
        let is_num_lock = |key: &u8| {
            self.keys()
                .any(|(other, signs)| other == *key && *key != 0 && signs.contains(&NUM_LOCK_KEY))
        };
        modifiers
            .chunks(usize::from(per_modifier).max(1))
            .take(8)
            .position(|keys| keys.iter().any(is_num_lock))
            .map_or(0, |bit| 1 << bit)
    }
}

/// X11 tells about a shortcut only with exactly these bits, and CapsLock or NumLock being on are bits
/// too. So each one is asked for in every combination of them.
pub fn with_locks(modifiers: u16, num_lock: u16) -> Vec<u16> {
    let mut all = vec![modifiers, modifiers | CAPS_LOCK];
    if num_lock != 0 && num_lock & (modifiers | CAPS_LOCK) == 0 {
        all.extend([modifiers | num_lock, modifiers | CAPS_LOCK | num_lock]);
    }
    all
}

/// A key we were given: which one, with what held down, and the place of its shortcut in the list.
pub type Grabbed = (u8, Vec<u16>, usize);

/// What to give back when the keys are others: each one with what is held down.
pub fn left_over(before: &[Grabbed], now: &[Grabbed]) -> Vec<(u8, u16)> {
    let pairs = |all: &[Grabbed]| -> Vec<(u8, u16)> {
        all.iter()
            .flat_map(|(key, held, _)| held.iter().map(|held| (*key, *held)))
            .collect()
    };
    let now = pairs(now);
    pairs(before)
        .into_iter()
        .filter(|pair| !now.contains(pair))
        .collect()
}

/// A key held down is told as pressed again and again, each time right after a release with the very
/// same time. A finger is not that fast.
#[derive(Default)]
pub struct Held(Option<(u8, u32)>);

impl Held {
    pub fn released(&mut self, key: u8, time: u32) {
        self.0 = Some((key, time));
    }

    /// True if this is a new press.
    pub fn pressed(&mut self, key: u8, time: u32) -> bool {
        self.0.take() != Some((key, time))
    }
}

/// X11 sends numbers of 64 bits as two of 32.
pub fn halves(value: i64) -> (i32, u32) {
    ((value >> 32) as i32, value as u32)
}

pub fn whole((high, low): (i32, u32)) -> i64 {
    (i64::from(high) << 32) | i64::from(low)
}

/// A rectangle: left, top, width, height.
pub type Area = (i32, i32, i32, i32);

pub fn middle((x, y, width, height): Area) -> (i32, i32) {
    (x + width / 2, y + height / 2)
}

/// The screen that holds this point, or the nearest: a window can hang over an edge, and screens of
/// different sizes leave gaps between them.
pub fn screen_at(screens: &[Area], (x, y): (i32, i32)) -> Option<Area> {
    let beyond = |at: i32, start: i32, size: i32| -> i64 {
        let (at, start, size) = (i64::from(at), i64::from(start), i64::from(size));
        (start - at).max(at - (start + size - 1)).max(0)
    };
    screens
        .iter()
        .copied()
        .filter(|(_, _, width, height)| *width > 0 && *height > 0)
        .min_by_key(|(left, top, width, height)| {
            beyond(x, *left, *width)
                .pow(2)
                .saturating_add(beyond(y, *top, *height).pow(2))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Two signs per key, starting at key 24: a French keyboard has "a" where the American has "q".
    fn keyboard(signs: &[(char, char)]) -> Keyboard {
        Keyboard {
            first: 24,
            per_key: 2,
            signs: signs
                .iter()
                .flat_map(|(a, b)| [*a as u32, *b as u32])
                .collect(),
        }
    }

    #[test]
    fn a_letter_is_the_key_where_the_user_reads_it() {
        let french = keyboard(&[('a', 'A'), ('z', 'Z'), ('p', 'P')]);
        assert_eq!(french.key_of('P'), Some(26));
        assert_eq!(french.key_of('A'), Some(24));
        assert_eq!(french.key_of('Q'), None);
        // Russian first, American second: the letter is in the second place.
        let both = Keyboard {
            first: 30,
            per_key: 4,
            signs: vec![0x6d4, 0x6f4, 'f' as u32, 'F' as u32],
        };
        assert_eq!(both.key_of('F'), Some(30));
        // Only Arabic: by place.
        let arabic = Keyboard {
            first: 8,
            per_key: 1,
            signs: vec![0x5d6; 60],
        };
        assert_eq!(arabic.key_of('P'), Some(33));
        assert_eq!(arabic.key_of('X'), None);
    }

    #[test]
    fn a_strange_keyboard_does_no_harm() {
        for keyboard in [
            Keyboard {
                first: 8,
                per_key: 0,
                signs: vec![],
            },
            Keyboard {
                first: 255,
                per_key: 1,
                signs: vec![1; 40],
            },
            Keyboard {
                first: 8,
                per_key: 7,
                signs: vec![1; 3],
            },
        ] {
            assert_eq!(keyboard.key_of('X'), None);
            assert_eq!(keyboard.num_lock(&[], 0), 0);
        }
    }

    #[test]
    fn num_lock_is_found_wherever_it_is() {
        let keyboard = Keyboard {
            first: 76,
            per_key: 1,
            signs: vec![1, NUM_LOCK_KEY, 2],
        };
        let mut modifiers = [0u8; 16];
        assert_eq!(keyboard.num_lock(&modifiers, 2), 0, "a laptop without it");
        modifiers[9] = 77;
        assert_eq!(keyboard.num_lock(&modifiers, 2), 1 << 4);
    }

    #[test]
    fn a_shortcut_works_with_the_locks_on() {
        let keys = CTRL | ALT;
        assert_eq!(with_locks(keys, 1 << 4), [12, 14, 28, 30]);
        assert_eq!(with_locks(keys, 0), [12, 14]);
        assert_eq!(with_locks(keys | SHIFT, 1 << 4).len(), 4);
        assert_eq!(
            with_locks(keys, ALT),
            [12, 14],
            "a strange keyboard with NumLock on Alt"
        );
    }

    #[test]
    fn only_what_nobody_wants_any_more_is_given_back() {
        let before = [(33, vec![12, 14], 0), (56, vec![12, 14], 1)];
        assert_eq!(left_over(&before, &before), [], "a keyboard just like it");
        let swapped = [(56, vec![12, 14], 0), (33, vec![12, 14], 1)];
        assert_eq!(
            left_over(&before, &swapped),
            [],
            "the letters changed place"
        );
        let moved = [(26, vec![12, 14], 0), before[1].clone()];
        assert_eq!(left_over(&before, &moved), [(33, 12), (33, 14)]);
        let other_num_lock = [(33, vec![12, 14, 28, 30], 0), (56, vec![12, 14, 28, 30], 1)];
        assert_eq!(left_over(&before, &other_num_lock), []);
        assert_eq!(left_over(&other_num_lock, &before).len(), 4);
        assert_eq!(left_over(&before, &[]).len(), 4, "switched off");
    }

    #[test]
    fn holding_the_keys_down_counts_once() {
        let mut held = Held::default();
        assert!(held.pressed(33, 1000));
        for time in [1500, 1530, 1560] {
            held.released(33, time);
            assert!(!held.pressed(33, time), "{time}");
        }
        held.released(33, 1600);
        assert!(held.pressed(33, 1700), "pressed again by a finger");
        held.released(33, 1800);
        assert!(held.pressed(56, 1800), "another key");
    }

    #[test]
    fn long_times_survive_being_cut_in_two() {
        for value in [
            0,
            1,
            299_999,
            i64::from(u32::MAX) + 5,
            -1,
            i64::MIN,
            i64::MAX,
        ] {
            assert_eq!(whole(halves(value)), value);
        }
    }

    #[test]
    fn the_screen_of_a_window_is_the_one_with_its_middle() {
        // A laptop with a big screen on its left, a little higher.
        let screens = [(0, 0, 3840, 2160), (3840, 500, 1920, 1080)];
        assert_eq!(screen_at(&screens, (100, 100)), Some(screens[0]));
        assert_eq!(screen_at(&screens, (3840, 500)), Some(screens[1]));
        assert_eq!(screen_at(&screens, (3839, 500)), Some(screens[0]));
        assert_eq!(
            screen_at(&screens, (5000, 100)),
            Some(screens[1]),
            "in the gap above the laptop"
        );
        assert_eq!(screen_at(&screens, (-300, 5000)), Some(screens[0]));
        assert_eq!(middle(screens[1]), (4800, 1040));
        assert_eq!(
            screen_at(&[(0, 0, 0, 0)], (0, 0)),
            None,
            "a screen that is off"
        );
        assert_eq!(screen_at(&[], (0, 0)), None);
        assert_eq!(
            screen_at(&[(i32::MIN / 2, 0, 1, 1)], (i32::MAX / 2, 0)).map(|a| a.2),
            Some(1)
        );
    }
}
