//! Hearts, sleep letters, confetti, snacks: small drawings shared by every pet.

use crate::canvas::{ink::*, Canvas, CELL};
use crate::pose::Fx;

const KEY: &[(char, u8)] = &[
    ('#', LINE),
    ('r', HEART),
    ('b', SKY),
    ('y', GOLD),
    ('w', WHITE),
    ('p', BLUSH),
    ('a', ACCENT),
    ('A', ACCENT_SHADE),
    ('s', SHADE),
    ('B', BELLY),
    ('g', EXTRA),
    ('d', DARK),
];

pub fn put(c: &mut Canvas, x: i32, y: i32, rows: &[&str]) {
    c.stamp(x, y, rows, KEY);
}

/// What a pet likes to eat. Bites come off the right side.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Snack {
    Seed,
    Fish,
    Berry,
    Leaf,
    Cookie,
    Bamboo,
    Battery,
    Drop,
    Cheese,
    Carrot,
}

impl Snack {
    fn art(self) -> [&'static str; 6] {
        match self {
            Snack::Seed => ["  ##  ", " #BB# ", "#BddB#", "#BddB#", " #BB# ", "  ##  "],
            Snack::Fish => ["      ", " ### #", "#bwb#b", "#bbbbb", " ### #", "      "],
            Snack::Berry => ["  gg  ", " #gg# ", "#rwrr#", "#rrrr#", " #rr# ", "  ##  "],
            Snack::Leaf => ["   ###", " ##gg#", "#gwgg#", "#ggwg#", "#ggg# ", "###   "],
            Snack::Cookie => [" #### ", "#yyyy#", "#ydyy#", "#yyyd#", "#ydyy#", " #### "],
            Snack::Bamboo => [" ##   ", "#gg#  ", "#wg#  ", " #gg# ", " #wg# ", "  ##  "],
            Snack::Battery => ["  ##  ", " #### ", "#yyyy#", "#ggyy#", "#gggg#", " #### "],
            Snack::Drop => ["  ##  ", "  bb  ", " #bb# ", "#bwbb#", "#bbbb#", " #### "],
            Snack::Cheese => ["    ##", "  ##y#", "##yyy#", "#ydyy#", "#yyyd#", "######"],
            Snack::Carrot => ["   g g", "   ggg", "  #yy#", " #yyy#", "#yyy# ", "###   "],
        }
    }

    pub fn draw(self, c: &mut Canvas, x: i32, y: i32, bites: u8) {
        let keep = 6usize.saturating_sub(bites as usize * 2);
        for (j, row) in self.art().iter().enumerate() {
            let left: String = row.chars().take(keep).collect();
            put(c, x + bites as i32, y + j as i32, &[left.as_str()]);
        }
    }
}

/// The little job a pet does next to you while you do yours.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Job {
    /// Writes in a tiny notebook.
    Notes,
    /// Reads, turning pages.
    Book,
    /// Types on a laptop.
    Laptop,
    /// Paints a small canvas.
    Paint,
    /// Stamps letters.
    Letters,
    /// Counts on an abacus.
    Abacus,
    /// Tightens a gear.
    Gear,
    /// Looks after a seedling.
    Seedling,
    /// Builds a tower of blocks.
    Blocks,
}

