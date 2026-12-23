//! The places where the pets live: one per colour theme of the app.
//!
//! A place is wide so it can fill any window. Apps show it centred and anchored to the
//! bottom, so what matters is drawn in the middle, near the floor. The wall to the right of
//! the pet stays empty: the apps hang the list of the day and the clock there.

use crate::atlas::indexed_png;

pub const W: usize = 480;
pub const H: usize = 160;
/// Where a pet's feet go, counted from the top.
pub const FEET: i32 = 142;
const MID: i32 = W as i32 / 2;

/// What each colour is for. Slot 0 is transparent, as in the pets.
#[rustfmt::skip]
mod hue {
    pub const EDGE: u8 = 1;  pub const WALL: u8 = 2;  pub const WALL2: u8 = 3;
    pub const WOOD: u8 = 4;  pub const WOOD2: u8 = 5; pub const FLOOR: u8 = 6;
    pub const FLOOR2: u8 = 7; pub const SKY: u8 = 8;  pub const SKY2: u8 = 9;
    pub const LEAF: u8 = 10; pub const LEAF2: u8 = 11; pub const WARM: u8 = 12;
    pub const GLOW: u8 = 13; pub const PAPER: u8 = 14; pub const COOL: u8 = 15;
}
use hue::*;

pub struct Place {
    /// The colour theme it belongs to.
    pub id: &'static str,
    palette: [u32; 15],
    draw: fn(&mut Board),
}

impl Place {
    pub fn png(&self) -> Result<Vec<u8>, png::EncodingError> {
        let mut b = Board::new();
        (self.draw)(&mut b);
        indexed_png(W, H, &b.px, &self.palette)
    }
}

pub fn all() -> Vec<Place> {
    vec![
        Place {
            id: "paper",
            palette: [
                0x8a5a4e, 0xbfe3d4, 0xaed8c8, 0xe0a070, 0xbd7a55, 0xf0c690, 0xdda873, 0x8fd0ee,
                0xf4fbff, 0x7cc06a, 0x4f9a5c, 0xf2795f, 0xffd566, 0xfff4dc, 0x6f9fd8,
            ],
            draw: study,
        },
        Place {
            id: "obsidian",
            palette: [
                0x1f1533, 0x3d2f66, 0x46386f, 0x7a4f73, 0x563658, 0x54406f, 0x45325f, 0x1d2350,
                0xf5edc8, 0x4f8a7a, 0x35635f, 0xe8776d, 0xffd06b, 0xe8dcf0, 0x6d7fd0,
            ],
            draw: attic,
        },
        Place {
            id: "forest",
            palette: [
                0x2f5a49, 0xb9e4d6, 0xd6f2e4, 0xa9744f, 0x7d5140, 0x8ccb6d, 0x6fb35c, 0xa5dcec,
                0xf6fdff, 0x5aa75e, 0x3c8455, 0xef6f5e, 0xffdc72, 0xfff3dd, 0x86a8e0,
            ],
            draw: clearing,
        },
        Place {
            id: "sakura",
            palette: [
                0x8c4a66, 0xcfe6f7, 0xe6f3fb, 0xa06a64, 0x7a4b52, 0xa9d68c, 0x8cc077, 0xbcdcf3,
                0xffffff, 0xffb7cd, 0xf58fb0, 0xe9648c, 0xffe08a, 0xfff1f3, 0x8fa9e0,
            ],
            draw: orchard,
        },
        Place {
            id: "butter",
            palette: [
                0x96583c, 0xffe7a3, 0xffdc86, 0xe3a262, 0xbe7a45, 0xf6f0e0, 0xeeb679, 0x9ddcea,
                0xffffff, 0x8cc46b, 0x5f9d58, 0xee7355, 0xffc94d, 0xfff8e6, 0x6fb7c9,
            ],
            draw: bakery,
        },
        Place {
            id: "matcha",
            palette: [
                0x4d5a3c, 0xe3ecc8, 0xd5e2b4, 0xb98a5c, 0x8c6343, 0xd9cf94, 0xc5ba7b, 0xc9e3e0,
                0xfbfff2, 0x8fb565, 0x668f4c, 0xd9705a, 0xf3cf70, 0xfcfaec, 0x7ba6a0,
            ],
            draw: tea_room,
        },
    ]
}

