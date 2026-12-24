//! The ten pets pop_OUT already had, redrawn by code so they all belong together.

use super::parts::{scarf, spot, stripe, wing};
use crate::canvas::{ink::*, Canvas, Edge, Tones};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, Tail, FACE};
use crate::fx::{put, Job, Snack};
use crate::math::wave;
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose};
use crate::{Colors, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);

pub fn pets() -> Vec<Pet> {
    vec![
        pip(),
        miso(),
        ollie(),
        boba(),
        kero(),
        bitty(),
        byte(),
        nori(),
        kuma(),
        axo(),
    ]
}

fn pet(id: &'static str, colors: Colors, critter: Critter, signature: Clip) -> Pet {
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(critter),
        signature,
        extra: vec![],
    }
}

// Pip: a drop of mint with a curl on top.

fn pip() -> Pet {
    fn curl(c: &mut Canvas, r: &Rig) {
        let base = r.on_head(0.0, r.head.ry - 2.0, 0.0);
        let s = r.pose.sway * 1.2;
        c.curve(
            &[
                base,
                r.on_head(0.5 + s * 0.4, r.head.ry + 2.5, 0.0),
                r.on_head(3.0 + s, r.head.ry + 5.0, 0.0),
                r.on_head(5.0 + s, r.head.ry + 2.6, 0.0),
            ],
            3.2,
            1.2,
            Tones::BODY,
        );
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let tall = r.head.ry * r.pose.stretch;
        curl(c, r);
        c.blob(x, y, r.w(r.head.rx), tall, 2.2, 0.0, Tones::BODY);
        // A pear: wider where it sits.
        c.blob(
            x,
            y + tall * 0.42,
            r.w(r.head.rx + 1.4),
            tall * 0.58,
            2.4,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
    }
    pet(
        "pip",
        Colors {
            line: 0x174b4a,
            base: 0x62dcc6,
            shade: 0x37b3a8,
            light: 0xa9f3dd,
            belly: 0xdcfff1,
            belly_shade: 0xb0ecd8,
            accent: 0xffc15e,
            accent_shade: 0xdb9334,
            extra: 0x8fe388,
        },
        Critter {
            single: true,
            head: part(13.0, 13.5, 2.2, 15.5),
            body: NO_BODY,
            ears: Ears::None,
            belly: Some((8.0, 5.0, 7.0)),
            head_shape: Some(body),
            face: Face {
                nose: Nose::None,
                eye_at: (5.5, 1.0),
                mouth_h: -3.5,
                ..FACE
            },
            foot: (3.4, 1.8),
            foot_tones: Tones(SHADE, SHADE, BASE),
            snack: Snack::Drop,
            job: Job::Seedling,
            ..Critter::default()
        },
        // Jiggles from side to side and splits into a smile.
        Clip::new("wobble", true, 8, 90, |_, t| Pose {
            stretch: 1.0 + wave(t * 2.0) * 0.1,
            lean: wave(t) * 5.0,
            sway: wave(t + 0.25),
            eyes: Eyes::Happy,
            mouth: Mouth::Laugh,
            arms: (Arm::Out, Arm::Out),
            ..Pose::default()
        }),
    )
}

// Miso: a cream cat with ginger stripes, like the soup it is named after.

fn miso() -> Pet {
    fn marks(c: &mut Canvas, r: &Rig) {
        stripe(c, r, (0.0, 12.0), (0.0, 6.0), 1.2, ACCENT);
        for s in [-1.0, 1.0] {
            stripe(c, r, (s * 4.2, 12.0), (s * 3.8, 7.4), 1.1, ACCENT);
            stripe(c, r, (s * 15.0, 1.4), (s * 11.4, 0.8), 0.9, ACCENT);
            stripe(c, r, (s * 15.0, -2.4), (s * 11.8, -2.2), 0.9, ACCENT);
        }
    }
    fn tail_tip(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let (x, y) = r.at(r.body.rx + 5.2 + s * 2.4, 16.5);
        let mut t = Canvas::new();
        t.curve(
            &[
                r.at(6.0, 4.0),
                r.at(r.body.rx + 4.0, 4.0),
                r.at(r.body.rx + 6.0 + s, 10.0),
                (x, y),
            ],
            2.2,
            1.9,
            Tones::BODY,
        );
        let mut rings = Canvas::new();
        rings.blob(x, y, 2.6, 2.4, 2.0, 0.0, Tones::flat(ACCENT));
        let (a, b) = r.at(r.body.rx + 6.0 + s, 10.0);
        rings.limb((a - 3.0, b), (a + 3.0, b), 0.9, 0.9, Tones::flat(ACCENT));
        t.inside(&rings);
        c.under(&t);
    }
    pet(
        "miso",
        Colors {
            line: 0x4a2b24,
            base: 0xffe0b0,
            shade: 0xe8b987,
            light: 0xfff2d6,
            belly: 0xfffaf0,
            belly_shade: 0xf2dcc0,
            accent: 0xf08b42,
            accent_shade: 0xc96a2c,
            extra: 0x8cbf6b,
        },
        Critter {
            head: part(13.8, 10.4, 2.3, 20.4),
            ears: Ears::Pointy(4.2, 7.6, 8.4),
            behind: Some(tail_tip),
            face: Face {
                nose: Nose::Button,
                eye_at: (6.2, 0.2),
                ..FACE
            },
            foot_tones: Tones::BELLY,
            snack: Snack::Fish,
            job: Job::Letters,
            marks: Some(marks),
            ..Critter::default()
        },
        // Washes a paw, very seriously, then looks up as if nothing happened.
        Clip::new("groom", false, 8, 150, |i, _| Pose {
            sit: true,
            arms: (Arm::Rest, if i < 7 { Arm::Mouth } else { Arm::Rest }),
            eyes: if i < 6 { Eyes::Closed } else { Eyes::Open },
            mouth: if i % 2 == 0 { Mouth::Small } else { Mouth::Oh },
            head: (
                [0.0, 1.0, 1.0, 0.0, 1.0, 1.0, 0.0, 0.0][i],
                [0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0][i],
            ),
            ears: [0.0, 0.0, -0.4, 0.0, 0.0, -0.4, 0.8, 0.8][i],
            ..Pose::default()
        }),
    )
}

// Ollie: a lilac owl that is awake exactly when you should be working.

fn ollie() -> Pet {
    fn marks(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let mut d = Canvas::new();
            let (x, y) = r.on_head(s * 5.6, 3.6, 1.0);
            d.blob(x, y, 5.6, 5.6, 2.0, 0.0, Tones::flat(WHITE));
            c.over(&d, Edge::Line(SHADE));
        }
        for (x, h) in [(-4.0, -7.0), (0.0, -8.6), (4.0, -7.0)] {
            let (x, y) = r.on_head(x, h, 0.4);
            put(c, x.round() as i32 - 2, y.round() as i32, &["s  s", " ss "]);
        }
    }
    pet(
        "ollie",
        Colors {
            line: 0x35265c,
            base: 0xa98cf2,
            shade: 0x7f62cf,
            light: 0xcdb8ff,
            belly: 0xefe6ff,
            belly_shade: 0xcfbff0,
            accent: 0xf6c945,
            accent_shade: 0xcf9a2a,
            extra: 0x7fd1ae,
        },
        Critter {
            single: true,
            head: part(13.0, 14.0, 2.3, 16.6),
            body: NO_BODY,
            ears: Ears::Pointy(3.6, 7.0, 8.4),
            ear_inner: SHADE,
            belly: Some((8.0, 6.4, 8.2)),
            face: Face {
                nose: Nose::Beak,
                eye: (4, 5),
                eye_at: (5.0, 3.4),
                mouth_h: -1.6,
                blush: false,
                ..FACE
            },
            arm_shape: Some(wing),
            foot: (2.8, 1.8),
            foot_tones: Tones::ACCENT,
            snack: Snack::Berry,
            job: Job::Book,
            marks: Some(marks),
            ..Critter::default()
        },
        // Turns its head all the way round, because owls can.
        Clip::new("spin", false, 8, 110, |i, _| Pose {
            turn: [0.0, 1.2, 2.4, 3.6, -3.6, -2.4, -1.2, 0.0][i],
            eyes: if (2..6).contains(&i) {
                Eyes::Closed
            } else {
                Eyes::Wide
            },
            ears: [0.0, 0.5, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0][i],
            sway: wave(i as f32 / 8.0),
            ..Pose::default()
        }),
    )
}

