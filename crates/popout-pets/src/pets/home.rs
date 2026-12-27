//! Pets drawn from ones that live in somebody's home.

use super::parts::{spot, stripe};
use crate::canvas::{ink::*, Canvas, Edge, Tones};
use crate::critter::{part, Critter, Ears, Face, Nose, Rig, Tail, FACE};
use crate::fx::{Job, Snack};
use crate::math::wave;
use crate::pose::{Clip, Eyes, Fx, Mouth, Pose};
use crate::{Colors, Pet};

pub fn pets() -> Vec<Pet> {
    vec![sack(), kimby()]
}

// Sack: a grey tabby that sits up very straight and looks at you.

fn sack() -> Pet {
    /// The M on the forehead, the line from each eye, a pale chin and the ticks of its cheeks.
    fn marks(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -5.4, 1.1);
        m.blob(x, y, 5.8, 3.8, 2.0, 0.0, Tones::BELLY);
        c.inside(&m);
        stripe(c, r, (0.0, 11.0), (0.0, 5.4), 1.0, ACCENT);
        for s in [-1.0, 1.0] {
            stripe(c, r, (s * 3.4, 11.0), (s * 2.6, 4.8), 1.0, ACCENT);
            stripe(c, r, (s * 7.0, 9.4), (s * 6.0, 5.6), 0.9, ACCENT);
            stripe(c, r, (s * 14.0, 1.6), (s * 9.8, 0.4), 0.9, ACCENT);
            stripe(c, r, (s * 14.0, -2.6), (s * 9.4, -3.2), 0.9, ACCENT);
        }
    }
    /// A long ringed tail that ends in black.
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let pts = [
            r.at(4.0, 3.0),
            r.at(r.body.rx + 4.0, 2.6),
            r.at(r.body.rx + 7.0 + s * 0.6, 8.0),
            r.at(r.body.rx + 5.4 + s * 2.0, 15.0),
        ];
        let mut t = Canvas::new();
        t.curve(&pts, 2.4, 2.1, Tones::BODY);
        let mut rings = Canvas::new();
        for (i, k) in [(1, 0.5f32), (2, 0.0)] {
            let (a, b) = (pts[i], pts[i + 1]);
            let (x, y) = (a.0 + (b.0 - a.0) * k, a.1 + (b.1 - a.1) * k);
            rings.limb(
                (x - 3.0, y),
                (x + 3.0, y - 0.6),
                0.8,
                0.8,
                Tones::flat(ACCENT),
            );
        }
        rings.blob(
            pts[3].0,
            pts[3].1,
            3.0,
            2.8,
            2.0,
            0.0,
            Tones::flat(ACCENT_SHADE),
        );
        t.inside(&rings);
        c.under(&t);
    }
    /// Bracelets on its front legs and a necklace, like a tabby's.
    fn body(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(0.0, r.body.h);
        let tall = r.body.ry * r.pose.stretch;
        c.blob(x, y, r.w(r.body.rx), tall, 2.3, 0.0, Tones::BODY);
        // The hips of a cat that is sitting: wider at the floor.
        let (x, y) = r.at(0.0, 5.0);
        c.blob(x, y, r.w(r.body.rx + 2.0), 5.0, 2.2, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        for s in [-1.0f32, 1.0] {
            for h in [4.2, 8.0, 11.8] {
                let (a, b) = (r.at(s * 14.0, h + 1.0), r.at(s * 7.4, h));
                m.limb(a, b, 0.9, 0.6, Tones::flat(ACCENT));
            }
        }
        c.inside(&m);
        let mut chest = Canvas::new();
        let (x, y) = r.at(r.pose.turn * 1.5, 10.6);
        chest.blob(x, y, 4.4, 5.4, 2.0, 0.0, Tones::BELLY);
        c.inside(&chest);
        if r.pose.sit || r.pose.hang {
            return;
        }
        // Its front legs, straight and close together.
        for s in [-1.0f32, 1.0] {
            let step = r.pose.step * s;
            let paw = r.at(s * 3.3 + step * 1.6, 1.8 + step.max(0.0) * 2.0);
            let top = r.at(s * 3.6, 9.4);
            let mut leg = Canvas::new();
            leg.limb(top, paw, 1.9, 2.1, Tones(BASE, BASE, LIGHT));
            leg.blob(paw.0, paw.1, 3.0, 1.9, 2.2, 0.0, Tones(LIGHT, BASE, LIGHT));
            let mut bands = Canvas::new();
            for k in [0.12f32, 0.5] {
                let y = top.1 + (paw.1 - top.1) * k;
                bands.limb(
                    (paw.0 - 3.0, y),
                    (paw.0 + 3.0, y),
                    0.6,
                    0.6,
                    Tones::flat(ACCENT),
                );
            }
            leg.inside(&bands);
            c.over(&leg, Edge::Line(SHADE));
        }
    }
    Pet {
        id: "sack",
        palette: Colors {
            line: 0x242322,
            base: 0x908d87,
            shade: 0x6a6863,
            light: 0xb0ada6,
            belly: 0xece9e2,
            belly_shade: 0xc6c2b9,
            accent: 0x45433f,
            accent_shade: 0x2e2c2a,
            extra: 0xb7c69a,
        }
        .palette(),
        model: Box::new(Critter {
            head: part(12.6, 9.6, 2.25, 22.6),
            body: part(8.0, 9.0, 2.3, 10.4),
            ears: Ears::Pointy(5.2, 9.4, 7.4),
            body_shape: Some(body),
            behind: Some(tail),
            belly: None,
            face: Face {
                nose: Nose::Button,
                eye: (5, 5),
                eye_at: (5.6, 0.2),
                mouth_h: -4.4,
                iris: EXTRA,
                blush: false,
                ..FACE
            },
            foot: (3.4, 2.0),
            foot_x: 3.6,
            snack: Snack::Fish,
            job: Job::Book,
            marks: Some(marks),
            ..Critter::default()
        }),
        // Looks at you without moving, closes its eyes very slowly and opens them again: a cat's kiss.
        signature: Clip::new("slowblink", false, 8, 260, |i, _| Pose {
            eyes: [
                Eyes::Open,
                Eyes::Half,
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Half,
                Eyes::Open,
                Eyes::Wink,
                Eyes::Open,
            ][i],
            mouth: if i < 6 { Mouth::Small } else { Mouth::Smile },
            head: (0.0, [0.0, 0.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0][i]),
            ears: [0.4, 0.2, -0.3, -0.3, 0.0, 0.5, 0.8, 0.6][i],
            sway: wave(i as f32 / 8.0),
            fx: if i >= 5 {
                Fx::Hearts(i as u8 - 5)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(0, 420), (2, 420), (7, 420)]),
        extra: vec![],
    }
}

// Kimby: a grey and white rabbit, and a very old one. Its last form is an angel (see `Growth::Angel`).

fn kimby() -> Pet {
    /// Ears that no longer stand up: they open to the sides and the tips fold down.
    fn ears(c: &mut Canvas, r: &Rig) {
        let up = r.pose.ears;
        let s = r.pose.sway * 0.6;
        for side in [-1.0f32, 1.0] {
            // One of them holds a little better than the other.
            let k = if side < 0.0 { 0.0 } else { -2.0 };
            let pts = [
                r.on_head(side * 4.6, 6.0, -0.2),
                r.on_head(side * 7.2 + s, 15.0 + up + k * 0.5, -0.2),
                r.on_head(side * 12.4 + s, 17.6 + up * 1.8 + k, -0.2),
                r.on_head(side * 16.0 + s * 1.5, 11.6 + up * 3.0 + k, -0.2),
            ];
            let mut e = Canvas::new();
            e.curve(&pts, 2.6, 3.0, Tones::BODY);
            let mut inner = Canvas::new();
            inner.curve(&pts[..3], 1.2, 1.0, Tones::flat(ACCENT));
            e.inside(&inner);
            c.under(&e);
        }
    }
    /// The white of its age: a wide blaze, a big muzzle, white hairs on the forehead and
    /// bags under the eyes.
    fn marks(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -6.0, 0.9);
        m.blob(x, y, 9.6, 5.8, 2.0, 0.0, Tones::BELLY);
        m.limb(
            r.on_head(0.0, 11.0, 0.4),
            r.on_head(0.0, -2.0, 0.8),
            1.0,
            3.2,
            Tones::flat(BELLY),
        );
        c.inside(&m);
        for (x, h) in [
            (-3.6, 8.0),
            (3.4, 7.4),
            (-8.6, 5.6),
            (8.4, 6.2),
            (-11.0, 1.6),
            (11.2, 1.0),
        ] {
            spot(c, r, x, h, 0.6, 1.1, LIGHT);
        }
        for s in [-1.0, 1.0] {
            stripe(c, r, (s * 4.8, -3.0), (s * 8.4, -2.6), 0.6, SHADE);
        }
    }
    /// Heavy lids, bushy white brows and long hair on its cheeks and chin.
    fn front(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            if matches!(r.pose.eyes, Eyes::Open) {
                // The same place where the face draws the eye, which is four wide.
                let (x, y) = r.on_head(s * 6.6, 0.4, 1.0);
                let left = if s < 0.0 {
                    (x + 2.0).round() as i32 - 4
                } else {
                    (x - 2.0).round() as i32
                } + r.pose.look.0;
                let top = (y - 2.5).round() as i32 + r.pose.look.1;
                for i in 0..4 {
                    c.set(left + i, top, SHADE);
                }
                let outer = if s < 0.0 { left } else { left + 3 };
                c.set(outer, top + 1, SHADE);
                c.set(outer + s as i32, top + 2, LINE);
                // Without the blue glint, which under these lids looks like a tear.
                c.set(left + 2, top + 3, LINE);
            }
            let mut brow = Canvas::new();
            brow.limb(
                r.on_head(s * 4.8, 5.2, 1.0),
                r.on_head(s * 9.2, 4.4, 1.0),
                1.1,
                1.3,
                Tones::flat(BELLY),
            );
            c.over(&brow, Edge::Melt);
            let mut hair = Canvas::new();
            for (h, len) in [(-3.6, 4.0), (-6.2, 3.4)] {
                hair.limb(
                    r.on_head(s * 10.4, h, 0.6),
                    r.on_head(s * (10.8 + len), h - 2.2, 0.4),
                    1.6,
                    0.5,
                    Tones::BELLY,
                );
            }
            c.over(&hair, Edge::Line(BELLY_SHADE));
        }
    }
    Pet {
        id: "kimby",
        palette: Colors {
            line: 0x23252e,
            base: 0x6c717f,
            shade: 0x4e525f,
            light: 0x9ba0ad,
            belly: 0xf7f6f2,
            belly_shade: 0xcfd0d6,
            accent: 0xc98f9b,
            accent_shade: 0xa56f7d,
            // The light that falls on it when it is an angel.
            extra: 0xffeea6,
        }
        .palette(),
        model: Box::new(Critter {
            head: part(12.8, 9.6, 2.15, 17.8),
            body: part(10.0, 6.8, 2.3, 8.0),
            // Its own ones, in `ears`.
            ears: Ears::None,
            tail: Tail::Puff(3.0),
            belly: Some((6.4, 5.8, 7.8)),
            face: Face {
                nose: Nose::Button,
                eye_at: (6.6, 0.4),
                mouth_h: -4.6,
                blush: false,
                ..FACE
            },
            arm_tones: Tones::BODY,
            paw: BELLY,
            foot: (4.2, 2.0),
            foot_tones: Tones::BELLY,
            snack: Snack::Carrot,
            job: Job::Paint,
            behind: Some(ears),
            marks: Some(marks),
            front: Some(front),
            ..Critter::default()
        }),
        // Nods off where it stands, its head lower each time, and wakes up as if nothing happened.
        signature: Clip::new("nodoff", false, 10, 260, |i, _| Pose {
            head: (0.0, [0.0, 0.5, 1.5, 0.5, 2.0, 3.0, 3.0, 3.0, -0.5, 0.0][i]),
            eyes: [
                Eyes::Open,
                Eyes::Half,
                Eyes::Closed,
                Eyes::Half,
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Wide,
                Eyes::Happy,
            ][i],
            mouth: match i {
                0..=4 => Mouth::Small,
                5..=7 => Mouth::Oh,
                8 => Mouth::Small,
                _ => Mouth::Smile,
            },
            stretch: [1.0, 1.0, 0.98, 1.0, 0.97, 0.96, 0.97, 0.96, 1.03, 1.0][i],
            ears: [0.0, -0.2, -0.6, -0.3, -0.8, -1.0, -1.0, -1.0, 1.0, 0.2][i],
            sway: wave(i as f32 / 10.0),
            fx: if (5..8).contains(&i) {
                Fx::Zzz(i as u8 - 5)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(7, 420), (9, 520)]),
        extra: vec![],
    }
}