impl Job {
    /// Draws the job in front of the pet. Six frames: each one moves something.
    pub fn draw(self, c: &mut Canvas, x: i32, y: i32, frame: u8) {
        let f = usize::from(frame % 6);
        let step = [0, 1, 2, 0, 1, 2][f];
        let up = i32::from(f % 2 == 1);
        match self {
            Job::Notes => {
                put(
                    c,
                    x,
                    y,
                    &[
                        " ### ### ",
                        "#www#www#",
                        "#wbw#www#",
                        "#wbw#wbw#",
                        "#www#www#",
                        " ### ### ",
                    ],
                );
                put(
                    c,
                    x + 5 + step,
                    y - 3 + step % 2,
                    &["  ##", " #y#", "#y# ", "d#  "],
                );
            }
            Job::Book => {
                put(
                    c,
                    x,
                    y,
                    &[
                        "#### ####",
                        "#aaa#aaa#",
                        "#aya#aya#",
                        "#aaa#aaa#",
                        "#AAA#AAA#",
                        " ### ### ",
                    ],
                );
                if f >= 4 {
                    put(c, x + 3 + step, y - 3, &["###", "#w#", "#w#"]);
                }
            }
            Job::Laptop => {
                put(
                    c,
                    x,
                    y - 1,
                    &[
                        " ####### ",
                        "#wwwwwww#",
                        "#wwwpwww#",
                        "#wwwwwww#",
                        "#########",
                        "#wwwwwww#",
                        " ####### ",
                    ],
                );
                put(c, x + [1, 6, 3, 5, 2, 7][f], y - 3, &["b"]);
            }
            Job::Paint => {
                put(
                    c,
                    x,
                    y - 2,
                    &[
                        "#########",
                        "#wwwwwww#",
                        "#wwwwwww#",
                        "#wwwwwww#",
                        "#wwwwwww#",
                        "#########",
                    ],
                );
                let done: &[&str] = match f {
                    0 | 1 => &["", " r"],
                    2 | 3 => &["  y", " rr  g"],
                    _ => &["  yy b", " rrrgg"],
                };
                put(c, x + 1, y, done);
                put(c, x + 6 + up, y - 4, &["  #", " d ", "r  "]);
            }
            Job::Letters => {
                put(
                    c,
                    x,
                    y,
                    &[
                        "#########",
                        "#ww#w#ww#",
                        "#www#www#",
                        "#wwwwwrw#",
                        "#########",
                    ],
                );
                put(c, x + 5, y - 3 - up * 2, &["###", "#a#", "###"]);
            }
            Job::Abacus => {
                put(
                    c,
                    x,
                    y - 1,
                    &[
                        "#########",
                        "#       #",
                        "#ddddddd#",
                        "#       #",
                        "#ddddddd#",
                        "#       #",
                        "#########",
                    ],
                );
                for (row, col) in [(1, "rr"), (3, "bb")] {
                    let k = if row == 1 { step } else { 2 - step };
                    put(c, x + 1 + k, y - 1 + row, &[col, col, col]);
                    put(c, x + 5 + k / 2, y - 1 + row, &["yy", "yy", "yy"]);
                }
            }
            Job::Gear => {
                let a = &[
                    "  ###  ", " #yyy# ", "#yy#yy#", "#y# #y#", "#yy#yy#", " #yyy# ", "  ###  ",
                ][..];
                let b = &[
                    " ## ## ", "#yy#yy#", "#yyyyy#", " #y#y# ", "#yyyyy#", "#yy#yy#", " ## ## ",
                ][..];
                put(c, x + 1, y - 1, if f % 2 == 0 { a } else { b });
                put(
                    c,
                    x + 6,
                    y - 3 + step % 2,
                    &["  # #", "  #w#", " #w# ", "#w#  "],
                );
            }
            Job::Seedling => {
                let leaf: &[&str] = match f {
                    0 | 1 => &["", "", "  g", "  g"],
                    2 | 3 => &["", " g g", " ggg", "  g"],
                    _ => &["gg gg", "ggggg", "  g", "  g"],
                };
                put(c, x + 2, y - 3, leaf);
                put(
                    c,
                    x + 1,
                    y + 1,
                    &["#######", "#aaaaa#", " #aAa# ", " ##### "],
                );
            }
            Job::Blocks => {
                put(
                    c,
                    x,
                    y + 2,
                    &["#### ####", "#rr# #bb#", "#rr# #bb#", "#### ####"],
                );
                put(
                    c,
                    x + 3,
                    y - [3, 2, 1, 1, 1, 1][f],
                    &["####", "#yy#", "#yy#", "####"],
                );
            }
        }
    }
}

const HEART_BIG: &[&str] = &[" # # ", "#r#r#", "#rrr#", " #r# ", "  #  "];
const HEART_SMALL: &[&str] = &["r r", "rrr", " r "];

