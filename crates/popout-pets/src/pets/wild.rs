//! Fourteen little wild animals: spikes, snouts, hooves, wings and climbers.

use super::parts::spot;
use crate::canvas::{ink::*, Canvas, Edge, Tones, WearSpot, GROUND, MID};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{put, Job, Snack};
use crate::math::{cos, sin, TAU};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);

pub fn pets() -> Vec<Pet> {
    vec![
        pincho(),
        chaleco(),
        botijo(),
        pepon(),
        tussock(),
        tupe(),
        polaina(),
        gaban(),
        alubia(),
        timpano(),
        luego(),
        cromo(),
        desvelo(),
        parasol(),
    ]
}

/// A pet whose proportions depend on the pose: it lies down, sits or turns in its own way.
struct Live(fn(&mut Pose) -> Critter);

impl Model for Live {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut p = *pose;
        (self.0)(&mut p).draw(&p)
    }
}

/// Colours in order: line, base, shade, light, belly, belly shade, accent, accent shade, extra.
fn pet(id: &'static str, c: [u32; 9], model: impl Model + 'static, signature: Clip) -> Pet {
    let [line, base, shade, light, belly, belly_shade, accent, accent_shade, extra] = c;
    let colors = Colors {
        line,
        base,
        shade,
        light,
        belly,
        belly_shade,
        accent,
        accent_shade,
        extra,
    };
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(model),
        signature,
        extra: vec![],
    }
}

/// Signature clips carry their frame number in `fill`, so a pet can draw what only happens there.
fn cue(i: usize) -> f32 {
    (i + 1) as f32 / 16.0
}

/// Frame of the signature clip, counted from 1; 0 in every other clip.
fn act(r: &Rig) -> usize {
    (r.pose.fill * 16.0) as usize
}

/// Pets with a low face climb higher when they peek, or nobody would see their eyes.
fn peek(p: &mut Pose, up: f32) {
    if p.cut < 48 {
        p.dy -= up;
    }
}

/// The widest pets land with their arms in and flatten less, or they would not fit in the frame.
fn brace(p: &mut Pose) {
    if p.stretch < 0.9 && p.arms == (Arm::Out, Arm::Out) {
        p.arms = (Arm::Rest, Arm::Rest);
        p.stretch = 0.9;
    }
}

/// Pets with a low face also look up a little from their work, so the thing they hold does not cover their eyes.
fn eye_line(p: &Pose, h: f32) -> f32 {
    if matches!(p.prop, Prop::Job(_)) {
        h + 2.0
    } else {
        h
    }
}

/// Lays a critter down to sleep with its own body drawing: no limbs, head on the floor at `x`.
fn settle(c: &mut Critter, p: &mut Pose, x: f32) {
    p.curl = false;
    c.arm = 0.0;
    c.arm_shape = None;
    c.foot = (0.0, 0.0);
    c.belly = None;
    c.head.h = c.head.ry + 0.2;
    p.head.0 += x;
}

fn px(p: (f32, f32)) -> (i32, i32) {
    (p.0.round() as i32, p.1.round() as i32)
}

/// A plain arm from the shoulder to where the pose sends the hand. Returns the hand.
fn arm(
    c: &mut Canvas,
    r: &Rig,
    side: f32,
    hand: Option<(f32, f32)>,
    w: f32,
    t: Tones,
) -> (f32, f32) {
    let (bx, h) = (r.body.rx, r.body.h + r.body.ry * 0.45);
    let from = r.at(side * (bx - 1.6), h);
    if let Some(q) = hand {
        c.limb(from, q, w, w * 1.05, t);
        return q;
    }
    let (elbow, hip) = (
        r.at(side * (bx + 3.6), h - 2.2),
        r.at(side * (bx - 0.8), h - 5.6),
    );
    c.limb(from, elbow, w * 0.9, w * 0.85, t);
    c.limb(elbow, hip, w * 0.85, w * 0.9, t);
    hip
}

/// Arms of one-piece pets: while they hold something only the paws show, so the face stays clear.
fn short_arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
    let (bx, h) = (r.head.rx - 0.5, r.head.h - r.head.ry * 0.4);
    let from = r.at(side * (bx - 1.6), h);
    match (arm, hand) {
        (Arm::Mouth | Arm::Hold, Some(q)) => c.blob(q.0, q.1, 2.4, 2.2, 2.0, 0.0, Tones::BODY),
        (Arm::Tap(_), Some(q)) => {
            c.limb(from, q, 2.0, 2.4, Tones::BODY);
            c.blob(q.0, q.1, 3.8, 3.6, 2.0, 0.0, Tones::BODY);
            c.blob(q.0, q.1 + 0.8, 1.7, 1.4, 2.0, 0.0, Tones::flat(BLUSH));
        }
        (_, Some(q)) => c.limb(from, q, 2.0, 2.1, Tones::BODY),
        (_, None) => {
            let elbow = r.at(side * (bx + 3.6), h - 2.2);
            c.limb(from, elbow, 1.8, 1.7, Tones::BODY);
            c.limb(
                elbow,
                r.at(side * (bx - 0.8), h - 5.6),
                1.7,
                1.8,
                Tones::BODY,
            );
        }
    }
}

/// Short legs behind round pets, so their feet stay joined to them when they run or jump.
fn shins(c: &mut Canvas, r: &Rig, foot_x: f32) {
    let p = r.pose;
    if p.sit || p.curl || p.cut < 48 {
        return;
    }
    for side in [-1.0, 1.0] {
        let swing = p.step * side;
        let y = if p.hang {
            GROUND + p.dy
        } else {
            GROUND + p.dy * 0.5 - 2.4 - swing.max(0.0) * 2.6
        };
        let x = r.at(side * foot_x, 0.0).0 + swing * 1.8 + p.turn;
        c.limb(r.at(side * foot_x, 6.0), (x, y), 2.4, 2.0, Tones::BODY);
    }
}

// Pincho: a hedgehog that spears its to-do notes on its own spines.

fn pincho() -> Pet {
    /// A ball of quills, flat at the bottom unless it is rolling.
    fn burr(c: &mut Canvas, x: f32, y: f32, rx: f32, ry: f32, spin: f32) {
        let teeth = 17;
        let at = |k: f32, i: f32| {
            let a = i / teeth as f32 * TAU + spin;
            (x + sin(a) * rx * k, y - cos(a) * ry * k)
        };
        let pts: Vec<_> = (0..teeth * 2)
            .map(|i| at(if i % 2 == 0 { 1.0 } else { 0.82 }, i as f32 * 0.5))
            .collect();
        c.poly(&pts, ACCENT);
        let mut m = Canvas::new();
        m.blob(x, y, rx * 1.1, ry * 1.1, 2.0, 0.0, Tones::ACCENT);
        for (ring, len) in [(0.3, 0.44), (0.6, 0.74)] {
            for i in 0..teeth {
                let i = i as f32 + if ring < 0.5 { 0.0 } else { 0.5 };
                if ring > 0.5 || (i as i32) % 2 == 0 {
                    m.limb(at(ring, i), at(len, i), 0.6, 0.6, Tones::flat(SHADE));
                }
            }
        }
        c.inside(&m);
    }
    fn way(r: &Rig) -> f32 {
        if r.pose.turn < -0.2 {
            -1.0
        } else {
            1.0
        }
    }
    fn coat(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(-3.0 * way(r), 0.0, 0.0);
        burr(c, x, y, r.w(16.6), 15.4 * r.pose.stretch, 0.0);
    }
    /// A cream mask that ends in a pointed nose, always a little to one side.
    fn face(c: &mut Canvas, r: &Rig) {
        let (k, w) = (r.pose.stretch, way(r));
        let mut m = Canvas::new();
        let (x, y) = r.on_head(-8.4 * w, 1.6, 0.3);
        m.blob(x, y, 2.8, 2.8, 2.0, 0.0, Tones::BODY);
        m.blob(x, y + 0.4, 1.3, 1.4, 2.0, 0.0, Tones::flat(BLUSH));
        let (x, y) = r.on_head(0.6 * w, -5.0, 0.6);
        m.blob(x, y, r.w(10.4), 7.8 * k, 2.2, 0.0, Tones::BODY);
        m.limb(
            r.on_head(5.0 * w, -6.0, 0.8),
            r.on_head(14.4 * w, -5.4, 0.8),
            5.4,
            1.6,
            Tones::BODY,
        );
        c.over(&m, Edge::Line(ACCENT_SHADE));
        let mut peak = Canvas::new();
        peak.poly(
            &[
                r.on_head(-4.4, 5.0, 0.6),
                r.on_head(3.6, 5.0, 0.6),
                r.on_head(0.0, -0.4, 0.6),
            ],
            ACCENT,
        );
        c.inside(&peak);
        let (x, y) = px(r.on_head(15.4 * w, -4.4, 0.8));
        put(c, x - 1, y - 1, &["###", "###", " # "]);
        c.set(x - 1, y - 1, WHITE);
    }
    /// Folded paws rest on the chest; the rest of the time they are plain arms.
    fn paws(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        match (arm, hand) {
            (Arm::Rest, _) => {}
            (Arm::Mouth | Arm::Hold, Some(q)) => c.blob(q.0, q.1, 2.3, 2.1, 2.0, 0.0, Tones::BODY),
            (_, Some(mut q)) => {
                if matches!(arm, Arm::Point | Arm::Tap(_)) {
                    q.1 -= 5.0; // Above the nose.
                }
                let h = r.head.h - r.head.ry * 0.4;
                c.limb(r.at(side * 11.0, h), q, 2.0, 2.2, Tones::BODY);
            }
            (_, None) => {
                let q = r.at(side * 13.0, 7.0);
                c.blob(q.0, q.1, 3.0, 2.4, 2.0, 0.0, Tones::BODY);
            }
        }
    }
    /// A paper note; `done` has a green tick on it.
    fn note(c: &mut Canvas, x: i32, y: i32, done: bool) {
        let mut m = Canvas::new();
        let art: [&str; 6] = if done {
            [
                "wwwwwww", "wwwwwgw", "wwwwggw", "wgwggww", "wgggwww", "wwgwwww",
            ]
        } else {
            [
                "wwwwwww", "wbbbbww", "wwwwwww", "wbbbwww", "wwwwwww", "wwwwww ",
            ]
        };
        put(&mut m, x - 3, y - 3, &art);
        c.over(&m, Edge::Line(LINE));
    }
    fn notes(c: &mut Canvas, r: &Rig) {
        let a = act(r);
        if (1..=4).contains(&a) {
            // Rolling: just a ball of quills that picks up paper on its way.
            *c = Canvas::new();
            let spin = a as f32 * 0.9;
            let (x, y) = r.at(0.0, 14.6);
            burr(c, x, y, 14.6, 14.6, spin);
            for i in 1..a {
                let k = spin + i as f32 * 2.1;
                let (x, y) = px((x + sin(k) * 11.0, y - cos(k) * 11.0));
                note(c, x, y, false);
            }
            return;
        }
        for (s, a) in [(-1.0, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if a == Arm::Rest && !r.pose.curl && r.pose.cut == 48 {
                let (x, y) = r.at(s * 3.4 + way(r), 4.6);
                let mut m = Canvas::new();
                m.blob(x, y, 1.9, 2.0, 2.0, 0.0, Tones::BODY);
                c.over(&m, Edge::Line(SHADE));
            }
        }
        let on = |x: f32, h: f32| px(r.on_head(x, h, -0.2));
        let (x, y) = on(7.0, 12.6);
        if !(6..=10).contains(&a) {
            note(c, x, y, false);
        }
        if a >= 5 {
            let ((x, y), (u, v)) = (on(-10.0, 10.6), on(-1.6, 15.0));
            note(c, x, y, false);
            note(c, u, v, false);
        }
        match a {
            6 => note(c, x + 7, y - 1, false),
            7 | 8 => {
                let (x, y) = px(r.at(0.0, 6.0));
                note(c, x, y, a == 8);
            }
            9 => note(c, x + 4, y - 3, true),
            10 => note(c, 5, 30, true),
            _ => {}
        }
    }
    pet(
        "pincho",
        [
            0x4c331e, 0xf2cfa6, 0xd5a37f, 0xffecc8, 0xfff3e2, 0xefd4b4, 0x8a5a6e, 0x653757,
            0x7db356,
        ],
        Live(|p| {
            peek(p, 9.0);
            brace(p);
            Critter {
                single: true,
                head: part(14.0, 13.0, 2.0, 15.6),
                body: NO_BODY,
                ears: Ears::None,
                belly: None,
                head_shape: Some(coat),
                arm_shape: Some(paws),
                behind: Some(|c, r| shins(c, r, 4.8)),
                marks: Some(face),
                front: Some(notes),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.0, eye_line(p, -2.4)),
                    mouth_h: -7.0,
                    ..FACE
                },
                snack: Snack::Berry,
                job: Job::Notes,
                ..Critter::default()
            }
        }),
        Clip::new("notespear", false, 10, 150, |i, _| Pose {
            fill: cue(i),
            dx: [-7.0, -3.0, 2.0, 6.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 1.0, 1.0, 1.0, 1.06, 1.0, 1.0, 1.0, 1.04, 1.0][i],
            arms: [
                (Arm::Rest, Arm::Rest),
                (Arm::Rest, Arm::Up),
                (Arm::Hold, Arm::Hold),
                (Arm::Hold, Arm::Hold),
                (Arm::Rest, Arm::Up),
                (Arm::Rest, Arm::Rest),
            ][i.saturating_sub(4)],
            look: (
                [0, 0, 0, 0, 0, 1, 0, 0, 0, 0][i],
                [0, 0, 0, 0, -1, -1, 1, 1, 0, 0][i],
            ),
            eyes: [
                Eyes::Open,
                Eyes::Open,
                Eyes::Open,
                Eyes::Happy,
                Eyes::Happy,
                Eyes::Happy,
            ][i.saturating_sub(4)],
            mouth: if i >= 7 { Mouth::Laugh } else { Mouth::Small },
            fx: if i < 4 { Fx::Dust(i as u8) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(0, 110), (1, 110), (2, 110), (3, 110), (7, 300), (9, 420)]),
    )
}

// Chaleco: a tamandua whose markings are a buttoned waistcoat.

