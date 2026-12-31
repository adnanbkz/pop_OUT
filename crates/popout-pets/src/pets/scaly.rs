//! Sea pets, dinosaurs, dragons and everything that coils.

use crate::canvas::{ink::*, Canvas, Edge, Spot, Tones, WearSpot, CELL, GROUND, MID};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{put, Job, Snack};
use crate::math::{cos, sin, wave};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);

pub fn pets() -> Vec<Pet> {
    vec![
        mostacho(),
        norte(),
        canto(),
        charco(),
        sonriso(),
        volante(),
        atisbo(),
        fanfo(),
        mazo(),
        pliego(),
        ascua(),
        meandro(),
        siseo(),
        asomo(),
        tomo(),
    ]
}

// Helpers.

/// Changes a pose to suit a pet and picks which of its bodies draws it. `true` looks the other way.
type Pick = fn(&mut Pose) -> (usize, bool);

/// A pet with more than one body: standing, lying down, rolled up.
struct Cast(Vec<Critter>, Pick);

impl Model for Cast {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut p = *pose;
        let (body, flip) = (self.1)(&mut p);
        let c = self.0[body].draw(&p);
        if !flip {
            return c;
        }
        let mut m = Canvas::new();
        let n = CELL as i32;
        for i in 0..n * n {
            m.set(n - 1 - i % n, i / n, c.get(i % n, i / n));
        }
        m.spot = c.spot.map(|s| Spot {
            x: CELL as f32 - s.x,
            eyes: s.eyes.map(|(x, y, gap)| (CELL as f32 - x, y, gap)),
            ..s
        });
        m.wear = match c.wear {
            WearSpot::Same => WearSpot::Same,
            WearSpot::Hidden => WearSpot::Hidden,
            WearSpot::At(s) => WearSpot::At(s.mirrored()),
        };
        m
    }
}

fn pet(id: &'static str, colors: Colors, model: impl Model + 'static, signature: Clip) -> Pet {
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(model),
        signature,
        extra: vec![],
    }
}

/// Poses of a signature clip carry their frame number in `fill`, above anything a session can reach.
fn scene(i: usize) -> f32 {
    10.0 + i as f32
}

fn act(p: &Pose) -> Option<usize> {
    (10.0..100.0)
        .contains(&p.fill)
        .then(|| p.fill as usize - 10)
}

/// For pets whose head is not in the middle: moves the head there and keeps the job for `desk`.
fn off_centre(p: &mut Pose, x: f32) {
    p.turn *= 0.5;
    if !p.curl {
        p.head.0 += x;
    }
    if let Prop::Job(f) = p.prop {
        p.prop = Prop::None;
        p.fill = 100.0 + f32::from(f);
    }
}

/// Draws the job in front of a pet that went through `off_centre`.
fn desk(c: &mut Canvas, r: &Rig, job: Job, x: f32, h: f32) {
    if r.pose.fill >= 100.0 {
        let (x, y) = r.at(x, h);
        let f = (r.pose.fill - 100.0) as u8;
        job.draw(c, x.round() as i32 - 5, y.round() as i32, f);
    }
}

/// Pets as wide as the frame squash less, or they would not fit in it.
fn firm(p: &mut Pose) {
    p.stretch = p.stretch.max(0.92);
    p.lean *= 0.5;
}

/// While a pet peeks, a tail whose root is out of sight must not show its tip alone.
fn hidden(r: &Rig, root: (f32, f32)) -> bool {
    r.pose.cut < CELL as i32 && root.1 > r.pose.cut as f32 - 2.0
}

/// Dust from running would land on top of what these pets stand in.
fn no_dust(p: &mut Pose) {
    if matches!(p.fx, Fx::Dust(_)) {
        p.fx = Fx::None;
    }
}

/// Leans the head away from a raised paw, so the paw has room to be seen.
fn make_room(p: &mut Pose) {
    if matches!(p.arms.1, Arm::Up | Arm::Wave(_)) {
        p.head.0 -= 3.6;
    }
}

/// Low pets have to rise further to be seen over an edge.
fn peek_higher(p: &mut Pose, by: f32) {
    if p.cut < CELL as i32 {
        p.dy -= by;
    }
}

/// A short leg from the body to the floor. `phase` 1 or -1 says which foot goes first.
fn leg(c: &mut Canvas, r: &Rig, x: f32, hip: f32, w: f32, phase: f32, t: Tones) {
    let p = r.pose;
    let swing = p.step * phase;
    let from = r.at(x, hip);
    let planted = p.step != 0.0 && !p.hang;
    let lift = if planted { p.dy.max(0.0) } else { p.dy };
    let y = GROUND + lift - w * 0.8 - swing.max(0.0) * 2.4 + if p.hang { 2.0 } else { 0.0 };
    let foot = (r.at(x, 0.0).0 + swing * 1.8, y);
    c.limb(from, foot, w, w * 0.9, t);
    c.blob(foot.0 + 0.6, foot.1, w * 1.25, w * 0.85, 2.2, 0.0, t);
}

/// A tail or neck with one clean shaded side; `curve` alone shades every bend and looks spotty.
fn tube(c: &mut Canvas, pts: &[(f32, f32)], r0: f32, r1: f32, t: Tones) {
    let mut a = Canvas::new();
    a.curve(pts, r0, r1, Tones::flat(t.1));
    let mut lit = Canvas::new();
    let up: Vec<_> = pts.iter().map(|p| (p.0 - 0.9, p.1 - 1.1)).collect();
    lit.curve(&up, r0, r1, Tones::flat(t.0));
    a.inside(&lit);
    c.over(&a, Edge::Melt);
}

/// Where a hand goes on a pet whose chest is at `x`, off the middle: `h` the shoulders, `w` half the head.
fn hand_at(r: &Rig, side: f32, arm: Arm, x: f32, h: f32, w: f32) -> (f32, f32) {
    // As far as a hand can go without leaving the frame.
    let reach = |x: f32| x.clamp(-19.6, 19.6);
    match arm {
        Arm::Rest => r.at(x + side * 4.0, 1.8),
        Arm::Hip => r.at(x + side * 6.0, h - 4.0),
        Arm::Out => r.at(x + side * (w - 1.0), h + 1.0),
        Arm::Up => r.at(reach(x + side * (w + 4.4)), r.head.h + 2.0),
        Arm::Wave(s) => r.at(
            reach(x + side * (w + 3.4)) + s * side,
            r.head.h + 1.0 + s * 2.0,
        ),
        Arm::Point => r.at(x + side * (w + 4.0), h + 5.0),
        Arm::Mouth => r.on_head(side * 4.0, -r.head.ry * 0.9, 0.8),
        Arm::Hold => r.at(x + side * 4.6, h - 3.0),
        Arm::Tap(s) => r.at(x + side * (w + 0.5), h + 5.0 - s * 4.0),
    }
}

/// An arm that ends where `hand_at` says. At the mouth only the paw shows, or it would cover the chin.
fn paw(c: &mut Canvas, from: (f32, f32), to: (f32, f32), arm: Arm, w: f32, t: Tones) {
    if arm == Arm::Mouth {
        c.blob(to.0, to.1, w * 1.2, w * 1.1, 2.0, 0.0, t);
    } else {
        c.limb(from, to, w, w * 1.1, t);
    }
}

// Mostacho: a walrus as vain as its moustache deserves.

fn mostacho() -> Pet {
    fn pear(c: &mut Canvas, r: &Rig) {
        let (w, h) = (r.head.rx, r.head.ry * r.pose.stretch);
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        c.blob(
            x,
            y + h * 0.3,
            r.w(w),
            h * 0.7,
            2.3,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
        c.blob(
            x,
            y - h * 0.26,
            r.w(w * 0.76),
            h * 0.74,
            2.1,
            0.0,
            Tones(BASE, BASE, LIGHT),
        );
    }
    /// Tips up when happy, down when not: the moustache is its mood.
    fn moustache(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            let at = |x: f32, h: f32| r.on_head(s * x, h - 0.6, 1.0);
            let mut tusk = Canvas::new();
            tusk.limb(at(5.0, -1.0), at(5.3, -7.6), 1.5, 0.9, Tones::flat(WHITE));
            c.over(&tusk, Edge::Line(LINE));
            // Combed sides stay up: first the left one, then the right.
            let combed = act(p).is_some_and(|i| i >= if s < 0.0 { 3 } else { 6 });
            let tip = 4.0 + p.ears * 2.6 + p.sway * 0.7 + if combed { 3.4 } else { 0.0 };
            let mut m = Canvas::new();
            m.curve(
                &[at(2.0, 0.4), at(7.0, -1.2), at(13.0, -0.4), at(17.4, tip)],
                2.7,
                0.9,
                Tones::flat(ACCENT),
            );
            let mut comb = Canvas::new();
            for k in [6.0, 10.0, 14.0] {
                comb.limb(
                    at(k - 1.4, -0.6),
                    at(k + 1.4, -2.6),
                    0.6,
                    0.6,
                    Tones::flat(ACCENT_SHADE),
                );
            }
            m.inside(&comb);
            c.over(&m, Edge::Line(LINE));
        }
        let mut nose = Canvas::new();
        let (x, y) = r.on_head(0.0, 2.2, 1.0);
        nose.blob(x, y, 3.0, 2.0, 2.4, 0.0, Tones::flat(LINE));
        nose.set(x as i32 - 1, y as i32 - 1, BLUSH);
        c.over(&nose, Edge::Melt);
    }
    /// Where the comb is in each frame of the signature.
    const COMB: [(f32, f32); 7] = [
        (-19.0, 4.0),
        (-6.0, 1.0),
        (-11.0, 1.0),
        (-16.0, 3.0),
        (6.0, 1.0),
        (11.0, 1.0),
        (16.0, 3.0),
    ];
    fn flipper(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * (r.head.rx - 3.0), r.head.h - 4.0);
        let to = match (arm, hand, act(r.pose)) {
            (Arm::Mouth, _, Some(i)) if i < 7 => r.on_head(COMB[i].0, COMB[i].1 - 3.0, 1.0),
            (Arm::Mouth, _, Some(_)) => r.on_head(side * 17.0, 1.0, 1.0),
            (Arm::Rest, ..) => r.at(side * (r.head.rx + 2.4), 4.0 + r.pose.sway.abs()),
            (Arm::Out, ..) => r.at(side * (r.head.rx + 2.0), r.head.h - 2.0),
            (_, Some(q), _) => q,
            (_, None, _) => r.at(side * (r.head.rx + 1.0), 7.0),
        };
        c.limb(from, to, 2.2, 2.7, Tones(SHADE, LINE, SHADE));
    }
    fn grooming(c: &mut Canvas, r: &Rig) {
        match act(r.pose) {
            Some(i) if i < 7 => {
                let (x, y) = r.on_head(COMB[i].0, COMB[i].1 + 2.0, 1.0);
                let art = &["#######", "#bbbbb#", "#b#b#b#", " # # # "];
                put(c, x as i32 - 3, y as i32 - 2, art);
            }
            Some(8) => {
                let (x, y) = r.on_head(5.0, -7.0, 1.0);
                let art = &["  w  ", "  w  ", "wwwww", "  w  ", "  w  "];
                put(c, x as i32 - 2, y as i32 - 2, art);
            }
            _ => {}
        }
    }
    let body = |head: Part, eye: f32| Critter {
        single: true,
        head,
        body: NO_BODY,
        ears: Ears::None,
        belly: None,
        head_shape: Some(pear),
        arm_shape: Some(flipper),
        arm_tones: Tones(SHADE, LINE, SHADE),
        face: Face {
            nose: Nose::None,
            eye_at: (6.0, eye),
            mouth_h: -6.0,
            ..FACE
        },
        foot: (4.2, 1.8),
        foot_x: 5.4,
        foot_tones: Tones(SHADE, SHADE, SHADE),
        snack: Snack::Fish,
        job: Job::Letters,
        marks: Some(moustache),
        front: Some(grooming),
        ..Critter::default()
    };
    pet(
        "mostacho",
        Colors {
            line: 0x47262e,
            base: 0xc48b8f,
            shade: 0xa06476,
            light: 0xd7a6a0,
            belly: 0xfadcd6,
            belly_shade: 0xe2bebe,
            accent: 0xf3dfae,
            accent_shade: 0xd8b382,
            extra: 0x6fa6c4,
        },
        Cast(
            vec![
                body(part(15.6, 16.0, 2.2, 17.0), 7.0),
                body(part(17.0, 12.4, 2.2, 13.0), 6.0),
            ],
            |p| (usize::from(p.curl), false),
        ),
        // Combs left, combs right, twirls both tips and lets a tusk shine.
        Clip::new("combstache", false, 10, 150, |i, _| Pose {
            fill: scene(i),
            head: ([0.0, 1.0, 0.0, 0.0, -1.0, 0.0, 0.0, 0.0, 0.0, 0.0][i], 0.0),
            look: ([-1, -1, -1, -1, 1, 1, 1, 0, 0, 0][i], 0),
            eyes: [Eyes::Open, Eyes::Half, Eyes::Happy][usize::from(i > 0) + usize::from(i > 6)],
            arms: match i {
                0..=3 => (Arm::Mouth, Arm::Rest),
                4..=6 => (Arm::Rest, Arm::Mouth),
                7 => (Arm::Mouth, Arm::Mouth),
                _ => (Arm::Hip, Arm::Hip),
            },
            stretch: if i > 7 { 1.04 } else { 1.0 },
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(8, 320), (9, 500)]),
    )
}

// Norte: a narwhal whose tusk always knows where your task is.