// Boba: a capybara with a mandarin on its head. Nothing worries it.

fn boba() -> Pet {
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * (0.5 + r.pose.stretch * 0.5),
            3.2,
            0.0,
            Tones::BODY,
        );
    }
    fn snout(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -3.8, 1.2);
        m.blob(
            x,
            y,
            6.6,
            4.8,
            3.0,
            0.0,
            Tones(ACCENT, ACCENT_SHADE, ACCENT),
        );
        c.over(&m, Edge::Melt);
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 3, y - 3, &["##  ##"]);
    }
    fn mandarin(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(
            0.0,
            r.head.ry + 2.6 + (r.pose.dy < -2.0) as i32 as f32 * 2.0,
            -0.2,
        );
        let mut m = Canvas::new();
        m.blob(x, y, 4.0, 3.6, 2.0, 0.0, Tones(GOLD, HEART, GOLD));
        c.over(&m, Edge::Line(LINE));
        put(
            c,
            x.round() as i32 - 1,
            y.round() as i32 - 5,
            &[" gg", "gg "],
        );
    }
    let mut boba = pet(
        "boba",
        Colors {
            line: 0x40271f,
            base: 0xc08a5e,
            shade: 0x996544,
            light: 0xddab7c,
            belly: 0xe9c79f,
            belly_shade: 0xc99f76,
            accent: 0x8a5a41,
            accent_shade: 0x6f4533,
            extra: 0x6fae55,
        },
        Critter {
            head: part(13.6, 10.0, 3.2, 19.6),
            body: part(11.0, 7.6, 2.6, 9.0),
            ears: Ears::Round(2.6, 9.6, 8.6),
            ear_inner: ACCENT,
            head_shape: Some(head),
            belly: Some((7.0, 5.0, 7.6)),
            face: Face {
                nose: Nose::None,
                eye: (3, 4),
                eye_at: (8.0, 2.6),
                mouth_h: -5.0,
                ..FACE
            },
            snack: Snack::Leaf,
            job: Job::Abacus,
            marks: Some(snout),
            front: Some(mandarin),
            ..Critter::default()
        },
        // Sinks into a warm bath until only the mandarin is dry.
        Clip::new("soak", true, 6, 240, |i, _| Pose {
            dy: [9.0, 10.0, 11.0, 11.0, 10.0, 9.0][i],
            cut: 42,
            eyes: Eyes::Happy,
            fx: Fx::Steam(i as u8),
            ..Pose::default()
        }),
    );
    // Its gold is mandarin orange.
    boba.palette[GOLD as usize - 1] = 0xf79a3c;
    boba
}