fn chaleco() -> Pet {
    fn waistcoat(c: &mut Canvas, r: &Rig) {
        let b = r.body;
        let (x, y) = r.at(0.0, b.h);
        let tall = b.ry * r.pose.stretch;
        c.blob(x, y, r.w(b.rx), tall, b.n, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        m.blob(x, y, r.w(b.rx), tall, b.n, 0.0, Tones::ACCENT);
        let hem = px(r.at(0.0, 4.4)).1;
        for y in hem..48 {
            for x in 0..48 {
                // The hem ends in two little points.
                let d = ((x as f32 + 0.5 - MID - r.pose.dx).abs() - 3.0).abs();
                if (y - hem) as f32 > 1.5 - d {
                    m.set(x, y, 0);
                }
            }
        }
        m.poly(&[r.at(-6.0, 23.0), r.at(6.0, 23.0), r.at(0.0, 11.4)], BELLY);
        c.inside(&m);
        let (x, y) = px(r.at(r.pose.turn, 11.0));
        for (i, row) in (y..hem + 1).enumerate() {
            if c.get(x - 1, row) == ACCENT {
                c.set(x - 1, row, ACCENT_SHADE);
            }
            let loose = (4..=6).contains(&act(r)) && i == 4;
            if i % 3 == 1 && !loose {
                c.set(x, row, EXTRA);
                c.set(x + 1, row, EXTRA);
            }
        }
    }
    fn asleep(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(-3.0, 8.4);
        c.blob(x, y, 15.5, 8.6 * r.pose.stretch, 2.2, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        m.blob(x - 1.5, y, 9.0, 12.0, 3.0, 0.0, Tones::ACCENT);
        c.inside(&m);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let pts = [
            r.at(-4.0, 7.0),
            r.at(-12.0, 4.4),
            r.at(-17.0, 3.0 + s.abs()),
            r.at(-20.0, 6.0 + s),
        ];
        c.curve(&pts, 4.4, 2.0, Tones::BODY);
    }
    fn claws(c: &mut Canvas, r: &Rig, side: f32, _: Arm, hand: Option<(f32, f32)>) {
        let q = arm(c, r, side, hand, 2.3, Tones::BODY);
        let (x, y) = px(q);
        let down = if q.1 < r.at(0.0, r.head.h).1 { -2 } else { 2 };
        for i in [-1, 1] {
            c.set(x + i, y + down, BELLY);
        }
    }
    /// The long nose, drawn over the plain mouth, with its own mouth and a very long tongue.
    fn snout(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let eating = matches!(p.prop, Prop::Food(_));
        let way = if p.turn < -0.2 { -1.0 } else { 1.0 };
        let (tx, th) = if eating {
            (3.0, -11.0)
        } else if p.eyes == Eyes::Closed {
            (12.0, -5.4)
        } else {
            (12.6, -7.6)
        };
        let tip = r.on_head(way * tx, th, 1.2);
        let mut m = Canvas::new();
        m.curve(
            &[
                r.on_head(0.0, -2.2, 1.0),
                r.on_head(way * tx * 0.5, th * 0.62, 1.1),
                tip,
            ],
            4.6,
            2.4,
            Tones::BODY,
        );
        c.over(&m, Edge::Line(SHADE));
        if act(r) == 4 {
            // The button hangs by a thread.
            let (x, y) = px(r.at(1.0, 5.0));
            put(c, x + 1, y - 4, &["w", "w", "w"]);
            c.stamp(x, y - 1, &["###", "###", "###"], &[('#', EXTRA)]);
        }
        let (x, y) = px(tip);
        let w = way as i32;
        let right = i32::from(w < 0);
        put(c, x + w * 2 - right, y - 2, &["##", "##"]);
        match p.mouth {
            Mouth::Oh | Mouth::Laugh => {
                for i in 0..5 {
                    c.set(
                        x + w * i,
                        y + 2 + i32::from(i > 1) + i32::from(i > 3),
                        HEART,
                    );
                }
            }
            Mouth::Smile => put(c, x - 1, y + 1, &["##"]),
            _ => c.set(x, y + 1, LINE),
        }
        if let Prop::Food(bites) = p.prop {
            Snack::Seed.draw(c, x - 3, y + 2, bites);
        }
    }
    fn build(p: &mut Pose) -> Critter {
        let mut c = Critter {
            head: part(10.4, 8.2, 2.1, 26.0),
            body: part(9.4, 10.4, 2.3, 11.2),
            ears: Ears::Round(3.2, 8.2, 7.4),
            belly: None,
            body_shape: Some(waistcoat),
            arm_shape: Some(claws),
            behind: Some(tail),
            front: Some(snout),
            face: Face {
                nose: Nose::None,
                eye: (4, 4),
                eye_at: (6.2, 2.6),
                mouth_h: -3.0,
                ..FACE
            },
            foot: (3.8, 2.0),
            snack: Snack::Seed,
            job: Job::Abacus,
            ..Critter::default()
        };
        if p.curl {
            settle(&mut c, p, 5.0);
            c.body_shape = Some(asleep);
        }
        c
    }
    pet(
        "chaleco",
        [
            0x4b3500, 0xe3cb78, 0xce9d42, 0xf7e59f, 0xfff4d6, 0xe3d9b5, 0x3f5f73, 0x223c58,
            0xd96a4f,
        ],
        Live(build),
        Clip::new("vestbutton", false, 10, 170, |i, _| Pose {
            fill: cue(i),
            stretch: [1.0, 1.08, 1.08, 1.0, 1.0, 1.0, 1.0, 1.04, 0.9, 0.96][i],
            arms: match i {
                1 | 2 => (Arm::Out, Arm::Out),
                4..=6 => (Arm::Hold, Arm::Hold),
                _ => (Arm::Rest, Arm::Rest),
            },
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 2.0, 1.0, 2.0, 0.0, 3.0, 1.0][i]),
            look: (0, i32::from((3..7).contains(&i))),
            lean: if i == 8 { 3.0 } else { 0.0 },
            eyes: [
                Eyes::Open,
                Eyes::Wide,
                Eyes::Wide,
                Eyes::Wide,
                Eyes::Open,
                Eyes::Half,
                Eyes::Open,
                Eyes::Happy,
                Eyes::Closed,
                Eyes::Happy,
            ][i],
            fx: if i == 7 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(2, 300), (3, 300), (9, 400)]),
    )
}

// Botijo: an armadillo that is also a painted clay water jug.