struct Board {
    px: Vec<u8>,
}

impl Board {
    fn new() -> Self {
        Board { px: vec![0; W * H] }
    }

    fn set(&mut self, x: i32, y: i32, c: u8) {
        if (0..W as i32).contains(&x) && (0..H as i32).contains(&y) {
            self.px[y as usize * W + x as usize] = c;
        }
    }

    fn get(&self, x: i32, y: i32) -> u8 {
        if (0..W as i32).contains(&x) && (0..H as i32).contains(&y) {
            self.px[y as usize * W + x as usize]
        } else {
            0
        }
    }

    fn rect(&mut self, x: i32, y: i32, w: i32, h: i32, c: u8) {
        for yy in y..y + h {
            for xx in x..x + w {
                self.set(xx, yy, c);
            }
        }
    }

    /// A box with its four corners rounded by `r` pixels.
    fn round(&mut self, x: i32, y: i32, w: i32, h: i32, r: i32, c: u8) {
        for yy in 0..h {
            for xx in 0..w {
                let dx = (r - xx).max(xx - (w - 1 - r)).max(0);
                let dy = (r - yy).max(yy - (h - 1 - r)).max(0);
                if dx * dx + dy * dy <= r * r + r / 2 {
                    self.set(x + xx, y + yy, c);
                }
            }
        }
    }

    /// The same box with an outline. (Ten callers read better with plain numbers than with a struct.)
    #[allow(clippy::too_many_arguments)]
    fn frame(&mut self, x: i32, y: i32, w: i32, h: i32, r: i32, c: u8, edge: u8) {
        self.round(x, y, w, h, r, edge);
        self.round(x + 1, y + 1, w - 2, h - 2, (r - 1).max(0), c);
    }

    fn oval(&mut self, cx: i32, cy: i32, rx: i32, ry: i32, c: u8) {
        for y in -ry..=ry {
            for x in -rx..=rx {
                if x * x * ry * ry + y * y * rx * rx <= rx * rx * ry * ry + rx * ry * 2 {
                    self.set(cx + x, cy + y, c);
                }
            }
        }
    }

    /// Paints only where the board has one of the colours of `on`.
    fn oval_on(&mut self, cx: i32, cy: i32, rx: i32, ry: i32, c: u8, on: &[u8]) {
        for y in -ry..=ry {
            for x in -rx..=rx {
                if x * x * ry * ry + y * y * rx * rx <= rx * rx * ry * ry + rx * ry * 2
                    && on.contains(&self.get(cx + x, cy + y))
                {
                    self.set(cx + x, cy + y, c);
                }
            }
        }
    }

    fn stamp(&mut self, x: i32, y: i32, rows: &[&str], key: &[(char, u8)]) {
        for (dy, row) in rows.iter().enumerate() {
            for (dx, ch) in row.chars().enumerate() {
                if let Some(&(_, c)) = key.iter().find(|k| k.0 == ch) {
                    self.set(x + dx as i32, y + dy as i32, c);
                }
            }
        }
    }

    fn cloud(&mut self, x: i32, y: i32, s: i32, c: u8, on: &[u8]) {
        self.oval_on(x, y, 5 * s, 2 * s, c, on);
        self.oval_on(x - 2 * s, y - 2 * s, 2 * s, 2 * s, c, on);
        self.oval_on(x + s, y - 3 * s, 3 * s, 3 * s, c, on);
    }

    // ---- furniture ----

    /// Floor boards with a skirting, from `top` down.
    fn boards(&mut self, top: i32) {
        self.rect(0, top - 5, W as i32, 5, PAPER);
        self.rect(0, top - 5, W as i32, 1, WALL2);
        self.rect(0, top - 1, W as i32, 1, WOOD2);
        self.rect(0, top, W as i32, H as i32 - top, FLOOR);
        for (i, y) in [top + 6, top + 14, top + 23].into_iter().enumerate() {
            self.rect(0, y, W as i32, 1, FLOOR2);
            let mut x = 18 + i as i32 * 29;
            while x < W as i32 {
                self.rect(x, y - 6 - i as i32, 1, 7 + i as i32, FLOOR2);
                x += 74;
            }
        }
    }