// Charco (its id is still "kero"): a lime tree frog who lives inside its headphones.

fn kero() -> Pet {
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        for s in [-1.0, 1.0] {
            let (ex, ey) = r.on_head(s * 7.0, r.head.ry - 1.6, 0.6);
            c.blob(ex, ey, 4.8, 4.6, 2.0, 0.0, Tones::BODY);
        }
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * (0.5 + r.pose.stretch * 0.5),
            2.3,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
    }
    fn headphones(c: &mut Canvas, r: &Rig) {
        let mut band = Canvas::new();
        let pts: Vec<_> = [
            (-15.0, -1.0),
            (-13.0, 9.5),
            (0.0, 14.6),
            (13.0, 9.5),
            (15.0, -1.0),
        ]
        .iter()
        .map(|&(x, h)| r.on_head(x, h, 0.0))
        .collect();
        band.curve(&pts, 1.1, 1.1, Tones::flat(ACCENT));
        let mut cups = Canvas::new();
        for s in [-1.0, 1.0] {
            let (x, y) = r.on_head(s * 14.6, -1.0, 0.0);
            cups.blob(x, y, 2.8, 4.6, 3.0, 0.0, Tones::ACCENT);
        }
        c.under(&band);
        c.over(&cups, Edge::Line(LINE));
    }
    pet(
        "kero",
        Colors {
            line: 0x33431d,
            base: 0xb9d651,
            shade: 0x84a83a,
            light: 0xe2ee86,
            belly: 0xfffbd9,
            belly_shade: 0xe3e6a6,
            accent: 0xf2705a,
            accent_shade: 0xc44a43,
            extra: 0x7fc8a9,
        },
        Critter {
            head: part(14.0, 9.0, 2.3, 18.6),
            ears: Ears::None,
            head_shape: Some(head),
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (7.0, 7.2),
                mouth_h: -1.8,
                blush: false,
                ..FACE
            },
            foot: (4.6, 1.8),
            foot_x: 6.0,
            foot_tones: Tones(SHADE, SHADE, BASE),
            snack: Snack::Berry,
            job: Job::Laptop,
            front: Some(headphones),
            ..Critter::default()
        },
        // Nods to a beat only it can hear.
        Clip::new("groove", true, 8, 110, |i, t| Pose {
            head: (wave(t) * 1.4, [0.0, 1.0, 2.0, 1.0, 0.0, 1.0, 2.0, 1.0][i]),
            stretch: [1.0, 0.96, 0.92, 0.96, 1.0, 0.96, 0.92, 0.96][i],
            lean: wave(t) * 2.0,
            eyes: Eyes::Happy,
            step: if i % 4 < 2 { 0.5 } else { 0.0 },
            fx: Fx::Notes((i % 5) as u8),
            ..Pose::default()
        }),
    )
}