fn botijo() -> Pet {
    /// A dome of clay hoops with a painted rim around the opening.
    fn jug(c: &mut Canvas, r: &Rig) {
        let k = r.pose.stretch;
        for s in [-1.0, 1.0] {
            let up = r.pose.ears;
            let (x, y) = r.on_head(s * (6.2 - up * 0.4), 15.4 + up * 0.8, -0.2);
            let tilt = s * (0.3 - up * 0.2);
            c.blob(x, y - 0.4, 2.8, 6.0, 2.2, tilt, Tones::BODY);
            c.blob(x, y + 0.2, 1.2, 3.8, 2.0, tilt, Tones::flat(ACCENT));
        }
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let mut m = Canvas::new();
        m.blob(x, y, r.w(r.head.rx), r.head.ry * k, 2.3, 0.0, Tones::BODY);
        for (i, h) in [10.4f32, 6.6, 2.8].into_iter().enumerate() {
            // The hoops slide a little when it leans or breathes.
            let s = (r.pose.lean + r.pose.sway) * 0.3 * i as f32;
            let mut line = Canvas::new();
            line.curve(
                &[
                    r.on_head(-15.0, h - 7.0 - s, 0.0),
                    r.on_head(-8.0, h - 1.0 - s, 0.0),
                    r.on_head(0.0, h + 1.0, 0.0),
                    r.on_head(8.0, h - 1.0 + s, 0.0),
                    r.on_head(15.0, h - 7.0 + s, 0.0),
                ],
                0.7,
                0.7,
                Tones::flat(ACCENT),
            );
            m.inside(&line);
        }
        c.over(&m, Edge::Line(SHADE));
    }
    fn opening(c: &mut Canvas, r: &Rig) {
        let k = r.pose.stretch;
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -5.6, 0.4);
        m.blob(x, y, r.w(11.8), 9.4 * k, 2.3, 0.0, Tones::flat(EXTRA));
        for i in 0..9 {
            let a = (i as f32 - 4.0) * 0.36;
            let (x, y) = px((x + sin(a) * 10.6, y - cos(a) * 8.4 * k));
            m.set(x, y - i % 2, BELLY);
        }
        m.blob(x, y + 1.0, r.w(9.4), 7.8 * k, 2.3, 0.0, Tones::BELLY);
        // A long armadillo nose.
        m.limb(
            r.on_head(0.0, -2.4, 0.8),
            r.on_head(0.0, -7.0, 1.2),
            1.8,
            2.8,
            Tones(LIGHT, BASE, LIGHT),
        );
        c.inside(&m);
    }
    /// Shut tight: a jug that rocks on the table, with the tail for a spout.
    fn shut(c: &mut Canvas, r: &Rig) {
        let a = act(r);
        if !(2..=8).contains(&a) {
            return;
        }
        *c = Canvas::new();
        c.wear = WearSpot::Hidden;
        let tilt = r.pose.sway * 0.5;
        let (cx, cy) = r.at(r.pose.sway * 4.0, 13.4);
        let at = |x: f32, h: f32| {
            let (s, k) = (sin(tilt), cos(tilt));
            (cx + x * k + h * s, cy + x * s - h * k)
        };
        let mut m = Canvas::new();
        m.blob(
            cx,
            cy,
            r.w(14.0),
            13.0 * r.pose.stretch,
            2.2,
            0.0,
            Tones::BODY,
        );
        let mut paint = Canvas::new();
        for h in [9.0, 5.4, -6.4, -9.8] {
            paint.limb(at(-15.0, h), at(15.0, h), 0.7, 0.7, Tones::flat(ACCENT));
        }
        paint.limb(
            at(-15.0, -0.6),
            at(15.0, -0.6),
            3.0,
            3.0,
            Tones::flat(EXTRA),
        );
        for i in -6..=6 {
            let (x, y) = px(at(i as f32 * 2.2, if i % 2 == 0 { 0.6 } else { -1.8 }));
            paint.set(x, y, BELLY);
        }
        m.inside(&paint);
        let mut spout = Canvas::new();
        spout.curve(
            &[at(-10.0, 7.0), at(-14.0, 10.0), at(-15.4, 15.0)],
            2.6,
            1.2,
            Tones::BODY,
        );
        spout.limb(at(-3.0, 12.0), at(3.0, 12.0), 2.4, 2.4, Tones::BODY);
        m.under(&spout);
        if a >= 7 {
            // A crack opens and somebody looks out.
            let mut gap = Canvas::new();
            gap.limb(at(-8.0, -0.6), at(8.0, -0.6), 3.4, 3.4, Tones::flat(LINE));
            m.inside(&gap);
            for x in [-5.0, 2.0] {
                let (x, y) = px(at(x, 1.4));
                put(&mut m, x, y, &["www", "w#w", "w#w", "www"]);
            }
        }
        c.over(&m, Edge::Melt);
        if a == 8 {
            let (x, y) = px(at(0.0, 7.6));
            Snack::Drop.draw(c, x - 3, y - 6, 0);
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        shins(c, r, 6.0);
        if r.pose.cut < 48 {
            return;
        }
        let s = r.pose.sway;
        let pts = [
            r.at(-11.0, 8.0),
            r.at(-16.0, 9.0),
            r.at(-18.6 + s * 0.6, 13.0),
            r.at(-19.6 + s, 18.0),
        ];
        c.curve(&pts, 2.6, 1.0, Tones::BODY);
    }
    pet(
        "botijo",
        [
            0x4e1e16, 0xd9805f, 0xba5249, 0xe6a074, 0xfbe0c8, 0xe7c1ac, 0xa9503c, 0x88202b,
            0x5aa7a0,
        ],
        Live(|p| {
            peek(p, 9.0);
            brace(p);
            Critter {
                single: true,
                head: part(14.2, 13.4, 2.3, 15.2),
                body: NO_BODY,
                ears: Ears::None,
                belly: None,
                head_shape: Some(jug),
                behind: Some(tail),
                arm_shape: Some(short_arm),
                marks: Some(opening),
                front: Some(shut),
                face: Face {
                    eye_at: (5.4, eye_line(p, -3.0)),
                    mouth_h: -8.6,
                    nose: Nose::Triangle,
                    ..FACE
                },
                foot_x: 6.0,
                snack: Snack::Drop,
                job: Job::Paint,
                ..Critter::default()
            }
        }),
        Clip::new("jugroll", false, 10, 140, |i, _| Pose {
            fill: cue(i),
            sway: [0.0, 0.0, 1.0, -1.0, 0.7, -0.4, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [0.9, 0.94, 1.0, 1.0, 1.0, 1.0, 1.0, 0.96, 1.06, 1.0][i],
            eyes: if i == 0 { Eyes::Closed } else { Eyes::Happy },
            mouth: if i == 0 { Mouth::Flat } else { Mouth::Laugh },
            arms: if i == 8 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            fx: match i {
                1 => Fx::TapLines(0),
                8 | 9 => Fx::Sparkle(i as u8),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(1, 260), (6, 360), (7, 300), (9, 400)]),
    )
}

// Pepon: a baby tapir with the coat of a watermelon.

fn pepon() -> Pet {
    /// A forehead narrower than the cheeks, for a pear of a pet.
    fn head(c: &mut Canvas, r: &Rig) {
        let k = 0.5 + r.pose.stretch * 0.5;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        c.blob(x, y - 1.6, r.w(10.4), 8.6 * k, 2.1, 0.0, Tones::BODY);
        c.blob(
            x,
            y + 2.0,
            r.w(12.8),
            7.6 * k,
            2.3,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
    }
    /// Pale dashes on the back of the head and the sides, never near the eyes.
    fn dashes(c: &mut Canvas, r: &Rig) {
        for (x, h) in [(-3.4, 7.8), (3.4, 7.8), (0.0, 5.4), (-6.8, 5.2), (6.8, 5.2)] {
            let (x, y) = r.on_head(x, h, 0.4);
            c.limb((x - 0.6, y), (x + 0.6, y), 0.7, 0.7, Tones::flat(ACCENT));
        }
    }
    fn melon(c: &mut Canvas, r: &Rig) {
        let b = r.body;
        let (x, y) = r.at(0.0, b.h);
        c.blob(
            x,
            y,
            r.w(b.rx),
            b.ry * r.pose.stretch,
            b.n,
            0.0,
            Tones::BODY,
        );
        let mut m = Canvas::new();
        let (x, y) = r.at(r.pose.turn * 1.5, 7.6);
        m.blob(x, y, r.w(9.2), 7.4, 2.1, 0.0, Tones::flat(ACCENT));
        m.blob(x, y + 0.4, r.w(7.8), 6.0, 2.1, 0.0, Tones::BELLY);
        c.inside(&m);
        let (x, y) = px((x, y));
        for (i, j) in [(-5, -2), (-2, 0), (1, -2), (4, 0), (-4, 2)] {
            c.set(x + i, y + j, LINE);
            c.set(x + i, y + j + 1, LINE);
        }
    }
    /// Asleep it is just a watermelon somebody left on the floor.
    fn asleep(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(-4.0, 9.0);
        c.blob(x, y, 16.0, 9.2 * r.pose.stretch, 2.2, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        for (i, j) in [
            (-11, -3),
            (-6, -5),
            (-1, -6),
            (-13, 1),
            (-8, -1),
            (-10, 4),
            (4, -6),
        ] {
            let (x, y) = (x + i as f32, y + j as f32);
            m.limb(
                (x - 0.6, y),
                (x + 0.8, y - 0.6),
                0.8,
                0.8,
                Tones::flat(ACCENT),
            );
        }
        c.inside(&m);
    }
    /// Watermelon seeds on the floor and in the air, only in its signature clip.
    fn seeds(c: &mut Canvas, r: &Rig) {
        let a = act(r) as i32;
        let one = |c: &mut Canvas, x: i32, y: i32| put(c, x, y, &["dw", "dd", "dd"]);
        for i in 0..3 {
            if a >= 3 + i {
                one(c, 31 + i * 5, 41);
            } else if a == 2 + i {
                one(c, 31 + i * 5, 24);
            }
        }
    }
    fn trunk(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let a = act(r);
        if a == 1 {
            // Cheeks full of seeds.
            for side in [-1.0, 1.0] {
                let mut k = Canvas::new();
                let (x, y) = r.on_head(side * 9.6, -4.6, 0.5);
                k.blob(x, y, 5.2, 4.6, 2.0, 0.0, Tones::BODY);
                k.limb((x - 1.0, y), (x + 1.0, y), 0.9, 0.9, Tones::flat(BLUSH));
                c.over(&k, Edge::Line(SHADE));
            }
        }
        let shooting = (2..=4).contains(&a);
        // The trunk moves aside when the mouth has something to say.
        let aside = matches!(r.pose.mouth, Mouth::Laugh | Mouth::Oh);
        let (bend, tip) = if shooting {
            ((4.0, -4.4), (10.0, -3.0))
        } else if aside {
            ((3.0, -5.8), (7.8 + s * 0.5, -6.4))
        } else {
            ((1.4 + s * 0.5, -7.4), (6.2 + s, -8.0))
        };
        let mut m = Canvas::new();
        m.curve(
            &[
                r.on_head(0.0, 0.6, 1.2),
                r.on_head(0.2, -3.0, 1.6),
                r.on_head(bend.0, bend.1, 1.8),
                r.on_head(tip.0, tip.1, 1.9),
            ],
            2.7,
            1.6,
            Tones(LIGHT, BASE, LIGHT),
        );
        if shooting || aside {
            // The pink tip shows when it is raised.
            let (x, y) = r.on_head(tip.0, tip.1, 1.9);
            m.blob(x + 0.8, y, 1.3, 1.5, 2.0, 0.0, Tones::flat(BLUSH));
        }
        c.over(&m, Edge::Line(SHADE));
    }
    pet(
        "pepon",
        [
            0x173512, 0x7fa35e, 0x408445, 0xa6b575, 0xffb9ae, 0xe69e81, 0xf4f0c4, 0xd8c595,
            0x5f9a48,
        ],
        Live(|p| {
            let mut c = Critter {
                head: part(12.6, 9.8, 2.2, 22.6),
                body: part(13.0, 8.8, 2.3, 9.8),
                ears: Ears::Round(3.3, 10.8, 5.0),
                ear_inner: ACCENT,
                head_shape: Some(head),
                belly: None,
                body_shape: Some(melon),
                marks: Some(dashes),
                front: Some(trunk),
                behind: Some(seeds),
                face: Face {
                    nose: Nose::None,
                    eye_at: (6.4, 0.2),
                    mouth_h: -7.0,
                    ..FACE
                },
                foot_x: 6.0,
                snack: Snack::Leaf,
                job: Job::Seedling,
                ..Critter::default()
            };
            if p.curl {
                settle(&mut c, p, 4.0);
                c.body_shape = Some(asleep);
            }
            c
        }),
        Clip::new("seedrow", false, 10, 150, |i, _| Pose {
            fill: cue(i),
            dx: [-7.0, -8.0, -7.0, -8.0, -7.0, -3.0, 0.0, 2.0, 5.0, 6.0][i],
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, -4.0, 0.0, -4.0, 0.0, 0.0][i],
            stretch: [0.94, 1.04, 1.0, 1.04, 1.0, 1.04, 0.94, 1.04, 0.92, 1.0][i],
            step: [0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -1.0, 0.0, 0.0][i],
            eyes: [
                Eyes::Closed,
                Eyes::Open,
                Eyes::Open,
                Eyes::Open,
                Eyes::Happy,
            ][i.min(4)],
            look: (1, 0),
            turn: if i == 0 { 0.0 } else { 0.7 },
            mouth: if i < 4 { Mouth::Flat } else { Mouth::Laugh },
            sway: if i % 2 == 0 { 0.6 } else { -0.6 },
            ..Pose::default()
        })
        .hold(&[(0, 320), (4, 300), (9, 420)]),
    )
}

// Tussock: a Highland cow, a haystack with horns wider than its body.

fn tussock() -> Pet {
    fn hay(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = r.pose.stretch;
        let s = r.pose.sway * 0.7;
        // Ears hang under the horns.
        for side in [-1.0, 1.0] {
            let from = r.on_head(side * 12.0, 4.6, -0.2);
            let to = r.on_head(side * 17.0, 2.4 + r.pose.ears * 2.0, -0.2);
            c.limb(from, to, 2.4, 2.0, Tones::BODY);
            c.limb(from, to, 0.9, 0.9, Tones::flat(BLUSH));
        }
        let mut m = Canvas::new();
        for i in -4..=4 {
            let a = i as f32 * 3.5;
            let end = -13.6 + (i as f32).abs() * 0.6;
            m.poly(
                &[
                    r.on_head(a - 2.4, -7.0, 0.0),
                    r.on_head(a + 2.4, -7.0, 0.0),
                    r.on_head(a + s, end, 0.0),
                ],
                if i % 2 == 0 { SHADE } else { BASE },
            );
        }
        m.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k * 0.94,
            2.2,
            0.0,
            Tones::BODY,
        );
        for side in [-1.0, 1.0] {
            // Strands that break the outline.
            m.poly(
                &[
                    r.on_head(side * 12.0, 1.0, 0.0),
                    r.on_head(side * 14.4, 0.0, 0.0),
                    r.on_head(side * 16.2 + s, -6.6, 0.0),
                    r.on_head(side * 10.0, -6.0, 0.0),
                ],
                if side < 0.0 { BASE } else { SHADE },
            );
        }
        c.over(&m, Edge::Line(SHADE));
    }
    fn fringe(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway * 0.6;
        let mut m = Canvas::new();
        let locks = [
            (-10.4, -11.4, 1.4, BASE),
            (10.4, 11.4, 1.4, SHADE),
            (-6.0, -7.0, 2.6, LIGHT),
            (6.0, 7.0, 2.6, BASE),
            (-2.0, -2.2, -0.6, BASE),
            (2.0, 1.8, 0.6, LIGHT),
        ];
        for (x, tip, h, color) in locks {
            let mut lock = Canvas::new();
            lock.poly(
                &[
                    r.on_head(x * 0.5 - 2.4, 13.0, 0.2),
                    r.on_head(x * 0.5 + 2.4, 13.0, 0.2),
                    r.on_head(x + 2.4, 6.6, 0.3),
                    r.on_head(tip + s, h, 0.4),
                    r.on_head(x - 2.4, 6.6, 0.3),
                ],
                color,
            );
            m.over(&lock, Edge::Line(SHADE));
        }
        c.inside(&m);
        let mut nose = Canvas::new();
        let (x, y) = r.on_head(0.0, -6.2, 1.0);
        nose.blob(x, y, r.w(7.4), 4.2, 2.5, 0.0, Tones::BELLY);
        c.over(&nose, Edge::Line(SHADE));
        let (x, y) = px((x, y));
        put(c, x - 4, y - 2, &["##    ##"]);
    }
    /// Woolly front legs that come out under the ears.
    fn hooves(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 11.0, 11.0);
        let q = match (arm, hand) {
            (Arm::Rest | Arm::Hip, _) | (_, None) => return,
            (Arm::Hold | Arm::Mouth, Some(q)) => {
                return c.blob(q.0, q.1, 2.4, 2.2, 2.4, 0.0, Tones::flat(DARK));
            }
            (Arm::Up, _) => r.at(side * 19.0, 16.6),
            (Arm::Wave(k), _) => r.at(side * (18.6 + k), 15.6 - k.abs()),
            (Arm::Point, _) => r.at(side * 20.0, 12.0),
            (Arm::Tap(k), _) => r.at(side * 15.0, 12.0 - k * 4.0),
            _ => r.at(side * 19.0, 10.0),
        };
        c.limb(from, q, 3.2, 2.2, Tones::BODY);
        let big = if matches!(arm, Arm::Tap(_)) { 3.4 } else { 2.4 };
        c.blob(q.0, q.1, big, big, 2.4, 0.0, Tones::flat(DARK));
    }
    fn horns(c: &mut Canvas, r: &Rig) {
        shins(c, r, 5.6);
        for s in [-1.0, 1.0] {
            let pts = [
                r.on_head(s * 6.0, 8.4, -0.2),
                r.on_head(s * 13.0, 8.6, -0.2),
                r.on_head(s * 18.6, 10.4, -0.2),
                r.on_head(s * 20.6, 16.0, -0.2),
            ];
            c.curve(&pts, 2.4, 1.0, Tones::ACCENT);
        }
    }
    fn flowers(c: &mut Canvas, r: &Rig) {
        let (x, y) = px(r.on_head(-17.6, 10.6, -0.2));
        let mut m = Canvas::new();
        put(&mut m, x - 2, y - 2, &[" ww ", "wyyw", "wyyw", " ww "]);
        c.over(&m, Edge::Line(LINE));
        let (x, h) = match act(r) {
            0 => return,
            1 | 2 => (0.0, -9.0),
            3 => (4.0, 11.0),
            4 => (8.0, 19.0),
            5 => (12.0, 22.0),
            6 => (15.4, 18.0),
            _ => (16.8, 10.0),
        };
        // The little garland it throws in its signature clip.
        let (x, y) = px(r.on_head(x, h, 0.0));
        let mut m = Canvas::new();
        put(
            &mut m,
            x - 3,
            y - 3,
            &[
                "  pgw  ", " y   g ", "g     p", "w     y", "p     g", " g   w ", "  ygp  ",
            ],
        );
        c.over(&m, Edge::Line(LINE));
    }
    pet(
        "tussock",
        [
            0x4f210e, 0xe07f3f, 0xba5537, 0xe9a15c, 0xffe6c8, 0xecc6ab, 0xf3e3c0, 0xd5b895,
            0x7fb069,
        ],
        Live(|p| {
            peek(p, 6.0);
            brace(p);
            Critter {
                single: true,
                head: part(14.4, 13.2, 2.2, 16.2),
                body: NO_BODY,
                ears: Ears::None,
                belly: None,
                head_shape: Some(hay),
                marks: Some(fringe),
                behind: Some(horns),
                front: Some(flowers),
                arm_shape: Some(hooves),
                face: Face {
                    nose: Nose::None,
                    eye_at: (6.4, 0.4),
                    mouth_h: -8.0,
                    ..FACE
                },
                foot: if p.cut < 48 { (0.0, 0.0) } else { (3.2, 2.0) },
                foot_x: 5.6,
                foot_tones: Tones::flat(DARK),
                snack: Snack::Leaf,
                job: Job::Blocks,
                ..Critter::default()
            }
        }),
        Clip::new("hornhoop", false, 10, 140, |i, _| Pose {
            fill: cue(i),
            stretch: [1.0, 0.9, 1.06, 1.02, 1.0, 1.0, 0.96, 1.0, 1.04, 1.0][i],
            look: (
                [0, 0, 0, 1, 1, 1, 1, 1, 0, 0][i],
                [-1, -1, -1, -1, -1, -1, -1, -1, 0, 0][i],
            ),
            lean: [0.0, 0.0, 0.0, 0.0, 1.0, 2.0, 2.0, 1.0, 0.0, 0.0][i],
            eyes: if i >= 8 { Eyes::Happy } else { Eyes::Open },
            mouth: if i >= 7 { Mouth::Laugh } else { Mouth::Small },
            sway: [0.0, 0.0, 0.0, 0.3, 0.6, 0.6, 0.0, 0.8, -0.8, 0.0][i],
            fx: if i >= 8 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(0, 260), (4, 200), (9, 420)]),
    )
}

// What the two long-necked ones share: four legs, of which the front ones also work as arms.

/// Hoofed legs. `long` is their height, `paint` colours each row counting from the floor.
fn legs(
    c: &mut Canvas,
    r: &Rig,
    xs: [f32; 4],
    w: i32,
    top: f32,
    paint: fn(&Rig, i32, i32, bool) -> u8,
) {
    let p = r.pose;
    if p.cut < 48 {
        return;
    }
    let busy = |a: Arm| !matches!(a, Arm::Rest | Arm::Hip);
    // Far legs first, a shade darker.
    for (i, near) in [(1usize, false), (3, false), (0, true), (2, true)] {
        if (i == 3 && busy(p.arms.1)) || (i == 2 && busy(p.arms.0)) {
            continue;
        }
        let swing = p.step * if i == 0 || i == 3 { 1.0 } else { -1.0 };
        let (x, y0) = r.at(xs[i], top);
        let floor = if p.hang {
            r.at(0.0, 0.0).1 + 2.0
        } else if p.step != 0.0 {
            GROUND - swing.max(0.0) * 2.0
        } else {
            r.at(0.0, 0.0).1
        };
        let (y0, y1) = (y0.round() as i32, floor.round() as i32);
        for y in y0..y1 {
            let along = (y - y0) as f32 / (y1 - y0).max(1) as f32;
            let left = (x + swing * 2.6 * along - w as f32 * 0.5).round() as i32;
            for k in 0..w {
                c.set(left + k, y, paint(r, y1 - 1 - y, k, near));
            }
        }
    }
}

/// A front leg lying on the floor in front of a sitting pet, painted like the standing ones.
fn folded(c: &mut Canvas, r: &Rig, w: i32, paint: fn(&Rig, i32, i32, bool) -> u8) {
    let (x, y) = px(r.at(17.0, w as f32));
    let mut m = Canvas::new();
    for i in 0..13 {
        for k in 0..w {
            let corner = (i == 0 || i == 12) && (k == 0 || k == w - 1);
            if !corner {
                m.set(x - i, y + k, paint(r, i, 0, true));
            }
        }
    }
    c.over(&m, Edge::Line(SHADE));
}

/// Where a raised front leg ends; `None` while it is standing on it.
fn hoof(
    r: &Rig,
    side: f32,
    arm: Arm,
    hand: Option<(f32, f32)>,
    chest: (f32, f32),
) -> Option<(f32, f32)> {
    let (x, h) = chest;
    match arm {
        Arm::Rest | Arm::Hip => None,
        Arm::Mouth => hand,
        Arm::Up => Some(r.at(x + side * 9.0, h + 7.0)),
        Arm::Wave(s) => Some(r.at(x + side * 8.0 + s * 2.0, h + 7.0 - s.abs())),
        Arm::Out => Some(r.at(x + side * 10.0, h + 1.0)),
        Arm::Point => Some(r.at(x + side * 11.0, h + 4.0)),
        Arm::Hold => Some(r.at(side * 5.0, r.body.h - 1.0)),
        Arm::Tap(k) => Some(r.at(x + side * 7.0, h + 5.0 - k * 3.0)),
    }
}

// Tupe: an alpaca whose quiff changes with its mood.

fn tupe() -> Pet {
    /// Hairstyles: 0 round, 1 mohawk, 2 bowl cut, 3 side parting, 4 standing on end.
    fn style(r: &Rig) -> usize {
        match (act(r), r.pose.eyes) {
            (2 | 3, _) => 1,
            (4 | 5, _) => 2,
            (6 | 7, _) => 3,
            (0, Eyes::Cross | Eyes::Dizzy) => 4,
            (0, Eyes::Worried) => 3,
            (0, _) if r.pose.ears < -0.55 && r.pose.eyes == Eyes::Closed => 2,
            _ => 0,
        }
    }
    fn quiff(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway * 0.8;
        let balls: &[(f32, f32, f32)] = match style(r) {
            1 => &[
                (-1.6, 6.6, 3.0),
                (1.6, 6.6, 3.0),
                (-1.8, 9.2, 3.2),
                (1.8, 9.2, 3.2),
                (0.6, 11.4, 3.0),
            ],
            4 => &[(-3.0, 5.6, 3.0), (3.0, 5.6, 3.0), (0.0, 6.4, 3.4)],
            2 => &[
                (-6.6, 3.6, 3.4),
                (6.6, 3.6, 3.4),
                (-3.4, 5.6, 3.8),
                (3.4, 5.6, 3.8),
                (0.0, 6.0, 3.6),
            ],
            3 => &[
                (-4.6, 7.0, 3.0),
                (0.0, 8.4, 3.8),
                (5.0, 7.4, 3.8),
                (8.6, 4.6, 2.8),
            ],
            _ => &[
                (-4.2, 7.4, 3.6),
                (4.2, 7.4, 3.6),
                (-2.8, 9.8, 3.4),
                (3.0, 9.4, 3.4),
                (0.4, 10.2, 4.2),
                (0.0, 8.0, 4.0),
            ],
        };
        let mut m = Canvas::new();
        if style(r) == 4 {
            for i in -2..=2 {
                let i = i as f32;
                m.poly(
                    &[
                        r.on_head(i * 2.6 - 2.2, 5.0, 0.2),
                        r.on_head(i * 2.6 + 2.2, 5.0, 0.2),
                        r.on_head(i * 4.6, 13.0 - i.abs() * 1.4, 0.2),
                    ],
                    LIGHT,
                );
            }
        }
        for &(x, h, q) in balls {
            let (x, y) = r.on_head(x + s * h * 0.1, h, 0.2);
            m.blob(x, y, q, q, 2.0, 0.0, Tones(LIGHT, BASE, WHITE));
        }
        c.over(&m, Edge::Line(SHADE));
    }
    fn head(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let up = r.pose.ears;
            let from = r.on_head(s * 7.0, 4.0, -0.2);
            let mid = r.on_head(s * 10.6, 7.0 + up, -0.2);
            let tip = r.on_head(s * (10.8 - up * 0.8), 11.0 + up * 1.4, -0.2);
            c.curve(&[from, mid, tip], 2.0, 1.3, Tones::BODY);
        }
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k,
            r.head.n,
            0.0,
            Tones::BODY,
        );
    }
    fn wool(c: &mut Canvas, r: &Rig) {
        let (b, k) = (r.body, r.pose.stretch);
        let (x, y) = r.at(-3.0, b.h);
        let mut m = Canvas::new();
        // Curls all around the edge.
        for i in 0..11 {
            let a = i as f32 / 11.0 * TAU;
            m.blob(
                x + sin(a) * (b.rx - 2.4),
                y - cos(a) * (b.ry - 2.4) * k,
                3.2,
                3.2,
                2.0,
                0.0,
                Tones(if (3..7).contains(&i) { SHADE } else { BASE }, SHADE, LIGHT),
            );
        }
        m.blob(
            x,
            y - 0.6,
            b.rx - 1.6,
            (b.ry - 1.6) * k,
            2.2,
            0.0,
            Tones::BODY,
        );
        c.over(&m, Edge::Melt);
        // The neck follows the head wherever it goes.
        let mut n = Canvas::new();
        n.limb(
            r.at(3.0, b.h + 1.0),
            r.on_head(0.0, -3.0, 0.0),
            6.0,
            5.4,
            Tones(BASE, SHADE, BASE),
        );
        c.over(&n, Edge::Melt);
        for (i, j) in [(-9, 1), (-5, 3), (-7, -2)] {
            let (x, y) = px(r.at(i as f32, b.h + j as f32));
            c.stamp(x - 1, y, &["#  #", " ## "], &[('#', SHADE)]);
        }
    }
    fn collar(c: &mut Canvas, r: &Rig) {
        // Hidden behind the busy hooves, or under the sleeping head.
        if r.pose.sit && r.pose.arms.0 != Arm::Rest || r.head.h < 12.0 {
            return;
        }
        let chin = r.on_head(0.0, -r.head.ry, 0.0);
        let low = r.at(3.0, r.body.h + 1.0);
        let k = 0.36;
        let (x, y) = px((
            chin.0 + (low.0 - chin.0) * k,
            chin.1 + (low.1 - chin.1) * k + 1.0,
        ));
        for i in -7..8 {
            for j in 0..3 {
                if matches!(c.get(x + i, y + j), BASE | SHADE) {
                    c.set(
                        x + i,
                        y + j,
                        if (i + j) % 3 == 0 && j == 1 {
                            WHITE
                        } else {
                            ACCENT
                        },
                    );
                }
            }
        }
        let s = r.pose.sway.round() as i32;
        for i in [-4, 2] {
            c.stamp(x + i, y + 3, &["gg", "gg"], &[('g', EXTRA)]);
            c.stamp(x + i - 1 + s, y + 5, &["gggg", "g gg"], &[('g', EXTRA)]);
        }
    }
    fn sock(_: &Rig, row: i32, _: i32, near: bool) -> u8 {
        match (row, near) {
            (0 | 1, _) => DARK,
            (_, true) => BASE,
            _ => SHADE,
        }
    }
    fn back(c: &mut Canvas, r: &Rig) {
        if !r.pose.sit && r.body.h > 9.0 {
            legs(c, r, [-9.0, -4.6, 1.6, 6.6], 4, r.body.h - 3.0, sock);
        }
        let (x, y) = r.at(-3.0 - r.body.rx, r.body.h + 2.0);
        c.blob(x, y + r.pose.sway * 0.8, 2.8, 2.8, 2.0, 0.0, Tones::BODY);
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let chest = (4.0 + side * 2.0, r.body.h);
        if let Some(q) = hoof(r, side, arm, hand, chest) {
            c.limb(r.at(chest.0, chest.1), q, 2.4, 1.9, Tones::BODY);
            c.blob(q.0, q.1, 2.2, 2.0, 2.4, 0.0, Tones::flat(DARK));
        } else if r.pose.sit && side > 0.0 {
            folded(c, r, 4, sock);
        }
    }
    fn build(p: &mut Pose) -> Critter {
        let mut c = Critter {
            head: part(9.6, 7.0, 2.3, 28.2),
            body: part(12.0, 8.0, 2.2, 12.6),
            ears: Ears::None,
            belly: None,
            head_shape: Some(head),
            body_shape: Some(wool),
            arm_shape: Some(arms),
            marks: Some(quiff),
            behind: Some(back),
            front: Some(collar),
            face: Face {
                nose: Nose::Dot,
                eye: (4, 4),
                eye_at: (5.8, 0.2),
                mouth_h: -4.4,
                muzzle: Some((4.6, 3.2, -4.0)),
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Cookie,
            job: Job::Book,
            ..Critter::default()
        };
        lounge(&mut c, p, 4.0, 5.0);
        c
    }
    pet(
        "tupe",
        [
            0x46352b, 0xf0dccd, 0xdaaf9c, 0xfff8ef, 0xfffaf3, 0xf1dac7, 0x3f9fb0, 0x017899,
            0xf0a63c,
        ],
        Live(build),
        Clip::new("hairdo", false, 10, 150, |i, _| Pose {
            fill: cue(i),
            turn: [-0.6, 0.6, 0.0, -0.6, 0.0, 0.6, 0.0, -0.6, 0.0, 0.0][i],
            eyes: [
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Wide,
                Eyes::Closed,
                Eyes::Half,
                Eyes::Closed,
                Eyes::Wink,
                Eyes::Closed,
                Eyes::Open,
                Eyes::Happy,
            ][i],
            mouth: if i == 4 { Mouth::Flat } else { Mouth::Smile },
            head: (0.0, if i == 8 { 2.0 } else { 0.0 }),
            sway: [1.0, -1.0, 0.0, 1.0, 0.0, -1.0, 0.0, 1.0, 0.0, 0.0][i],
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(2, 380), (4, 380), (6, 380), (9, 420)]),
    )
}