    fn rug(&mut self, a: u8, b: u8) {
        self.oval(MID, FEET + 1, 46, 9, b);
        self.oval(MID, FEET, 44, 8, a);
        self.oval(MID, FEET, 37, 6, b);
        self.oval(MID, FEET, 35, 5, a);
    }

    /// A shelf board with two brackets.
    fn shelf(&mut self, x: i32, y: i32, w: i32) {
        self.rect(x + 5, y + 3, 2, 4, WOOD2);
        self.rect(x + w - 7, y + 3, 2, 4, WOOD2);
        self.frame(x, y, w, 4, 1, WOOD, WOOD2);
    }

    /// Books standing on `y`.
    fn books(&mut self, x: i32, y: i32, spines: &[(i32, i32, u8)]) {
        let mut at = x;
        for &(w, h, c) in spines {
            self.frame(at, y - h, w, h, 1, c, EDGE);
            self.rect(at + 1, y - h + 3, w - 2, 1, PAPER);
            at += w;
        }
    }

    /// A round plant in a pot standing on `y`.
    fn plant(&mut self, x: i32, y: i32, big: bool) {
        let (pw, ph, r) = if big { (15, 12, 11) } else { (9, 7, 6) };
        for (dx, dy, k) in [(-r * 2 / 3, 2, 3), (r * 2 / 3, 1, 3), (0, -r / 2, 1)] {
            let rr = r - k;
            self.oval(x + dx, y - ph - r / 2 + dy, rr, rr, EDGE);
        }
        for (dx, dy, k) in [(-r * 2 / 3, 2, 3), (r * 2 / 3, 1, 3), (0, -r / 2, 1)] {
            let rr = r - k - 1;
            self.oval(x + dx, y - ph - r / 2 + dy, rr, rr, LEAF2);
            self.oval(x + dx - 1, y - ph - r / 2 + dy - 1, rr - 2, rr - 2, LEAF);
        }
        self.frame(x - pw / 2, y - ph, pw, ph, 2, WARM, EDGE);
        self.frame(x - pw / 2 - 1, y - ph, pw + 2, 4, 1, WARM, EDGE);
    }

    /// A round window; what is outside is drawn by `view` on the SKY colour.
    fn porthole(&mut self, cx: i32, cy: i32, r: i32, view: fn(&mut Board, i32, i32, i32)) {
        self.oval(cx, cy, r + 5, r + 5, WOOD2);
        self.oval(cx, cy, r + 4, r + 4, WOOD);
        self.oval(cx, cy, r + 1, r + 1, WOOD2);
        self.oval(cx, cy, r, r, SKY);
        view(self, cx, cy, r);
        self.rect(cx - 1, cy - r, 2, r * 2 + 1, WOOD);
        self.rect(cx - r, cy - 1, r * 2 + 1, 2, WOOD);
        self.frame(cx - r - 3, cy + r + 1, r * 2 + 7, 5, 2, WOOD, WOOD2);
    }

    /// A tree with a round crown standing on `y`.
    fn tree(&mut self, x: i32, y: i32, r: i32, h: i32) {
        self.rect(x - r / 5 - 1, y - h, r / 5 * 2 + 3, h, WOOD2);
        self.rect(x - r / 5, y - h, r / 5 * 2, h, WOOD);
        let lobes = [
            (-r * 2 / 3, 0, r * 2 / 3),
            (r * 2 / 3, 1, r * 2 / 3),
            (0, -r / 2, r),
        ];
        for (dx, dy, rr) in lobes {
            self.oval(x + dx, y - h - r / 3 + dy, rr, rr * 9 / 10, LEAF2);
        }
        for (dx, dy, rr) in lobes {
            self.oval(
                x + dx - r / 9,
                y - h - r / 3 + dy - r / 7,
                rr - r / 6,
                rr * 9 / 10 - r / 6,
                LEAF,
            );
        }
    }

    fn hill(&mut self, cx: i32, top: i32, rx: i32, c: u8) {
        self.oval(cx, top + rx / 3, rx, rx / 3, c);
    }