/// Draws the effect around a pet whose head is centred on (`hx`, `top`) with half-width `half`.
pub fn draw(c: &mut Canvas, fx: Fx, hx: i32, top: i32, half: i32) {
    let right = (hx + half).min(CELL as i32 - 8);
    let left = (hx - half - 6).max(1);
    let up = |f: u8, speed: i32| top + 6 - i32::from(f) * speed;
    match fx {
        Fx::None => {}
        Fx::Hearts(f) => {
            put(c, right, up(f, 2).max(0), HEART_BIG);
            if f >= 2 {
                put(c, left + 1, (up(f - 2, 2) + 2).max(0), HEART_SMALL);
            }
        }
        Fx::Zzz(f) => {
            let big = &["bbbb", "  b ", " b  ", "bbbb"][..];
            let small = &["bbb", " b ", "bbb"][..];
            let drift = i32::from(f % 6);
            put(c, right - 1 + drift / 3, (top + 4 - drift).max(0), small);
            if f >= 2 {
                put(c, right + 3, (top - 2 - drift).max(0), big);
            }
        }
        Fx::Question(f) => {
            if f > 0 {
                let y = (top - 2 - i32::from(f == 2)).max(0);
                put(
                    c,
                    right,
                    y,
                    &[
                        " ##### ", "#yyyyy#", "#yy#yy#", " ###yy#", "  #yy# ", "  ####  ",
                        "  #yy# ", "  #### ",
                    ],
                );
            }
        }
        Fx::Bang(f) => {
            let y = (top - 3 + i32::from(f % 2)).max(0);
            put(
                c,
                right,
                y,
                &["###", "#r#", "#r#", "#r#", "###", "#r#", "###"],
            );
        }
        Fx::Sweat(f) => put(c, right - 1, top + 3 + i32::from(f), &[" b ", "bbb", "bwb"]),
        Fx::Steam(f) => {
            let k = i32::from(f % 3);
            let art = [
                &["ww"][..],
                &[" ww ", "wwww", " ww "][..],
                &["ww w", " www", "ww  "][..],
            ][k as usize];
            put(c, right - 1 + k, (top + 1 - k).max(0), art);
            put(c, left + 2 - k, (top + 1 - k).max(0), art);
        }
        Fx::Confetti(f) => {
            const BITS: [(i32, i32, u8); 12] = [
                (-18, 2, HEART),
                (-14, -5, GOLD),
                (-9, -9, SKY),
                (-4, -12, EXTRA),
                (2, -11, HEART),
                (7, -9, GOLD),
                (12, -5, SKY),
                (17, 1, EXTRA),
                (-20, 10, GOLD),
                (19, 9, HEART),
                (-12, 4, SKY),
                (14, 6, GOLD),
            ];
            let t = f32::from(f);
            for (i, (x, y, col)) in BITS.into_iter().enumerate() {
                let spread = 0.55 + (t * 0.16).min(0.6);
                let px = hx as f32 + x as f32 * spread;
                let fall = (t - 2.0).max(0.0);
                let py = top as f32 + 10.0 + y as f32 * spread + fall * fall * 0.55;
                if py < 43.0 {
                    let (px, py) = (px as i32, py as i32);
                    // Paper turns as it falls, always behind the pet.
                    let (ax, ay) = if (i as u8 + f).is_multiple_of(2) {
                        (1, 0)
                    } else {
                        (0, 1)
                    };
                    for (x, y) in [(px, py), (px + ax, py + ay)] {
                        if c.get(x, y) == 0 {
                            c.set(x, y, col);
                        }
                    }
                }
            }
        }
        Fx::Sparkle(f) => {
            let star = &["  y  ", " ywy ", "ywwwy", " ywy ", "  y  "][..];
            let dot = &[" y ", "ywy", " y "][..];
            put(
                c,
                right,
                top + i32::from(f % 2),
                if f % 3 == 0 { dot } else { star },
            );
            put(c, left, top + 8 - i32::from(f % 2), dot);
        }
        Fx::Notes(f) => {
            let k = i32::from(f);
            put(
                c,
                left,
                (top + 5 - k * 2).max(0),
                &[" ##", " # ", "## ", "## "],
            );
        }
        Fx::Dust(f) => {
            let k = i32::from(f % 3);
            let puff = [
                &["ww", "ww"][..],
                &[" ww ", "wwww"][..],
                &["w  w", " w  "][..],
            ][k as usize];
            put(c, hx - half - 4 - k, 42 - k, puff);
        }
        Fx::TapLines(f) => {
            let k = i32::from(f);
            put(
                c,
                right + 3,
                top + 6 - k,
                &["y  ", " y ", "   ", "yy ", "   ", " y ", "y  "],
            );
        }
    }
}