/// How the long-necked ones sit and sleep: belly on the floor, neck down when they eat or doze.
fn lounge(c: &mut Critter, p: &mut Pose, x: f32, low: f32) {
    if p.fill == 0.0 && p.arms == (Arm::Out, Arm::Out) {
        p.arms = (Arm::Rest, Arm::Rest); // They land on all four legs.
    }
    if p.curl {
        settle(c, p, 9.0);
        c.body.h = c.body.ry - 0.6;
    } else if p.sit {
        let drop = c.body.h - c.body.ry;
        c.body.h -= drop;
        c.head.h -= drop;
        if p.prop != Prop::None {
            c.head.h -= low;
        }
    }
    p.head.0 += x;
}

// Polaina: an okapi whose striped legs are a pair of leg warmers.

fn polaina() -> Pet {
    fn head(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let up = r.pose.ears;
            let (x, y) = r.on_head(s * 10.2, 5.0 + up * 1.4, -0.2);
            let tilt = s * (0.95 - up * 0.35);
            c.blob(x, y, 3.4, 5.6, 1.9, tilt, Tones::BODY);
            c.blob(x, y, 1.6, 3.6, 1.9, tilt, Tones::flat(ACCENT));
            let (x, y) = px(r.on_head(s * 3.4 - 1.0, 9.0, -0.1));
            c.stamp(
                x,
                y - 1,
                &["aa", "ss", "ss", "ss"],
                &[('a', LINE), ('s', SHADE)],
            );
        }
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k,
            r.head.n,
            0.0,
            Tones::BODY,
        );
    }
    fn face(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            spot(c, r, s * 6.4, -1.6, 4.4, 4.6, BELLY);
        }
        spot(c, r, 0.0, -5.0, 5.4, 4.0, BELLY);
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -3.4, 1.2);
        m.blob(x, y, 3.0, 1.8, 2.4, 0.0, Tones::flat(SHADE));
        c.inside(&m);
        let (x, y) = px((x, y));
        put(c, x - 2, y - 1, &["#  #"]);
    }
    fn trunk(c: &mut Canvas, r: &Rig) {
        let b = r.body;
        let mut m = Canvas::new();
        // The back slopes up towards the shoulders.
        m.limb(
            r.at(-8.6, b.h - 0.6),
            r.at(2.6, b.h + 0.6),
            b.ry - 1.0,
            b.ry,
            Tones::BODY,
        );
        m.limb(
            r.at(3.0, b.h + 1.0),
            r.on_head(-1.0, -2.0, 0.0),
            6.0,
            4.8,
            Tones(BASE, SHADE, BASE),
        );
        c.over(&m, Edge::Melt);
    }
    /// Two-pixel stripes, a little baggy over the hoof. In its signature clip they slip down.
    fn warmer(r: &Rig, row: i32, k: i32, near: bool) -> u8 {
        let top = match act(r) {
            6 | 7 => 5,
            8 => 7,
            _ => 99,
        };
        match row {
            0 | 1 => LINE,
            _ if row > top => {
                if near {
                    BASE
                } else {
                    SHADE
                }
            }
            _ if (row / 2) % 2 == 1 => {
                if near || k < 2 {
                    ACCENT
                } else {
                    ACCENT_SHADE
                }
            }
            _ => SHADE,
        }
    }
    fn back(c: &mut Canvas, r: &Rig) {
        if !r.pose.sit && r.body.h > 9.0 {
            legs(c, r, [-10.0, -5.0, 1.0, 6.4], 4, r.body.h - 4.0, warmer);
        }
        let s = r.pose.sway;
        let far = if r.head.h < 12.0 { -14.0 } else { -17.4 };
        let tip = r.at(far + s, r.body.h - 5.0);
        c.limb(r.at(-13.0, r.body.h + 1.0), tip, 1.2, 0.9, Tones::BODY);
        c.blob(tip.0, tip.1 + 1.0, 1.6, 2.0, 2.0, 0.0, Tones::flat(SHADE));
    }
    /// A raised leg: the stripes run across it, whatever way it points.
    fn striped(c: &mut Canvas, a: (f32, f32), b: (f32, f32)) {
        c.limb(a, b, 2.4, 2.2, Tones::flat(SHADE));
        let (dx, dy) = (a.0 - b.0, a.1 - b.1);
        let len = (dx * dx + dy * dy).sqrt().max(0.1);
        for y in 0..48 {
            for x in 0..48 {
                let along = ((x as f32 + 0.5 - b.0) * dx + (y as f32 + 0.5 - b.1) * dy) / len;
                if c.get(x, y) != 0 {
                    let color = match (along * 0.5 + 0.4).floor() as i32 {
                        ..=0 => LINE,
                        k if k % 2 == 1 => ACCENT,
                        _ => SHADE,
                    };
                    c.set(x, y, color);
                }
            }
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let chest = (3.6 + side * 2.4, r.body.h - 1.0);
        if (2..=5).contains(&act(r)) && arm == Arm::Out {
            // Knees up!
            let knee = r.at(chest.0 + side * 6.0, chest.1 + 2.6);
            striped(c, knee, r.at(chest.0 + side * 6.6, chest.1 - 5.0));
            c.limb(r.at(chest.0, chest.1), knee, 2.8, 2.5, Tones::BODY);
            return;
        }
        if let Some(q) = hoof(r, side, arm, hand, chest) {
            striped(c, r.at(chest.0, chest.1), q);
        } else if r.pose.sit && side > 0.0 {
            folded(c, r, 4, warmer);
        }
    }
    fn build(p: &mut Pose) -> Critter {
        let mut c = Critter {
            head: part(9.8, 7.6, 2.3, 30.0),
            body: part(11.0, 7.0, 2.2, 16.4),
            ears: Ears::None,
            belly: None,
            head_shape: Some(head),
            body_shape: Some(trunk),
            arm_shape: Some(arms),
            marks: Some(face),
            behind: Some(back),
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.6, 1.0),
                mouth_h: -5.8,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Leaf,
            job: Job::Notes,
            ..Critter::default()
        };
        lounge(&mut c, p, 5.0, 3.0);
        c
    }
    pet(
        "polaina",
        [
            0x411b2e, 0xc67b91, 0x9f547d, 0xdb979d, 0xf8e2d6, 0xedbfb2, 0xfff3df, 0xe7c7a7,
            0x7bb06a,
        ],
        Live(build),
        Clip::new("warmup", false, 10, 150, |i, _| Pose {
            fill: cue(i),
            dy: if (1..5).contains(&i) { -1.0 } else { 0.0 },
            stretch: [0.96, 1.02, 1.02, 1.02, 1.02, 1.0, 0.94, 0.96, 1.04, 1.0][i],
            lean: [0.0, 1.5, -1.5, 1.5, -1.5, 0.0, 1.0, 1.0, 0.0, 0.0][i],
            head: (
                [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 3.0, 2.0, 0.0, 0.0][i],
                [0.0, 0.0, 1.0, 0.0, 1.0, 1.0, 11.0, 8.0, 0.0, 0.0][i],
            ),
            arms: match i {
                1 | 3 => (Arm::Out, Arm::Rest),
                2 | 4 => (Arm::Rest, Arm::Out),
                _ => (Arm::Rest, Arm::Rest),
            },
            look: (0, i32::from((5..8).contains(&i))),
            ears: [0.0, 0.8, -0.4, 0.8, -0.4, 0.6, -0.4, -0.4, 0.8, 0.4][i],
            sway: if i % 2 == 0 { 1.0 } else { -1.0 },
            eyes: match i {
                5 => Eyes::Wide,
                6 | 7 => Eyes::Open,
                _ => Eyes::Happy,
            },
            mouth: match i {
                5 => Mouth::Oh,
                6 | 7 => Mouth::Small,
                _ => Mouth::Laugh,
            },
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(5, 320), (6, 220), (9, 420)]),
    )
}

