//! Pets drawn from ones that live in somebody's home.

use super::parts::{spot, stripe};
use crate::canvas::{ink::*, Canvas, Edge, Tones};
use crate::critter::{part, Critter, Ears, Face, Nose, Rig, Tail, FACE};
use crate::fx::{Job, Snack};
use crate::math::wave;
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose};
use crate::{Colors, Pet};

pub fn pets() -> Vec<Pet> {
    vec![sack(), kimby()]
}

// Sack: a brown tabby that sits up very straight and looks at you.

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
            line: 0x33241b,
            base: 0xb08d62,
            shade: 0x856547,
            light: 0xcdae80,
            belly: 0xf3e6cf,
            belly_shade: 0xd8bf98,
            accent: 0x5c4431,
            accent_shade: 0x3f2d22,
            extra: 0xbcd08c,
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

// Kimby: a grey and white rabbit. Its last form is an angel (see `Growth::Angel`).

fn kimby() -> Pet {
    /// A white blaze that opens into a white muzzle.
    fn marks(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -5.6, 0.9);
        m.blob(x, y, 8.6, 5.2, 2.0, 0.0, Tones::BELLY);
        m.limb(
            r.on_head(0.0, 11.0, 0.4),
            r.on_head(0.0, -2.0, 0.8),
            1.2,
            3.2,
            Tones::flat(BELLY),
        );
        c.inside(&m);
        // One grey freckle by the nose, on one side only.
        spot(c, r, 5.4, -6.4, 1.0, 0.9, BASE);
    }
    Pet {
        id: "kimby",
        palette: Colors {
            line: 0x353846,
            base: 0xa3a9b8,
            shade: 0x7b8194,
            light: 0xc6cbd6,
            belly: 0xffffff,
            belly_shade: 0xd5daea,
            accent: 0xf2a7b5,
            accent_shade: 0xcf7f93,
            // The light that falls on it when it is an angel.
            extra: 0xffeea6,
        }
        .palette(),
        model: Box::new(Critter {
            head: part(12.8, 9.8, 2.15, 18.8),
            body: part(9.4, 7.2, 2.2, 8.6),
            ears: Ears::Long(3.3, 13.0, 5.0),
            tail: Tail::Puff(3.0),
            belly: Some((6.4, 5.8, 8.4)),
            face: Face {
                nose: Nose::Button,
                eye_at: (6.6, 0.8),
                mouth_h: -4.2,
                ..FACE
            },
            arm_tones: Tones::BODY,
            paw: BELLY,
            foot: (4.2, 2.0),
            foot_tones: Tones::BELLY,
            snack: Snack::Carrot,
            job: Job::Paint,
            marks: Some(marks),
            ..Critter::default()
        }),
        // The jump of a happy rabbit: up, a twist in the air and down again.
        signature: Clip::new("binky", false, 9, 100, |i, _| Pose {
            dy: -[0.0, 0.0, 3.0, 5.0, 5.0, 3.0, 0.0, 0.0, 0.0][i],
            stretch: [0.92, 0.84, 1.08, 1.02, 1.0, 1.04, 0.84, 0.94, 1.0][i],
            lean: [0.0, 0.0, -3.0, -5.0, 5.0, 3.0, 0.0, 0.0, 0.0][i],
            turn: [0.0, 0.0, -0.8, -1.4, 1.4, 0.8, 0.0, 0.0, 0.0][i],
            hang: (2..6).contains(&i),
            arms: if (2..6).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: if (1..8).contains(&i) {
                Eyes::Happy
            } else {
                Eyes::Open
            },
            mouth: if (2..8).contains(&i) {
                Mouth::Laugh
            } else {
                Mouth::Smile
            },
            ears: [0.0, -0.6, -1.0, 0.4, 1.0, 1.0, -0.8, 0.2, 0.0][i],
            sway: wave(i as f32 / 4.5),
            fx: if i >= 6 {
                Fx::Dust(i as u8 - 6)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(8, 360)]),
        extra: vec![],
    }
}