    fn grass(&mut self, top: i32) {
        self.rect(0, top, W as i32, H as i32 - top, FLOOR);
        self.rect(0, top, W as i32, 1, FLOOR2);
        for i in 0..70 {
            let (x, y) = (
                (i * 67) % W as i32,
                top + 5 + (i * 29) % (H as i32 - top - 6),
            );
            self.stamp(x, y, &["a.a", ".a."], &[('a', FLOOR2)]);
        }
    }

    fn flower(&mut self, x: i32, y: i32, c: u8) {
        self.stamp(
            x,
            y,
            &[".c.", "cgc", ".c.", ".l.", ".l."],
            &[('c', c), ('g', GLOW), ('l', LEAF2)],
        );
    }

    /// A string of little flags or lights from side to side.
    fn garland(&mut self, y: i32, sag: i32, colours: &[u8], flags: bool) {
        let span = 96;
        for x in 0..W as i32 {
            let t = (x + span / 2) % span;
            let dip = sag * 4 * t * (span - t) / (span * span);
            self.set(x, y + dip, EDGE);
            if t % 12 == 6 {
                let c = colours[(x / 12) as usize % colours.len()];
                if flags {
                    for k in 0..6 {
                        self.rect(x - 3 + k / 2, y + dip + 1 + k, 7 - k / 2 * 2, 1, c);
                    }
                } else {
                    self.rect(x - 1, y + dip + 1, 3, 3, c);
                    self.set(x, y + dip + 4, c);
                }
            }
        }
    }
}

fn wallpaper(b: &mut Board, dots: &[&str]) {
    b.rect(0, 0, W as i32, H as i32, WALL);
    for (row, y) in (4..H as i32).step_by(14).enumerate() {
        for x in ((row as i32 % 2) * 10..W as i32).step_by(20) {
            b.stamp(x, y, dots, &[('a', WALL2)]);
        }
    }
}

/// Paper: a study on a clear morning.
fn study(b: &mut Board) {
    wallpaper(b, &[".a.", "aaa", ".a."]);
    b.boards(126);
    b.porthole(MID - 78, 88, 23, |b, x, y, r| {
        b.cloud(x - 7, y - 7, 2, SKY2, &[SKY]);
        b.cloud(x + 14, y + 1, 1, SKY2, &[SKY]);
        b.oval_on(x + 12, y + r + 6, 28, 16, LEAF, &[SKY, SKY2]);
        b.oval_on(x - 14, y + r + 5, 22, 12, LEAF2, &[SKY, SKY2, LEAF]);
    });
    b.plant(MID - 118, 128, true);
    cabinet(b, MID + 68, 128);
    b.books(
        MID + 72,
        111,
        &[(6, 15, WARM), (5, 18, COOL), (6, 13, LEAF)],
    );
    lamp(b, MID + 101, 111);
    b.plant(MID + 128, 128, true);
    b.rug(WARM, PAPER);
    b.shelf(MID - 212, 96, 60);
    b.books(
        MID - 206,
        96,
        &[(6, 17, WARM), (5, 20, COOL), (7, 15, GLOW), (5, 18, LEAF)],
    );
    b.plant(MID - 164, 96, false);
    b.shelf(MID + 150, 90, 60);
    b.books(
        MID + 156,
        90,
        &[(6, 16, LEAF), (6, 19, WARM), (5, 15, PAPER), (7, 18, COOL)],
    );
}

/// A low cabinet, 50 wide and 17 high, standing on `y`.
fn cabinet(b: &mut Board, x: i32, y: i32) {
    b.frame(x, y - 17, 50, 18, 2, WOOD, WOOD2);
    b.rect(x + 24, y - 15, 1, 14, WOOD2);
    b.rect(x + 19, y - 9, 2, 3, GLOW);
    b.rect(x + 28, y - 9, 2, 3, GLOW);
}

fn lamp(b: &mut Board, x: i32, y: i32) {
    b.rect(x, y - 8, 2, 7, WOOD2);
    b.rect(x - 3, y - 1, 8, 1, WOOD2);
    for k in 0..8 {
        b.rect(x - 2 - k / 2, y - 16 + k, 6 + k / 2 * 2, 1, GLOW);
    }
    b.rect(x - 6, y - 8, 14, 1, EDGE);
}