// Bitty: a small dog with a red neckerchief and a lot of loyalty.

fn bitty() -> Pet {
    fn marks(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            spot(c, r, s * 6.4, 6.4, 1.9, 1.3, BELLY);
            spot(c, r, s * 8.6, -5.4, 6.0, 4.6, BELLY);
        }
        spot(c, r, 0.0, -5.6, 7.4, 4.6, BELLY);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway * 1.4;
        let mut t = Canvas::new();
        t.curve(
            &[
                r.at(-6.0, 6.0),
                r.at(-13.0, 8.0 + s),
                r.at(-15.0, 14.0 + s),
                r.at(-10.6, 15.0 + s),
            ],
            2.6,
            2.0,
            Tones::BODY,
        );
        c.under(&t);
    }
    pet(
        "bitty",
        Colors {
            line: 0x47281c,
            base: 0xe79a4b,
            shade: 0xbf7431,
            light: 0xffc481,
            belly: 0xfff4e2,
            belly_shade: 0xeed2ae,
            accent: 0xe2434b,
            accent_shade: 0xb02c3c,
            extra: 0xffd166,
        },
        Critter {
            head: part(13.4, 10.2, 2.3, 21.0),
            ears: Ears::Pointy(4.4, 6.2, 8.8),
            ear_inner: BELLY,
            face: Face {
                nose: Nose::Triangle,
                eye: (4, 4),
                eye_at: (6.2, 1.0),
                mouth_h: -4.4,
                ..FACE
            },
            foot_tones: Tones::BELLY,
            snack: Snack::Cookie,
            job: Job::Notes,
            behind: Some(tail),
            marks: Some(marks),
            front: Some(bandana),
            ..Critter::default()
        },
        // Tail so happy that the rest of the dog follows.
        Clip::new("wiggle", true, 6, 80, |_, t| Pose {
            lean: wave(t) * 3.0,
            sway: wave(t * 2.0) * 1.6,
            step: wave(t) * 0.5,
            eyes: Eyes::Happy,
            mouth: Mouth::Laugh,
            ears: 0.6,
            ..Pose::default()
        }),
    )
}

fn bandana(c: &mut Canvas, r: &Rig) {
    if r.pose.curl {
        return;
    }
    let h = r.body.h + r.body.ry * 0.5;
    let mut m = Canvas::new();
    m.limb(
        r.at(-8.0, h + 0.6),
        r.at(8.0, h + 0.6),
        1.3,
        1.3,
        Tones::ACCENT,
    );
    m.poly(
        &[
            r.at(-5.5, h),
            r.at(5.5, h),
            r.at(r.pose.sway * 0.6, h - 6.0),
        ],
        ACCENT,
    );
    // Behind the chin and the paws.
    let mut keep = Canvas::new();
    for y in 0..48 {
        for x in 0..48 {
            if matches!(c.get(x, y), BASE | SHADE | BELLY | BELLY_SHADE | LIGHT)
                && y as f32 > r.at(0.0, h + 1.8).1
            {
                keep.set(x, y, m.get(x, y));
            }
        }
    }
    c.inside(&keep);
}

