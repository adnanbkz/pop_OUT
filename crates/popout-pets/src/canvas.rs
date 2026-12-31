//! A 48x48 grid of palette numbers and the few shapes every pet is made of.

use crate::math;

/// Side of a frame, in pixels.
pub const CELL: usize = 48;
/// The line the pet stands on: feet end just above it.
pub const GROUND: f32 = 44.0;
/// Horizontal centre of a frame (between pixels 23 and 24, so pets can be symmetrical).
pub const MID: f32 = 24.0;

/// Palette slots. The numbers are what the exported images store.
pub mod ink {
    pub const NONE: u8 = 0;
    pub const LINE: u8 = 1;
    pub const BASE: u8 = 2;
    pub const SHADE: u8 = 3;
    pub const LIGHT: u8 = 4;
    pub const BELLY: u8 = 5;
    pub const BELLY_SHADE: u8 = 6;
    pub const ACCENT: u8 = 7;
    pub const ACCENT_SHADE: u8 = 8;
    pub const WHITE: u8 = 9;
    pub const BLUSH: u8 = 10;
    pub const EXTRA: u8 = 11;
    pub const HEART: u8 = 12;
    pub const SKY: u8 = 13;
    pub const GOLD: u8 = 14;
    pub const DARK: u8 = 15;
}

/// How a shape is coloured: its middle, the side away from the light and the side facing it.
#[derive(Clone, Copy, Debug)]
pub struct Tones(pub u8, pub u8, pub u8);

impl Tones {
    pub const BODY: Tones = Tones(ink::BASE, ink::SHADE, ink::LIGHT);
    pub const BELLY: Tones = Tones(ink::BELLY, ink::BELLY_SHADE, ink::BELLY);
    pub const ACCENT: Tones = Tones(ink::ACCENT, ink::ACCENT_SHADE, ink::ACCENT);
    pub const fn flat(c: u8) -> Tones {
        Tones(c, c, c)
    }
}

/// What to draw where a new shape lies on top of an older one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Edge {
    /// Nothing: the shapes melt together.
    Melt,
    /// A thin line of this colour, so the shape reads as a separate part.
    Line(u8),
}

/// Where the head of the pet in a drawing is, so that a grown pet can wear something on it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spot {
    /// The middle of the head, in pixels of the frame, and half its width and height.
    pub x: f32,
    pub y: f32,
    pub rx: f32,
    pub ry: f32,
    /// The point between its eyes, and how far each one is from it. `None` when it does not say.
    pub eyes: Option<(f32, f32, f32)>,
}

impl Spot {
    pub fn moved(self, dx: f32, dy: f32) -> Spot {
        Spot {
            x: self.x + dx,
            y: self.y + dy,
            eyes: self.eyes.map(|(x, y, gap)| (x + dx, y + dy, gap)),
            ..self
        }
    }

    pub fn mirrored(self) -> Spot {
        Spot {
            x: CELL as f32 - self.x,
            eyes: self.eyes.map(|(x, y, gap)| (CELL as f32 - x, y, gap)),
            ..self
        }
    }
}

/// Where clothes sit in a frame when that differs from `Canvas::spot`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum WearSpot {
    /// Same as `Canvas::spot`.
    Same,
    /// Clothes sit here instead, while `spot` stays unchanged for evolved forms.
    At(Spot),
    /// Head is hidden, upside down, or replaced by something else: draw no clothes.
    Hidden,
}

#[derive(Clone)]
pub struct Canvas {
    px: [u8; CELL * CELL],
    /// Says the critter that drew it. A model that copies its drawing somewhere else moves this too.
    pub spot: Option<Spot>,
    /// Override for wardrobe clothes only, so evolved sprites stay byte-for-byte the same.
    pub wear: WearSpot,
}

impl Default for Canvas {
    fn default() -> Self {
        Self::new()
    }
}