/// Obsidian: an attic at night, with the moon in the window and little lights.
fn attic(b: &mut Board) {
    wallpaper(b, &[".a.", "a.a", ".a."]);
    b.boards(126);
    b.garland(50, 9, &[GLOW, WARM, GLOW, COOL], false);
    b.porthole(MID - 78, 92, 23, |b, x, y, r| {
        b.oval_on(x + 8, y - 8, 7, 7, SKY2, &[SKY]);
        b.oval_on(x + 5, y - 10, 6, 6, SKY, &[SKY2]);
        for (dx, dy) in [
            (-12, -10),
            (-5, -16),
            (-16, 5),
            (-7, -4),
            (13, 7),
            (6, 5),
            (-11, 10),
        ] {
            b.set(x + dx, y + dy, SKY2);
        }
        b.oval_on(x, y + r + 6, 30, 14, LEAF2, &[SKY, SKY2]);
    });
    b.plant(MID - 118, 128, true);
    cabinet(b, MID + 68, 128);
    b.stamp(
        MID + 74,
        100,
        &[
            "..eeeee..",
            ".ebbbbbe.",
            "ebbwbbbbe",
            "ebbbbbwbe",
            "ebbbbbbbe",
            "ebbbbbbbe",
            ".ebbbbbe.",
            "..eeeee..",
            ".eeeeeee.",
            "eeeeeeeee",
            "eeeeeeeee",
        ],
        &[('e', EDGE), ('b', COOL), ('w', SKY2)],
    );
    lamp(b, MID + 101, 111);
    b.plant(MID + 128, 128, true);
    b.rug(COOL, PAPER);
    b.shelf(MID - 212, 100, 60);
    b.books(
        MID - 206,
        100,
        &[(6, 17, COOL), (5, 14, WARM), (7, 18, LEAF), (5, 15, COOL)],
    );
    b.shelf(MID + 150, 96, 60);
    b.books(
        MID + 156,
        96,
        &[(6, 16, WARM), (6, 19, COOL), (5, 15, LEAF)],
    );
}

fn sky(b: &mut Board) {
    b.rect(0, 0, W as i32, H as i32, SKY);
    // The sky gets lighter towards the ground, in bands joined by a chequered row.
    for (y, c) in [(70, WALL), (98, WALL2)] {
        b.rect(0, y, W as i32, H as i32 - y, c);
        for x in 0..W as i32 {
            for k in 0..3 {
                if (x + k) % (2 + k) == 0 {
                    b.set(x, y - 1 - k, c);
                }
            }
        }
    }
}

/// Forest: a clearing with a little tent.
fn clearing(b: &mut Board) {
    sky(b);
    let air = [SKY, WALL, WALL2];
    b.cloud(MID - 70, 74, 4, SKY2, &air);
    b.cloud(MID + 60, 66, 5, SKY2, &air);
    b.cloud(MID - 190, 60, 5, SKY2, &air);
    b.cloud(MID + 190, 70, 4, SKY2, &air);
    for (x, top, r) in [
        (40, 104, 90),
        (190, 108, 80),
        (330, 102, 100),
        (460, 108, 80),
    ] {
        b.hill(x, top, r, LEAF);
    }
    for (x, top, r) in [(110, 114, 80), (270, 116, 90), (400, 113, 70)] {
        b.hill(x, top, r, LEAF2);
    }
    b.grass(124);
    b.tree(MID - 112, 130, 22, 24);
    b.tree(MID + 108, 129, 24, 26);
    b.tree(MID - 160, 128, 17, 20);
    b.tree(MID + 158, 130, 18, 22);
    b.tree(MID - 205, 130, 24, 26);
    b.tree(MID + 212, 129, 22, 24);
    // The tent.
    let x = MID - 66;
    for k in 0..26 {
        b.rect(
            x - k * 9 / 10,
            103 + k,
            k * 9 / 5 + 1,
            1,
            if k == 25 { EDGE } else { WARM },
        );
        b.set(x - k * 9 / 10, 103 + k, EDGE);
        b.set(x + k * 9 / 10, 103 + k, EDGE);
        if k > 5 {
            b.rect(x - (k - 5) / 3, 103 + k, (k - 5) / 3 * 2 + 1, 1, EDGE);
        }
        if k % 7 > 4 && k > 6 {
            b.rect(x + 2 - k * 9 / 10, 103 + k, 3, 1, PAPER);
        }
    }
    for (x, y) in [(-66, 137), (-52, 146), (84, 140), (-120, 142), (128, 146)] {
        b.stamp(
            MID + x,
            y,
            &[".www.", "wpwww", "wwwpw", ".ppp.", ".ppp."],
            &[('w', WARM), ('p', PAPER)],
        );
    }
    for (x, y, c) in [
        (-84, 144, PAPER),
        (60, 148, GLOW),
        (104, 137, PAPER),
        (-30, 151, GLOW),
        (150, 141, WARM),
    ] {
        b.flower(MID + x, y, c);
    }
}