// Byte: a tiny computer with a face for a screen.

fn byte() -> Pet {
    fn shell(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        c.blob(x, y, r.w(r.head.rx), r.head.ry * k, 6.0, 0.0, Tones::BODY);
        let (x, y) = r.on_head(0.0, 0.0, 0.6);
        c.blob(
            x,
            y,
            r.w(r.head.rx - 2.6),
            r.head.ry * k - 2.4,
            5.0,
            0.0,
            Tones::flat(LINE),
        );
    }
    fn torso(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(
            x,
            y,
            r.w(r.body.rx),
            r.body.ry * r.pose.stretch,
            3.6,
            0.0,
            Tones::BODY,
        );
        let (x, y) = r.at(0.0, r.body.h - 2.0);
        put(c, x.round() as i32 - 4, y.round() as i32, &["bb    yy"]);
    }
    fn antenna(c: &mut Canvas, r: &Rig) {
        let base = r.on_head(0.0, r.head.ry, 0.0);
        let tip = (
            base.0 + r.pose.sway * 1.6,
            base.1 - 4.0 - r.pose.ears.max(0.0),
        );
        c.limb(base, tip, 0.8, 0.8, Tones::flat(SHADE));
        c.blob(
            tip.0,
            tip.1 - 1.0,
            2.6,
            2.4,
            2.4,
            0.0,
            Tones(SKY, ACCENT_SHADE, WHITE),
        );
    }
    pet(
        "byte",
        Colors {
            line: 0x20283c,
            base: 0xd5dcec,
            shade: 0x9aa6c2,
            light: 0xf6f8ff,
            belly: 0xeef2fc,
            belly_shade: 0xc1cadf,
            accent: 0x5fc7f2,
            accent_shade: 0x3b8fc4,
            extra: 0x8fe388,
        },
        Critter {
            head: part(13.2, 9.6, 6.0, 21.2),
            body: part(8.6, 6.4, 3.6, 9.2),
            ears: Ears::None,
            belly: None,
            head_shape: Some(shell),
            body_shape: Some(torso),
            face: Face {
                nose: Nose::None,
                eye: (3, 5),
                eye_at: (4.8, 0.6),
                mouth_h: -3.6,
                ink: SKY,
                blush: false,
                ..FACE
            },
            arm: 1.7,
            arm_tones: Tones(SHADE, BELLY_SHADE, SHADE),
            foot: (3.0, 1.8),
            foot_tones: Tones::flat(SHADE),
            snack: Snack::Battery,
            job: Job::Gear,
            behind: Some(antenna),
            ..Critter::default()
        },
        // Restarts itself: eyes off, a blink, and good as new.
        Clip::new("reboot", false, 8, 160, |i, _| Pose {
            eyes: [
                Eyes::Half,
                Eyes::Closed,
                Eyes::Dizzy,
                Eyes::Closed,
                Eyes::Dizzy,
                Eyes::Closed,
                Eyes::Wide,
                Eyes::Happy,
            ][i],
            mouth: [
                Mouth::Flat,
                Mouth::Flat,
                Mouth::Small,
                Mouth::Flat,
                Mouth::Small,
                Mouth::Flat,
                Mouth::Oh,
                Mouth::Laugh,
            ][i],
            head: (0.0, [0.0, 1.0, 2.0, 2.0, 2.0, 1.0, 0.0, 0.0][i]),
            ears: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.5, 1.0][i],
            fx: if i >= 6 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        }),
    )
}

// Nori: a night cat with a bell that says when it is time.