impl Canvas {
    pub const fn new() -> Self {
        Canvas {
            px: [0; CELL * CELL],
            spot: None,
            wear: WearSpot::Same,
        }
    }

    pub fn pixels(&self) -> &[u8] {
        &self.px
    }

    pub fn is_empty(&self) -> bool {
        self.px.iter().all(|&p| p == 0)
    }

    /// Whether the drawing, not counting its outline, touches the top, left or right border.
    pub fn spill(&self) -> (bool, bool, bool) {
        let last = CELL as i32 - 1;
        let hit = |x: i32, y: i32| !matches!(self.get(x, y), ink::NONE | ink::LINE);
        (
            (0..=last).any(|k| hit(k, 0)),
            (0..=last).any(|k| hit(0, k)),
            (0..=last).any(|k| hit(last, k)),
        )
    }

    pub fn get(&self, x: i32, y: i32) -> u8 {
        let n = CELL as i32;
        if x < 0 || y < 0 || x >= n || y >= n {
            0
        } else {
            self.px[(y * n + x) as usize]
        }
    }

    pub fn set(&mut self, x: i32, y: i32, c: u8) {
        let n = CELL as i32;
        if x >= 0 && y >= 0 && x < n && y < n {
            self.px[(y * n + x) as usize] = c;
        }
    }