/// Sakura: an orchard in flower.
fn orchard(b: &mut Board) {
    sky(b);
    let air = [SKY, WALL, WALL2];
    b.cloud(MID - 40, 72, 5, SKY2, &air);
    b.cloud(MID + 150, 62, 5, SKY2, &air);
    b.cloud(MID - 180, 66, 4, SKY2, &air);
    // A far mountain with snow.
    for k in 0..34 {
        b.rect(
            MID - 20 - k * 2,
            90 + k,
            k * 4 + 4,
            1,
            if k < 9 + (k % 3) { SKY2 } else { COOL },
        );
    }
    for (x, top, r) in [
        (60, 112, 90),
        (200, 115, 90),
        (350, 111, 100),
        (470, 114, 70),
    ] {
        b.hill(x, top, r, FLOOR2);
    }
    b.grass(125);
    for (x, y, r, h) in [
        (-108, 131, 26, 26),
        (104, 130, 24, 25),
        (-164, 128, 18, 20),
        (166, 129, 20, 22),
        (-222, 131, 24, 25),
        (226, 131, 25, 26),
    ] {
        b.tree(MID + x, y, r, h);
    }
    // A stone lantern.
    b.frame(MID - 66, 112, 13, 4, 1, PAPER, EDGE);
    b.frame(MID - 64, 116, 9, 8, 1, GLOW, EDGE);
    b.frame(MID - 66, 123, 13, 4, 1, PAPER, EDGE);
    b.frame(MID - 62, 126, 5, 9, 0, PAPER, EDGE);
    for i in 0..46 {
        let (x, y) = ((i * 89 + 13) % W as i32, 66 + (i * 37) % 88);
        b.stamp(
            x,
            y,
            &["aa", ".a"],
            &[('a', if i % 3 == 0 { WARM } else { LEAF })],
        );
    }
}

/// Butter: a bakery with a striped awning.
fn bakery(b: &mut Board) {
    wallpaper(b, &["a.a", ".a.", "a.a"]);
    b.boards(126);
    // Floor tiles instead of boards.
    for y in 126..H as i32 {
        for x in 0..W as i32 {
            let tile = (x / 12 + (y - 126) / 7) % 2 == 0;
            b.set(x, y, if tile { FLOOR } else { FLOOR2 });
        }
    }
    // The shop window with its awning.
    b.frame(MID - 108, 78, 66, 44, 4, WOOD, WOOD2);
    b.round(MID - 104, 82, 58, 34, 3, SKY);
    b.cloud(MID - 88, 102, 2, SKY2, &[SKY]);
    b.cloud(MID - 60, 107, 2, SKY2, &[SKY]);
    b.rect(MID - 76, 82, 2, 34, WOOD);
    awning(b, MID - 115, 72, 80);
    // The oven, with today's bread on top.
    b.frame(MID + 66, 106, 50, 23, 3, COOL, EDGE);
    b.frame(MID + 73, 114, 36, 11, 2, GLOW, EDGE);
    b.rect(MID + 71, 109, 4, 2, PAPER);
    b.rect(MID + 78, 109, 4, 2, PAPER);
    for (i, x) in [69, 84, 99].into_iter().enumerate() {
        loaf(b, MID + x, 107, i == 1);
    }
    b.plant(MID + 132, 128, true);
    b.rug(WARM, PAPER);
    b.shelf(MID - 214, 96, 60);
    for x in [-208, -193, -178] {
        loaf(b, MID + x, 96, x == -193);
    }
    b.shelf(MID + 156, 92, 56);
    for (i, x) in [161, 174, 187, 199].into_iter().enumerate() {
        b.frame(MID + x, 81, 10, 11, 2, [LEAF, WARM, COOL, GLOW][i], EDGE);
    }
}