fn nori() -> Pet {
    fn collar(c: &mut Canvas, r: &Rig) {
        if r.pose.curl {
            return;
        }
        let (x, y) = r.at(0.0, r.body.h + r.body.ry * 0.3);
        let (x, y) = (x.round() as i32, y.round() as i32);
        for i in -7..7 {
            if matches!(c.get(x + i, y), BASE | SHADE | BELLY | BELLY_SHADE | LIGHT) {
                c.set(x + i, y, ACCENT);
            }
        }
        put(
            c,
            x - 2 + r.pose.sway.round() as i32,
            y,
            &[" yy ", "ywyy", " ## "],
        );
    }
    pet(
        "nori",
        Colors {
            line: 0x16121f,
            base: 0x4a4566,
            shade: 0x352f4d,
            light: 0x6c6592,
            belly: 0x6a638f,
            belly_shade: 0x544d75,
            accent: 0x3ecf9b,
            accent_shade: 0x299a73,
            extra: 0xf0a6ca,
        },
        Critter {
            head: part(13.4, 10.0, 2.2, 20.6),
            ears: Ears::Pointy(4.0, 8.4, 8.2),
            tail: Tail::Curl(15.0, 2.0),
            face: Face {
                nose: Nose::Button,
                eye: (5, 5),
                eye_at: (6.0, 0.6),
                ink: BLUSH,
                iris: GOLD,
                ..FACE
            },
            foot_tones: Tones::BELLY,
            snack: Snack::Fish,
            job: Job::Paint,
            front: Some(collar),
            ..Critter::default()
        },
        // Pounces on something only cats see.
        Clip::new("pounce", false, 8, 110, |i, t| Pose {
            stretch: [0.94, 0.82, 0.8, 1.08, 1.05, 0.84, 0.94, 1.0][i],
            dx: [0.0, -1.0, 1.0, 2.0, 3.0, 3.0, 1.0, 0.0][i],
            dy: [0.0, 0.0, 0.0, -3.0, -3.0, 0.0, 0.0, 0.0][i],
            hang: i == 3 || i == 4,
            sway: wave(t * 2.0),
            eyes: if i < 5 { Eyes::Wide } else { Eyes::Open },
            ears: [0.0, -0.6, -0.6, 0.8, 0.8, 0.0, 0.0, 0.0][i],
            arms: if (3..6).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            ..Pose::default()
        }),
    )
}

// Kuma: a red panda who is always dressed for autumn.

fn kuma() -> Pet {
    fn marks(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            spot(c, r, s * 6.8, 5.6, 2.8, 1.8, BELLY);
            spot(c, r, s * 11.4, -3.4, 4.0, 4.2, BELLY);
            stripe(c, r, (s * 7.4, -1.0), (s * 8.8, -9.0), 1.3, SHADE);
        }
        spot(c, r, 0.0, -5.0, 5.0, 4.0, BELLY);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let p = [
            r.at(-6.0, 4.0),
            r.at(-14.0, 4.6),
            r.at(-17.0 + s, 11.0),
            r.at(-14.4 + s * 2.0, 17.0),
        ];
        let mut t = Canvas::new();
        t.curve(&p, 3.0, 3.6, Tones::BODY);
        let mut rings = Canvas::new();
        for h in [6.4f32, 10.8, 15.2] {
            let (x, y) = r.at(-15.6, h);
            rings.limb((x - 6.0, y), (x + 6.0, y), 0.9, 0.9, Tones::flat(BELLY));
        }
        t.inside(&rings);
        c.under(&t);
    }
    pet(
        "kuma",
        Colors {
            line: 0x43201b,
            base: 0xd2693a,
            shade: 0x9c4329,
            light: 0xf0935c,
            belly: 0xfff0dc,
            belly_shade: 0xedc9a4,
            accent: 0x4f9a5f,
            accent_shade: 0x367348,
            extra: 0xffd166,
        },
        Critter {
            head: part(14.0, 10.2, 2.2, 20.8),
            ears: Ears::Round(4.0, 10.2, 8.2),
            ear_inner: BELLY,
            belly: None,
            face: Face {
                nose: Nose::Triangle,
                eye_at: (6.0, 0.6),
                ..FACE
            },
            foot_tones: Tones(SHADE, SHADE, SHADE),
            arm_tones: Tones(SHADE, LINE, SHADE),
            snack: Snack::Bamboo,
            job: Job::Blocks,
            behind: Some(tail),
            marks: Some(marks),
            front: Some(|c, r| {
                if !r.pose.curl && r.pose.prop == crate::pose::Prop::None {
                    neck_scarf(c, r);
                }
            }),
            ..Critter::default()
        },
        // Stands tall with both paws up, sure that it looks huge.
        Clip::new("tada", false, 8, 150, |i, t| Pose {
            arms: if i >= 2 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            stretch: [0.94, 0.88, 1.08, 1.06, 1.06, 1.06, 1.06, 1.0][i],
            mouth: if i >= 2 { Mouth::Laugh } else { Mouth::Small },
            eyes: if i >= 5 { Eyes::Happy } else { Eyes::Wide },
            sway: wave(t),
            ears: 0.8,
            lean: [0.0, 0.0, 0.0, 1.0, -1.0, 1.0, -1.0, 0.0][i],
            ..Pose::default()
        }),
    )
}