// Gaban: a flying fox that wears its own wings as an overcoat.

fn gaban() -> Pet {
    fn closed(a: Arm) -> bool {
        matches!(a, Arm::Rest | Arm::Hip | Arm::Hold | Arm::Mouth)
    }
    fn coat(c: &mut Canvas, r: &Rig) {
        let (b, k) = (r.body, r.pose.stretch);
        let (x, y) = r.at(0.0, b.h);
        c.blob(x, y, r.w(b.rx - 1.0), b.ry * k, 2.2, 0.0, Tones::BODY);
        let mut belly = Canvas::new();
        belly.blob(x, y, r.w(4.6), b.ry * k * 0.8, 2.0, 0.0, Tones::BELLY);
        c.inside(&belly);
        // Left panel first, the right one buttons over it.
        for (s, a) in [(-1.0, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if !closed(a) {
                continue;
            }
            let hip = if a == Arm::Hip { 2.6 } else { 0.0 };
            let mut m = Canvas::new();
            let hem = [(-1.6, 1.8), (2.0, 4.0), (4.8, 1.8), (7.4, 4.0), (10.6, 2.0)];
            let mut pts = vec![
                r.at(-s * 1.6, 20.0),
                r.at(s * 7.0, 20.0),
                r.at(s * (10.4 + hip), 14.0),
            ];
            pts.extend(hem.iter().rev().map(|&(x, h)| r.at(s * x, h)));
            m.poly(&pts, ACCENT);
            // The folded finger bones make the pleats.
            let mut folds = Canvas::new();
            for (x, h) in [(4.8, 1.8), (8.6, 1.8)] {
                folds.limb(
                    r.at(s * (x - 0.6), 12.0),
                    r.at(s * x, h),
                    0.6,
                    0.6,
                    Tones::flat(ACCENT_SHADE),
                );
            }
            m.inside(&folds);
            c.over(&m, Edge::Line(ACCENT_SHADE));
        }
        if closed(r.pose.arms.0) && closed(r.pose.arms.1) {
            for h in [12.0, 7.4] {
                let (x, y) = px(r.at(0.0, h));
                put(c, x - 2, y, &["yy"]);
            }
        }
        let mut ruff = Canvas::new();
        let (x, y) = r.at(0.0, r.head.h - r.head.ry + 0.4);
        ruff.blob(x, y, 5.4, 4.2, 2.0, 0.0, Tones(LIGHT, BASE, LIGHT));
        c.over(&ruff, Edge::Line(ACCENT_SHADE));
    }
    /// Turned up around the cheeks, like a detective's.
    fn collar(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let mut m = Canvas::new();
            m.poly(
                &[
                    r.at(s * 1.4, 13.6),
                    r.at(s * 10.8, 13.4),
                    r.on_head(s * 13.6, -3.4 + r.pose.ears, -0.2),
                    r.on_head(s * 7.0, -7.4, 0.0),
                ],
                ACCENT,
            );
            c.over(&m, Edge::Line(ACCENT_SHADE));
        }
    }
    /// Asleep in its own blanket.
    fn asleep(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(-3.0, 8.2);
        c.blob(
            x,
            y,
            14.6,
            8.4 * r.pose.stretch,
            2.2,
            0.0,
            Tones(ACCENT, ACCENT_SHADE, ACCENT),
        );
        let mut m = Canvas::new();
        for i in [-12.0, -7.6, -3.0] {
            m.curve(
                &[r.at(i + 4.0, 17.0), r.at(i - 0.6, 9.0), r.at(i, 0.0)],
                0.6,
                0.6,
                Tones::flat(ACCENT_SHADE),
            );
        }
        c.inside(&m);
    }
    /// An open wing: a hand-wide sheet with three finger bones and a scalloped edge.
    fn wing(c: &mut Canvas, r: &Rig, s: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if matches!(arm, Arm::Hold | Arm::Mouth) {
            if let Some(q) = hand {
                c.blob(q.0, q.1, 2.2, 2.0, 2.0, 0.0, Tones::BODY);
            }
            return;
        }
        let Some(q) = hand.filter(|_| !closed(arm)) else {
            return;
        };
        let wide = (4..=8).contains(&act(r));
        let q = if wide { r.at(s * 19.6, 22.0) } else { q };
        let top = r.at(s * 6.0, 19.0);
        let hem = r.at(s * 5.0, 4.0);
        let mix =
            |a: (f32, f32), b: (f32, f32), k: f32| (a.0 + (b.0 - a.0) * k, a.1 + (b.1 - a.1) * k);
        let out = if wide {
            r.at(s * 20.6, 7.0)
        } else {
            r.at(s * 14.0, 7.0)
        };
        let (f1, f2) = (mix(out, hem, 0.36), mix(out, hem, 0.7));
        let dip = |p: (f32, f32)| (p.0, p.1 - 2.4);
        c.poly(
            &[
                top,
                q,
                out,
                dip(mix(out, f1, 0.5)),
                f1,
                dip(mix(f1, f2, 0.5)),
                f2,
                dip(mix(f2, hem, 0.5)),
                hem,
            ],
            ACCENT,
        );
        for f in [out, f1, f2] {
            c.limb(q, f, 0.6, 0.5, Tones::flat(ACCENT_SHADE));
        }
        c.limb(top, q, 1.5, 1.3, Tones::BODY);
        if wide {
            for (i, color) in [HEART, GOLD, EXTRA].into_iter().enumerate() {
                let (x, y) = px(r.at(s * (10.4 + i as f32 * 4.2), 11.6));
                c.set(x, y - 2, WHITE);
                c.stamp(x - 1, y - 1, &[" # ", "###", "###"], &[('#', color)]);
            }
        }
    }
    pet(
        "gaban",
        [
            0x552b0d, 0xe08f3e, 0xbe6430, 0xe8b062, 0xffe3b8, 0xeec299, 0x5a4a66, 0x352b4c,
            0x7fb35c,
        ],
        Live(|p| {
            let mut c = Critter {
                head: part(11.0, 8.6, 2.2, 26.0),
                body: part(9.4, 9.6, 2.3, 11.4),
                ears: Ears::Pointy(3.4, 7.4, 6.8),
                belly: None,
                body_shape: Some(coat),
                arm_shape: Some(wing),
                arm_tones: Tones::ACCENT,
                front: Some(collar),
                face: Face {
                    nose: Nose::Triangle,
                    eye_at: (5.6, 0.6),
                    mouth_h: -4.2,
                    muzzle: Some((4.6, 3.4, -4.0)),
                    ..FACE
                },
                foot: (2.8, 1.8),
                foot_x: 3.8,
                snack: Snack::Berry,
                job: Job::Letters,
                ..Critter::default()
            };
            if p.curl {
                settle(&mut c, p, 4.0);
                c.body_shape = Some(asleep);
                c.front = None;
            }
            c
        }),
        Clip::new("coatopen", false, 10, 160, |i, _| Pose {
            fill: cue(i),
            turn: [-0.8, 0.8, -0.4, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            look: ([-1, 1, -1, 0, 0, 0, 0, 0, 0, 0][i], 0),
            arms: if (3..8).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: [
                Eyes::Half,
                Eyes::Half,
                Eyes::Open,
                Eyes::Wide,
                Eyes::Happy,
                Eyes::Wink,
                Eyes::Happy,
                Eyes::Happy,
                Eyes::Closed,
                Eyes::Wink,
            ][i],
            mouth: if (3..8).contains(&i) {
                Mouth::Laugh
            } else {
                Mouth::Small
            },
            stretch: [1.0, 1.0, 0.94, 1.06, 1.0, 0.98, 1.0, 1.0, 0.9, 1.0][i],
            head: (0.0, if i == 8 { 3.0 } else { 0.0 }),
            fx: if (4..8).contains(&i) {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(0, 260), (1, 260), (5, 260), (9, 420)]),
    )
}

// Alubia: a white bat, a ball of cotton that lives under a folded leaf.

fn alubia() -> Pet {
    fn cotton(c: &mut Canvas, r: &Rig) {
        let k = r.pose.stretch;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx), r.head.ry * k);
        for s in [-1.0, 1.0] {
            let up = r.pose.ears;
            let (ex, ey) = r.on_head(s * (10.6 + up * 0.2), r.head.ry - 2.6 + up * 0.8, -0.2);
            let tilt = s * (0.85 - up * 0.2);
            c.blob(ex, ey, 3.8, 5.6, 1.7, tilt, Tones::ACCENT);
            c.blob(ex, ey, 1.6, 3.4, 1.7, tilt, Tones::flat(ACCENT_SHADE));
        }
        let mut m = Canvas::new();
        for i in 0..14 {
            let a = (i as f32 + 0.5) / 14.0 * TAU;
            let low = (4..9).contains(&i);
            m.blob(
                x + sin(a) * (rx - 2.0),
                y - cos(a) * (ry - 2.0),
                2.9,
                2.9,
                2.0,
                0.0,
                if low {
                    Tones::flat(SHADE)
                } else {
                    Tones::flat(BASE)
                },
            );
        }
        m.blob(x, y - 0.6, rx - 1.2, ry - 1.4, 2.1, 0.0, Tones::BODY);
        c.over(&m, Edge::Line(SHADE));
    }
    /// A peach muzzle with the little upright leaf these bats have for a nose.
    fn nose(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -3.6, 1.1);
        m.blob(x, y, 5.0, 3.8, 2.1, 0.0, Tones::BELLY);
        c.inside(&m);
        let (x, y) = px(r.on_head(0.0, -1.6, 1.2));
        c.stamp(
            x - 2,
            y - 2,
            &[" aa ", " aa ", "#AA#"],
            &[('a', ACCENT), ('A', ACCENT_SHADE), ('#', LINE)],
        );
    }
    /// Two halves of a leaf with veins, hinged at `top` and pointing at both `tips`.
    fn leaf(c: &mut Canvas, r: &Rig, top: f32, tips: (f32, f32), under: f32) {
        for s in [-1.0, 1.0] {
            let mut m = Canvas::new();
            let on = |x: f32, h: f32| r.on_head(s * x, h, 0.0);
            let (tx, th) = tips;
            let mid = |k: f32| {
                (
                    tx * k,
                    top + (th - top) * k * k * 0.9 + (th - top) * 0.1 * k,
                )
            };
            m.poly(
                &[
                    on(-0.6, top),
                    on(mid(0.35).0, mid(0.35).1),
                    on(mid(0.7).0, mid(0.7).1),
                    on(tx, th),
                    on(tx * 0.62, th + 0.4),
                    on(tx * 0.3, under + (th - under) * 0.3),
                    on(-0.6, under),
                ],
                EXTRA,
            );
            let mut veins = Canvas::new();
            for k in [0.22f32, 0.45, 0.68] {
                let (x, h) = mid(k);
                veins.limb(
                    on(x, h),
                    on(x + 2.6, h - 7.0),
                    0.55,
                    0.55,
                    Tones::flat(DARK),
                );
            }
            m.inside(&veins);
            c.over(&m, Edge::Line(LINE));
        }
        c.limb(
            r.on_head(0.0, top - 0.6, 0.0),
            r.on_head(0.0, under + 0.6, 0.0),
            0.8,
            0.8,
            Tones::flat(BELLY),
        );
    }
    fn tent(c: &mut Canvas, r: &Rig) {
        let top = r.head.ry * (0.4 + 0.6 * r.pose.stretch);
        // It lags behind when the bat jumps or hangs, like a parachute.
        let lag = if r.pose.hang || r.pose.dy < -2.0 {
            1.6
        } else {
            0.0
        };
        let sway = r.pose.sway * 0.6;
        match act(r) {
            1..=4 => {
                // A flat leaf; the nibbled line in the middle grows.
                let a = act(r);
                leaf(c, r, top + 6.0, (19.4, top + 3.0), top + 0.6);
                for i in 0..a {
                    let (x, y) = px(r.on_head(0.0, top + 5.0 - i as f32 * 1.4, 0.0));
                    c.set(x - 1, y, LINE);
                    c.set(x, y, LINE);
                }
            }
            6..=8 => {
                // Closed over its owner: only two eyes in the dark.
                *c = Canvas::new();
                c.wear = WearSpot::Hidden;
                let mut m = Canvas::new();
                m.poly(&[r.at(0.0, 30.0), r.at(-15.0, 1.0), r.at(15.0, 1.0)], LINE);
                c.over(&m, Edge::Melt);
                let look = r.pose.look.0;
                for x in [-7, 2] {
                    let (x, y) = px(r.at(x as f32, 14.0));
                    if act(r) == 7 && r.pose.eyes == Eyes::Closed {
                        put(c, x, y + 2, &["wwwww"]);
                    } else {
                        put(c, x, y, &[" www ", "wwwww", "wwwww", "wwwww", " www "]);
                        c.stamp(x + 1 + look, y + 1, &["##", "##", "##"], &[('#', LINE)]);
                    }
                }
                for s in [-1.0, 1.0] {
                    let mut m = Canvas::new();
                    m.poly(
                        &[
                            r.at(-s * 0.6, 35.0),
                            r.at(s * 9.0, 29.0),
                            r.at(s * 17.0, 14.0),
                            r.at(s * 21.0, 0.6),
                            r.at(s * 14.0, 2.0),
                            r.at(s * 8.0, 14.0),
                            r.at(-s * 0.6, 26.0),
                        ],
                        EXTRA,
                    );
                    let mut veins = Canvas::new();
                    for (x, h) in [(5.0, 32.0), (9.6, 27.0), (13.6, 20.0), (16.6, 13.0)] {
                        veins.limb(
                            r.at(s * x, h),
                            r.at(s * (x + 0.6), h - 9.0),
                            0.55,
                            0.55,
                            Tones::flat(DARK),
                        );
                    }
                    m.inside(&veins);
                    c.over(&m, Edge::Line(LINE));
                }
                c.limb(
                    r.at(0.0, 34.0),
                    r.at(0.0, 27.0),
                    0.8,
                    0.8,
                    Tones::flat(BELLY),
                );
            }
            _ => leaf(
                c,
                r,
                top + 10.4 + lag,
                (20.0, top + 0.6 + lag + sway),
                top + 3.4 + lag,
            ),
        }
    }
    /// Small scalloped wings.
    fn nubs(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let (rx, h) = (r.head.rx, r.head.h);
        if let (Arm::Hold | Arm::Mouth, Some(q)) = (arm, hand) {
            return c.blob(q.0, q.1, 2.2, 2.0, 2.0, 0.0, Tones::ACCENT);
        }
        let (x, up) = match arm {
            Arm::Up => (6.4, 6.0),
            Arm::Wave(k) => (6.4 + k, 5.0 - k.abs() * 2.0),
            Arm::Out | Arm::Point => (7.6, 2.0),
            Arm::Tap(k) => (4.0, 1.0 - k * 4.0),
            _ => (4.6, -1.6 + r.pose.sway * 0.6),
        };
        let q = r.at(side * (rx + x), h + up);
        let (top, hem) = (
            r.at(side * (rx - 3.0), h - 0.6),
            r.at(side * (rx - 3.0), h - 8.0),
        );
        let out = (q.0 - side, q.1 + 5.8);
        let mid = ((out.0 + hem.0) * 0.5, (out.1 + hem.1) * 0.5 + 0.8);
        let dip = |a: (f32, f32), b: (f32, f32)| ((a.0 + b.0) * 0.5, (a.1 + b.1) * 0.5 - 2.2);
        c.poly(
            &[top, q, out, dip(out, mid), mid, dip(mid, hem), hem],
            ACCENT,
        );
        c.limb(q, mid, 0.55, 0.5, Tones::flat(ACCENT_SHADE));
        if matches!(arm, Arm::Tap(_)) {
            c.blob(q.0, q.1, 3.2, 3.0, 2.0, 0.0, Tones::ACCENT);
        }
    }
    let mut alubia = pet(
        "alubia",
        [
            0x433728, 0xefebe4, 0xd4c1ad, 0xfdfaf1, 0xffdba6, 0xf0b987, 0xf6b93b, 0xda8a1e,
            0x74b060,
        ],
        Live(|p| {
            peek(p, 5.0);
            Critter {
                single: true,
                head: part(12.4, 11.2, 2.1, 13.0),
                body: NO_BODY,
                ears: Ears::None,
                belly: None,
                head_shape: Some(cotton),
                arm_shape: Some(nubs),
                marks: Some(nose),
                front: Some(tent),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.6, 0.2),
                    mouth_h: -5.2,
                    ..FACE
                },
                foot: if p.cut < 48 { (0.0, 0.0) } else { (2.6, 1.6) },
                foot_tones: Tones::ACCENT,
                snack: Snack::Berry,
                job: Job::Book,
                ..Critter::default()
            }
        }),
        Clip::new("leaftent", false, 10, 160, |i, _| Pose {
            fill: cue(i),
            eyes: match i {
                4 | 9 => Eyes::Happy,
                6 => Eyes::Closed,
                _ => Eyes::Open,
            },
            look: ([0, 0, 0, 0, 0, -1, 0, 1, 0, 0][i], i32::from(i > 3) - 1),
            mouth: match i {
                0..=3 if i % 2 == 0 => Mouth::Oh,
                0..=3 => Mouth::Chew,
                _ => Mouth::Laugh,
            },
            head: (0.0, if i < 4 && i % 2 == 1 { 1.0 } else { 0.0 }),
            stretch: [1.0, 1.0, 1.0, 1.0, 0.9, 0.94, 1.0, 1.0, 1.06, 1.0][i],
            fx: match i {
                4 => Fx::TapLines(0),
                8 | 9 => Fx::Sparkle(i as u8),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(4, 240), (5, 420), (6, 120), (7, 420), (9, 420)]),
    );
    // Its brown is the dark green of the leaf's veins.
    alubia.palette[DARK as usize - 1] = 0x4d8a48;
    alubia
}

