//! What a pet grows as you study with it.
//!
//! A grown pet is the same drawing with more on it, so its face, its colours and its movements stay
//! its own. What grows behind it depends on its family (a mane, fins, wings, petals...). The second
//! form has a small one and a star, and the third a big one and a crown.

use crate::canvas::{ink::*, Canvas, Edge, Spot, Tones, CELL, GROUND};
use crate::math::{cos, pow, sin, TAU};
use crate::pose::{Fx, Pose};
use crate::Pet;

/// How many forms a pet has, counting the one it starts with.
pub const FORMS: usize = 3;

/// What grows behind the pets of a family.
#[derive(Clone, Copy, Debug)]
pub enum Growth {
    /// Tufts of fur, or of cream, all around the head.
    Mane(Tones),
    /// Fans at both sides.
    Fins,
    /// Round wings, two and then four.
    Wings,
    /// Pointed wings, like a dragon's.
    Sails,
    /// Plates that follow the back of the head.
    Spikes,
    /// Leaves, and then a whole flower.
    Petals,
    /// Beams of light.
    Rays,
}

impl Growth {
    /// `kind` is the one of the catalogue.
    pub fn of(kind: &str) -> Option<Growth> {
        Some(match kind {
            "animal" => Growth::Mane(Tones::BELLY),
            "food" => Growth::Mane(Tones(WHITE, BELLY_SHADE, WHITE)),
            "sea" => Growth::Fins,
            "bug" => Growth::Wings,
            "mythic" => Growth::Sails,
            "dino" => Growth::Spikes,
            "plant" => Growth::Petals,
            "weather" | "object" | "robot" => Growth::Rays,
            _ => return None,
        })
    }
}

/// One frame of a pet in one of its forms: 0 is the one it starts with.
pub fn frame(pet: &Pet, growth: Growth, form: usize, pose: &Pose) -> Canvas {
    let mut c = pet.frame(pose);
    if form == 0 {
        return c;
    }
    let calm = pet.frame(&Pose {
        fx: Fx::None,
        ..*pose
    });
    let spot = c.spot.or(calm.spot).unwrap_or_else(|| guess(&calm));
    let mut back = Canvas::new();
    draw_growth(&mut back, growth, form, spot, pose);
    finish(&mut back, pose);
    c.under(&back);
    if form == 1 {
        star(&mut c, spot, pose);
    } else {
        crown(&mut c, spot, pose);
    }
    c
}

/// The head of a drawing that does not say where it is: the upper half of what there is.
fn guess(c: &Canvas) -> Spot {
    let n = CELL as i32;
    let on = |x: i32, y: i32| c.get(x, y) != 0;
    let rows: Vec<i32> = (0..n).filter(|&y| (0..n).any(|x| on(x, y))).collect();
    let cols: Vec<i32> = (0..n).filter(|&x| (0..n).any(|y| on(x, y))).collect();
    let ends = |v: &[i32]| match (v.first(), v.last()) {
        (Some(a), Some(b)) => (*a as f32, *b as f32 + 1.0),
        _ => (12.0, 36.0),
    };
    let ((top, low), (left, right)) = (ends(&rows), ends(&cols));
    let ry = (low - top) * 0.3;
    Spot {
        x: (left + right) / 2.0,
        y: top + ry,
        rx: ((right - left) * 0.4).min(15.0),
        ry,
    }
}

/// Keeps it inside the frame with room for its line, and behind the edge the pet peeks over.
fn finish(c: &mut Canvas, pose: &Pose) {
    let last = CELL as i32 - 1;
    let floor = GROUND as i32;
    for y in 0..=last {
        for x in 0..=last {
            if x < 1 || y < 1 || x >= last || y > floor {
                c.set(x, y, NONE);
            }
        }
    }
    c.outline(LINE);
    if pose.cut <= last {
        c.cut_below(pose.cut);
    }
}

