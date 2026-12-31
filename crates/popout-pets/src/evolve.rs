//! What a pet grows as you study with it.
//!
//! A grown pet is the same drawing with more on it, so its face, its colours and its movements stay
//! its own. What grows behind it depends on its family (a mane, fins, wings, petals...). The second
//! form has a small one and a star, and the third a big one and a crown.

use crate::canvas::{ink::*, Canvas, Edge, Spot, Tones, WearSpot, CELL, GROUND};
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
    /// Little white wings, and then an angel: big wings, a halo and a beam of light from above.
    Angel,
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
            // No family has it: a pet asks for it with `grows`, in the catalogue.
            "angel" => Growth::Angel,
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
    if form == 2 && matches!(growth, Growth::Angel) {
        halo(&mut c, &mut back, spot, pose);
        beam(&mut back, spot, pose);
    }
    c.under(&back);
    if form == 1 {
        star(&mut c, spot, pose);
    } else if !matches!(growth, Growth::Angel) {
        crown(&mut c, spot, pose);
    }
    c
}

/// Where the head is for clothes in a frame, or `None` when it is hidden or turned upside down.
pub fn head(pet: &Pet, pose: &Pose) -> Option<Spot> {
    let calm = pet.frame(&Pose {
        fx: Fx::None,
        ..*pose
    });
    match calm.wear {
        WearSpot::Hidden => None,
        WearSpot::At(s) => Some(s),
        WearSpot::Same => Some(calm.spot.unwrap_or_else(|| guess(&calm))),
    }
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
        eyes: None,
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
        Growth::Angel => {
            let k = if big { 1.0 } else { 0.62 };
            for side in [-1.0f32, 1.0] {
                // From the shoulders, which are under the head. The longest feather is the highest.
                let from = (s.x + side * s.rx * 0.45, s.y + s.ry * 0.95);
                let feathers = [(0.12, 12.5, 2.4), (0.52, 15.0, 2.7), (0.92, 17.5, 3.0)];
                for (up, len, r) in feathers {
                    let a = up + sway * 0.1;
                    let far = s.rx * 0.3 + len * k;
                    let to = (from.0 + side * cos(a) * far, from.1 - sin(a) * far);
                    let mut feather = Canvas::new();
                    feather.limb(
                        from,
                        to,
                        2.0,
                        r * k.max(0.8),
                        Tones(WHITE, BELLY_SHADE, WHITE),
                    );
                    c.over(&feather, Edge::Line(BELLY_SHADE));
                }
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

/// A ring of light around the ears: the far half goes behind them and the near half in front.
fn halo(front: &mut Canvas, back: &mut Canvas, s: Spot, p: &Pose) {
    let x = s.x.round() as i32 - 11;
    // It floats: up and down with the tail's swing.
    let y = ((s.y - s.ry - 7.0 - p.sway).round() as i32).max(1);
    if y + 7 > p.cut {
        return;
    }
    let key = [('#', LINE), ('y', GOLD), ('w', WHITE)];
    let far = [
        "     ############     ",
        "  ###yyyyyyyyyyyy###  ",
        " #yyy############yyy# ",
        "#yy#              #yy#",
    ];
    let near = [
        "#wy#              #yy#",
        " #wwy############yyy# ",
        "  ###wwyyyyyyyyyy###  ",
        "     ############     ",
    ];
    let mut ring = Canvas::new();
    ring.stamp(x, y, &far, &key);
    // Over the wings, behind the ears.
    back.over(&ring, Edge::Melt);
    front.stamp(x, y + 3, &near, &key);
}

/// Light from above, wider at the floor. Every other pixel, so what is behind the pet still shows.
fn beam(back: &mut Canvas, s: Spot, p: &Pose) {
    let mut light = Canvas::new();
    let floor = (GROUND as i32).min(p.cut - 1);
    for y in 0..=floor {
        let half = 8.0 + 14.0 * y as f32 / GROUND;
        for x in 1..CELL as i32 - 1 {
            let off = (x as f32 + 0.5 - s.x).abs();
            // The edge is thinner than the middle.
            let thin = off > half - 3.0;
            if off < half && (x + y) % 2 == 0 && (!thin || y % 2 == 0) {
                light.set(x, y, EXTRA);
            }
        }
    }
    back.under(&light);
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pets;

    fn find(id: &str) -> Pet {
        pets::all().into_iter().find(|p| p.id == id).unwrap()
    }

    #[test]
    fn hidden_and_flipped_frames_have_no_clothes_anchor() {
        for (id, hidden_frames) in [
            ("asomo", &[2usize, 3, 4][..]),
            ("tomo", &[2, 3, 4, 5]),
            ("skerry", &[4, 5]),
            ("tortita", &[3, 4, 5]),
            ("bolido", &[3, 4, 5]),
            ("botijo", &[1, 2, 3, 4, 5, 6, 7]),
            ("alubia", &[5, 6, 7]),
            ("saludo", &[5, 6, 7, 8]),
        ] {
            let pet = find(id);
            let idle = head(&pet, &pet.clips()[0].frames[0].0);
            assert!(idle.is_some(), "{id} should have a head in idle");
            for (i, (pose, _)) in pet.signature.frames.iter().enumerate() {
                let got = head(&pet, pose);
                if hidden_frames.contains(&i) {
                    assert!(
                        got.is_none(),
                        "{id} frame {i} should hide clothes, got {got:?}"
                    );
                } else {
                    assert!(got.is_some(), "{id} frame {i} should keep clothes");
                }
            }
        }
    }

    #[test]
    fn quillo_mirror_preserves_head_and_eyes_in_front_only() {
        let pet = find("quillo");
        let f4 = head(&pet, &pet.signature.frames[4].0).unwrap();
        let f5 = head(&pet, &pet.signature.frames[5].0).unwrap();
        let f6 = head(&pet, &pet.signature.frames[6].0).unwrap();
        assert!(f4.x > 24.0, "unmirrored quillo head sits right: {f4:?}");
        assert!(f5.x < 24.0, "mirrored quillo f5 head should sit left: {f5:?}");
        let eyes = f5
            .eyes
            .expect("mirrored quillo f5 faces front and keeps eyes");
        assert!(eyes.0 < 24.0, "mirrored quillo f5 eyes should mirror too");
        assert!(f6.x < 24.0, "mirrored quillo f6 head should stay left: {f6:?}");
        assert!(f6.eyes.is_none(), "quillo f6 is seen from behind: no glasses");
    }

    #[test]
    fn bolido_reentry_frame_shifts_head_and_keeps_eyes() {
        let pet = find("bolido");
        let idle = head(&pet, &pet.clips()[0].frames[0].0).unwrap();
        let f6 = head(&pet, &pet.signature.frames[6].0).unwrap();
        assert!(
            f6.x < idle.x - 5.0,
            "bolido f6 should shift left: idle={idle:?}, f6={f6:?}"
        );
        assert!(f6.eyes.is_some(), "bolido f6 should keep its eyes");
    }
}