fn norte() -> Pet {
    fn drop(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        // The tail leaves the body low and curls up behind it.
        let root = r.on_head(-15.4, 9.0 + s * 1.6, 0.0);
        tube(
            c,
            &[
                r.on_head(-5.0, -3.6, 0.0),
                r.on_head(-13.0, -3.0, 0.0),
                r.on_head(-16.0, 3.0 + s, 0.0),
                root,
            ],
            6.4,
            2.0,
            Tones::BODY,
        );
        fluke(c, root);
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let tall = r.head.ry * (0.5 + r.pose.stretch * 0.5);
        c.blob(x, y, r.w(r.head.rx), tall, 2.2, 0.0, Tones::BODY);
    }
    fn fluke(c: &mut Canvas, root: (f32, f32)) {
        for k in [-1.0f32, 1.0] {
            c.limb(
                root,
                (root.0 + k * 3.4, root.1 - 3.6),
                1.6,
                2.2,
                Tones::flat(BASE),
            );
        }
    }
    fn speckles(c: &mut Canvas, r: &Rig) {
        for (x, h, s) in [(-7.0, 7.0, 1.3), (-3.4, 9.0, 0.9), (-10.4, 3.4, 1.0)] {
            super::parts::spot(c, r, x, h, s, s, SHADE);
        }
    }
    /// Points forward like a needle: up when it pricks up, down when it sulks.
    fn tusk(c: &mut Canvas, r: &Rig) {
        if hidden(r, r.on_head(8.0, 4.0, 0.0)) {
            return;
        }
        let p = r.pose;
        let mut m = Canvas::new();
        match act(p) {
            // Straight at you, then its back, while it spins.
            Some(0) => {
                let (x, y) = r.on_head(0.0, 3.0, 1.0);
                m.blob(x, y, 2.6, 2.6, 2.0, 0.0, Tones::ACCENT);
                m.set(x as i32, y as i32, WHITE);
                c.over(&m, Edge::Line(LINE));
                return;
            }
            Some(2) => {
                let (x, y) = r.on_head(0.0, 0.0, 0.0);
                m.blob(x, y, r.head.rx, r.head.ry, 2.2, 0.0, Tones::BODY);
                let root = r.on_head(0.0, -1.0, 0.0);
                let mut tail = Canvas::new();
                tail.limb((root.0, root.1 + 7.0), root, 5.0, 2.0, Tones::flat(BASE));
                fluke(&mut tail, root);
                m.over(&tail, Edge::Line(SHADE));
                c.over(&m, Edge::Melt);
                return;
            }
            _ => {}
        }
        let angle = 0.3 + p.ears * 0.4 + p.sway * 0.08;
        let from = r.on_head(10.2, -3.6, 1.0);
        let to = (from.0 + cos(angle) * 12.0, from.1 - sin(angle) * 12.0);
        m.limb(from, to, 2.1, 0.6, Tones::flat(ACCENT));
        let mut rings = Canvas::new();
        for k in [0.3f32, 0.6] {
            let (x, y) = (from.0 + (to.0 - from.0) * k, from.1 + (to.1 - from.1) * k);
            let (a, b) = ((x - 0.8, y - 2.0), (x + 0.8, y + 2.0));
            rings.limb(a, b, 0.5, 0.5, Tones::flat(ACCENT_SHADE));
        }
        m.inside(&rings);
        c.over(&m, Edge::Line(LINE));
        if act(p) == Some(8) {
            let art = &["  y  ", " ywy ", "ywwwy", " ywy ", "  y  "];
            put(c, to.0 as i32 - 3, to.1 as i32 - 2, art);
        }
    }
    pet(
        "norte",
        Colors {
            line: 0x373456,
            base: 0xa7b0ea,
            shade: 0x8f85c6,
            light: 0xcbc5f9,
            belly: 0xf7f8ff,
            belly_shade: 0xd6dbf4,
            accent: 0xf3dca0,
            accent_shade: 0xdaaf72,
            extra: 0xe25b4b,
        },
        Cast(
            vec![Critter {
                single: true,
                head: part(14.0, 11.6, 2.2, 13.0),
                body: NO_BODY,
                ears: Ears::None,
                belly: Some((11.0, 5.6, 4.6)),
                head_shape: Some(drop),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.2, 2.4),
                    mouth_h: -3.0,
                    ..FACE
                },
                float: 2.0,
                foot: (0.0, 0.0),
                snack: Snack::Fish,
                job: Job::Notes,
                marks: Some(speckles),
                front: Some(tusk),
                ..Critter::default()
            }],
            |p| {
                peek_higher(p, 6.0);
                // The tusk needs room in front.
                p.dx -= 1.0;
                firm(p);
                p.turn *= 0.5;
                // It cannot look left without turning its tusk there: it swims round.
                let left = p.turn < 0.0;
                if left {
                    (p.turn, p.look.0) = (-p.turn, -p.look.0);
                }
                (0, left || act(p) == Some(1))
            },
        ),
        // The tusk turns like a needle until it finds the way.
        Clip::new("compassspin", false, 10, 120, |i, _| Pose {
            fill: scene(i),
            dy: [-1.0, -2.0, -2.0, -1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            ears: [0.0, 0.0, 0.0, 1.4, -1.8, 1.0, -1.2, 0.4, 0.0, 0.0][i],
            sway: [0.0, 1.0, 0.0, -1.0, 1.0, -1.0, 0.5, 0.0, 0.0, 0.0][i],
            eyes: match i {
                0..=2 => Eyes::Closed,
                3..=6 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: (i32::from(i > 6), 0),
            mouth: if i < 7 { Mouth::Small } else { Mouth::Laugh },
            ..Pose::default()
        })
        .hold(&[(8, 360), (9, 400)]),
    )
}

// Canto: a sea otter that floats on its back with its best pebble on its belly.