fn draw_growth(c: &mut Canvas, growth: Growth, form: usize, s: Spot, p: &Pose) {
    let big = form == 2;
    let sway = p.sway;
    let ring = |a: f32, r: f32| (s.x + cos(a) * (s.rx + r), s.y - sin(a) * (s.ry + r));
    match growth {
        Growth::Mane(t) => {
            let (n, r, out) = if big { (13, 4.2, 2.4) } else { (11, 3.0, 1.0) };
            for i in 0..n {
                // Open at the chin.
                let a = TAU * (0.75 + (i as f32 + 0.5) / n as f32) + sway * 0.05;
                let (x, y) = ring(a, out);
                let mut tuft = Canvas::new();
                tuft.blob(x, y, r, r, 2.0, 0.0, t);
                c.over(&tuft, Edge::Line(t.1));
            }
        }
        Growth::Fins => {
            for side in [-1.0f32, 1.0] {
                let n = if big { 4 } else { 3 };
                let len = if big { 10.0 } else { 6.0 };
                for i in 0..n {
                    let a = (i as f32 / (n - 1) as f32 - 0.35) * 1.5 + sway * 0.12;
                    let from = (s.x + side * s.rx * 0.7, s.y + 1.0);
                    let far = s.rx * 0.3 + len;
                    let to = (from.0 + side * cos(a) * far, from.1 - sin(a) * far);
                    let mut ray = Canvas::new();
                    ray.limb(from, to, 1.6, 2.6, Tones::ACCENT);
                    c.over(&ray, Edge::Line(ACCENT_SHADE));
                }
            }
        }
        Growth::Wings => {
            let flap = sway * 1.2;
            for side in [-1.0f32, 1.0] {
                if big {
                    let mut low = Canvas::new();
                    low.blob(
                        s.x + side * (s.rx + 3.0),
                        s.y + 8.0 - flap * 0.5,
                        6.0,
                        5.0,
                        2.0,
                        side * 0.5,
                        Tones::flat(SKY),
                    );
                    c.over(&low, Edge::Line(LINE));
                }
                let (rx, ry) = if big { (8.0, 9.5) } else { (5.5, 6.5) };
                let mut w = Canvas::new();
                let (x, y) = (s.x + side * (s.rx + rx * 0.35), s.y - 5.0 + flap);
                w.blob(x, y, rx, ry, 2.0, side * 0.6, Tones(WHITE, SKY, WHITE));
                c.over(&w, Edge::Line(LINE));
            }
        }
        Growth::Sails => {
            for side in [-1.0f32, 1.0] {
                let k = if big { 1.0 } else { 0.62 };
                let lift = sway * 2.0;
                let at = |x: f32, y: f32| {
                    (
                        s.x + side * (s.rx * 0.5 + x * k),
                        s.y + 5.0 - y * k - lift * x / 20.0,
                    )
                };
                c.poly(
                    &[
                        at(0.0, 0.0),
                        at(8.0, 17.0),
                        at(17.0, 19.0),
                        at(16.0, 8.0),
                        at(12.0, 9.0),
                        at(11.0, 1.0),
                        at(6.0, 3.0),
                    ],
                    ACCENT,
                );
                c.limb(
                    at(0.0, 3.0),
                    at(8.5, 16.0),
                    1.0,
                    0.8,
                    Tones::flat(ACCENT_SHADE),
                );
                c.limb(
                    at(8.5, 16.0),
                    at(16.0, 18.0),
                    0.8,
                    0.6,
                    Tones::flat(ACCENT_SHADE),
                );
            }
        }
        Growth::Spikes => {
            let (n, len, w) = if big { (7, 8.0, 0.2) } else { (5, 4.5, 0.17) };
            for i in 0..n {
                let a = TAU * (0.02 + 0.46 * i as f32 / (n - 1) as f32);
                let tip = ring(a + sway * 0.04, len);
                let mut spike = Canvas::new();
                spike.poly(
                    &[ring(a - w, -1.0), tip, ring(a + w, -1.0)],
                    if i % 2 == 0 { ACCENT } else { GOLD },
                );
                c.over(&spike, Edge::Line(ACCENT_SHADE));
            }
        }
        Growth::Petals => {
            let (n, r, len) = if big { (10, 3.6, 5.0) } else { (6, 2.4, 3.4) };
            for i in 0..n {
                let a = if big {
                    TAU * (i as f32 + 0.5) / n as f32
                } else {
                    // Three leaves at each side.
                    let up = (i / 2) as f32 * 0.45 - 0.1;
                    if i % 2 == 0 {
                        up
                    } else {
                        TAU / 2.0 - up
                    }
                } + sway * 0.05;
                let (x, y) = ring(a, len * 0.5);
                let mut petal = Canvas::new();
                let t = if big {
                    Tones(BLUSH, HEART, BLUSH)
                } else {
                    Tones(EXTRA, SHADE, EXTRA)
                };
                petal.blob(x, y, len, r, 2.0, -a, t);
                c.over(&petal, Edge::Line(LINE));
            }
        }
        Growth::Rays => {
            let (n, len, w) = if big {
                (12, 8.0, 0.17)
            } else {
                (10, 5.0, 0.15)
            };
            // Many of these pets are boxes: the beams start from a rounded square.
            let square = |a: f32, r: f32| {
                let (u, v) = (cos(a), sin(a));
                let k = pow(pow(u.abs(), 4.0) + pow(v.abs(), 4.0), 0.25);
                (s.x + u / k * (s.rx + r), s.y - v / k * (s.ry + r))
            };
            for i in 0..n {
                let a = TAU * (i as f32 + 0.5) / n as f32 + sway * 0.06;
                let l = if i % 2 == 0 { len } else { len * 0.65 };
                c.poly(
                    &[square(a - w, -1.0), square(a, l), square(a + w, -1.0)],
                    GOLD,
                );
            }
        }
    }
}

/// The second form wears a star on one side of its head.
fn star(c: &mut Canvas, s: Spot, p: &Pose) {
    let x = (s.x - s.rx * 0.62).round() as i32 - 3;
    let y = ((s.y - s.ry * 0.78).round() as i32 - 4).max(0);
    if y + 7 > p.cut {
        return;
    }
    c.stamp(
        x,
        y,
        &[
            "   #   ", "  #y#  ", "##ywy##", "#yyyyy#", " #yyy# ", " #y#y# ", "  # #  ",
        ],
        &[('#', LINE), ('y', GOLD), ('w', WHITE)],
    );
}

/// Sits on the head and moves with it.
fn crown(c: &mut Canvas, s: Spot, p: &Pose) {
    let x = s.x.round() as i32 - 5;
    let y = ((s.y - s.ry).round() as i32 - 5).max(0);
    if y + 6 > p.cut {
        return;
    }
    c.stamp(
        x,
        y,
        &[
            " #  ##  # ",
            "#y##yy##y#",
            "#yy#yy#yy#",
            "#yyyrryyy#",
            "#yyyyyyyy#",
            " ######## ",
        ],
        &[('#', LINE), ('y', GOLD), ('r', HEART)],
    );
}