/// The scarf only where the body shows, so the chin stays on top of it.
fn neck_scarf(c: &mut Canvas, r: &Rig) {
    let mut m = Canvas::new();
    scarf(&mut m, r);
    let chin = r.on_head(0.0, -r.head.ry, 0.0).1;
    for y in 0..48 {
        for x in 0..48 {
            if (y as f32) < chin {
                m.set(x, y, 0);
            }
        }
    }
    c.over(&m, Edge::Line(LINE));
}

// Axo: a pink axolotl whose gills give away its mood.

fn axo() -> Pet {
    fn gills(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0, 1.0] {
            for (i, (x, h)) in [(9.0, 6.0), (15.4, 1.0), (13.4, -4.4)]
                .into_iter()
                .enumerate()
            {
                let lift = p.ears * 1.4 + p.sway * if i == 1 { 1.0 } else { 0.5 };
                let from = r.on_head(s * 10.0, h * 0.7, -0.2);
                let to = r.on_head(s * (x + 3.4), h * 1.7 + lift, -0.4);
                c.limb(from, to, 1.7, 1.3, Tones::ACCENT);
                for k in [0.55f32, 0.95] {
                    let (a, b) = (from.0 + (to.0 - from.0) * k, from.1 + (to.1 - from.1) * k);
                    c.set((a) as i32, (b - 2.4) as i32, ACCENT);
                    c.set((a) as i32, (b + 2.0) as i32, ACCENT_SHADE);
                }
            }
        }
        let t = [
            r.at(-6.0, 4.0),
            r.at(-13.0, 3.6 + p.sway),
            r.at(-18.0, 7.0 + p.sway * 1.6),
        ];
        c.curve(&t, 3.4, 1.4, Tones::BODY);
    }
    pet(
        "axo",
        Colors {
            line: 0x5c2742,
            base: 0xffc0d0,
            shade: 0xe88fab,
            light: 0xffdfe6,
            belly: 0xfff0f2,
            belly_shade: 0xf6cdd6,
            accent: 0xf0668f,
            accent_shade: 0xc4456f,
            extra: 0x8bd3dd,
        },
        Critter {
            head: part(13.2, 9.4, 2.3, 19.6),
            body: part(8.6, 7.4, 2.2, 9.0),
            ears: Ears::None,
            face: Face {
                nose: Nose::None,
                eye: (3, 4),
                eye_at: (7.0, 0.4),
                mouth_h: -2.6,
                ..FACE
            },
            foot: (3.2, 1.9),
            snack: Snack::Berry,
            job: Job::Book,
            behind: Some(gills),
            ..Critter::default()
        },
        // Floats up on a bubble and paddles.
        Clip::new("paddle", true, 8, 130, |_, t| Pose {
            dy: -3.0 - wave(t).round(),
            hang: true,
            step: wave(t * 2.0),
            sway: wave(t * 2.0),
            lean: wave(t) * 2.0,
            arms: if t < 0.5 {
                (Arm::Out, Arm::Rest)
            } else {
                (Arm::Rest, Arm::Out)
            },
            eyes: Eyes::Happy,
            ears: wave(t),
            ..Pose::default()
        }),
    )
}
