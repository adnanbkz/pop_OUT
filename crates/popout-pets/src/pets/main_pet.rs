//! Mofle, half hamster, half peach: it keeps your finished minutes in its cheeks.

use crate::canvas::{ink::*, Canvas, Edge, Tones};
use crate::critter::{part, Critter, Ears, Face, Rig, Tail, FACE};
use crate::fx::{put, Snack};
use crate::math::wave;
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose};
use crate::{Colors, Pet};

/// A peach: the fuzz, the line down the middle and the two leaves of the stalk.
const COLORS: Colors = Colors {
    line: 0x5b2333,
    base: 0xffa184,
    shade: 0xe9736b,
    light: 0xffc9a0,
    belly: 0xfff3e2,
    belly_shade: 0xf7d3bd,
    accent: 0xffd166,
    accent_shade: 0xe0a13c,
    extra: 0x74b866,
};

/// Cream face, a stripe on the forehead and the cheeks that fill up as you work.
fn face(c: &mut Canvas, r: &Rig) {
    let mut m = Canvas::new();
    let (x, y) = r.on_head(0.0, -5.0, 0.9);
    m.blob(x, y, r.w(8.5), 5.6, 2.2, 0.0, Tones::BELLY);
    c.inside(&m);

    let mut stripe = Canvas::new();
    let (x, y) = r.on_head(0.0, 8.8, 0.5);
    stripe.blob(x, y, 2.0, 4.2, 2.0, 0.0, Tones::flat(SHADE));
    c.inside(&stripe);

    let full = r.pose.fill;
    let puff = if matches!(r.pose.mouth, Mouth::Chew) {
        0.35
    } else {
        0.0
    };
    for side in [-1.0f32, 1.0] {
        let mut k = Canvas::new();
        let size = 4.2 + (full + puff).min(1.0) * 2.8;
        let (x, y) = r.on_head(side * (9.2 + full * 2.6), -4.6 - full * 0.4, 0.5);
        k.blob(x, y, size, size * 0.92, 2.0, 0.0, Tones::BELLY);
        c.over(
            &k,
            if full > 0.3 {
                Edge::Line(BELLY_SHADE)
            } else {
                Edge::Melt
            },
        );
    }
}

fn eyes_first(eyes: Eyes, mouth: Mouth, fill: f32) -> Pose {
    Pose {
        eyes,
        mouth,
        fill,
        ..Pose::default()
    }
}

pub fn mofle() -> Pet {
    let filled = |id: &'static str, fill: f32| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    Pet {
        id: "mofle",
        palette: COLORS.palette(),
        model: Box::new(Critter {
            head: part(14.2, 11.2, 2.15, 20.6),
            body: part(10.0, 7.6, 2.3, 9.4),
            ears: Ears::Round(3.7, 9.2, 9.6),
            tail: Tail::Puff(2.2),
            belly: Some((6.6, 5.2, 8.6)),
            face: Face {
                eye_at: (6.0, 1.2),
                mouth_h: -4.2,
                ..FACE
            },
            foot_tones: Tones::flat(BLUSH),
            snack: Snack::Seed,
            marks: Some(face),
            front: Some(sprout),
            ..Critter::default()
        }),
        // Cheeks fill with minutes, then out pops a golden seed.
        signature: Clip::new("cheeks", false, 10, 140, |i, _| {
            let fill = [0.0, 0.25, 0.5, 0.75, 1.0, 1.0, 1.0, 0.1, 0.0, 0.0][i];
            let mut p = eyes_first(
                [
                    Eyes::Open,
                    Eyes::Open,
                    Eyes::Open,
                    Eyes::Wide,
                    Eyes::Wide,
                    Eyes::Closed,
                    Eyes::Closed,
                    Eyes::Wide,
                    Eyes::Star,
                    Eyes::Happy,
                ][i],
                [
                    Mouth::Small,
                    Mouth::Small,
                    Mouth::Small,
                    Mouth::Small,
                    Mouth::Flat,
                    Mouth::Flat,
                    Mouth::Flat,
                    Mouth::Oh,
                    Mouth::Laugh,
                    Mouth::Laugh,
                ][i],
                fill,
            );
            p.stretch = [1.0, 0.98, 0.97, 0.95, 0.93, 0.9, 0.88, 1.1, 1.05, 1.0][i];
            p.arms = if i >= 7 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            };
            p.fx = if i >= 7 {
                Fx::Sparkle(i as u8 - 7)
            } else {
                Fx::None
            };
            p
        })
        .hold(&[(5, 240), (9, 500)]),
        extra: vec![filled("idle_half", 0.5), filled("idle_full", 1.0)],
    }
}

/// The two-leaf sprout on its head: the shape you recognise in the tray icon.
fn sprout(c: &mut Canvas, r: &Rig) {
    let (x, y) = r.on_head(0.0, r.head.ry, -0.2);
    let (x, y) = (x.round() as i32, y.round() as i32);
    if r.pose.sway > 0.4 {
        put(
            c,
            x - 4,
            y - 6,
            &[
                "ggg     ", " ggg ggg", "  gggwgg", "   gg   ", "   gg   ", "   g    ",
            ],
        );
    } else if r.pose.sway < -0.4 {
        put(
            c,
            x - 4,
            y - 6,
            &[
                "     ggg", "ggg ggg ", "ggwggg  ", "   gg   ", "   gg   ", "    g   ",
            ],
        );
    } else {
        put(
            c,
            x - 4,
            y - 6,
            &[
                "ggg  ggg", "gwgggwgg", " ggggg  ", "   gg   ", "   gg   ", "   gg   ",
            ],
        );
    }
}