fn canto() -> Pet {
    fn boat(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        for (x, h) in [(20.4, 12.6), (14.6, 15.0)] {
            let mut foot = Canvas::new();
            let toes = r.at(x, h + s * 0.7);
            foot.limb(r.at(x - 2.0, 7.0), toes, 1.8, 2.6, Tones(BASE, SHADE, BASE));
            c.over(&foot, Edge::Line(SHADE));
        }
        let (x, y) = r.at(4.0, 6.6);
        c.blob(x, y, r.w(15.6), 6.0 * r.pose.stretch, 2.4, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        let (x, y) = r.at(4.6, 10.6);
        m.blob(x, y, 11.0, 3.6, 2.0, 0.0, Tones::BELLY);
        c.inside(&m);
    }
    /// Cream face, tiny ears low on the sides, whiskers.
    fn mask(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -2.4, 1.0);
        m.blob(x, y, 9.4, 6.6, 2.2, 0.0, Tones::BELLY);
        c.inside(&m);
        let mut ears = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * (r.head.rx - 1.2), 4.4 + r.pose.ears * 0.6, -0.2);
            ears.blob(x, y, 1.9, 1.9, 2.0, 0.0, Tones::flat(SHADE));
        }
        c.under(&ears);
        let (x, y) = r.on_head(0.0, -2.0, 1.2);
        let art = &["#w##", "####", " ## "];
        put(c, x.round() as i32 - 2, y.round() as i32 - 2, art);
    }
    /// The strip of sea it takes everywhere.
    fn water(c: &mut Canvas) {
        for x in 2..46i32 {
            let end = i32::from(!(4..44).contains(&x));
            for y in 40 + end..44 - end {
                c.set(x, y, EXTRA);
            }
        }
    }
    /// The pebble's place in each frame of the signature.
    const TOSS: [(f32, f32); 10] = [
        (5.0, 15.6),
        (5.0, 15.6),
        (5.0, 15.6),
        (5.0, 15.6),
        (0.0, 27.0),
        (6.0, 32.0),
        (12.0, 27.0),
        (19.0, 20.0),
        (7.0, 15.6),
        (5.0, 15.6),
    ];
    fn stone(r: &Rig) -> (f32, f32) {
        let (x, h) = act(r.pose).map_or(TOSS[0], |i| TOSS[i]);
        r.at(x, h)
    }
    fn paws(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        if arm == Arm::Mouth {
            let (x, y) = r.on_head(side * 4.4, -8.0, 0.8);
            return c.blob(x, y, 2.3, 2.1, 2.0, 0.0, Tones::BODY);
        }
        // Raised paws make a V; close together they would look like a finger.
        let from = r.at(8.0 + side * 3.0, 11.0);
        let to = match (arm, act(r.pose)) {
            (_, Some(1 | 3)) if side > 0.0 => r.at(8.6, 21.0),
            (_, Some(2)) if side > 0.0 => r.at(7.0, 18.6),
            (_, Some(4..=6)) | (Arm::Up, _) => r.at(9.0 + side * 6.0, 20.0),
            (_, Some(7)) => r.at(14.0 + side * 3.0, 19.0),
            (Arm::Wave(s), _) => r.at(15.0 + s * 2.6, 21.0 - s.abs()),
            _ => r.at(5.0 + side * 4.6, 14.0),
        };
        c.limb(from, to, 1.8, 2.1, Tones::BODY);
    }
    fn pebble(c: &mut Canvas, r: &Rig) {
        let (x, y) = stone(r);
        let mut m = Canvas::new();
        m.blob(x, y, 3.8, 3.2, 2.2, 0.0, Tones::ACCENT);
        put(&mut m, x as i32 - 2, y as i32 - 2, &["ww", "w"]);
        // While it eats or works the pebble waits lower on the belly.
        if matches!(r.pose.prop, Prop::None) && r.pose.fill < 100.0 {
            c.over(&m, Edge::Line(LINE));
        }
        desk(c, r, Job::Blocks, 8.0, 18.0);
        if act(r.pose) == Some(2) {
            put(c, x as i32 - 6, y as i32 - 7, &["y  y", " y  "]);
        }
        let mut sea = Canvas::new();
        water(&mut sea);
        let shift = (r.pose.sway * 1.6).round() as i32;
        c.over(&sea, Edge::Melt);
        for x in 3..45i32 {
            let crest = (x + shift).rem_euclid(10) < 5;
            c.set(x, 40 - i32::from(crest), WHITE);
            if crest {
                c.set(x, 40, EXTRA);
            }
        }
    }
    fn pocket(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(0.0, 7.4);
        let mut m = Canvas::new();
        m.blob(x, y, 3.0, 2.6, 2.2, 0.0, Tones::ACCENT);
        m.set(x as i32 - 1, y as i32 - 1, WHITE);
        if matches!(r.pose.prop, Prop::None) {
            c.over(&m, Edge::Line(LINE));
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let pts = [r.at(-3.0, 5.0), r.at(-10.0, 3.0), r.at(-16.0, 5.0 + s)];
        tube(c, &pts, 3.4, 1.8, Tones(SHADE, SHADE, SHADE));
    }
    let face = Face {
        nose: Nose::None,
        eye_at: (5.4, 1.0),
        mouth_h: -4.6,
        ..FACE
    };
    let afloat = Critter {
        head: part(10.6, 8.6, 2.3, 17.0),
        body: part(8.0, 6.0, 2.0, 15.0),
        ears: Ears::None,
        belly: None,
        face,
        body_shape: Some(boat),
        arm_shape: Some(paws),
        foot: (0.0, 0.0),
        snack: Snack::Fish,
        job: Job::Blocks,
        marks: Some(mask),
        front: Some(pebble),
        ..Critter::default()
    };
    let upright = Critter {
        head: part(11.6, 9.0, 2.2, 23.0),
        body: part(7.6, 8.6, 2.2, 10.4),
        ears: Ears::None,
        belly: Some((5.0, 6.4, 10.0)),
        face,
        snack: Snack::Fish,
        job: Job::Blocks,
        marks: Some(mask),
        behind: Some(tail),
        front: Some(pocket),
        ..Critter::default()
    };
    pet(
        "canto",
        Colors {
            line: 0x3a1e10,
            base: 0xb08566,
            shade: 0x935c46,
            light: 0xbfa07f,
            belly: 0xf4dfc2,
            belly_shade: 0xe1c0a4,
            accent: 0x8fa6b2,
            accent_shade: 0x6b8193,
            extra: 0x58b0c9,
        },
        Cast(vec![afloat, upright], |p| {
            firm(p);
            if p.hang || p.turn > 0.75 || p.cut < 48 || p.arms.0 == Arm::Hip {
                return (1, false);
            }
            (p.sit, p.curl) = (false, false);
            off_centre(p, -9.0);
            (0, false)
        }),
        // Taps its pebble, juggles it, nearly drops it.
        Clip::new("pebbletap", false, 10, 120, |i, _| Pose {
            fill: scene(i),
            look: (
                [1, 1, 1, 1, 1, 1, 1, 1, 0, 0][i],
                [1, 1, 1, 1, -1, -1, -1, 0, 0, 0][i],
            ),
            eyes: match i {
                5..=7 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                6 | 7 => Mouth::Oh,
                8 => Mouth::Small,
                9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            sway: wave(i as f32 / 5.0),
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(7, 220), (8, 240), (9, 400)]),
    )
}

// Charco: a crested newt with a zigzag comb that stands up when it has an idea.

fn charco() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    fn body(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let hips = r.at(-7.0, 7.6);
        let tail = [
            hips,
            r.at(-14.0, 5.4 + s * 0.5),
            r.at(-20.0, 10.0 + s * 2.0),
        ];
        if !hidden(r, hips) {
            tube(c, &tail, 4.6, 1.4, SKIN);
        }
        tube(c, &[r.at(9.0, 10.0), r.at(0.0, 9.6), hips], 7.0, 5.4, SKIN);
        let mut m = Canvas::new();
        m.limb(
            r.at(10.0, 3.6),
            r.at(1.0, 3.4),
            3.6,
            2.6,
            Tones::flat(BELLY),
        );
        c.inside(&m);
        for (x, phase) in [(-9.4, -1.0), (-3.6, 1.0)] {
            leg(c, r, x, 5.0, 1.9, phase, SKIN);
        }
    }
    /// The orange of its belly comes up to the chin, as in real ones.
    fn throat(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -9.4, 0.6);
        m.blob(x, y, 11.4, 5.0, 2.2, 0.0, Tones::BELLY);
        c.inside(&m);
    }
    fn tooth(c: &mut Canvas, base: (f32, f32), w: f32, tall: f32, s: f32) {
        let (x, y) = base;
        c.poly(
            &[(x - w, y + 3.0), (x - 1.0 + s, y - tall), (x + w, y + 3.0)],
            ACCENT,
        );
    }
    /// One zigzag from the forehead to the tip of the tail, taller when it has an idea.
    fn crest(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway * 0.5;
        let up = 1.0 + r.pose.ears * 0.45;
        for (x, h, tall) in [
            (-1.0, 14.6, 8.0),
            (-6.4, 12.6, 6.6),
            (-13.0, 9.0, 3.4),
            (-17.4, 10.6, 4.0),
        ] {
            if r.pose.cut == CELL as i32 {
                tooth(c, r.at(x, h), 4.2, tall * up, s);
            }
        }
        for (x, h, tall) in [(-7.4, 5.4, 5.0), (-2.4, 7.4, 6.0), (3.0, 7.4, 4.6)] {
            tooth(c, r.on_head(x, h, -0.2), 4.0, tall * up, s);
        }
    }
    fn puddle(c: &mut Canvas, r: &Rig) {
        desk(c, r, Job::Seedling, 8.0, 5.0);
        let Some(i) = act(r.pose) else { return };
        let mut m = Canvas::new();
        let wide = [13.0, 13.0, 13.0, 19.0, 18.0, 17.0, 17.0, 17.0, 17.0, 17.0][i];
        m.blob(MID + 2.0, 43.6, wide, 2.2, 2.2, 0.0, Tones(SKY, SKY, WHITE));
        m.cut_below(45);
        // Under the feet, in front of them once it has jumped in.
        if i < 3 {
            c.under(&m);
        } else {
            let mut front = m.clone();
            for x in 0..CELL as i32 {
                for y in 0..43 {
                    front.set(x, y, 0);
                }
            }
            c.under(&m);
            c.over(&front, Edge::Melt);
        }
        let drops: &[(i32, i32)] = match i {
            3 => &[(3, 34), (6, 28), (11, 24), (41, 24), (45, 30)],
            4 => &[(2, 28), (7, 21), (12, 16), (41, 16), (45, 23)],
            5 => &[(14, 15), (30, 10)],
            6 => &[(12, 21), (33, 12)],
            7 => &[(14, 14), (22, 9)],
            8 => &[(12, 20), (19, 14)],
            _ => &[],
        };
        for &(x, y) in drops {
            put(c, x - 1, y, &[" b ", "bwb", "bbb"]);
        }
    }
    fn front_leg(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let x = 8.0;
        // One paw goes up and the other three stay on the floor.
        if arm == Arm::Rest || (arm == Arm::Up && side < 0.0) {
            leg(c, r, x + side * 4.4, 7.0, 1.9, side, SKIN);
        } else {
            let to = hand_at(r, side, arm, x, 9.0, 10.0);
            paw(c, r.at(x + side * 4.0, 9.0), to, arm, 2.0, SKIN);
        }
    }
    pet(
        "charco",
        Colors {
            line: 0x0e4430,
            base: 0x74b98a,
            shade: 0x279775,
            light: 0xa0cc9a,
            belly: 0xffc27a,
            belly_shade: 0xdbac47,
            accent: 0x2f7f80,
            accent_shade: 0x005a66,
            extra: 0xf2e27a,
        },
        Cast(
            vec![Critter {
                head: part(11.0, 8.2, 2.3, 17.0),
                body: part(8.0, 6.0, 2.0, 8.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.8, 1.6),
                    mouth_h: -2.4,
                    ..FACE
                },
                body_shape: Some(body),
                arm_shape: Some(front_leg),
                foot: (0.0, 0.0),
                snack: Snack::Drop,
                job: Job::Seedling,
                behind: Some(crest),
                marks: Some(throat),
                front: Some(puddle),
                ..Critter::default()
            }],
            |p| {
                peek_higher(p, 4.0);
                firm(p);
                off_centre(p, 7.0);
                make_room(p);
                (0, false)
            },
        ),
        // Runs up and lands in its puddle with both feet.
        Clip::new("puddlejump", false, 10, 120, |i, _| Pose {
            fill: scene(i),
            dx: [-3.0, -2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            dy: [0.0, -3.0, -6.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [0.86, 1.06, 1.04, 0.82, 0.9, 1.02, 1.04, 1.04, 1.04, 1.0][i],
            hang: i == 1 || i == 2,
            eyes: match i {
                0 => Eyes::Open,
                1 | 2 => Eyes::Wide,
                3 => Eyes::Closed,
                _ => Eyes::Happy,
            },
            mouth: if i == 0 { Mouth::Small } else { Mouth::Laugh },
            ears: [0.0, 1.0, 1.0, -1.0, -0.4, 0.6, 0.8, 1.0, 1.0, 1.0][i],
            sway: [0.0, 1.0, 1.0, -1.0, 0.0, 0.6, -0.6, 0.6, -0.6, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(0, 220), (9, 400)]),
    )
}

// Sonriso: a lemon gecko that saves energy in its turnip tail and never stops smiling.

fn sonriso() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    /// Thin at both ends and fat in the middle. It grows with the session, as savings do.
    fn turnip(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if hidden(r, r.at(-5.0, 6.0)) {
            return;
        }
        let full = tail_size(p);
        let mut t = Canvas::new();
        let (bx, by) = r.at(-13.6 - full * 0.4, 8.0 + full * 0.6);
        t.limb(r.at(-5.0, 6.0), (bx + 3.0, by), 3.0, 3.6, SKIN);
        let up = by - 7.0 - full - p.sway * 1.4;
        t.curve(
            &[
                (bx - 3.0, by - 1.0),
                (bx - 6.6, by - 4.4),
                (bx - 7.0, up - 1.6),
            ],
            3.4,
            0.9,
            Tones::flat(BASE),
        );
        t.blob(bx, by, 6.6 + full * 0.7, 5.4 + full, 2.2, 0.0, Tones::BODY);
        let mut rings = Canvas::new();
        for k in [-3.4f32, 0.2, 3.8] {
            let x = bx + k * (1.0 + full * 0.1);
            let (a, b) = ((x + 0.8, by - 11.0), (x - 0.2, by + 9.0));
            rings.limb(a, b, 0.8, 0.8, Tones::flat(ACCENT));
        }
        t.inside(&rings);
        c.over(&t, Edge::Line(SHADE));
    }
    fn tail_size(p: &Pose) -> f32 {
        match act(p) {
            Some(i) => [0.0, 1.0, 2.0, 3.0, 3.0, 1.0, -1.0, -3.0, -3.0, -2.0][i],
            None => p.fill.min(1.0) * 2.0,
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        tube(
            c,
            &[r.at(6.0, 13.0), r.at(0.0, 9.6), r.at(-6.0, 7.4)],
            6.0,
            5.0,
            SKIN,
        );
        let mut m = Canvas::new();
        let (a, b) = (r.at(7.0, 7.0), r.at(-5.0, 3.4));
        m.limb(a, b, 4.0, 2.0, Tones::flat(BELLY));
        c.inside(&m);
        let (x, y) = r.at(-4.0, 12.0);
        put(c, x.round() as i32, y.round() as i32, &["aa", "aa"]);
        bent_leg(c, r, -6.0, -1.0, -1.0);
        bent_leg(c, r, -2.0, 1.0, 1.0);
    }
    /// Lizard legs: out to the side, then down, with a round foot.
    fn bent_leg(c: &mut Canvas, r: &Rig, x: f32, side: f32, phase: f32) {
        let knee = r.at(x + side * 3.0, 6.4);
        c.limb(r.at(x, 7.0), knee, 1.9, 1.9, SKIN);
        leg(c, r, x + side * 3.6, 6.0, 1.7, phase, SKIN);
    }
    fn front_leg(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let x = 6.0;
        // One paw goes up and the other three stay on the floor.
        if arm == Arm::Rest || (arm == Arm::Up && side < 0.0) {
            bent_leg(c, r, x + side * 3.4, side, side);
        } else {
            let to = hand_at(r, side, arm, x, 11.0, 10.6);
            paw(c, r.at(x + side * 4.0, 11.0), to, arm, 2.0, SKIN);
        }
    }
    fn face(c: &mut Canvas, r: &Rig) {
        for (x, h, art) in [
            (-4.6, 7.6, &["aa"][..]),
            (-0.4, 6.0, &["aaaa", " aa "]),
            (5.0, 7.6, &["aa"]),
        ] {
            let (x, y) = r.on_head(x, h, 0.4);
            put(c, x.round() as i32 - 1, y.round() as i32, art);
        }
        // Ends of a smile that goes from cheek to cheek.
        if r.pose.mouth == Mouth::Smile {
            let (x, y) = r.on_head(0.0, -3.0, 1.2);
            let (x, y) = (x.round() as i32, y.round() as i32);
            put(c, x - 5, y - 1, &["#        #", " ##    ## "]);
        }
    }
    fn front(c: &mut Canvas, r: &Rig) {
        desk(c, r, Job::Abacus, 6.0, 5.0);
    }
    let filled = |id, fill| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    let mut sonriso = pet(
        "sonriso",
        Colors {
            line: 0x4a3600,
            base: 0xf5e08a,
            shade: 0xe0b154,
            light: 0xfff9e2,
            belly: 0xfffbe9,
            belly_shade: 0xe8dfba,
            accent: 0x8c5a9e,
            accent_shade: 0x5e398a,
            extra: 0x8abf5e,
        },
        Cast(
            vec![Critter {
                head: part(12.0, 8.0, 2.5, 20.0),
                body: part(8.0, 6.0, 2.0, 8.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye_at: (7.0, 1.2),
                    mouth_h: -3.0,
                    ..FACE
                },
                body_shape: Some(body),
                arm_shape: Some(front_leg),
                foot: (0.0, 0.0),
                snack: Snack::Berry,
                job: Job::Abacus,
                behind: Some(turnip),
                marks: Some(face),
                front: Some(front),
                ..Critter::default()
            }],
            |p| {
                peek_higher(p, 4.0);
                firm(p);
                off_centre(p, 7.0);
                make_room(p);
                // It smiles whatever happens.
                if matches!(p.mouth, Mouth::Small | Mouth::Flat | Mouth::Frown) && !p.curl {
                    p.mouth = Mouth::Smile;
                }
                (0, act(p) == Some(6))
            },
        ),
        // Plumps up its tail, winks and spends it all in one mad lap.
        Clip::new("tailbank", false, 10, 120, |i, _| Pose {
            fill: scene(i),
            stretch: [1.0, 0.97, 0.95, 0.93, 0.96, 1.04, 1.04, 1.04, 0.9, 1.0][i],
            turn: if (5..8).contains(&i) { 1.0 } else { 0.0 },
            step: [0.0, 0.0, 0.0, 0.0, 0.0, 1.5, -1.5, 1.5, 0.0, 0.0][i],
            dy: if (5..8).contains(&i) { -2.0 } else { 0.0 },
            dx: [0.0, 0.0, 0.0, 0.0, 0.0, 2.0, 1.0, 2.0, 0.0, 0.0][i],
            lean: if (5..8).contains(&i) { 2.0 } else { 0.0 },
            eyes: match i {
                4 => Eyes::Wink,
                5..=7 => Eyes::Wide,
                8 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: (-i32::from(i < 4), 0),
            mouth: match i {
                5..=7 => Mouth::Laugh,
                8 => Mouth::Oh,
                _ => Mouth::Smile,
            },
            fx: match i {
                5..=7 => Fx::Dust(i as u8 - 5),
                8 => Fx::Sweat(1),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(4, 320), (5, 90), (6, 90), (7, 90), (8, 320), (9, 360)]),
    );
    sonriso.extra = vec![filled("idle_half", 0.5), filled("idle_full", 1.0)];
    sonriso
}

// Volante: a triceratops with a frill like a dancing dress, two rows of ruffles.

fn volante() -> Pet {
    const RUFFLES: usize = 9;
    fn frill(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (cx, cy) = r.on_head(0.0, 0.6, -0.4);
        let open = 1.0 + p.ears * 0.05;
        for (rad, ruffle, t) in [(14.8, 3.2, ACCENT), (11.4, 2.6, BLUSH)] {
            let mut m = Canvas::new();
            for i in 0..RUFFLES {
                let a = -0.36 + i as f32 * 3.86 / (RUFFLES - 1) as f32;
                // The wave runs from left to right in its signature, and breathes the rest of the time.
                let k = match act(p) {
                    Some(f) => {
                        let at = (f as f32 - 2.0) * 1.6;
                        (1.6 - (RUFFLES as f32 - 1.0 - i as f32 - at).abs()).max(0.0) * 2.0
                    }
                    None => p.sway * if i % 2 == 0 { 0.4 } else { -0.4 },
                };
                let d = rad * open + k * 0.8;
                let (x, y) = (cx + cos(a) * d, cy - sin(a) * d);
                m.blob(
                    x,
                    y,
                    ruffle + k * 0.3,
                    ruffle + k * 0.3,
                    2.0,
                    0.0,
                    Tones::flat(t),
                );
            }
            m.blob(cx, cy, rad * open, rad * open, 2.0, 0.0, Tones::flat(t));
            // Asleep, the frill rests on the floor.
            m.cut_below(GROUND as i32);
            c.over(&m, Edge::Line(ACCENT_SHADE));
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        frill(c, r);
        let mut t = Canvas::new();
        let pts = [
            r.at(-5.0, 6.0),
            r.at(-11.0, 4.0),
            r.at(-15.0, 6.0 + s * 1.4),
        ];
        tube(&mut t, &pts, 3.6, 1.4, Tones(BASE, SHADE, BASE));
        c.over(&t, Edge::Line(LINE));
    }
    fn horns(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let mut h = Canvas::new();
            let from = r.on_head(s * 5.4, 6.4, 0.6);
            let to = r.on_head(s * 7.0, 13.4, 0.6);
            h.limb(from, to, 1.9, 0.6, Tones::flat(BELLY));
            c.over(&h, Edge::Line(LINE));
        }
        let mut n = Canvas::new();
        let (x, y) = r.on_head(0.0, -0.4, 1.2);
        let (x, y) = (x.round(), y.round());
        n.poly(
            &[(x - 2.0, y + 1.0), (x, y - 4.0), (x + 2.0, y + 1.0)],
            BELLY,
        );
        c.over(&n, Edge::Line(SHADE));
    }
    pet(
        "volante",
        Colors {
            line: 0x243a58,
            base: 0x86b9e8,
            shade: 0x6c8fcb,
            light: 0x9cd4f5,
            belly: 0xfff2da,
            belly_shade: 0xdfd8b9,
            accent: 0xf0637f,
            accent_shade: 0xbe4077,
            extra: 0x7cc07a,
        },
        Critter {
            head: part(11.0, 8.8, 2.3, 20.4),
            body: part(9.0, 7.4, 2.2, 9.0),
            ears: Ears::None,
            face: Face {
                nose: Nose::None,
                eye_at: (6.0, 0.6),
                mouth_h: -4.0,
                ..FACE
            },
            foot: (3.6, 2.2),
            foot_x: 5.0,
            snack: Snack::Leaf,
            job: Job::Paint,
            behind: Some(tail),
            marks: Some(horns),
            ..Critter::default()
        },
        // One stamp, a shoulder, and a wave runs along the ruffles.
        Clip::new("frillflourish", false, 10, 120, |i, _| Pose {
            fill: scene(i),
            step: if i == 0 { 1.2 } else { 0.0 },
            stretch: [1.04, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.05][i],
            turn: [0.0, 0.0, -0.7, -0.7, -0.3, 0.0, 0.3, 0.6, 0.6, 0.6][i],
            lean: [0.0, 0.0, -1.0, -1.0, -0.5, 0.0, 0.5, 1.0, 1.0, 1.0][i],
            head: (0.0, if i > 7 { -1.0 } else { 0.0 }),
            arms: match i {
                0 | 1 => (Arm::Rest, Arm::Rest),
                2..=7 => (Arm::Hip, Arm::Hip),
                _ => (Arm::Hip, Arm::Up),
            },
            eyes: if i > 7 { Eyes::Closed } else { Eyes::Half },
            mouth: if i > 7 { Mouth::Laugh } else { Mouth::Smile },
            fx: match i {
                1 => Fx::Dust(1),
                9 => Fx::Sparkle(1),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(1, 200), (8, 260), (9, 500)]),
    )
}

// Atisbo: a long-necked dinosaur that looks over the top of your windows.

fn atisbo() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    fn body(c: &mut Canvas, r: &Rig) {
        for (x, phase) in [(-11.0, 1.0), (-4.6, -1.0)] {
            leg(c, r, x, 6.0, 2.5, phase, SKIN);
        }
        let (x, y) = r.at(-3.6, 10.6);
        c.blob(x, y, r.w(12.0), 7.6 * r.pose.stretch, 2.2, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        let (x, y) = r.at(-1.0, 5.4);
        m.blob(x, y, 9.0, 3.6, 2.0, 0.0, Tones::BELLY);
        for (x, h) in [(-11.0, 14.0), (-6.0, 16.4)] {
            let (x, y) = r.at(x, h);
            put(&mut m, x.round() as i32, y.round() as i32, &["aa", "aa"]);
        }
        c.inside(&m);
    }
    fn neck(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let s = p.sway;
        let tail = [
            r.at(-10.0, 10.0),
            r.at(-17.0, 7.0),
            r.at(-21.0, 10.0 + s * 2.0),
        ];
        tube(c, &tail, 3.6, 1.2, SKIN);
        let top = r.on_head(0.0, -3.0, 0.0);
        let foot = r.at(5.0, 11.0);
        let mut n = Canvas::new();
        let mid = ((foot.0 + top.0) * 0.5 + 0.8, (foot.1 + top.1) * 0.5);
        if p.curl {
            // Asleep, the neck folds back over the body like a swan's.
            let bend = [
                r.at(-12.0, 8.0),
                r.at(-9.0, 15.0),
                r.at(-3.0, 16.4),
                r.at(2.0, 9.0),
            ];
            tube(&mut n, &bend, 4.0, 3.4, SKIN);
            for (x, h) in [(-11.0, 14.0), (-6.6, 17.0)] {
                let (x, y) = r.at(x, h);
                put(&mut n, x.round() as i32, y.round() as i32, &["aa", "aa"]);
            }
            return c.over(&n, Edge::Line(SHADE));
        }
        tube(&mut n, &[foot, mid, top], 5.0, 3.6, SKIN);
        let mut m = Canvas::new();
        for k in [0.25f32, 0.5, 0.75] {
            let (x, y) = (foot.0 + (top.0 - foot.0) * k, foot.1 + (top.1 - foot.1) * k);
            put(
                &mut m,
                x.round() as i32 - 2,
                y.round() as i32,
                &["aa", "aa"],
            );
        }
        n.inside(&m);
        c.over(&n, Edge::Melt);
    }
    fn spots(c: &mut Canvas, r: &Rig) {
        desk(c, r, Job::Book, 6.0, 5.0);
    }
    fn front_leg(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let x = 4.6 + side * 3.4;
        let to = match arm {
            Arm::Rest | Arm::Hip => return leg(c, r, x, 7.0, 2.5, side, SKIN),
            Arm::Up if side < 0.0 => return leg(c, r, x, 7.0, 2.5, side, SKIN),
            Arm::Up | Arm::Wave(_) => r.at(x + 1.0 + side * 5.0 + r.pose.sway, 17.0),
            Arm::Point => r.at(x + 8.0, 13.0),
            Arm::Tap(s) => r.at(x + 6.0, 13.0 - s * 4.0),
            Arm::Out => r.at(x + side * 6.0, 9.0),
            Arm::Mouth | Arm::Hold => r.at(x, 5.0),
        };
        c.limb(r.at(x, 9.0), to, 2.4, 2.6, SKIN);
    }
    pet(
        "atisbo",
        Colors {
            line: 0x00452e,
            base: 0x6fc08a,
            shade: 0x059e77,
            light: 0xa0d399,
            belly: 0xeaf7cf,
            belly_shade: 0xc2dfb5,
            accent: 0xf4d160,
            accent_shade: 0xdba23d,
            extra: 0x3f9a5e,
        },
        Cast(
            vec![Critter {
                head: part(9.4, 7.0, 2.3, 33.0),
                body: part(10.0, 7.0, 2.2, 10.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye: (4, 5),
                    eye_at: (5.0, 1.0),
                    mouth_h: -3.0,
                    ..FACE
                },
                body_shape: Some(body),
                arm_shape: Some(front_leg),
                foot: (0.0, 0.0),
                snack: Snack::Leaf,
                job: Job::Book,
                behind: Some(neck),
                front: Some(spots),
                ..Critter::default()
            }],
            |p| {
                off_centre(p, 7.0);
                p.turn *= 0.5;
                (0, false)
            },
        ),
        // Down into the body, up in three clicks, a look around.
        Clip::new("periscope", false, 10, 150, |i, _| Pose {
            head: (
                0.0,
                [0.0, 8.0, 17.0, 17.0, 12.0, 6.0, 0.0, 0.0, 0.0, 2.0][i],
            ),
            stretch: [1.0, 0.98, 0.94, 0.92, 1.0, 1.0, 1.03, 1.0, 1.0, 1.0][i],
            turn: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 1.0, 0.0][i],
            look: ([0, 0, 0, 0, 0, 0, 0, -1, 1, 0][i], i32::from(i == 9)),
            eyes: match i {
                2 => Eyes::Closed,
                3..=6 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if (1..9).contains(&i) {
                Mouth::Small
            } else {
                Mouth::Smile
            },
            sway: [0.0, 0.0, 1.0, 1.0, 0.0, -1.0, 0.0, 1.0, -1.0, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(3, 300), (7, 340), (8, 340), (9, 420)]),
    )
}

// Fanfo: a duck-billed dinosaur whose crest is a horn, always a little out of tune.

fn fanfo() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    fn tail(c: &mut Canvas, r: &Rig) {
        let sway = r.pose.sway * 1.6;
        let pts = [r.at(-4.0, 6.0), r.at(-12.0, 3.6), r.at(-18.0, 5.0 + sway)];
        tube(c, &pts, 4.4, 1.4, SKIN);
        let mut stripes = Canvas::new();
        for x in [-9.0f32, -12.6, -16.0] {
            let (a, b) = (r.at(x - 0.6, 12.0), r.at(x + 0.6, 4.4));
            stripes.limb(a, b, 0.8, 0.8, Tones::flat(ACCENT));
        }
        c.inside(&stripes);
    }
    /// A pipe that leaves the head, sweeps back and turns up into the bell of a horn.
    fn crest(c: &mut Canvas, r: &Rig) {
        tail(c, r);
        let p = r.pose;
        let s = p.sway * 0.6 + p.ears;
        let blow = if matches!(act(p), Some(3 | 5 | 7)) {
            1.0
        } else {
            0.0
        };
        let mut horn = Canvas::new();
        let pts = [
            r.on_head(5.0, 6.0, 0.0),
            r.on_head(-3.0, 9.6, 0.0),
            r.on_head(-11.0, 8.6, 0.0),
            r.on_head(-15.4, 12.0 + s * 0.5, 0.0),
        ];
        let bell = r.on_head(-17.0, 17.0 + s + blow, 0.0);
        tube(&mut horn, &pts, 2.6, 2.0, Tones::ACCENT);
        horn.limb(pts[3], bell, 1.9, 3.6 + blow * 0.6, Tones::ACCENT);
        // A pale rim, so the bell shows it is open.
        horn.blob(
            bell.0,
            bell.1 - 1.6,
            5.4 + blow,
            2.2,
            2.0,
            0.0,
            Tones::flat(SKY),
        );
        horn.blob(
            bell.0,
            bell.1 - 1.8,
            3.8 + blow,
            1.2,
            2.0,
            0.0,
            Tones::flat(LINE),
        );
        c.over(&horn, Edge::Line(LINE));
    }
    fn bill(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -4.4, 1.2);
        m.blob(x, y, 7.0, 3.6, 2.6, 0.0, Tones::BELLY);
        // Full cheeks before each note.
        let puff = act(r.pose).map_or(0.0, |i| {
            [1.0, 2.4, 4.0, 1.0, 3.4, 1.0, 3.8, 1.0, 0.0, 0.0][i]
        });
        if puff > 0.0 {
            for s in [-1.0, 1.0] {
                let (x, y) = r.on_head(s * 6.4, -4.4, 1.0);
                m.blob(x, y, puff + 1.0, puff + 0.6, 2.0, 0.0, Tones::BELLY);
            }
        }
        c.over(&m, Edge::Line(SHADE));
        put(c, x.round() as i32 - 2, y.round() as i32 - 3, &["#  #"]);
    }
    /// Each note is bigger than the last and they drift off over its head. The third is off key.
    fn notes(c: &mut Canvas, r: &Rig) {
        let Some(i) = act(r.pose) else { return };
        let small = &[" yy", " y ", "yy ", "yy "][..];
        let middle = &["  yyy", "  y y", "  y  ", "yyy  ", "yyy  "][..];
        let crooked = &[
            "     rrr", "  rrrr r", "  r    r", " r   rrr", "rrr  rrr", "rrr     ",
        ][..];
        for (art, from, path) in [
            (small, 3, &[(17, 6), (23, 4), (30, 4), (36, 5), (41, 8)][..]),
            (middle, 5, &[(17, 5), (24, 2), (31, 2), (37, 3)][..]),
            (crooked, 7, &[(17, 4), (20, 2), (22, 2)][..]),
        ] {
            if let Some(&(x, y)) = i.checked_sub(from).and_then(|k| path.get(k)) {
                put(c, x, y, art);
            }
        }
    }
    pet(
        "fanfo",
        Colors {
            line: 0x5a2821,
            base: 0xf0906e,
            shade: 0xd06159,
            light: 0xfcb183,
            belly: 0xffe6cf,
            belly_shade: 0xebc7b3,
            accent: 0x5661b3,
            accent_shade: 0x4a3490,
            extra: 0x79bd6a,
        },
        Cast(
            vec![Critter {
                head: part(11.0, 8.6, 2.2, 20.0),
                body: part(8.6, 7.6, 2.2, 9.2),
                ears: Ears::None,
                face: Face {
                    nose: Nose::None,
                    eye_at: (6.0, 2.4),
                    mouth_h: -4.8,
                    ..FACE
                },
                foot: (4.0, 2.2),
                snack: Snack::Leaf,
                job: Job::Letters,
                behind: Some(crest),
                marks: Some(bill),
                front: Some(notes),
                ..Critter::default()
            }],
            |p| {
                p.dx += 3.0;
                p.turn *= 0.35;
                (0, false)
            },
        ),
        // Fills its cheeks and plays three notes, the last one crooked.
        Clip::new("fanfare", false, 10, 130, |i, _| Pose {
            fill: scene(i),
            stretch: [1.0, 1.03, 1.06, 0.94, 1.04, 0.92, 1.05, 0.88, 0.96, 1.0][i],
            eyes: match i {
                0 => Eyes::Open,
                1..=7 => Eyes::Closed,
                8 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            look: (0, -i32::from(i == 8)),
            mouth: match i {
                3 | 5 | 7 => Mouth::Oh,
                9 => Mouth::Laugh,
                _ => Mouth::Small,
            },
            ..Pose::default()
        })
        .hold(&[(2, 260), (8, 340), (9, 420)]),
    )
}

// Mazo: an ankylosaurus that closes every deal with a bang of its tail.

fn mazo() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    /// The spot on its back where the hammer lands.
    const BACK: (f32, f32) = (-9.0, 26.0);
    /// Where the hammer is, and whether it has just landed.
    fn hammer(p: &Pose) -> ((f32, f32), bool) {
        match act(p) {
            Some(1 | 5) => ((-14.0, 32.0), false),
            Some(2) => ((-14.6, 34.6), false),
            Some(3 | 4 | 6 | 7) => (BACK, true),
            _ if p.eyes == Eyes::Closed && p.ears < -0.5 => (BACK, true),
            // It does what a hand would: goes up, waves, taps.
            _ => match p.arms.1 {
                Arm::Up => ((-13.0, 34.0), false),
                Arm::Wave(s) => ((-13.0 + s * 2.6, 32.6 - s.abs()), false),
                Arm::Tap(s) if s > 0.0 => (BACK, true),
                Arm::Tap(_) => ((-13.0, 32.0), false),
                _ => ((-13.6 + p.sway, 30.4 + p.ears), false),
            },
        }
    }
    /// A darker shell like an upturned bowl, with blunt studs all round.
    fn shell(c: &mut Canvas, r: &Rig) {
        for (x, phase) in [(-14.0, 1.0), (12.0, -1.0)] {
            leg(c, r, x, 5.0, 2.6, phase, SKIN);
        }
        let mut m = Canvas::new();
        let (x, y) = r.at(-1.0, 6.4);
        let (w, tall) = (r.w(17.4), 16.0 * r.pose.stretch);
        let at = |a: f32, k: f32| (x + cos(a) * w * k, y - sin(a) * tall * k);
        for a in [0.3f32, 0.78, 1.2, 1.62, 2.04, 2.46, 2.92] {
            let (x, y) = at(a, 1.03);
            m.blob(x, y, 2.4, 2.4, 2.0, 0.0, Tones::flat(ACCENT));
        }
        let mut dome = Canvas::new();
        dome.blob(x, y, w, tall, 2.3, 0.0, Tones(SHADE, SHADE, BASE));
        // Rounded underneath, so it is a bowl and not a box.
        dome.cut_below(y as i32);
        dome.blob(x, y, w, 4.8, 2.0, 0.0, Tones::flat(SHADE));
        // The hole its head comes out of.
        let mut hole = Canvas::new();
        let (hx, hy) = r.on_head(-0.4, 0.4, 0.0);
        hole.blob(
            hx,
            hy,
            r.head.rx + 2.0,
            r.head.ry + 2.0,
            2.5,
            0.0,
            Tones::flat(LINE),
        );
        dome.inside(&hole);
        for (a, k) in [(2.9, 0.82), (2.36, 0.84)] {
            let (x, y) = at(a, k);
            put(
                &mut dome,
                x.round() as i32 - 1,
                y.round() as i32 - 1,
                &["aaaa", "aaaa", " aa "],
            );
        }
        m.over(&dome, Edge::Line(LINE));
        c.over(&m, Edge::Line(LINE));
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let ((x, h), down) = hammer(r.pose);
        let (x, y) = r.at(x, h);
        let elbow = r.at(-19.6, if down { 22.0 } else { 17.0 });
        c.curve(
            &[r.at(-13.0, 8.0), elbow, (x, y)],
            2.2,
            1.7,
            Tones::flat(BASE),
        );
    }
    fn club(c: &mut Canvas, r: &Rig) {
        let ((x, h), _) = hammer(r.pose);
        let (x, y) = r.at(x, h);
        let mut head = Canvas::new();
        head.blob(x, y, 5.4, 3.8, 3.4, 0.0, Tones::ACCENT);
        let mut band = Canvas::new();
        band.limb(
            (x, y - 5.0),
            (x, y + 5.0),
            0.7,
            0.7,
            Tones::flat(ACCENT_SHADE),
        );
        head.inside(&band);
        c.over(&head, Edge::Line(LINE));
    }
    /// Two stubby horns that point sideways, well away from looking like ears.
    fn horns(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let at = |x: f32, h: f32| r.on_head(s * x, h, 0.0);
            m.poly(
                &[at(7.0, 6.6), at(15.6, 4.4 + r.pose.ears), at(9.0, 0.6)],
                ACCENT,
            );
        }
        c.under(&m);
        let (x, y) = r.on_head(0.0, 6.4, 0.6);
        let mut plate = Canvas::new();
        put(
            &mut plate,
            x.round() as i32 - 3,
            y.round() as i32 - 1,
            &["aaaaaa", " aaaa ", "  aa  "],
        );
        c.inside(&plate);
        let (x, y) = r.on_head(0.0, -1.6, 1.2);
        put(c, x.round() as i32 - 2, y.round() as i32, &["s  s"]);
    }
    fn front_leg(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let x = 4.0;
        if matches!(arm, Arm::Rest | Arm::Up | Arm::Wave(_) | Arm::Tap(_)) {
            leg(c, r, x + side * 5.0, 5.0, 2.4, side, SKIN);
        } else {
            let to = hand_at(r, side, arm, x, 8.0, 11.0);
            paw(c, r.at(x + side * 5.0, 7.0), to, arm, 2.2, SKIN);
        }
    }
    fn bang(c: &mut Canvas, r: &Rig) {
        club(c, r);
        desk(c, r, Job::Gear, 5.0, 5.4);
        let near = match (act(r.pose), r.pose.arms.1) {
            (Some(3 | 6), _) => 7.0,
            (Some(4 | 7), _) => 10.0,
            (None, Arm::Tap(s)) if s > 0.0 => 7.0,
            _ => return,
        };
        // A ring of lines that opens out from the blow.
        let (x, y) = r.at(BACK.0, BACK.1);
        for a in [0.2f32, 0.85, 1.57, 2.3, 2.95] {
            let at = |d: f32| (x + cos(a) * d, y - sin(a) * d);
            c.limb(at(near), at(near + 2.6), 0.7, 0.7, Tones::flat(GOLD));
        }
    }
    pet(
        "mazo",
        Colors {
            line: 0x2f2c42,
            base: 0x9c93b5,
            shade: 0x747096,
            light: 0xb8a9c5,
            belly: 0xece4f4,
            belly_shade: 0xcfc6e9,
            accent: 0xe08a3c,
            accent_shade: 0xbd5f30,
            extra: 0x7fb58c,
        },
        Cast(
            vec![Critter {
                head: part(11.4, 8.0, 2.5, 12.6),
                body: part(9.0, 6.6, 2.2, 8.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye_at: (6.4, 1.0),
                    mouth_h: -3.8,
                    ..FACE
                },
                body_shape: Some(shell),
                arm_shape: Some(front_leg),
                foot: (0.0, 0.0),
                snack: Snack::Leaf,
                job: Job::Gear,
                behind: Some(tail),
                marks: Some(horns),
                front: Some(bang),
                ..Critter::default()
            }],
            |p| {
                peek_higher(p, 6.0);
                peek_higher(p, 3.0);
                off_centre(p, 4.0);
                if matches!(p.arms.1, Arm::Tap(_)) {
                    // The hammer makes its own noise.
                    p.fx = Fx::None;
                }
                if p.curl {
                    // Asleep under its own roof.
                    p.curl = false;
                    p.head = (4.0, 4.0);
                }
                if p.arms.0 == Arm::Mouth {
                    p.head.1 -= 2.0;
                }
                (0, false)
            },
        ),
        // Up goes the tail, bang, bang, and a nod: deal.
        Clip::new("gavel", false, 10, 130, |i, _| Pose {
            fill: scene(i),
            stretch: [1.0, 1.02, 1.05, 0.9, 0.96, 1.03, 0.9, 0.96, 1.0, 1.0][i],
            look: (
                [0, -1, -1, 0, 0, -1, 0, 0, 0, 0][i],
                [0, -1, -1, 0, 0, -1, 0, 0, 0, 0][i],
            ),
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 2.0, 0.0][i]),
            eyes: match i {
                3 | 6 => Eyes::Closed,
                8 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                1 | 2 | 5 => Mouth::Small,
                9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(2, 240), (4, 180), (7, 260), (8, 260), (9, 400)]),
    )
}

// Pliego: a dragon folded out of one sheet of paper, without a single curve.

fn pliego() -> Pet {
    type Pt = (f32, f32);
    /// How far its wings are open: they grow back at the end of its signature.
    fn spread(p: &Pose) -> f32 {
        match act(p) {
            Some(7) => 0.35,
            Some(8) => 0.7,
            _ => 1.0,
        }
    }
    fn wings(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = spread(p);
        let flap = p.ears * 2.0 + p.sway * 1.6;
        for (s, arm) in [(-1.0f32, p.arms.0), (1.0, p.arms.1)] {
            let at = |x: f32, h: f32| r.at(s * (6.0 + (x - 6.0) * k), h);
            // The wings do what hands do for others.
            let (x, h) = match arm {
                Arm::Up => (19.0, 34.0),
                Arm::Wave(w) => (20.0 + w * 1.6, 32.0 - w.abs() * 2.0),
                Arm::Point => (21.6, 27.0),
                Arm::Tap(t) => (20.0, 25.0 - t * 5.0),
                Arm::Out => (20.0, 17.0),
                Arm::Hip => (18.0, 14.0),
                _ => (21.0, 23.0 + flap),
            };
            let (root, tip) = (at(5.0, 15.0), at(x, h));
            let (fold, low) = (at(16.0, 13.0 + (h - 23.0) * 0.4), at(6.0, 7.0));
            c.poly(&[root, tip, fold], if s < 0.0 { LIGHT } else { BASE });
            c.poly(&[root, fold, low], ACCENT);
        }
        // The tail: two folds and a sharp tip.
        let s = p.sway;
        c.poly(&[r.at(-3.0, 7.0), r.at(-14.0, 2.0), r.at(-3.0, 1.0)], BASE);
        c.poly(
            &[r.at(-9.0, 2.0), r.at(-14.0, 2.0), r.at(-17.0, 9.0 + s)],
            ACCENT,
        );
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (top, low) = (r.at(0.0, 17.0), r.at(0.0, 1.0));
        c.poly(&[top, r.at(-9.0, 5.0), low], LIGHT);
        c.poly(&[top, r.at(9.0, 5.0), low], BASE);
        c.poly(
            &[r.at(0.0, 9.0), r.at(-4.6, 4.0), low, r.at(4.6, 4.0)],
            BELLY,
        );
        for s in [-1.0f32, 1.0] {
            let swing = p.step * s;
            let lift = swing.max(0.0) * 2.4
                + if p.step == 0.0 || p.hang {
                    -p.dy.min(0.0)
                } else {
                    0.0
                };
            let x = r.at(s * 5.0, 0.0).0 + swing * 1.8;
            let y = GROUND - lift + p.dy.max(0.0) + if p.hang { 2.0 } else { 0.0 };
            c.poly(
                &[(x - 4.0, y), (x, y - 6.0), (x + 4.0, y)],
                if s < 0.0 { BASE } else { SHADE },
            );
        }
    }
    fn head(c: &mut Canvas, r: &Rig) {
        let at = |x: f32, h: f32| r.on_head(x, h, 0.0);
        let up = r.pose.ears;
        for s in [-1.0f32, 1.0] {
            let tip = at(s * (13.0 - up), 17.6 + up);
            c.poly(&[at(s * 3.6, 6.0), tip, at(s * 9.4, 5.0)], ACCENT);
            c.poly(&[at(s * 6.6, 6.0), tip, at(s * 9.4, 5.0)], ACCENT_SHADE);
        }
        let (brow, chin) = (at(0.0, 8.0), at(0.0, -10.0));
        c.poly(
            &[brow, at(-9.0, 7.4), at(-14.0, 0.0), at(-7.0, -7.6), chin],
            LIGHT,
        );
        c.poly(
            &[brow, at(9.0, 7.4), at(14.0, 0.0), at(7.0, -7.6), chin],
            BASE,
        );
        // The forehead is folded over: a small violet kite.
        c.poly(&[at(-4.0, 8.0), at(4.0, 8.0), at(0.0, 3.0)], ACCENT);
        c.poly(&[at(-7.0, -7.6), at(0.0, -5.6), at(7.0, -7.6), chin], BELLY);
    }
    /// Small folded paws, only for eating and holding things.
    fn paws(c: &mut Canvas, _: &Rig, side: f32, arm: Arm, hand: Option<Pt>) {
        if let (Arm::Mouth | Arm::Hold, Some((x, y))) = (arm, hand) {
            c.poly(
                &[
                    (x - side * 3.0, y),
                    (x + side * 2.4, y - 3.4),
                    (x + side * 2.4, y + 3.0),
                ],
                LIGHT,
            );
        }
    }
    /// Asleep: folded flat like a paper boat, wings over its back.
    fn boat(c: &mut Canvas, r: &Rig) {
        c.poly(
            &[r.at(-20.0, 11.0), r.at(-8.0, 0.0), r.at(-2.0, 13.0)],
            LIGHT,
        );
        c.poly(&[r.at(-14.0, 0.0), r.at(-2.0, 14.0), r.at(14.0, 0.0)], BASE);
        c.poly(
            &[
                r.at(-12.0, 6.0),
                r.at(-3.0, 19.0 * r.pose.stretch),
                r.at(4.0, 8.0),
            ],
            ACCENT,
        );
    }
    /// The sheet: open, folded in half, folded into a kite.
    fn sheet(c: &mut Canvas, r: &Rig) {
        let at = |x: f32, h: f32| r.on_head(x, h, 0.0);
        let line = |c: &mut Canvas, a: Pt, b: Pt| {
            let mut m = Canvas::new();
            m.limb(a, b, 0.5, 0.5, Tones::flat(SHADE));
            c.inside(&m);
        };
        match act(r.pose) {
            Some(5) => {
                c.poly(&[at(-20.0, -12.0), at(0.0, 13.0), at(0.0, -12.0)], LIGHT);
                c.poly(&[at(20.0, -12.0), at(0.0, 13.0), at(0.0, -12.0)], BASE);
                line(c, at(0.0, 13.0), at(0.0, 5.0));
            }
            Some(6) => {
                c.poly(&[at(0.0, 16.0), at(-13.0, 2.0), at(0.0, -14.0)], LIGHT);
                c.poly(&[at(0.0, 16.0), at(13.0, 2.0), at(0.0, -14.0)], BASE);
                c.poly(&[at(0.0, 16.0), at(-5.0, 10.4), at(5.0, 10.4)], ACCENT);
                c.poly(&[at(-6.0, -6.6), at(6.0, -6.6), at(0.0, -14.0)], ACCENT);
            }
            _ => {
                let k = 15.0;
                c.poly(&[at(-k, k), at(k, k), at(k, -k), at(-k, -k)], LIGHT);
                line(c, at(-k, k), at(-8.0, 8.0));
                line(c, at(k, k), at(8.0, 8.0));
                line(c, at(-k, -k), at(-7.0, -7.0));
                line(c, at(k, -k), at(7.0, -7.0));
                line(c, at(0.0, k), at(0.0, 7.0));
                line(c, at(0.0, -k), at(0.0, -8.0));
                line(c, at(-k, 0.0), at(-11.0, 0.0));
                line(c, at(k, 0.0), at(11.0, 0.0));
            }
        }
    }
    let face = Face {
        nose: Nose::None,
        eye_at: (6.0, 0.0),
        mouth_h: -4.6,
        ..FACE
    };
    let dragon = Critter {
        head: part(13.0, 9.0, 2.0, 23.0),
        body: part(8.0, 7.0, 2.0, 9.0),
        ears: Ears::None,
        belly: None,
        face,
        head_shape: Some(head),
        body_shape: Some(body),
        arm_shape: Some(paws),
        foot: (0.0, 0.0),
        snack: Snack::Seed,
        job: Job::Notes,
        behind: Some(wings),
        ..Critter::default()
    };
    let asleep = Critter {
        head: part(13.0, 9.0, 2.0, 10.6),
        body: part(8.0, 7.0, 2.0, 9.0),
        ears: Ears::None,
        belly: None,
        face,
        head_shape: Some(head),
        body_shape: Some(boat),
        arm: 0.0,
        foot: (0.0, 0.0),
        ..Critter::default()
    };
    let flat = Critter {
        single: true,
        head: part(15.0, 15.0, 2.0, 16.0),
        body: NO_BODY,
        ears: Ears::None,
        belly: None,
        face,
        head_shape: Some(sheet),
        arm: 0.0,
        foot: (0.0, 0.0),
        ..Critter::default()
    };
    pet(
        "pliego",
        Colors {
            line: 0x40324e,
            base: 0xe9c9f5,
            shade: 0xbaa4da,
            light: 0xffe6fd,
            belly: 0xfdf7ff,
            belly_shade: 0xe8d6ee,
            accent: 0x8e4fc0,
            accent_shade: 0x5833a3,
            extra: 0x79c9b4,
        },
        Cast(vec![dragon, asleep, flat], |p| {
            if p.curl {
                p.curl = false;
                p.head.0 += 6.0;
                return (1, false);
            }
            (if matches!(act(p), Some(2..=6)) { 2 } else { 0 }, false)
        }),
        // Opens out into a plain sheet, thinks, and folds itself back.
        Clip::new("refold", false, 10, 150, |i, _| Pose {
            fill: scene(i),
            stretch: [0.94, 1.08, 1.0, 1.0, 1.0, 1.0, 1.0, 0.96, 1.0, 1.04][i],
            arms: match i {
                1 | 9 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            ears: [0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.8, 0.0, 1.0][i],
            look: ([0, 0, 0, -1, 1, 0, 0, 0, 0, 0][i], 0),
            eyes: match i {
                0 | 1 | 5 | 6 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                9 => Mouth::Laugh,
                2..=6 => Mouth::Small,
                _ => Mouth::Smile,
            },
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(3, 320), (4, 320), (9, 460)]),
    )
}

// Ascua: a small dragon in love with its heap of coins, one for each task you finish.

fn ascua() -> Pet {
    /// How big the heap is: it grows with the session.
    fn heap(p: &Pose) -> f32 {
        match act(p) {
            Some(0) => 0.0,
            Some(_) => 0.2,
            None => p.fill.clamp(0.0, 1.0),
        }
    }
    fn coins(c: &mut Canvas, r: &Rig) {
        let full = heap(r.pose);
        let (x, y) = r.at(0.0, 0.0);
        let (x, y) = (x.round() as i32 - 2, y.round() as i32);
        let coin = &[" yyy ", "yyyyy", "aaaaa", " aaa "];
        let rows: [&[i32]; 4] = [
            &[-6, 0, 6],
            &[-10, -4, 3, 9],
            &[-13, -7, -1, 5, 12],
            &[-16, -10, -4, 2, 8, 14],
        ];
        // From the back to the front; a full heap has an extra row on top and wider ones below.
        for (k, row) in rows.iter().enumerate() {
            if k == 0 && full < 0.3 {
                continue;
            }
            for (j, dx) in row.iter().enumerate() {
                let mut m = Canvas::new();
                // They roll under its feet when it walks.
                let roll = i32::from(r.pose.step > 0.3);
                let up = 13 - k as i32 * 3 + (j as i32 + k as i32 + roll) % 2;
                let wide = (*dx as f32 * (1.0 + full * 0.12)).round() as i32;
                put(&mut m, x + wide, y - up, coin);
                m.cut_below(y);
                c.over(&m, Edge::Line(ACCENT_SHADE));
            }
        }
        // Finished work, neatly stacked at its side.
        for k in 0..(full * 5.0).round() as i32 {
            let mut m = Canvas::new();
            put(&mut m, x - 16 + k % 2, y - 7 - k * 3, coin);
            c.over(&m, Edge::Line(LINE));
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let up = heap(r.pose);
        let (x, y) = r.at(0.0, 14.0 + up);
        c.blob(x, y, r.w(9.6), 8.4 * r.pose.stretch, 2.2, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        let (x, y) = r.at(r.pose.turn, 13.0 + up);
        m.blob(x, y, r.w(6.4), 7.0, 2.2, 0.0, Tones::flat(BELLY));
        for k in [-1.0f32, 2.0] {
            m.limb(
                (x - 6.0, y + k),
                (x + 6.0, y + k),
                0.5,
                0.5,
                Tones::flat(BELLY_SHADE),
            );
        }
        c.inside(&m);
        coins(c, r);
        // Soles towards you, on top of the coins.
        for s in [-1.0f32, 1.0] {
            let mut f = Canvas::new();
            let lift = (r.pose.step * s).max(0.0) * 2.4;
            let (x, y) = r.at(s * 7.4, 8.6 + up + lift);
            f.blob(x, y, 3.2, 2.8, 2.0, 0.0, Tones(BASE, SHADE, BASE));
            let mut pad = Canvas::new();
            pad.blob(x, y + 0.4, 1.6, 1.4, 2.0, 0.0, Tones::flat(BLUSH));
            f.inside(&pad);
            c.over(&f, Edge::Line(LINE));
        }
    }
    fn wings(c: &mut Canvas, r: &Rig) {
        // The tail hugs the heap from behind and its spade looks out on the right.
        let s = r.pose.sway;
        let tip = r.at(20.6, 12.6 + s);
        let pts = [r.at(6.0, 8.0), r.at(15.0, 5.0), r.at(20.4, 7.0), tip];
        c.curve(&pts, 2.8, 1.2, Tones::flat(BASE));
        let spade = [(-3.0, 0.6), (0.0, -4.4), (3.0, 0.6)].map(|(x, y)| (tip.0 + x, tip.1 + y));
        c.poly(&spade, EXTRA);
        let flap = r.pose.ears * 1.6 + s;
        for s in [-1.0f32, 1.0] {
            let at = |x: f32, h: f32| r.at(s * x, h);
            c.poly(
                &[
                    at(7.0, 19.0),
                    at(16.0, 25.0 + flap),
                    at(18.6, 17.0 + flap),
                    at(14.6, 17.6 + flap * 0.6),
                    at(12.6, 12.6 + flap * 0.4),
                    at(7.0, 13.0),
                ],
                EXTRA,
            );
        }
    }
    fn face(c: &mut Canvas, r: &Rig) {
        let up = r.pose.ears;
        for s in [-1.0f32, 1.0] {
            let mut h = Canvas::new();
            let pts = [
                r.on_head(s * 6.4, 6.4, 0.0),
                r.on_head(s * 8.6, 11.0 + up * 0.5, 0.0),
                r.on_head(s * 12.0, 13.4 + up, 0.0),
            ];
            h.curve(&pts, 2.2, 0.7, Tones::flat(ACCENT));
            c.under(&h);
        }
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -4.2, 1.2);
        m.blob(x, y, 5.6, 3.6, 2.3, 0.0, Tones(LIGHT, BASE, LIGHT));
        c.over(&m, Edge::Melt);
        put(c, x.round() as i32 - 3, y.round() as i32 - 2, &["s    s"]);
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 7.6, 18.0);
        let to = match (act(r.pose), arm, hand) {
            // Hugging the whole heap.
            (Some(6..=7), ..) => r.at(side * 14.0, 5.0),
            (Some(i @ 2..=4), Arm::Point, _) => r.at(i as f32 * 4.0 - 6.0, 8.0),
            (_, Arm::Rest, _) | (_, _, None) => r.at(side * 10.0, 13.0),
            (_, _, Some(q)) => q,
        };
        c.limb(from, to, 1.9, 2.1, Tones::BODY);
    }
    fn extras(c: &mut Canvas, r: &Rig) {
        match act(r.pose) {
            Some(0) => {
                let (x, y) = r.at(13.0, 22.0);
                put(c, x as i32, y as i32, &[" yy ", "ywya", "yyya", " aa "]);
            }
            Some(i @ 8..=9) => {
                // Drifts away over the wing, clear of the head.
                let (x, y) = r.at(15.4 + (i - 8) as f32 * 2.0, 30.6 + (i - 8) as f32 * 7.0);
                let small = &[" ww ", "w  w", " ww "][..];
                let big = &[" www ", "w   w", "w   w", " www "][..];
                put(c, x as i32, y as i32, if i == 8 { small } else { big });
            }
            _ => {}
        }
    }
    let filled = |id, fill| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    let mut ascua = pet(
        "ascua",
        Colors {
            line: 0x3b0c1d,
            base: 0xdc5f74,
            shade: 0xac3c6a,
            light: 0xed817b,
            belly: 0xffdfbd,
            belly_shade: 0xedbfa1,
            accent: 0xf7b23b,
            accent_shade: 0xda8424,
            extra: 0x7a3a63,
        },
        Cast(
            vec![Critter {
                head: part(12.0, 9.2, 2.2, 26.0),
                body: part(9.6, 8.0, 2.2, 14.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye_at: (6.4, 1.2),
                    mouth_h: -4.4,
                    ..FACE
                },
                body_shape: Some(body),
                arm_shape: Some(arm),
                foot: (0.0, 0.0),
                snack: Snack::Cookie,
                job: Job::Abacus,
                behind: Some(wings),
                marks: Some(face),
                front: Some(extras),
                ..Critter::default()
            }],
            |p| {
                firm(p);
                if p.curl {
                    // Asleep on top of its coins, cheek on the gold.
                    (p.curl, p.sit) = (false, false);
                    p.head.1 += 8.0;
                    p.arms = (Arm::Hold, Arm::Hold);
                }
                (0, false)
            },
        ),
        // One more coin, counts them, loses count, hugs them all.
        Clip::new("hoardcount", false, 10, 170, |i, _| Pose {
            fill: scene(i),
            arms: match i {
                0 => (Arm::Rest, Arm::Up),
                2..=4 => (Arm::Hip, Arm::Point),
                _ => (Arm::Rest, Arm::Rest),
            },
            head: (0.0, [0.0, 0.0, 1.0, 1.0, 1.0, 0.0, 7.0, 7.0, 0.0, 0.0][i]),
            look: (
                [1, 0, 0, 1, 1, 0, 0, 0, 0, 0][i],
                [-1, 1, 1, 1, 1, 0, 0, 0, 0, 0][i],
            ),
            eyes: match i {
                5 => Eyes::Dizzy,
                6 | 7 => Eyes::Happy,
                8 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                2..=5 => Mouth::Small,
                8 => Mouth::Oh,
                _ => Mouth::Smile,
            },
            sway: wave(i as f32 / 4.0),
            fx: match i {
                7 => Fx::Hearts(3),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(5, 340), (7, 340), (9, 420)]),
    );
    ascua.extra = vec![filled("idle_half", 0.5), filled("idle_full", 1.0)];
    ascua
}

// Meandro: a river dragon that flows in an S even when it stands still.

fn meandro() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    /// The river: from the neck to the tail, bending twice.
    fn river(r: &Rig) -> Vec<(f32, f32)> {
        let s = r.pose.sway;
        vec![
            r.at(6.0, 20.0),
            r.at(-7.0, 20.0),
            r.at(-14.0, 15.6 + s * 0.4),
            r.at(-7.0, 11.4),
            r.at(7.0, 11.0),
            r.at(14.6, 7.0 - s * 0.4),
            r.at(7.0, 3.0),
            r.at(-7.0, 2.8 + s * 0.3),
            r.at(-14.0, 5.0 + s),
        ]
    }
    /// Orange teeth along the outside of the bends.
    fn mane(c: &mut Canvas, pts: &[(f32, f32)], center: Option<(f32, f32)>) {
        for w in pts.windows(2) {
            for k in [0.25f32, 0.75] {
                let (x, y) = (
                    w[0].0 + (w[1].0 - w[0].0) * k,
                    w[0].1 + (w[1].1 - w[0].1) * k,
                );
                let (mut nx, mut ny) = (0.0, -1.0);
                if let Some(o) = center {
                    let d = ((x - o.0) * (x - o.0) + (y - o.1) * (y - o.1))
                        .sqrt()
                        .max(1.0);
                    (nx, ny) = ((x - o.0) / d, (y - o.1) / d);
                }
                let tip = (x + nx * 6.6, y + ny * 6.6);
                c.poly(&[(x - 2.4, y + 0.4), tip, (x + 2.4, y - 0.4)], ACCENT);
            }
        }
    }
    fn tuft(c: &mut Canvas, tip: (f32, f32), dx: f32, dy: f32) {
        let mut m = Canvas::new();
        m.limb(tip, (tip.0 + dx, tip.1 + dy), 2.8, 0.7, Tones::flat(ACCENT));
        c.under(&m);
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let pts = river(r);
        tube(c, &pts, 3.6, 1.7, SKIN);
        let mut m = Canvas::new();
        for (a, b) in [
            ((-4.0, 23.0), (-7.0, 27.0)),
            ((-10.0, 21.0), (-15.0, 24.0)),
            ((-15.0, 17.0), (-21.0, 18.0)),
        ] {
            let (dx, dy) = (b.0 - a.0, b.1 - a.1);
            let side = |k: f32| r.at(a.0 - dx * 0.4 + dy * k, a.1 - dy * 0.4 - dx * k);
            m.poly(&[side(0.7), r.at(b.0, b.1), side(-0.7)], ACCENT);
        }
        c.under(&m);
        tuft(c, pts[8], -5.0, 5.0);
    }
    fn face(c: &mut Canvas, r: &Rig) {
        let up = r.pose.ears;
        let mut back = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let at = |x: f32, h: f32| r.on_head(s * x, h, 0.0);
            // A forked horn, and a lock of mane under it.
            back.limb(
                at(5.4, 6.0),
                at(8.4, 14.0 + up),
                1.5,
                0.8,
                Tones::flat(BELLY),
            );
            back.limb(
                at(6.8, 10.0),
                at(11.4, 11.4 + up),
                0.9,
                0.7,
                Tones::flat(BELLY),
            );
            back.poly(&[at(8.0, 6.0), at(15.4, 5.0 + up), at(9.0, -1.0)], ACCENT);
        }
        back.poly(
            &[
                r.on_head(-4.0, 6.0, 0.0),
                r.on_head(0.0, 13.0, 0.0),
                r.on_head(4.0, 6.0, 0.0),
            ],
            ACCENT,
        );
        c.under(&back);
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -4.4, 1.2);
        m.blob(x, y, 6.6, 3.8, 2.3, 0.0, Tones::BELLY);
        c.inside(&m);
        put(c, x.round() as i32 - 2, y.round() as i32 - 3, &["s  s"]);
    }
    /// Its whiskers are its hands: they wave, point and tap.
    fn whiskers(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway * 1.4;
        for (k, arm) in [(-1.0f32, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            let (mid, tip) = match arm {
                Arm::Up => ((12.6, -7.0), (16.0, 3.0)),
                Arm::Wave(w) => ((12.6, -7.0), (15.6 + w * 1.4, 3.0 - w.abs() * 2.0)),
                Arm::Point => ((11.0, -5.0), (16.6, -3.0)),
                Arm::Tap(t) => ((11.0, -7.0), (16.0, 1.0 - t * 6.0)),
                _ => ((11.0, -7.0), (15.0, -4.6 + s)),
            };
            let pts = [
                r.on_head(k * 7.0, -4.0, 1.2),
                r.on_head(k * mid.0, mid.1, 1.0),
                r.on_head(k * tip.0, tip.1, 0.8),
            ];
            let w = if arm == Arm::Rest { 0.7 } else { 1.0 };
            c.curve(&pts, w, w - 0.1, Tones::flat(EXTRA));
        }
        desk(c, r, Job::Paint, 6.0, 14.0);
    }
    fn hands(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        if matches!(arm, Arm::Mouth | Arm::Hold | Arm::Hip) {
            let to = hand_at(r, side, arm, 7.0, 17.0, 11.0);
            paw(c, r.at(7.0 + side * 4.6, 18.0), to, arm, 1.7, SKIN);
        }
    }
    /// Asleep, the river goes round: a coil with the head on top.
    fn coil(c: &mut Canvas, r: &Rig) {
        let mut low = Canvas::new();
        let (x, y) = r.at(-1.0, 5.0);
        low.blob(x, y, 18.0, 4.8, 2.4, 0.0, Tones::BODY);
        tuft(&mut low, r.at(-16.0, 6.0), -3.0, -6.0);
        c.over(&low, Edge::Melt);
        let mut high = Canvas::new();
        let (x, y) = r.at(-2.0, 11.6);
        high.blob(x, y, 13.0, 4.0 * r.pose.stretch, 2.4, 0.0, Tones::BODY);
        c.over(&high, Edge::Line(SHADE));
        let mut m = Canvas::new();
        mane(
            &mut m,
            &[r.at(-14.0, 11.0), r.at(-6.0, 12.6), r.at(2.0, 12.6)],
            None,
        );
        c.under(&m);
    }
    fn ring(c: &mut Canvas, r: &Rig) {
        let i = act(r.pose).unwrap_or(1);
        let o = r.at(0.0, LOOP.1);
        let head = turn_at(i);
        let long = 4.2 + i as f32 * 0.2;
        let pts: Vec<_> = (0..=10)
            .map(|k| {
                let a = head - k as f32 / 10.0 * long;
                (o.0 + cos(a) * LOOP.0, o.1 - sin(a) * LOOP.0)
            })
            .collect();
        tube(c, &pts, 4.2, 1.8, SKIN);
        let mut m = Canvas::new();
        mane(&mut m, &pts, Some(o));
        c.under(&m);
    }
    /// Radius and height of the loop it swims in its signature.
    const LOOP: (f32, f32) = (11.6, 21.0);
    fn turn_at(i: usize) -> f32 {
        0.9 + i as f32 * 0.785
    }
    let face_of = Face {
        nose: Nose::None,
        eye_at: (6.0, 1.4),
        mouth_h: -4.6,
        ..FACE
    };
    let dragon = |body_shape, arm_shape| Critter {
        head: part(11.0, 8.4, 2.2, 26.0),
        body: part(8.0, 6.0, 2.0, 12.0),
        ears: Ears::None,
        belly: None,
        face: face_of,
        body_shape: Some(body_shape),
        arm_shape,
        arm: 0.0,
        float: 1.0,
        foot: (0.0, 0.0),
        snack: Snack::Fish,
        job: Job::Paint,
        marks: Some(face),
        front: Some(whiskers),
        ..Critter::default()
    };
    pet(
        "meandro",
        Colors {
            line: 0x01403a,
            base: 0x4fb59b,
            shade: 0x038f87,
            light: 0x83c9a6,
            belly: 0xf6efc2,
            belly_shade: 0xd0d7a4,
            accent: 0xe9853f,
            accent_shade: 0xc45a38,
            extra: 0xf4a6b8,
        },
        Cast(
            vec![
                dragon(body, Some(hands)),
                dragon(coil, None),
                dragon(ring, None),
            ],
            |p| {
                firm(p);
                if p.curl {
                    p.curl = false;
                    p.sit = true;
                    off_centre(p, 3.0);
                    p.head.1 += 8.0;
                    return (1, false);
                }
                if let Some(i @ 1..=8) = act(p) {
                    let a = turn_at(i);
                    p.head = (cos(a) * LOOP.0, 26.0 - LOOP.1 - sin(a) * LOOP.0);
                    return (2, false);
                }
                off_centre(p, 7.0);
                (0, false)
            },
        ),
        // Swims after its own tail until the circle closes.
        Clip::new("loopback", false, 10, 110, |i, _| Pose {
            fill: scene(i),
            eyes: match i {
                7..=9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if i > 6 { Mouth::Laugh } else { Mouth::Smile },
            sway: wave(i as f32 / 5.0),
            fx: if i == 8 { Fx::Hearts(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(8, 400), (9, 300)]),
    )
}

// Siseo: a tidy snake that stacks itself into a tower of rings.

fn siseo() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    /// Rings still stacked in each frame of the signature.
    const STACK: [usize; 10] = [3, 2, 1, 0, 0, 0, 1, 2, 3, 3];
    fn stack(p: &Pose) -> usize {
        act(p).map_or(3, |i| STACK[i])
    }
    fn diamond(c: &mut Canvas, x: f32, y: f32) {
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 2, y - 2, &[" aa ", "aaaa", "aaaa", " aa "]);
    }
    fn tower(c: &mut Canvas, r: &Rig, rings: usize) {
        let p = r.pose;
        // What is not in the tower lies along the floor.
        let out = 3 - rings.min(3);
        let mut line = Canvas::new();
        if out > 0 && act(p).is_some() {
            let to = if rings == 0 { 10.0 } else { 0.0 };
            line.limb(r.at(-18.0, 3.4), r.at(to, 3.8), 2.2, 3.8, SKIN);
            let mut m = Canvas::new();
            for x in [-12.0f32, -4.0, 4.0] {
                let (x, y) = r.at(x, 4.0);
                diamond(&mut m, x, y);
            }
            line.inside(&m);
        }
        c.over(&line, Edge::Melt);
        for k in 0..rings {
            let mut ring = Canvas::new();
            let wobble = p.sway * k as f32 * 0.5 + p.step * [-1.4, 1.0, -0.6][k];
            let (x, y) = r.at(wobble, 5.0 + k as f32 * 6.4);
            let w = [15.4, 12.6, 10.0][k];
            ring.blob(x, y, r.w(w), 4.9, 2.6, 0.0, Tones::BODY);
            let mut m = Canvas::new();
            for i in -2..=2 {
                let shift = if k % 2 == 0 { 0.0 } else { 4.0 };
                diamond(&mut m, x + i as f32 * 8.0 + shift, y + 0.4);
            }
            ring.inside(&m);
            c.over(&ring, Edge::Line(LINE));
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        tower(c, r, stack(r.pose));
    }
    fn nest(c: &mut Canvas, r: &Rig) {
        tower(c, r, 2);
    }
    /// The tip of the tail is its hand: it waves, points and taps.
    fn tail(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if stack(p) < 3 {
            return;
        }
        let hand = match p.arms.1 {
            Arm::Up => Some((17.0, 32.0)),
            Arm::Wave(w) => Some((17.0 + w * 2.4, 31.0 - w.abs())),
            Arm::Point => Some((20.0, 24.0)),
            Arm::Tap(t) => Some((15.6, 24.0 - t * 5.0)),
            _ => None,
        };
        if let Some((x, h)) = hand {
            let mut m = Canvas::new();
            let bend = r.at(16.0, h * 0.7);
            let pts = [r.at(8.0, 5.0), r.at(17.6, 9.0), bend, r.at(x + 1.6, h)];
            tube(&mut m, &pts, 3.0, 1.4, SKIN);
            c.under(&m);
        } else {
            let tip = r.at(-20.4, 6.0 + p.sway * 1.8);
            tube(c, &[r.at(-8.0, 3.0), r.at(-16.0, 2.6), tip], 2.6, 1.0, SKIN);
        }
    }
    fn face(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 7.0, 0.3);
        let mut m = Canvas::new();
        diamond(&mut m, x, y);
        c.inside(&m);
        // A quick flick of the tongue.
        if r.pose.mouth == Mouth::Smile && r.pose.sway > 0.3 {
            let (x, y) = r.on_head(0.0, r.head.ry * -0.36, 1.2);
            put(
                c,
                x.round() as i32 - 2,
                y.round() as i32 + 2,
                &[" rr ", " rr ", "r  r"],
            );
        }
    }
    let snake = |body_shape| Critter {
        head: part(10.6, 8.0, 2.3, 26.4),
        body: part(9.0, 6.0, 2.0, 9.0),
        ears: Ears::None,
        belly: None,
        face: Face {
            nose: Nose::None,
            eye_at: (6.0, 0.8),
            mouth_h: -2.9,
            ..FACE
        },
        body_shape: Some(body_shape),
        arm: 0.0,
        foot: (0.0, 0.0),
        snack: Snack::Berry,
        job: Job::Abacus,
        behind: Some(tail),
        marks: Some(face),
        ..Critter::default()
    };
    pet(
        "siseo",
        Colors {
            line: 0x503201,
            base: 0xe8b13a,
            shade: 0xcc831a,
            light: 0xedd270,
            belly: 0xfff0bd,
            belly_shade: 0xeed099,
            accent: 0x3f7d6a,
            accent_shade: 0x005b53,
            extra: 0x8cc152,
        },
        Cast(vec![snake(body), snake(nest)], |p| {
            p.head.0 += 1.0;
            p.turn *= 0.35;
            if p.curl {
                (p.curl, p.sit) = (false, true);
                p.head.1 += 7.0;
                return (1, false);
            }
            let n = stack(p);
            if n < 3 {
                p.head.0 += [9.0, 3.0, 1.0][n];
                p.head.1 += [17.4, 11.0, 6.0][n];
            }
            (0, false)
        }),
        // Unrolls into a straight line, checks it, and stacks up again.
        Clip::new("unstack", false, 10, 140, |i, _| Pose {
            fill: scene(i),
            stretch: [0.92, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.0][i],
            turn: [0.0, 0.0, 0.0, 0.0, -1.0, 0.6, 0.0, 0.0, 0.0, 0.0][i],
            look: (
                [0, 0, 0, 0, -1, 1, 0, 0, 0, 0][i],
                i32::from(i == 1 || i == 2),
            ),
            eyes: match i {
                4 => Eyes::Half,
                5 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if i == 9 { Mouth::Laugh } else { Mouth::Smile },
            ..Pose::default()
        })
        .hold(&[(3, 240), (4, 380), (5, 300), (9, 400)]),
    )
}

// Asomo: a garden eel that is always half underground, and takes its hole along.

fn asomo() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    /// Where the hole is and how far it has sunk, for each frame of the signature.
    const HIDE: [(f32, f32); 10] = [
        (0.0, 0.0),
        (0.0, -1.0),
        (0.0, 40.0),
        (0.0, 40.0),
        (11.0, 40.0),
        (11.0, 15.0),
        (11.0, -1.0),
        (11.0, 0.0),
        (6.0, 0.0),
        (1.0, 0.0),
    ];
    fn stalk(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let neck = r.on_head(-1.0, -2.0, 0.0);
        let foot = r.at(-1.0, 1.0);
        let tall = foot.1 - neck.1;
        // Bent like a question mark.
        let pts = [
            foot,
            (foot.0 - 3.6 - s * 0.6, foot.1 - tall * 0.3),
            (foot.0 - 5.0 - s * 0.4, foot.1 - tall * 0.66),
            neck,
        ];
        // A sea-blue fin from the top of the head all down its back.
        let mut fin = Canvas::new();
        let top = r.on_head(-6.4, 4.0, -0.4);
        let back = [pts[0], pts[1], pts[2], r.on_head(-8.4, -2.0, -0.4), top];
        fin.curve(
            &back.map(|(x, y)| (x - 2.8, y)),
            3.0,
            2.6,
            Tones::flat(EXTRA),
        );
        c.over(&fin, Edge::Melt);
        let mut m = Canvas::new();
        tube(&mut m, &pts, 3.6, 3.9, SKIN);
        let mut spots = Canvas::new();
        let small = &["aa", "aa"][..];
        let big = &[" aa ", "aaaa", "aaaa", " aa "][..];
        for (k, dx, art) in [(0.2, -3.0, big), (0.56, -7.0, small), (0.68, -4.0, big)] {
            let (x, y) = (foot.0 + dx, foot.1 - tall * k);
            put(&mut spots, x.round() as i32, y.round() as i32 - 1, art);
        }
        m.inside(&spots);
        c.over(&m, Edge::Line(SHADE));
    }
    fn freckles(c: &mut Canvas, r: &Rig) {
        for (x, h, art) in [(-5.0, 6.4, &["aa", "aa"][..]), (1.0, 7.0, &["aaa", "aaa"])] {
            let (x, y) = r.on_head(x, h, 0.4);
            let mut m = Canvas::new();
            put(&mut m, x.round() as i32, y.round() as i32, art);
            c.inside(&m);
        }
    }
    fn fin(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let from = r.on_head(side * 5.0, -5.4, 0.0);
        let (x, h) = match arm {
            Arm::Up => (13.4, 3.0),
            Arm::Wave(s) => (13.4 + s, 2.0 - s * 2.0),
            Arm::Point => (14.4, -4.0),
            Arm::Tap(s) => (11.4, -4.0 - s * 4.0),
            Arm::Out => (13.0, -7.0),
            Arm::Hip | Arm::Hold => (7.0, -11.0),
            Arm::Mouth => (4.4, -6.4),
            // Folded away along the body.
            Arm::Rest => return,
        };
        paw(
            c,
            from,
            r.on_head(side * x, h, 0.0),
            arm,
            1.8,
            Tones::flat(LIGHT),
        );
    }
    fn mound(c: &mut Canvas, x: f32, y: f32, w: f32, hole: bool) {
        let mut m = Canvas::new();
        m.blob(x, y - 0.4, w, 5.4, 2.2, 0.0, Tones::BELLY);
        m.cut_below(y as i32);
        let mut rim = Canvas::new();
        if hole {
            rim.blob(x - 1.0, y - 4.8, 6.4, 1.5, 2.0, 0.0, Tones::flat(LINE));
        }
        m.inside(&rim);
        put(&mut m, (x - w * 0.6) as i32, y as i32 - 3, &["BB"]);
        c.over(&m, Edge::Line(LINE));
    }
    /// Sand on top of everything: whatever is below the hole is not there.
    fn sand(c: &mut Canvas, r: &Rig) {
        let i = act(r.pose);
        let (x, y) = r.at(0.0, 0.0);
        let y = if r.pose.hang { y } else { y.max(GROUND) };
        if i.is_some_and(|i| HIDE[i].1 > 30.0) {
            *c = Canvas::new();
            c.wear = WearSpot::Hidden;
        }
        let rim = (y - 4.0) as i32;
        c.cut_below(rim);
        match i {
            Some(2) => {
                mound(c, x, y, 12.0, false);
                put(
                    c,
                    x as i32 - 8,
                    y as i32 - 12,
                    &["BB     ", "BB   BB", "     BB"],
                );
            }
            Some(3) => mound(c, x, y, 13.0, true),
            Some(4) => {
                mound(c, x - 11.0, y, 12.0, true);
                mound(c, x, y, 9.0, false);
            }
            Some(5) => {
                mound(c, x - 11.0, y, 11.0, true);
                sand_front(c, x, y);
            }
            _ => sand_front(c, x, y),
        }
        desk(c, r, Job::Seedling, 7.0, 5.0);
    }
    /// The near side of the hole, so the eel comes out of it and not from behind.
    fn sand_front(c: &mut Canvas, x: f32, y: f32) {
        let mut m = Canvas::new();
        mound(&mut m, x, y, 14.0, true);
        let mut near = Canvas::new();
        for py in 0..CELL as i32 {
            for px in 0..CELL as i32 {
                let stalk = (px as f32 + 0.5 - x + 1.0).abs() < 5.0 && (py as f32) < y - 3.6;
                if !stalk || c.get(px, py) == 0 {
                    near.set(px, py, m.get(px, py));
                }
            }
        }
        c.over(&near, Edge::Melt);
    }
    pet(
        "asomo",
        Colors {
            line: 0x453804,
            base: 0xf3ea9a,
            shade: 0xdebc63,
            light: 0xfffae9,
            belly: 0xf3c98b,
            belly_shade: 0xcfb362,
            accent: 0x3b4468,
            accent_shade: 0x262149,
            extra: 0x63b7c9,
        },
        Cast(
            vec![Critter {
                head: part(10.0, 7.8, 2.2, 31.0),
                body: part(4.0, 6.0, 2.0, 10.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.0, 0.6),
                    mouth_h: -3.4,
                    ..FACE
                },
                body_shape: Some(|_, _| {}),
                arm_shape: Some(fin),
                foot: (0.0, 0.0),
                snack: Snack::Drop,
                job: Job::Seedling,
                behind: Some(stalk),
                marks: Some(freckles),
                front: Some(sand),
                ..Critter::default()
            }],
            |p| {
                off_centre(p, 4.0);
                no_dust(p);
                if p.curl {
                    // Asleep: only the head is left outside, resting on the sand.
                    p.curl = false;
                    p.head = (1.0, 19.0);
                }
                if let Some(i) = act(p) {
                    p.dx += HIDE[i].0;
                    p.head.1 += HIDE[i].1;
                    p.head.0 -= HIDE[i].0 * 0.2;
                }
                (0, false)
            },
        ),
        // Gone in a blink, and out again through a second hole.
        Clip::new("popdown", false, 10, 130, |i, _| Pose {
            fill: scene(i),
            eyes: match i {
                1 | 5 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: ([0, 0, 0, 0, 0, -1, -1, 1, 0, 0][i], 0),
            mouth: if i == 1 { Mouth::Oh } else { Mouth::Smile },
            sway: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, -1.0, 1.0, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(0, 200), (1, 200), (3, 300), (5, 260), (9, 300)]),
    )
}

// Tomo: a bookworm that lives in a thick book and never gets its glasses to stay up.

fn tomo() -> Pet {
    const SKIN: Tones = Tones(BASE, SHADE, BASE);
    /// Which page it is on (left to right) and how deep it has gone, in its signature.
    const PAGE: [(f32, f32); 10] = [
        (0.0, 0.0),
        (0.0, 14.0),
        (0.0, 40.0),
        (0.0, 40.0),
        (0.0, 40.0),
        (0.0, 40.0),
        (4.4, 12.0),
        (4.4, -1.0),
        (4.0, 0.0),
        (2.0, 0.0),
    ];
    fn hole(p: &Pose) -> f32 {
        act(p).map_or(0.0, |i| PAGE[i].0)
    }
    fn worm(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let neck = r.on_head(-1.0, -3.0, 0.0);
        let foot = r.at(-1.0 + hole(r.pose), 8.0);
        let tall = foot.1 - neck.1;
        let pts = [
            foot,
            (foot.0 - 3.0 - s * 0.6, foot.1 - tall * 0.4),
            (neck.0 - 3.0, neck.1 + tall * 0.3),
            neck,
        ];
        tube(c, &pts, 5.8, 5.6, SKIN);
        let mut rings = Canvas::new();
        for k in [0.12f32, 0.4, 0.68] {
            let (x, y) = (foot.0 + (neck.0 - foot.0) * k - 2.0, foot.1 - tall * k);
            rings.limb(
                (x - 9.0, y - 0.6),
                (x + 9.0, y + 0.6),
                0.6,
                0.6,
                Tones::flat(SHADE),
            );
        }
        c.inside(&rings);
    }
    fn hands(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let x = hole(r.pose);
        // Worms have no arms, except when they need one.
        if arm == Arm::Rest || r.pose.head.1 > 6.0 {
            return;
        }
        let from = r.at(x + side * 4.0 - 1.0, 16.0);
        let to = hand_at(r, side, arm, x, 15.0, 10.0);
        paw(c, from, to, arm, 1.8, SKIN);
    }
    fn glasses(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let mut stubs = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let tip = r.on_head(s * 6.4, 11.4 + p.ears, 0.0);
            stubs.limb(
                r.on_head(s * 4.0, 6.0, 0.0),
                tip,
                1.0,
                1.0,
                Tones::flat(SHADE),
            );
            stubs.blob(tip.0, tip.1, 1.9, 1.9, 2.0, 0.0, Tones::flat(ACCENT));
        }
        c.under(&stubs);
        // They slip a little with every breath.
        let slip = if p.sway < -0.4 || p.head.1 > 0.5 {
            1
        } else {
            0
        };
        let (x, y) = r.on_head(0.0, 0.4, 1.0);
        let (x, y) = (x.round() as i32, y.round() as i32 + slip);
        let ring = &[
            " ###### ", "#wwwwww#", "#wwwwww#", "#wwwwww#", "#wwwwww#", "#wwwwww#", "#wwwwww#",
            " ###### ",
        ];
        put(c, x - 9, y - 4, ring);
        put(c, x + 1, y - 4, ring);
        put(c, x - 1, y - 1, &["##"]);
    }
    /// Cover, pages, cover. `open` lifts the top one to let the pages fly.
    fn book(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let i = act(p);
        let gone = i.is_some_and(|i| PAGE[i].1 > 30.0);
        if gone {
            *c = Canvas::new();
            c.wear = WearSpot::Hidden;
        }
        let (x, y) = r.at(0.0, 0.0);
        let y = if p.hang { y } else { y.max(GROUND) };
        let (x, y) = (x.round() as i32, y.round() as i32);
        c.cut_below(y - 9);
        let mut m = Canvas::new();
        for row in 0..10i32 {
            let color = match row {
                0 | 1 | 8 | 9 => ACCENT,
                4 | 6 => BELLY_SHADE,
                _ => WHITE,
            };
            let inset = i32::from((2..8).contains(&row));
            for col in -16..16 - inset {
                m.set(
                    x + col,
                    y - 1 - row,
                    if col < -13 { ACCENT_SHADE } else { color },
                );
            }
        }
        // The bookmark hangs over the pages, further on once it has read more.
        let mark = if matches!(i, Some(4 | 5)) {
            None
        } else {
            Some(if i.is_some_and(|i| i > 5) { 11 } else { 8 })
        };
        if let Some(k) = mark {
            put(&mut m, x + k, y - 8, &["yy", "yy", "yy", "yy", "yy", "y "]);
        }
        c.over(&m, Edge::Line(LINE));
        if let Some(i @ 2..=5) = i {
            // Pages flutter from one side to the other.
            let lean = [-9.0f32, -3.0, 3.0, 9.0][i - 2];
            for (k, tone) in [(0.0f32, BELLY_SHADE), (3.0, WHITE)] {
                let (x, y) = (x as f32, y as f32 - 10.0);
                let mut page = Canvas::new();
                let top = x + lean + k;
                page.poly(
                    &[
                        (x - 2.0, y),
                        (top - 3.0, y - 12.0),
                        (top + 5.0, y - 12.0),
                        (x + 4.0, y),
                    ],
                    tone,
                );
                c.over(&page, Edge::Line(LINE));
            }
        }
        if let Some(i @ 4..=5) = i {
            let up = if i == 4 { 24 } else { 28 };
            put(c, x + 13, y - up, &["yy", "yy", "yy", "yy", "yy", "y "]);
        }
        desk(c, r, Job::Book, 0.0, 14.0);
    }
    pet(
        "tomo",
        Colors {
            line: 0x284216,
            base: 0xb8d97a,
            shade: 0x74ba5e,
            light: 0xe3eb96,
            belly: 0xeefac8,
            belly_shade: 0xcce0a9,
            accent: 0x9c4f4a,
            accent_shade: 0x7a2538,
            extra: 0x79b356,
        },
        Cast(
            vec![Critter {
                head: part(10.8, 8.6, 2.2, 28.0),
                body: part(6.0, 6.0, 2.0, 12.0),
                ears: Ears::None,
                belly: None,
                face: Face {
                    nose: Nose::None,
                    eye: (4, 5),
                    eye_at: (5.0, 0.4),
                    mouth_h: -5.8,
                    blush: false,
                    ..FACE
                },
                body_shape: Some(|_, _| {}),
                arm_shape: Some(hands),
                foot: (0.0, 0.0),
                snack: Snack::Leaf,
                job: Job::Book,
                behind: Some(worm),
                marks: Some(glasses),
                front: Some(book),
                ..Critter::default()
            }],
            |p| {
                off_centre(p, 1.0);
                p.turn *= 0.5;
                no_dust(p);
                if p.curl {
                    // Asleep with its cheek on the cover.
                    p.curl = false;
                    p.head = (2.0, 10.0);
                }
                if let Some(i) = act(p) {
                    p.head.0 += PAGE[i].0;
                    p.head.1 += PAGE[i].1;
                }
                (0, false)
            },
        ),
        // Dives in, the pages fly, and up it comes much closer to the end.
        Clip::new("pageturn", false, 10, 130, |i, _| Pose {
            fill: scene(i),
            eyes: match i {
                1 => Eyes::Closed,
                6 | 7 => Eyes::Wide,
                8 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                6 | 7 => Mouth::Oh,
                8 | 9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            arms: if i == 8 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            fx: if i == 8 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(0, 200), (7, 240), (8, 360), (9, 300)]),
    )
}