// Timpano: a tiny bat with ears like two harps, always listening.

fn timpano() -> Pet {
    fn harps(c: &mut Canvas, r: &Rig) {
        let up = r.pose.ears;
        for s in [-1.0, 1.0] {
            let long = 10.6 + up.min(0.0) * 2.2 + up.max(0.0) * 0.6;
            let tilt = s * (0.34 - up * 0.1 + (-up).max(0.0) * 0.3) + r.pose.sway * 0.03;
            let (x, y) = r.on_head(s * (7.2 + (-up).max(0.0) * 2.0), 4.4 + long * 0.84, -0.2);
            let mut m = Canvas::new();
            m.blob(x, y, 6.6, long, 1.65, tilt, Tones::BODY);
            let mut inner = Canvas::new();
            inner.blob(x, y + 0.8, 4.4, long - 2.6, 1.65, tilt, Tones::flat(ACCENT));
            for i in 0..5 {
                let row = (y + 6.4 - i as f32 * 3.0).round() as i32;
                for k in 0..48 {
                    if inner.get(k, row) != 0 {
                        inner.set(k, row, ACCENT_SHADE);
                    }
                }
            }
            m.inside(&inner);
            c.over(&m, Edge::Line(SHADE));
        }
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        let mut m = Canvas::new();
        m.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k,
            r.head.n,
            0.0,
            Tones::BODY,
        );
        c.over(&m, Edge::Line(SHADE));
    }
    /// Short wings held open, like somebody about to conduct.
    fn wing(c: &mut Canvas, r: &Rig, s: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if let (Arm::Mouth | Arm::Hold, Some(q)) = (arm, hand) {
            return c.blob(q.0, q.1, 2.0, 1.8, 2.0, 0.0, Tones::BODY);
        }
        let q = match arm {
            Arm::Up => r.at(s * 16.0, 25.0),
            Arm::Wave(k) => r.at(s * (16.6 + k), 23.0 - k.abs() * 2.0),
            Arm::Out => r.at(s * 19.0, 15.0),
            Arm::Point => r.at(s * 19.0, 19.0),
            Arm::Tap(k) => r.at(s * 15.0, 17.0 - k * 4.0),
            Arm::Hip => r.at(s * 14.0, 9.6),
            _ => r.at(s * 15.4, 13.0 + r.pose.sway),
        };
        let (top, hem) = (r.at(s * 4.0, 11.0), r.at(s * 4.4, 3.4));
        let out = (q.0 - s * 0.6, q.1 + 7.6);
        let mid = ((out.0 + hem.0) * 0.5, (out.1 + hem.1) * 0.5 + 0.6);
        let dip = |a: (f32, f32), b: (f32, f32)| ((a.0 + b.0) * 0.5, (a.1 + b.1) * 0.5 - 2.4);
        c.poly(
            &[top, q, out, dip(out, mid), mid, dip(mid, hem), hem],
            SHADE,
        );
        c.limb(q, mid, 0.55, 0.5, Tones::flat(BASE));
        c.limb(top, q, 1.5, 1.4, Tones::BODY);
    }
    fn echo(c: &mut Canvas, r: &Rig) {
        let arc = |c: &mut Canvas, x: i32, tall: i32, color: u8| {
            let mut m = Canvas::new();
            for j in -tall..=tall {
                m.set(x - i32::from(j.abs() == tall), 26 + j, color);
            }
            c.over(&m, Edge::Line(LINE));
        };
        let note = |c: &mut Canvas, x: i32, y: i32| {
            let mut m = Canvas::new();
            put(&mut m, x, y, &["  yy", "  y ", "  y ", "yyy ", "yyy "]);
            c.over(&m, Edge::Line(LINE));
        };
        match act(r) {
            2 => arc(c, 36, 2, SKY),
            3 => {
                arc(c, 36, 2, SKY);
                arc(c, 40, 4, SKY);
            }
            4 => {
                arc(c, 36, 2, SKY);
                arc(c, 40, 4, SKY);
                arc(c, 44, 6, SKY);
            }
            7 => arc(c, 43, 3, GOLD),
            8 => {
                arc(c, 38, 2, GOLD);
                note(c, 41, 21);
            }
            9 => note(c, 35, 17),
            10 => note(c, 34, 12),
            _ => {}
        }
    }
    pet(
        "timpano",
        [
            0x243f3d, 0x8fb0a8, 0x638c8b, 0xadc6bb, 0xe6f2ec, 0xb8dcd3, 0xf2937e, 0xd1656a,
            0xf4d774,
        ],
        Critter {
            head: part(10.8, 7.8, 2.2, 16.6),
            body: part(6.6, 6.0, 2.1, 7.4),
            ears: Ears::None,
            belly: Some((4.4, 4.0, 6.8)),
            head_shape: Some(harps),
            arm_shape: Some(wing),
            front: Some(echo),
            face: Face {
                eye_at: (5.4, 0.0),
                mouth_h: -4.0,
                muzzle: Some((4.0, 2.8, -4.0)),
                ..FACE
            },
            behind: Some(|c, r| shins(c, r, 3.8)),
            foot: (2.6, 1.6),
            foot_x: 3.8,
            snack: Snack::Seed,
            job: Job::Laptop,
            ..Critter::default()
        },
        Clip::new("echoping", false, 10, 150, |i, _| Pose {
            fill: cue(i),
            dx: -8.0,
            turn: 0.7,
            look: (i32::from(i > 0), 0),
            ears: [-0.6, 0.4, 0.4, 0.4, 1.0, 1.0, 1.0, 0.6, 0.6, 0.2][i],
            lean: [-1.0, 2.0, 2.0, 2.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0][i],
            mouth: match i {
                1..=3 => Mouth::Oh,
                0 | 4..=6 => Mouth::Small,
                _ => Mouth::Laugh,
            },
            eyes: match i {
                0 | 2 => Eyes::Closed,
                4..=7 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            sway: if i % 2 == 0 { 0.6 } else { -0.6 },
            arms: match i {
                9 => (Arm::Up, Arm::Up),
                _ => (Arm::Hip, Arm::Hip),
            },
            ..Pose::default()
        })
        .hold(&[(4, 320), (5, 400), (9, 420)]),
    )
}

// Luego: a sloth with moss on its head and arms that reach the floor.