fn loaf(b: &mut Board, x: i32, y: i32, tall: bool) {
    let h = if tall { 11 } else { 8 };
    b.frame(x, y - h, 14, h, 4, WOOD, EDGE);
    for k in 0..3 {
        b.stamp(x + 3 + k * 3, y - h + 2, &[".a", "a."], &[('a', PAPER)]);
    }
}

fn awning(b: &mut Board, x: i32, y: i32, w: i32) {
    for xx in 0..w {
        let c = if xx / 8 % 2 == 0 { WARM } else { PAPER };
        b.rect(x + xx, y, 1, 11, c);
        if !matches!(xx % 8, 0 | 7) {
            b.rect(x + xx, y + 11, 1, 2, c);
        }
    }
    b.rect(x, y, w, 1, EDGE);
}

/// Matcha: a tea room open to a garden.
fn tea_room(b: &mut Board) {
    wallpaper(b, &["a", "a"]);
    b.boards(126);
    for y in [131, 137, 144, 152] {
        b.rect(0, y, W as i32, 1, FLOOR2);
    }
    for x in (0..W as i32).step_by(80) {
        b.rect(x, 126, 2, H as i32 - 126, LEAF2);
    }
    // Paper doors, one of them open.
    for (x, open) in [
        (MID - 124, false),
        (MID - 94, true),
        (MID - 64, false),
        (MID - 214, false),
        (MID - 184, false),
        (MID + 190, false),
    ] {
        b.rect(x, 60, 30, 62, WOOD2);
        b.rect(x + 1, 61, 28, 60, if open { SKY } else { PAPER });
        if open {
            b.oval_on(x + 16, 78, 6, 6, WARM, &[SKY]);
            b.oval_on(x + 6, 122, 20, 16, LEAF2, &[SKY]);
            b.oval_on(x + 26, 122, 16, 22, LEAF, &[SKY]);
        } else {
            for k in 1..4 {
                b.rect(x + 1, 61 + k * 15, 28, 1, WOOD);
            }
            b.rect(x + 14, 61, 1, 60, WOOD);
        }
    }
    // A bonsai on its table, and a hanging scroll further away.
    let x = MID + 70;
    b.frame(x, 113, 44, 5, 1, WOOD, WOOD2);
    b.rect(x + 4, 118, 3, 11, WOOD2);
    b.rect(x + 37, 118, 3, 11, WOOD2);
    b.frame(x + 10, 107, 22, 6, 2, COOL, EDGE);
    b.stamp(
        x + 16,
        96,
        &[
            "...ww.....",
            "....ww....",
            "...www....",
            "..ww......",
            "..ww......",
            "...ww.....",
            "...www....",
            "...wwww...",
            "...wwww...",
            "..wwwwww..",
            "..wwwwww..",
        ],
        &[('w', WOOD2)],
    );
    for (dx, y, r) in [(12, 98, 8), (26, 97, 9), (19, 91, 8)] {
        b.oval(x + dx, y, r, r * 2 / 3, LEAF2);
        b.oval(x + dx - 1, y - 1, r - 2, r * 2 / 3 - 2, LEAF);
    }
    b.rect(MID + 139, 58, 22, 2, WOOD2);
    b.rect(MID + 141, 60, 18, 38, PAPER);
    b.rect(MID + 139, 98, 22, 2, WOOD2);
    b.oval(MID + 150, 72, 5, 5, WARM);
    b.stamp(
        MID + 144,
        82,
        &[
            "....l.......",
            "...lll..l...",
            ".lllllllll..",
            "llllllllllll",
        ],
        &[('l', LEAF2)],
    );
    b.rug(LEAF, PAPER);
}