    /// Fills every pixel whose centre passes `inside`, which also returns how lit it is (-1..1).
    fn fill(&mut self, t: Tones, inside: impl Fn(f32, f32) -> Option<f32>) {
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                if let Some(l) = inside(x as f32 + 0.5, y as f32 + 0.5) {
                    let c = if l > 0.62 {
                        t.1
                    } else if l < -0.66 {
                        t.2
                    } else {
                        t.0
                    };
                    self.set(x, y, c);
                }
            }
        }
    }

    /// A rounded shape: `n` = 2 is an ellipse, higher is boxier. `rot` is in radians.
    #[allow(clippy::too_many_arguments)]
    pub fn blob(&mut self, cx: f32, cy: f32, rx: f32, ry: f32, n: f32, rot: f32, t: Tones) {
        if rx <= 0.2 || ry <= 0.2 {
            return;
        }
        let (s, c) = (math::sin(rot), math::cos(rot));
        self.fill(t, |x, y| {
            let (dx, dy) = (x - cx, y - cy);
            let (u, v) = ((dx * c + dy * s) / rx, (dy * c - dx * s) / ry);
            // Light falls from the top left, whatever the shape's own rotation.
            let (lu, lv) = (dx / rx.max(ry), dy / rx.max(ry));
            (math::pow(u.abs(), n) + math::pow(v.abs(), n) <= 1.0)
                .then_some((v * 0.45 + lv * 0.35) + lu * 0.4)
        });
    }

    /// A filled polygon in one tone.
    pub fn poly(&mut self, pts: &[(f32, f32)], c: u8) {
        self.fill(Tones::flat(c), |x, y| {
            let mut inside = false;
            let mut j = pts.len() - 1;
            for i in 0..pts.len() {
                let ((xi, yi), (xj, yj)) = (pts[i], pts[j]);
                if (yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi {
                    inside = !inside;
                }
                j = i;
            }
            inside.then_some(0.0)
        });
    }

    /// A thick line with round ends whose width can change along the way.
    pub fn limb(&mut self, a: (f32, f32), b: (f32, f32), ra: f32, rb: f32, t: Tones) {
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let len2 = (dx * dx + dy * dy).max(0.001);
        self.fill(t, |x, y| {
            let k = (((x - a.0) * dx + (y - a.1) * dy) / len2).clamp(0.0, 1.0);
            let r = ra + (rb - ra) * k;
            let (ex, ey) = (x - a.0 - dx * k, y - a.1 - dy * k);
            (ex * ex + ey * ey <= r * r).then_some((ey * 0.8 + ex * 0.4) / r.max(0.5))
        });
    }

    /// A smooth tail or tentacle through several points, thinning from `r0` to `r1`.
    pub fn curve(&mut self, pts: &[(f32, f32)], r0: f32, r1: f32, t: Tones) {
        let steps = 14;
        let at = |k: f32| {
            let f = k * (pts.len() - 1) as f32;
            let i = (f as usize).min(pts.len() - 2);
            let u = f - i as f32;
            let p = |j: isize| pts[j.clamp(0, pts.len() as isize - 1) as usize];
            let (a, b, c, d) = (
                p(i as isize - 1),
                p(i as isize),
                p(i as isize + 1),
                p(i as isize + 2),
            );
            let m = |a: f32, b: f32, c: f32, d: f32| {
                0.5 * (2.0 * b
                    + (c - a) * u
                    + (2.0 * a - 5.0 * b + 4.0 * c - d) * u * u
                    + (3.0 * b - a - 3.0 * c + d) * u * u * u)
            };
            (m(a.0, b.0, c.0, d.0), m(a.1, b.1, c.1, d.1))
        };
        for i in 0..steps {
            let (k, l) = (i as f32 / steps as f32, (i + 1) as f32 / steps as f32);
            self.limb(at(k), at(l), r0 + (r1 - r0) * k, r0 + (r1 - r0) * l, t);
        }
    }

    /// Draws a small picture made of characters: ' ' is skipped, the rest are looked up in `key`.
    pub fn stamp(&mut self, x: i32, y: i32, rows: &[&str], key: &[(char, u8)]) {
        for (j, row) in rows.iter().enumerate() {
            for (i, ch) in row.chars().enumerate() {
                if let Some(&(_, c)) = key.iter().find(|(k, _)| *k == ch) {
                    self.set(x + i as i32, y + j as i32, c);
                }
            }
        }
    }

    /// Puts `part` on top, with an optional line where it overlaps what is already there.
    pub fn over(&mut self, part: &Canvas, edge: Edge) {
        if let Edge::Line(c) = edge {
            let n = CELL as i32;
            for y in 0..n {
                for x in 0..n {
                    let near = [(1, 0), (-1, 0), (0, 1), (0, -1)]
                        .iter()
                        .any(|(a, b)| part.get(x + a, y + b) != 0);
                    if part.get(x, y) == 0 && near && self.get(x, y) != 0 {
                        self.set(x, y, c);
                    }
                }
            }
        }
        for (d, &s) in self.px.iter_mut().zip(&part.px) {
            if s != 0 {
                *d = s;
            }
        }
    }

    /// Puts `part` on top only where there is already something: bellies, spots, stripes.
    pub fn inside(&mut self, part: &Canvas) {
        for (d, &s) in self.px.iter_mut().zip(&part.px) {
            if s != 0 && *d != 0 {
                *d = s;
            }
        }
    }

    /// Puts `part` behind everything drawn so far.
    pub fn under(&mut self, part: &Canvas) {
        for (d, &s) in self.px.iter_mut().zip(&part.px) {
            if *d == 0 {
                *d = s;
            }
        }
    }

    /// The dark line around the whole pet. Corners stay open, which is what makes it look round.
    pub fn outline(&mut self, c: u8) {
        let src = self.clone();
        let n = CELL as i32;
        for y in 0..n {
            for x in 0..n {
                let near = [(1, 0), (-1, 0), (0, 1), (0, -1)]
                    .iter()
                    .any(|(a, b)| src.get(x + a, y + b) != 0);
                if src.get(x, y) == 0 && near {
                    self.set(x, y, c);
                }
            }
        }
    }

    /// Hides everything below `y`, for a pet that peeks over an edge.
    pub fn cut_below(&mut self, y: i32) {
        for row in y.max(0)..CELL as i32 {
            for x in 0..CELL as i32 {
                self.set(x, row, 0);
            }
        }
    }
}