fn luego() -> Pet {
    fn face(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -1.4, 0.7);
        m.blob(x, y, r.w(10.6), 6.8, 2.3, 0.0, Tones::BELLY);
        for s in [-1.0, 1.0] {
            m.limb(
                r.on_head(s * 6.0, 0.4, 0.9),
                r.on_head(s * 11.4, -3.0, 0.7),
                3.0,
                1.8,
                Tones::flat(ACCENT),
            );
        }
        c.inside(&m);
    }
    fn moss(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        for (x, h, q) in [
            (-6.0, 7.4, 3.0),
            (-2.0, 8.8, 3.0),
            (2.6, 8.8, 3.0),
            (6.4, 7.2, 2.8),
        ] {
            let (x, y) = r.on_head(x, h, 0.0);
            m.blob(x, y, q, q * 0.72, 2.0, 0.0, Tones::flat(EXTRA));
        }
        c.over(&m, Edge::Line(SHADE));
        let (x, y) = px(r.on_head(4.6, 10.6 + r.pose.ears.max(0.0), 0.0));
        let mut f = Canvas::new();
        put(&mut f, x - 2, y - 2, &[" pp ", "pyyp", "pyyp", " pp "]);
        c.over(&f, Edge::Line(LINE));
        let a = act(r);
        if a >= 8 {
            // Your own hand comes up for the high five.
            let mut g = Canvas::new();
            put(
                &mut g,
                38,
                [24, 16, 8][a - 8],
                &[
                    " w w w ", " w w w ", " wwwww ", "wwwwwww", "wwwwwww", " wwwwww", "  wwww ",
                ],
            );
            c.over(&g, Edge::Line(LINE));
        }
        if a == 10 {
            let mut z = Canvas::new();
            put(
                &mut z,
                33,
                1,
                &["  y  ", " yyy ", "yywyy", " yyy ", "  y  "],
            );
            c.over(&z, Edge::Line(LINE));
        }
    }
    /// Long arms that bend outwards; three claws at the end.
    fn arms(c: &mut Canvas, r: &Rig, s: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(s * 7.0, 14.4);
        let k = act(r) as f32 / 10.0;
        let (elbow, q) = match (arm, hand) {
            (Arm::Hold | Arm::Mouth, Some(q)) => (r.at(s * 14.0, 9.0), q),
            (Arm::Up, _) => (r.at(s * 17.4, 22.0), r.at(s * 16.4, 35.0)),
            (Arm::Wave(w), _) => (
                r.at(s * 17.0, 18.0),
                r.at(s * (18.6 + w * 1.4), 31.0 - w.abs()),
            ),
            (Arm::Point, _) => (r.at(s * 14.0, 15.0), r.at(s * 20.6, 21.0)),
            (Arm::Out, _) if act(r) > 0 => (
                r.at(s * (16.6 + k), 8.0 + k * 10.0),
                r.at(s * (17.0 + sin(k * 3.1) * 2.4 - k * 3.4), 4.6 + k * 25.0),
            ),
            (Arm::Out, _) => (r.at(s * 14.0, 14.0), r.at(s * 20.6, 11.0)),
            (Arm::Tap(h), _) => (r.at(s * 16.0, 13.0), r.at(s * 14.4, 19.0 - h * 4.0)),
            (Arm::Hip, _) => (r.at(s * 17.6, 10.0), r.at(s * 9.4, 6.0)),
            _ => (
                r.at(s * 16.4, 11.4),
                r.at(s * (16.0 + r.pose.sway * 0.4), 4.6),
            ),
        };
        c.curve(&[from, elbow, q], 2.8, 2.5, Tones::BODY);
        let up = q.1 < elbow.1 - 2.0;
        let (x, y) = px(q);
        if matches!(arm, Arm::Tap(_)) {
            c.blob(q.0, q.1, 3.6, 3.4, 2.0, 0.0, Tones::BODY);
            c.blob(q.0, q.1 + 0.6, 1.6, 1.3, 2.0, 0.0, Tones::flat(BLUSH));
        }
        for i in [-2, 0, 2] {
            for j in 2..5 {
                c.set(x + i, if up { y - j } else { y + j - 1 }, BELLY);
            }
        }
    }
    pet(
        "luego",
        [
            0x2f3f20, 0x9fae78, 0x6b8e58, 0xc1c292, 0xf4edd4, 0xd3d4b5, 0x8a6a4f, 0x6d442f,
            0x7fb85a,
        ],
        Live(|p| {
            brace(p);
            let mut c = Critter {
                head: part(13.4, 9.2, 2.4, 21.6),
                body: part(9.6, 8.6, 2.2, 9.4),
                ears: Ears::None,
                arm_shape: Some(arms),
                marks: Some(face),
                front: Some(moss),
                face: Face {
                    nose: Nose::Triangle,
                    eye: (4, 4),
                    eye_at: (6.2, 0.4),
                    mouth_h: -4.8,
                    ..FACE
                },
                snack: Snack::Leaf,
                job: Job::Seedling,
                ..Critter::default()
            };
            if p.cut < 48 {
                // Only the face shows over the edge.
                (c.arm, c.arm_shape) = (0.0, None);
            }
            c
        }),
        Clip::new("slowfive", false, 10, 260, |i, _| Pose {
            fill: cue(i),
            dx: -5.0,
            arms: (Arm::Rest, Arm::Out),
            eyes: match i {
                3 => Eyes::Closed,
                2 | 4 | 5 => Eyes::Half,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: (i32::from(i > 5), -i32::from(i > 5)),
            mouth: if i == 9 { Mouth::Laugh } else { Mouth::Smile },
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0][i]),
            ..Pose::default()
        })
        .hold(&[(9, 600)]),
    )
}

// Cromo: a chameleon that changes colour with what it is doing, and never matches anything.

fn cromo() -> Pet {
    /// Where a stripe starts and ends.
    type Stripe = ((f32, f32), (f32, f32));
    /// The colour of its stripes in this pose.
    fn mood(r: &Rig) -> u8 {
        match (r.pose.eyes, r.pose.prop) {
            _ if r.head.h < 12.0 => SKY, // Asleep.
            (_, Prop::Job(_)) => EXTRA,
            (Eyes::Happy | Eyes::Star | Eyes::Wink, _) => GOLD,
            (Eyes::Cross | Eyes::Worried | Eyes::Heart, _) => HEART,
            (Eyes::Wide | Eyes::Dizzy, _) => EXTRA,
            _ => ACCENT,
        }
    }
    fn bands(m: &mut Canvas, r: &Rig, list: &[Stripe]) {
        for (i, &(a, b)) in list.iter().enumerate() {
            let color = match act(r) {
                2..=5 => [BELLY, HEART, GOLD, SKY][act(r) - 2],
                7.. => [HEART, GOLD, SKY][i % 3],
                _ => mood(r),
            };
            m.limb(a, b, 1.5, 1.1, Tones::flat(color));
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let (b, k) = (r.body, r.pose.stretch);
        let (x, y) = r.at(-4.0, b.h);
        // A ridge of little teeth along the arched back.
        for i in 0..if r.pose.cut < 48 { 0 } else { 3 } {
            let a = -0.62 + i as f32 * 0.32;
            let at = |a: f32, q: f32| (x + sin(a) * (b.rx + q), y - cos(a) * (b.ry + q) * k);
            c.poly(&[at(a - 0.2, -1.6), at(a, 3.4), at(a + 0.2, -1.6)], SHADE);
        }
        let mut m = Canvas::new();
        m.blob(x, y, r.w(b.rx), b.ry * k, b.n, 0.0, Tones::BODY);
        let mut s = Canvas::new();
        let up = |x: f32| (r.at(x, b.h + b.ry), r.at(x - 1.0, b.h - 4.0));
        bands(&mut s, r, &[up(-11.6), up(-7.0), up(-2.4)]);
        m.inside(&s);
        c.over(&m, Edge::Melt);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        if r.head.h > 12.0 {
            shins(c, r, 4.8);
        }
        // Rolled up like a cinnamon bun and held high.
        let s = r.pose.sway;
        let (x, y) = r.at(-14.0 + s * 0.8, 23.4);
        c.curve(
            &[
                r.at(-9.0, 4.4),
                r.at(-16.0, 6.0),
                r.at(-19.6 + s * 0.4, 13.0),
                (x - 4.6, y + 1.0),
            ],
            3.2,
            1.8,
            Tones::BODY,
        );
        c.blob(x, y, 6.4, 6.4, 2.0, 0.0, Tones::BODY);
        let at = |k: f32| {
            let a = 2.0 + k * TAU * 1.3;
            let q = 6.6 - k * 5.0;
            (x + cos(a) * q, y + sin(a) * q)
        };
        c.blob(x, y, 2.4, 2.4, 2.0, 0.0, Tones::flat(mood(r)));
        let mut line = Canvas::new();
        for i in 0..30 {
            line.limb(
                at(i as f32 / 30.0),
                at((i + 1) as f32 / 30.0),
                0.55,
                0.55,
                Tones::flat(LINE),
            );
        }
        c.inside(&line);
    }
    fn casque(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        let up = r.pose.ears;
        let mut m = Canvas::new();
        m.limb(
            r.on_head(-1.0, 3.0, 0.0),
            r.on_head(-6.4, 11.4 + up, -0.2),
            7.0,
            2.4,
            Tones::BODY,
        );
        m.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k,
            r.head.n,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
        let mut s = Canvas::new();
        bands(
            &mut s,
            r,
            &[(r.on_head(-11.6, 9.4, -0.2), r.on_head(-3.4, 11.0, 0.0))],
        );
        m.inside(&s);
        c.over(&m, Edge::Melt);
    }
    fn turrets(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let mut m = Canvas::new();
            let (x, y) = r.on_head(s * 6.0, 1.6, 1.0);
            m.blob(x, y, 4.4, 4.4, 2.0, 0.0, Tones::flat(BELLY));
            c.over(&m, Edge::Line(SHADE));
        }
    }
    fn mitten(c: &mut Canvas, r: &Rig, side: f32, a: Arm, hand: Option<(f32, f32)>) {
        if side < 0.0 && !matches!(a, Arm::Hold | Arm::Mouth) {
            return; // That hand would cover the stripes or the tail.
        }
        // The head leans to the right, so that hand reaches further.
        let far = if side > 0.0 && !matches!(a, Arm::Rest | Arm::Hip | Arm::Hold | Arm::Mouth) {
            if act(r) > 0 {
                3.0
            } else {
                5.0
            }
        } else {
            0.0
        };
        let q = arm(c, r, side, hand.map(|q| (q.0 + far, q.1)), 1.9, Tones::BODY);
        for i in [-1.4, 1.4] {
            c.blob(q.0 + i, q.1 - 0.4, 1.5, 2.3, 2.0, 0.0, Tones::BODY);
        }
    }
    /// In its signature clip the whole animal tries on colours.
    fn disguise(c: &mut Canvas, r: &Rig) {
        let to = match act(r) {
            2 => [ACCENT, ACCENT_SHADE, GOLD],
            3 => [GOLD, ACCENT, BELLY],
            4 => [SKY, EXTRA, BELLY],
            5 => [HEART, ACCENT_SHADE, BLUSH],
            _ => return,
        };
        for y in 0..48 {
            for x in 0..48 {
                match c.get(x, y) {
                    BASE => c.set(x, y, to[0]),
                    SHADE => c.set(x, y, to[1]),
                    LIGHT => c.set(x, y, to[2]),
                    _ => {}
                }
            }
        }
    }
    fn build(p: &mut Pose) -> Critter {
        brace(p);
        let mut c = Critter {
            head: part(11.0, 8.4, 2.3, 18.4),
            body: part(12.0, 7.4, 2.2, 9.4),
            ears: Ears::None,
            belly: None,
            head_shape: Some(casque),
            body_shape: Some(body),
            arm_shape: Some(mitten),
            behind: Some(tail),
            marks: Some(turrets),
            front: Some(disguise),
            face: Face {
                nose: Nose::None,
                eye: (4, 4),
                eye_at: (6.0, 1.6),
                mouth_h: -4.6,
                blush: false,
                ..FACE
            },
            foot: (3.4, 1.8),
            snack: Snack::Seed,
            job: Job::Paint,
            ..Critter::default()
        };
        if p.cut < 48 {
            c.foot = (0.0, 0.0);
            peek(p, 3.0);
        }
        if p.curl {
            settle(&mut c, p, 1.0);
            c.body.h = c.body.ry - 0.4;
        }
        p.head.0 += 7.0;
        c
    }
    pet(
        "cromo",
        [
            0x194421, 0x7fd65c, 0x16b45d, 0xbce671, 0xeefbd0, 0xc5e3b6, 0xff8a3c, 0xd85e3b,
            0x8f6fe0,
        ],
        Live(build),
        Clip::new("colourslip", false, 10, 190, |i, _| Pose {
            fill: cue(i),
            look: (
                [1, -1, 1, -1, 1, 0, 0, 0, 0, 0][i],
                [0, 0, 0, 0, 0, 1, 1, 0, 0, 0][i],
            ),
            eyes: match i {
                5 | 6 => Eyes::Wide,
                7 => Eyes::Half,
                8 => Eyes::Half,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            stretch: [1.0, 0.94, 1.0, 0.94, 1.0, 1.0, 1.0, 1.04, 1.04, 1.0][i],
            arms: if (7..9).contains(&i) {
                (Arm::Rest, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            head: (
                [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, -1.0, 0.0][i],
                if (7..9).contains(&i) { 1.0 } else { 0.0 },
            ),
            mouth: match i {
                0..=4 => Mouth::Small,
                5 | 6 => Mouth::Oh,
                7 | 8 => Mouth::Flat,
                _ => Mouth::Laugh,
            },
            sway: if i % 2 == 0 { 0.5 } else { -0.5 },
            ..Pose::default()
        })
        .hold(&[(5, 260), (7, 300), (8, 300), (9, 420)]),
    )
}

// Desvelo: a bushbaby, half of whose face is eyes.

fn desvelo() -> Pet {
    /// How folded each ear is: 0 open, 1 crumpled.
    fn fold(r: &Rig, side: f32) -> f32 {
        let own = match (act(r), side < 0.0) {
            (2, true) | (4, false) => 0.5,
            (3..=8, true) | (5..=8, false) => 1.0,
            (9, _) => 0.4,
            _ => 0.0,
        };
        f32::max(own, (-r.pose.ears).max(0.0) * 0.5)
    }
    fn ears(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let (f, up) = (fold(r, s), r.pose.ears.max(0.0));
            let (x, y) = r.on_head(s * (11.2 + f * 0.6), 8.4 - f * 4.6 + up, -0.3);
            let tilt = s * (0.6 + f * 0.7 - up * 0.2);
            let long = 8.2 - f * 3.6;
            let mut m = Canvas::new();
            m.blob(x, y, 5.0 - f * 1.4, long, 2.1, tilt, Tones::BODY);
            let mut inner = Canvas::new();
            inner.blob(
                x,
                y + 0.4,
                3.2 - f * 1.4,
                long - 2.0,
                2.1,
                tilt,
                Tones::flat(BLUSH),
            );
            // Paper folds across the ear.
            for i in -1..=1 {
                let row = (y + i as f32 * 3.0).round() as i32;
                for k in 0..48 {
                    if inner.get(k, row) != 0 {
                        inner.set(k, row, SHADE);
                    }
                }
            }
            m.inside(&inner);
            c.over(&m, Edge::Melt);
        }
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        let mut m = Canvas::new();
        m.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k,
            r.head.n,
            0.0,
            Tones::BODY,
        );
        c.over(&m, Edge::Line(SHADE));
    }
    fn rings(c: &mut Canvas, r: &Rig) {
        let shut = matches!(
            r.pose.eyes,
            Eyes::Closed | Eyes::Happy | Eyes::Star | Eyes::Heart | Eyes::Dizzy
        );
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -5.4, 1.0);
        m.blob(x, y, 4.0, 3.2, 2.0, 0.0, Tones::BELLY);
        for s in [-1.0, 1.0] {
            let (x, y) = r.on_head(s * 5.8, 0.2, 1.0);
            m.blob(
                x,
                y,
                5.2,
                5.2,
                2.0,
                0.0,
                Tones::flat(if shut { BELLY } else { ACCENT }),
            );
        }
        c.inside(&m);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        if r.pose.cut < 48 {
            return;
        }
        let s = r.pose.sway;
        let pts = [
            r.at(3.0, 4.0),
            r.at(11.0, 2.8),
            r.at(17.4, 5.0),
            r.at(19.6 + s * 0.6, 11.0),
            r.at(18.4 + s, 16.0),
        ];
        c.curve(&pts, 1.7, 1.5, Tones::BODY);
        c.blob(
            pts[4].0,
            pts[4].1 + 0.4,
            2.6,
            3.6,
            2.0,
            -0.2,
            Tones::flat(EXTRA),
        );
        // Long back legs, folded like springs.
        for s in [-1.0, 1.0] {
            let (x, y) = r.at(s * 6.4, 5.4);
            c.blob(x, y, 3.2, 3.8, 2.0, 0.0, Tones(SHADE, SHADE, BASE));
        }
    }
    fn fingers(c: &mut Canvas, r: &Rig, side: f32, a: Arm, hand: Option<(f32, f32)>) {
        // Raised hands come out under the ears, never over an eye.
        let hand = match a {
            Arm::Up => Some(r.at(side * 17.4, 23.0)),
            Arm::Wave(k) => Some(r.at(side * (17.4 + k), 23.0 - k.abs())),
            Arm::Tap(k) => Some(r.at(side * 14.6, 15.0 - k * 4.0)),
            _ => hand,
        };
        let q = arm(c, r, side, hand, 1.5, Tones::BODY);
        let up = if q.1 < r.at(0.0, r.body.h + 6.0).1 {
            -1.0
        } else {
            1.0
        };
        for i in [-2.0, 0.0, 2.0] {
            c.limb(q, (q.0 + i, q.1 + up * 2.4), 0.9, 0.9, Tones::flat(BASE));
        }
        if matches!(a, Arm::Tap(_)) {
            c.blob(q.0, q.1, 2.8, 2.8, 2.0, 0.0, Tones::BODY);
            c.blob(q.0, q.1 + 0.6, 1.2, 1.0, 2.0, 0.0, Tones::flat(BLUSH));
        }
    }
    pet(
        "desvelo",
        [
            0x3e3449, 0xc9b4d2, 0x9d90b5, 0xe4cce3, 0xfbf2f8, 0xe6d1e8, 0xf0a23c, 0xd0752c,
            0x7f5a4a,
        ],
        Critter {
            head: part(12.4, 9.6, 2.35, 20.4),
            body: part(6.8, 6.8, 2.1, 8.4),
            ears: Ears::None,
            belly: Some((4.4, 4.6, 7.6)),
            head_shape: Some(ears),
            arm_shape: Some(fingers),
            behind: Some(tail),
            marks: Some(rings),
            face: Face {
                eye: (6, 6),
                eye_at: (5.8, 0.2),
                mouth_h: -6.4,
                blush: false,
                ..FACE
            },
            foot: (4.0, 1.7),
            foot_x: 5.4,
            snack: Snack::Seed,
            job: Job::Laptop,
            ..Critter::default()
        },
        Clip::new("earfold", false, 10, 150, |i, _| Pose {
            fill: cue(i),
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -8.0, -10.0, -5.0, 0.0][i],
            stretch: [1.0, 1.0, 1.0, 1.0, 0.92, 0.82, 1.12, 1.06, 1.04, 0.94][i],
            hang: (6..9).contains(&i),
            eyes: match i {
                4..=8 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: (
                [0, -1, -1, 1, 0, 0, 0, 0, 0, 0][i],
                if i == 5 { -1 } else { 0 },
            ),
            mouth: match i {
                6..=8 => Mouth::Oh,
                9 => Mouth::Laugh,
                _ => Mouth::Small,
            },
            arms: if (6..9).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            sway: [0.0, 0.0, 0.5, 0.0, -0.5, 0.0, 1.0, -1.0, 1.0, 0.0][i],
            fx: if i == 9 { Fx::Dust(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(5, 300), (7, 200), (9, 420)]),
    )
}

// Parasol: a red squirrel that carries its own umbrella: its tail.

fn parasol() -> Pet {
    /// The tail, with a pale lining on the side of the head.
    fn canopy(c: &mut Canvas, pts: &[(f32, f32)], lining: &[(f32, f32)]) {
        c.curve(pts, 4.0, 6.0, Tones::BODY);
        let mut m = Canvas::new();
        m.curve(lining, 2.0, 4.4, Tones::ACCENT);
        c.inside(&m);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        if r.head.h < 12.0 {
            // Asleep the umbrella becomes a blanket.
            let pts = [
                r.at(-10.0, 5.0),
                r.at(-17.0, 8.0),
                r.at(-13.0, 17.0),
                r.at(-1.0, 20.0),
                r.at(9.0, 18.0),
            ];
            let low: Vec<_> = pts.iter().map(|q| (q.0 + 1.0, q.1 + 3.0)).collect();
            c.limb(
                r.at(-8.0, 9.0),
                r.at(4.0, 14.0),
                4.0,
                4.0,
                Tones::flat(ACCENT),
            );
            canopy(c, &pts, &low);
            // No lonely pixel on the very top of the curve.
            for y in 1..48 {
                for x in 0..48 {
                    if [(0, -1), (-1, 0), (1, 0)]
                        .iter()
                        .all(|d| c.get(x + d.0, y + d.1) == 0)
                    {
                        c.set(x, y, 0);
                    }
                }
            }
            return;
        }
        let s = r.pose.sway;
        let p = |x: f32, h: f32, k: f32| r.at(x + s * k, h);
        let pts = [
            p(-2.0, 4.0, 0.0),
            p(-11.0, 5.0, 0.0),
            p(-15.0, 17.0, 0.3),
            p(-10.0, 30.0, 0.6),
            p(2.0, 35.0, 1.0),
            p(13.0, 32.0, 1.4),
        ];
        let low = [
            p(-3.0, 4.0, 0.0),
            p(-9.6, 6.0, 0.0),
            p(-12.0, 17.0, 0.3),
            p(-7.6, 27.0, 0.6),
            p(2.0, 31.0, 1.0),
            p(11.0, 28.6, 1.4),
        ];
        let (x, y) = r.on_head(0.0, r.head.ry + 3.4, 0.0);
        c.blob(x, y, 8.0, 6.4, 2.0, 0.0, Tones::flat(ACCENT));
        // Tufts of fur along the outside.
        for (x, h, u, v) in [
            (-19.0, 12.0, -21.0, 7.6),
            (-18.8, 21.0, -20.6, 17.0),
            (-15.2, 31.6, -18.2, 28.6),
            (14.0, 36.0, 18.8, 33.0),
        ] {
            c.poly(
                &[p(x, h + 2.0, 0.4), p(u, v, 0.4), p(x + 4.0, h - 3.0, 0.4)],
                BASE,
            );
        }
        canopy(c, &pts, &low);
    }
    fn head(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            let up = r.pose.ears;
            let tip = r.on_head(s * (8.4 - up * 0.6), 11.6 + up, -0.3);
            let mut m = Canvas::new();
            m.poly(
                &[
                    r.on_head(s * 2.8, 6.0, -0.2),
                    tip,
                    r.on_head(s * 10.0, 4.0, -0.2),
                ],
                BASE,
            );
            m.poly(
                &[
                    r.on_head(s * 5.0, 6.0, -0.2),
                    (tip.0 - s * 0.4, tip.1 + 3.0),
                    r.on_head(s * 8.4, 5.0, -0.2),
                ],
                BLUSH,
            );
            // Tufts.
            m.limb(
                tip,
                (tip.0 + s * 0.8, tip.1 - 2.6),
                1.0,
                0.7,
                Tones::flat(SHADE),
            );
            c.over(&m, Edge::Melt);
        }
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * k,
            r.head.n,
            0.0,
            Tones::BODY,
        );
    }
    fn cheeks(c: &mut Canvas, r: &Rig) {
        for s in [-1.0, 1.0] {
            spot(c, r, s * 5.6, -5.4, 5.6, 4.0, BELLY);
        }
    }
    /// Cream paws. The tapping one stays beside the face, clear of the eye.
    fn paws(c: &mut Canvas, r: &Rig, side: f32, a: Arm, hand: Option<(f32, f32)>) {
        if let Arm::Tap(k) = a {
            let q = r.at(side * 17.0, 15.0 - k * 4.0);
            c.limb(r.at(side * 8.6, 7.6), q, 1.9, 1.9, Tones::BODY);
            c.blob(q.0, q.1, 3.2, 3.2, 2.0, 0.0, Tones::BELLY);
            return;
        }
        let q = arm(c, r, side, hand, 1.8, Tones::BODY);
        c.blob(q.0, q.1, 2.2, 2.2, 2.0, 0.0, Tones::BELLY);
    }
    fn acorn(c: &mut Canvas, x: i32, y: i32) {
        let mut m = Canvas::new();
        m.stamp(
            x - 3,
            y - 3,
            &["  dd  ", " dddd ", "dddddd", " aaaa ", " aaaA ", "  aA  "],
            &[('d', DARK), ('a', GOLD), ('A', ACCENT_SHADE)],
        );
        c.over(&m, Edge::Line(LINE));
    }
    fn heap(c: &mut Canvas, x: i32, big: bool) {
        let mut m = Canvas::new();
        let y = GROUND as i32;
        if big {
            put(
                &mut m,
                x - 5,
                y - 4,
                &["   dddd   ", " dddddddd ", "dddddddddd", "dddddddddd"],
            );
        } else {
            put(&mut m, x - 4, y - 2, &["  dddd  ", "dddddddd"]);
        }
        c.over(&m, Edge::Line(LINE));
    }
    fn stash(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let a = act(r);
        if a == 0 {
            if p.arms == (Arm::Hold, Arm::Hold) && p.prop == Prop::None {
                let (x, y) = px(r.at(p.turn, 7.0));
                acorn(c, x, y);
            }
            return;
        }
        match a {
            1 => {
                let (x, y) = px(r.at(0.0, 7.0));
                acorn(c, x, y);
            }
            2 => {
                acorn(c, 40, 39);
                heap(c, 40, false);
            }
            _ => heap(c, 40, true),
        }
        if (5..=6).contains(&a) {
            heap(c, 20, a == 6);
        }
        for i in 0..3 {
            let since = a as i32 - 7 - i;
            if since >= 0 {
                acorn(c, 8 + i * 11, if since == 0 { 33 } else { 40 });
            }
        }
    }
    fn build(p: &mut Pose) -> Critter {
        brace(p);
        let calm = p.arms == (Arm::Rest, Arm::Rest) && p.cut == 48 && p.fill == 0.0;
        if calm {
            p.arms = (Arm::Hold, Arm::Hold);
        }
        let mut c = Critter {
            head: part(11.4, 8.6, 2.2, 18.0),
            body: part(7.6, 7.2, 2.2, 7.8),
            ears: Ears::None,
            belly: Some((5.0, 5.4, 7.4)),
            head_shape: Some(head),
            arm_shape: Some(paws),
            behind: Some(tail),
            marks: Some(cheeks),
            front: Some(stash),
            face: Face {
                eye_at: (5.8, 0.4),
                mouth_h: -4.0,
                ..FACE
            },
            foot_x: 4.4,
            paw: BELLY,
            snack: Snack::Seed,
            job: Job::Abacus,
            ..Critter::default()
        };
        if p.curl {
            settle(&mut c, p, 1.0);
            c.front = None;
            c.body = part(12.0, 7.0, 2.2, 6.6);
        }
        peek(p, 4.0);
        p.head.0 += 2.0;
        c
    }
    pet(
        "parasol",
        [
            0x41120d, 0xd86c48, 0xaf4441, 0xe48f5b, 0xfff0dc, 0xead1be, 0xf4b46a, 0xdb8443,
            0x7fb35e,
        ],
        Live(build),
        Clip::new("acornstash", false, 10, 170, |i, _| Pose {
            fill: cue(i),
            dx: [0.0, 1.0, 0.0, -2.0, -3.0, -3.0, -3.0, -3.0, -3.0, -3.0][i],
            lean: [0.0, 3.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 0.9, 0.94, 1.0, 0.86, 0.9, 1.0, 1.04, 1.04, 1.0][i],
            head: (0.0, [0.0, 2.0, 1.0, 0.0, 3.0, 2.0, 0.0, 0.0, 0.0, 0.0][i]),
            look: (
                [0, 1, 1, -1, 0, 0, -1, 0, 1, 0][i],
                [0, 1, 1, -1, 1, 1, 1, 1, 1, 0][i],
            ),
            arms: match i {
                0 | 4 | 5 => (Arm::Hold, Arm::Hold),
                1 | 2 => (Arm::Rest, Arm::Out),
                9 => (Arm::Up, Arm::Up),
                6..=8 => (Arm::Out, Arm::Out),
                _ => (Arm::Rest, Arm::Mouth),
            },
            eyes: match i {
                2 => Eyes::Happy,
                6 | 7 => Eyes::Wide,
                8 => Eyes::Star,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                3..=5 => Mouth::Small,
                6 | 7 => Mouth::Oh,
                _ => Mouth::Laugh,
            },
            sway: if i % 2 == 0 { 0.8 } else { -0.8 },
            fx: match i {
                3 => Fx::Question(1),
                4 | 5 => Fx::Dust(i as u8),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(3, 420), (9, 420)]),
    )
}
