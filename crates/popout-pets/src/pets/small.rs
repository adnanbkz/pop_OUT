//! Small friends: eight bugs, two kitchen-table accidents and four gentle ghosts.

use crate::canvas::{ink::*, Canvas, Edge, Tones, CELL};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{put, Job, Snack};
use crate::math::{cos, sin, wave, TAU};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose};
use crate::{Colors, Model, Palette, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);
const PLUM: Tones = Tones(ACCENT, ACCENT_SHADE, ACCENT);

pub fn pets() -> Vec<Pet> {
    vec![
        zumbon(),
        forzudo(),
        canica(),
        candil(),
        sorbete(),
        aleteo(),
        helice(),
        pasito(),
        saltica(),
        borron(),
        grumo(),
        retal(),
        impar(),
        pavesa(),
    ]
}

/// The common body plus three things these pets need: a change of pose before drawing, whole
/// scenes for some frames of a signature clip, and light that goes on after the outline.
struct Small {
    critter: Critter,
    /// How much further up it comes when it peeks over an edge, for pets with a low face.
    peek: f32,
    /// The flattest it may be squashed: squashing also widens, and wide pets would leave the frame.
    firm: f32,
    before: fn(&mut Pose),
    scene: fn(&Pose) -> Option<Canvas>,
    glow: fn(&mut Canvas, &Pose),
}

impl Model for Small {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut p = *pose;
        if p.cut < CELL as i32 {
            p.dy -= self.peek;
        }
        if p.curl {
            // Lying down, a hair higher, or the lowest row is a stray pixel or two.
            p.dy -= 0.35;
        }
        p.stretch = p.stretch.max(self.firm);
        if self.critter.single && p.arms.0 == Arm::Hold {
            // Without a body there is no room to bow the head over the hands.
            p.head.1 = p.head.1.min(-2.0);
        }
        (self.before)(&mut p);
        let mut c = (self.scene)(&p).unwrap_or_else(|| self.critter.draw(&p));
        (self.glow)(&mut c, &p);
        c
    }
}

impl Small {
    fn new(critter: Critter) -> Small {
        Small {
            critter,
            peek: 0.0,
            firm: 0.0,
            before: |_| {},
            scene: |_| None,
            glow: |_, _| {},
        }
    }

    fn pet(self, id: &'static str, colors: Colors, signature: Clip) -> Pet {
        self.pet_with(|_| {}, id, colors, signature)
    }

    /// Adds the two calm clips of a pet that shows how much you have done today.
    fn filling(self, id: &'static str, colors: Colors, signature: Clip) -> Pet {
        let filled = |id: &'static str, fill: f32| {
            Clip::new(id, true, 6, 170, move |i, t| Pose {
                stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
                head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
                sway: wave(t),
                fill,
                ..Pose::default()
            })
        };
        let mut pet = self.pet(id, colors, signature);
        pet.extra = vec![filled("idle_half", 0.5), filled("idle_full", 1.0)];
        pet
    }

    /// The same, with a last touch to the shared colours.
    fn pet_with(
        self,
        touch: fn(&mut Palette),
        id: &'static str,
        colors: Colors,
        signature: Clip,
    ) -> Pet {
        let mut palette = colors.palette();
        touch(&mut palette);
        Pet {
            id,
            palette,
            model: Box::new(self),
            signature,
            extra: vec![],
        }
    }
}

/// Signature frames carry their number in `fill`, from 10 up: `act(3)` is what `beat` reads as 3.
fn act(i: usize) -> f32 {
    10.0 + i as f32
}

fn beat(p: &Pose) -> Option<usize> {
    (p.fill >= 10.0).then(|| (p.fill - 10.0).round() as usize)
}

/// Repaints what is already there: gets the pixel's centre and colour, returns the new colour.
fn recolor(c: &mut Canvas, f: impl Fn(f32, f32, u8) -> u8) {
    for y in 0..CELL as i32 {
        for x in 0..CELL as i32 {
            let old = c.get(x, y);
            if old != 0 {
                c.set(x, y, f(x as f32 + 0.5, y as f32 + 0.5, old));
            }
        }
    }
}

/// An oval with little tufts all around it.
fn fluffy(c: &mut Canvas, at: (f32, f32), rx: f32, ry: f32, tufts: usize, size: f32, t: Tones) {
    for k in 0..tufts {
        let a = (k as f32 + 0.5) / tufts as f32 * TAU;
        let (u, v) = (cos(a), sin(a));
        let lit = v * 0.8 + u * 0.4;
        let tone = if lit > 0.62 {
            t.1
        } else if lit < -0.66 {
            t.2
        } else {
            t.0
        };
        let k = size * 0.45;
        c.blob(
            at.0 + u * (rx - k),
            at.1 + v * (ry - k),
            size,
            size,
            2.0,
            0.0,
            Tones::flat(tone),
        );
    }
    c.blob(at.0, at.1, rx, ry, 2.1, 0.0, t);
}

/// Arms for pets whose shoulders are not where the common body has them.
struct Arms {
    /// Left and right shoulder: distance from the face's middle, and height.
    at: [(f32, f32); 2],
    size: f32,
    tones: Tones,
    tip: u8,
    mouth_h: f32,
}

impl Arms {
    fn draw(&self, c: &mut Canvas, r: &Rig, side: f32, arm: Arm) {
        let (x, h) = self.at[usize::from(side > 0.0)];
        let (w, t) = (self.size, self.tones);
        let to = |dx: f32, dh: f32| r.at(x + side * dx, h + dh);
        let from = to(-1.4, 0.0);
        let q = match arm {
            Arm::Rest => to(1.0, -4.4),
            Arm::Out => to(5.6, 0.6),
            Arm::Up => to(4.6, 8.6),
            Arm::Wave(s) => to(5.2 + s * 1.8, 8.2 - s.abs() * 1.5),
            Arm::Point => to(8.0, 2.4),
            Arm::Mouth => r.on_head(side * 4.2, self.mouth_h - 3.2, 0.8),
            Arm::Hold => r.at(side * 5.4, 5.6),
            Arm::Tap(k) => to(4.2, 4.0 - k * 4.0),
            Arm::Hip => {
                let elbow = to(3.2, -1.8);
                c.limb(from, elbow, w * 0.9, w * 0.85, t);
                c.limb(elbow, to(-0.6, -4.8), w * 0.85, w * 0.9, t);
                return;
            }
        };
        match arm {
            Arm::Mouth | Arm::Hold => c.blob(q.0, q.1, w * 1.15, w * 1.05, 2.0, 0.0, t),
            Arm::Tap(_) => {
                c.limb(from, q, w, w * 1.2, t);
                c.blob(q.0, q.1, w * 1.9, w * 1.8, 2.0, 0.0, t);
                let mut pad = Canvas::new();
                pad.blob(
                    q.0,
                    q.1 + 0.8,
                    w * 0.85,
                    w * 0.7,
                    2.0,
                    0.0,
                    Tones::flat(BLUSH),
                );
                c.inside(&pad);
                return;
            }
            _ => c.limb(from, q, w, w * 1.05, t),
        }
        if self.tip != 0 {
            let mut m = Canvas::new();
            m.blob(q.0, q.1, w, w, 2.0, 0.0, Tones::flat(self.tip));
            c.inside(&m);
        }
    }
}

/// Plain arms for a wide head on a narrow body: the knocking paw stays beside the face.
fn slim_arm(
    c: &mut Canvas,
    r: &Rig,
    side: f32,
    arm: Arm,
    hand: Option<(f32, f32)>,
    shoulder: (f32, f32),
    size: f32,
) {
    let (x, h) = shoulder;
    let from = r.at(side * x, h);
    match (arm, hand) {
        (Arm::Tap(k), _) => {
            let low = r.head.h - r.head.ry * 0.7;
            let (a, b) = r.at(side * (r.head.rx + 1.6), low - k * 4.0);
            c.limb(from, (a, b), size, size * 1.2, Tones::BODY);
            c.blob(a, b, size * 1.8, size * 1.7, 2.0, 0.0, Tones::BODY);
            c.blob(a, b + 0.6, 1.4, 1.2, 2.0, 0.0, Tones::flat(BLUSH));
        }
        (Arm::Mouth, Some(q)) => {
            c.blob(q.0, q.1, size * 1.15, size * 1.05, 2.0, 0.0, Tones::BODY);
        }
        (_, Some(q)) => c.limb(from, q, size, size * 1.05, Tones::BODY),
        _ => {
            let elbow = r.at(side * (x + 5.2), h - 2.2);
            c.limb(from, elbow, size * 0.9, size * 0.85, Tones::BODY);
            let hip = r.at(side * (x + 0.8), h - 5.6);
            c.limb(elbow, hip, size * 0.85, size * 0.9, Tones::BODY);
        }
    }
}

/// A feeler: a thin curve from the head with a round end.
fn feeler(c: &mut Canvas, r: &Rig, from: (f32, f32), to: (f32, f32), ball: f32, t: Tones) {
    let s = r.pose.sway * 0.9;
    let up = r.pose.ears * 1.2;
    let mid = r.on_head(from.0 + (to.0 - from.0) * 0.15, (from.1 + to.1) * 0.55, 0.0);
    let end = r.on_head(to.0 + s, to.1 + up, 0.0);
    c.curve(
        &[r.on_head(from.0, from.1, 0.0), mid, end],
        0.8,
        0.8,
        Tones::flat(t.1),
    );
    // Set on whole pixels, so the end is a round dot in every frame.
    let dot = ball.max(1.6);
    c.blob(end.0.round(), end.1.round(), dot, dot, 2.0, 0.0, t);
}

// Zumbon: a bumblebee as round as a bun, with wings that should not be able to lift it.

const BEE: &[&str] = &[
    "    ##  ##    ",
    "   #gg##gg#   ",
    "   #ggg#gg#   ",
    "  ##########  ",
    " #ayyaayyyyy# ",
    "#aayyaayy#yy##",
    "#aayyaayy#yy#y",
    "#aayyaayyyyyy#",
    " #ayyaayyyyy# ",
    "  ##########  ",
    "   #  #  #    ",
];

fn zumbon() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-17.0, 12.0), (11.0, 11.0)],
        size: 1.8,
        tones: PLUM,
        tip: 0,
        mouth_h: -5.4,
    };
    fn body(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(-4.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx * 1.34), r.head.ry * r.pose.stretch);
        fluffy(c, (x, y), rx, ry, 22, 2.0, Tones::BODY);
        recolor(c, |px, py, old| {
            let v = ((py - y) / ry).clamp(-0.98, 0.98);
            // How far round the back a point is: rings close up at the top and the bottom.
            let m = (px - x) / rx / crate::math::pow(1.0 - v * v, 0.42);
            if (-0.64..-0.4).contains(&m) || m < -0.82 {
                if old == SHADE {
                    ACCENT_SHADE
                } else {
                    ACCENT
                }
            } else {
                old
            }
        });
    }
    fn wings(c: &mut Canvas, r: &Rig) {
        let buzz = r.pose.hang || beat(r.pose).is_some_and(|b| b < 2);
        let s = r.pose.sway;
        for (x, tilt) in [(-12.2, -0.5), (-6.6, 0.3)] {
            let mut w = Canvas::new();
            let (a, b) = r.on_head(x, r.head.ry * r.pose.stretch + 1.0, 0.0);
            let (rx, ry) = if buzz { (3.4, 1.8) } else { (2.4, 3.4) };
            w.blob(
                a,
                b,
                rx,
                ry,
                2.0,
                tilt + s * 0.25,
                Tones(EXTRA, EXTRA, WHITE),
            );
            c.over(&w, Edge::Line(LINE));
        }
        let ry = r.head.ry * r.pose.stretch;
        feeler(c, r, (1.6, ry - 2.0), (0.6, ry + 5.0), 1.5, PLUM);
        feeler(c, r, (6.0, ry - 3.0), (9.0, ry + 4.0), 1.5, PLUM);
        // The third foot; the common body draws the other two.
        if !r.pose.curl {
            let (x, y) = r.at(-11.0 + r.pose.step, if r.pose.hang { 1.0 } else { 2.0 });
            c.blob(x, y, 2.4, 1.9, 2.0, 0.0, PLUM);
        }
    }
    Small {
        peek: 9.0,
        before: |p| p.dx += 3.0,
        scene: |p| {
            let b = beat(p).filter(|b| (2..8).contains(b))?;
            let at = |t: f32| (24.0 + wave(t) * 14.0, 22.0 - wave(t * 2.0) * 10.0);
            let mut c = Canvas::new();
            let t = (b - 1) as f32 / 6.0;
            for k in 0..=(t * 20.0) as i32 {
                let (x, y) = at(k as f32 / 20.0);
                put(&mut c, x as i32, y as i32, &["yy", "yy"]);
            }
            let (x, y) = at(t);
            let mut bee = Canvas::new();
            put(&mut bee, x as i32 - 7, y as i32 - 6, BEE);
            c.over(&bee, Edge::Melt);
            c.outline(LINE);
            Some(c)
        },
        firm: 0.9,
        ..Small::new(Critter {
            single: true,
            head: part(11.6, 12.0, 2.1, 15.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(body),
            behind: Some(wings),
            arm_shape: Some(|c, r, side, arm, _| ARMS.draw(c, r, side, arm)),
            arm_tones: PLUM,
            face: Face {
                nose: Nose::None,
                eye_at: (5.6, 0.0),
                mouth_h: -4.6,
                ..FACE
            },
            foot: (2.8, 1.9),
            foot_x: 4.4,
            foot_tones: PLUM,
            snack: Snack::Seed,
            job: Job::Notes,
            ..Critter::default()
        })
    }
    .pet_with(
        // Cream stars and sparkles: gold ones would vanish on a honey face.
        |p| p[GOLD as usize - 1] = 0xfff2b0,
        "zumbon",
        Colors {
            line: 0x4f3300,
            base: 0xf9c23c,
            shade: 0xdf9218,
            light: 0xffe377,
            belly: 0xfff3cf,
            belly_shade: 0xe9d5ad,
            accent: 0x5b4a63,
            accent_shade: 0x362b49,
            extra: 0xbfe3f2,
        },
        // Strains, takes off, writes an eight in the air and lands dizzy with pride.
        Clip::new("figureeight", false, 10, 150, |i, _| Pose {
            fill: act(i),
            stretch: [0.84, 1.08, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.82, 1.0][i],
            dy: if i == 1 { -4.0 } else { 0.0 },
            hang: i == 1,
            eyes: match i {
                0 => Eyes::Closed,
                1 => Eyes::Cross,
                8 => Eyes::Dizzy,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0 | 1 => Mouth::Flat,
                8 => Mouth::Oh,
                _ => Mouth::Laugh,
            },
            arms: match i {
                1 | 8 => (Arm::Out, Arm::Out),
                9 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            fx: match i {
                0 | 1 => Fx::Sweat(i as u8),
                9 => Fx::Sparkle(1),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(0, 280), (8, 320), (9, 500)]),
    )
}

// Forzudo: a rhinoceros beetle that keeps a whole pencil up on its horn.

/// A pencil centred on `at`. `tilt` and `bend` are in pixels at its ends.
fn pencil(c: &mut Canvas, at: (f32, f32), tilt: f32, bend: f32) {
    let mut m = Canvas::new();
    for i in -15..15 {
        let k = (i as f32 + 0.5) / 15.0;
        let x = at.0 as i32 + i;
        let y = (at.1 + tilt * k + bend * k * k).round() as i32 - 1;
        let col = match i {
            ..=-13 => [BLUSH; 3],
            -12 | -11 => [WHITE; 3],
            -10..=10 => [WHITE, HEART, HEART],
            11 | 12 => [GOLD; 3],
            13 => [0, GOLD, 0],
            _ => [0, DARK, 0],
        };
        let col = if matches!(i, -10..=10) && !matches!(i, -7..=-2) {
            [HEART; 3]
        } else {
            col
        };
        for (j, &ink) in col.iter().enumerate() {
            if ink != 0 {
                m.set(x, y + j as i32, ink);
            }
        }
    }
    c.over(&m, Edge::Line(LINE));
}

fn forzudo() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-13.0, 10.6), (13.0, 10.6)],
        size: 2.1,
        tones: Tones(SHADE, SHADE, BASE),
        tip: 0,
        mouth_h: -6.0,
    };
    fn shell(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let ry = r.head.ry * r.pose.stretch;
        c.blob(x, y, r.w(r.head.rx), ry, 2.3, 0.0, Tones::BODY);
        for i in 0..(ry as i32) {
            c.set(x as i32, (y - ry) as i32 + i, SHADE);
        }
        let (x, y) = r.on_head(-7.6, 5.4, 0.0);
        c.blob(x, y, 2.4, 1.6, 2.0, -0.6, Tones::flat(WHITE));
    }
    fn plate(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -3.4, 0.7);
        m.blob(
            x,
            y,
            r.w(10.4),
            6.8 * r.pose.stretch,
            2.4,
            0.0,
            Tones::BELLY,
        );
        c.over(&m, Edge::Line(SHADE));
    }
    fn horn(c: &mut Canvas, r: &Rig) {
        let b = beat(r.pose);
        let mut m = Canvas::new();
        let at = |x: f32, h: f32| r.on_head(x, h, 0.8);
        m.curve(
            &[at(0.0, 4.6), at(-1.6, 7.0), at(-1.6, 9.4), at(0.0, 12.0)],
            2.3,
            1.5,
            Tones::ACCENT,
        );
        for (x, h) in [(-6.0, 20.6), (6.0, 20.6)] {
            m.curve(
                &[at(0.0, 12.0), at(x * 0.8, 14.6), at(x, h)],
                1.5,
                1.1,
                Tones::ACCENT,
            );
        }
        let (x, y) = at(0.0, 16.8);
        let chest = r.at(0.0, 6.4);
        match b {
            None => pencil(c, (x, y), r.pose.sway * 1.6 - r.pose.lean * 0.4, 0.0),
            Some(0 | 1) => pencil(c, (MIDDLE, 42.0), 0.0, 0.0),
            Some(2..=4) => pencil(c, chest, 0.0, 2.6),
            Some(k) => pencil(c, (x, y), 0.0, [2.4, -1.4, 2.0, 0.6, 0.0][k - 5]),
        }
        // The fork is in front of the pencil, or it would look like a hammer.
        c.over(&m, Edge::Line(LINE));
    }
    Small {
        peek: 10.0,
        ..Small::new(Critter {
            single: true,
            head: part(14.6, 12.0, 2.1, 14.4),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(shell),
            marks: Some(plate),
            front: Some(horn),
            arm_shape: Some(|c, r, side, arm, _| ARMS.draw(c, r, side, arm)),
            arm_tones: Tones(SHADE, SHADE, BASE),
            face: Face {
                nose: Nose::None,
                eye_at: (5.4, -1.6),
                mouth_h: -6.0,
                ..FACE
            },
            foot: (3.6, 2.0),
            foot_x: 6.0,
            foot_tones: Tones(SHADE, SHADE, BASE),
            snack: Snack::Berry,
            job: Job::Laptop,
            ..Critter::default()
        })
    }
    .pet(
        "forzudo",
        Colors {
            line: 0x003240,
            base: 0x4aa3b5,
            shade: 0x137c9f,
            light: 0x6fbabf,
            belly: 0xd3f0ec,
            belly_shade: 0xb1d5d7,
            accent: 0xe6c24c,
            accent_shade: 0xcd9426,
            extra: 0x86c06a,
        },
        // Clean and jerk: floor, chest, a deep breath, and the pencil is over its head.
        Clip::new("deskpress", false, 10, 150, |i, _| Pose {
            fill: act(i),
            stretch: [1.0, 0.8, 0.92, 0.95, 0.82, 1.1, 1.06, 1.08, 1.0, 1.0][i],
            dx: [0.0, 0.0, -1.0, 1.0, 0.0, 0.0, -1.0, 1.0, 0.0, 0.0][i],
            eyes: [
                Eyes::Open,
                Eyes::Closed,
                Eyes::Cross,
                Eyes::Cross,
                Eyes::Closed,
                Eyes::Wide,
                Eyes::Cross,
                Eyes::Cross,
                Eyes::Happy,
                Eyes::Happy,
            ][i],
            mouth: [
                Mouth::Small,
                Mouth::Flat,
                Mouth::Flat,
                Mouth::Frown,
                Mouth::Flat,
                Mouth::Oh,
                Mouth::Flat,
                Mouth::Frown,
                Mouth::Laugh,
                Mouth::Laugh,
            ][i],
            look: (0, i32::from(i == 0)),
            arms: match i {
                0 => (Arm::Hip, Arm::Hip),
                1..=4 => (Arm::Hold, Arm::Hold),
                5..=7 => (Arm::Up, Arm::Up),
                _ => (Arm::Hip, Arm::Hip),
            },
            fx: match i {
                2..=7 => Fx::Sweat(i as u8 % 3),
                8 | 9 => Fx::Sparkle(i as u8),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(0, 260), (4, 260), (6, 260), (7, 260), (9, 500)]),
    )
}

const MIDDLE: f32 = 24.0;

// Canica: a pill bug that turns into a glass marble when things get loud.

/// The marble: glass, a two-colour swirl turned by `turn`, and a shine that stays put.
fn marble(c: &mut Canvas, x: f32, y: f32, rad: f32, turn: f32) {
    let mut m = Canvas::new();
    m.blob(x, y, rad, rad, 2.0, 0.0, Tones::BODY);
    let (s, k) = (sin(turn), cos(turn));
    let at = |u: f32, v: f32| (x + (u * k - v * s) * rad, y + (u * s + v * k) * rad);
    for (shift, ink) in [(-0.2, ACCENT), (0.2, SKY)] {
        let mut swirl = Canvas::new();
        swirl.curve(
            &[
                at(-1.0, shift - 0.3),
                at(-0.45, shift + 0.32),
                at(0.0, shift),
                at(0.45, shift - 0.32),
                at(1.0, shift + 0.3),
            ],
            rad * 0.17,
            rad * 0.17,
            Tones::flat(ink),
        );
        m.inside(&swirl);
    }
    m.blob(
        x - rad * 0.42,
        y - rad * 0.5,
        rad * 0.24,
        rad * 0.16,
        2.0,
        -0.6,
        Tones::flat(WHITE),
    );
    c.over(&m, Edge::Melt);
}

fn canica() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-7.0, 7.0), (9.0, 8.0)],
        size: 1.6,
        tones: Tones(SHADE, LINE, SHADE),
        tip: 0,
        mouth_h: -4.0,
    };
    fn shell(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        if r.pose.curl {
            // Asleep it is the marble, with its face in the window.
            marble(c, x, r.at(0.0, 12.2).1, 12.0 * r.pose.stretch, -0.5);
            let mut face = Canvas::new();
            face.blob(x, y + 1.0, 9.4, 6.4, 2.2, 0.0, Tones::BELLY);
            c.over(&face, Edge::Line(SHADE));
            return;
        }
        // Plates from the tail to the neck, each one over the last, with a bright edge.
        let mut back = Canvas::new();
        for (px, rx, h) in [
            (-20.6, 4.4, 8.6),
            (-16.6, 5.6, 14.0),
            (-11.6, 7.0, 18.6),
            (-5.8, 8.0, 21.4),
            (0.6, 9.0, 21.8),
        ] {
            let mut p = Canvas::new();
            let (a, b) = r.at(px, 2.4 + h * 0.5);
            let (rx, ry) = (r.w(rx), h * 0.5 * r.pose.stretch);
            p.blob(a, b, rx, ry, 2.5, 0.0, Tones::flat(LIGHT));
            let mut m = Canvas::new();
            m.blob(a + 1.6, b + 1.4, rx, ry, 2.5, 0.0, Tones(BASE, SHADE, BASE));
            p.inside(&m);
            back.over(&p, Edge::Line(SHADE));
        }
        // The marble it turns into already shows through.
        let mut swirl = Canvas::new();
        for (dh, ink) in [(-3.6, SKY), (0.0, ACCENT)] {
            let pts = [
                (-24.0, 6.4),
                (-18.0, 9.4),
                (-12.0, 12.6),
                (-5.0, 14.4),
                (2.0, 14.0),
            ];
            let pts: Vec<_> = pts.iter().map(|&(x, h)| r.at(x, h + dh)).collect();
            swirl.curve(&pts, 2.0, 2.0, Tones::flat(ink));
        }
        recolor(&mut back, |x, y, old| {
            let s = swirl.get(x as i32, y as i32);
            if s != 0 && old != SHADE {
                s
            } else {
                old
            }
        });
        c.over(&back, Edge::Melt);
        let mut face = Canvas::new();
        face.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * r.pose.stretch,
            2.2,
            0.0,
            Tones::BELLY,
        );
        c.over(&face, Edge::Line(SHADE));
    }
    fn legs(c: &mut Canvas, r: &Rig) {
        if r.pose.curl {
            return;
        }
        for (i, x) in [-19.0f32, -15.0, -11.0, -7.0].into_iter().enumerate() {
            let k = wave(i as f32 * 0.4) * r.pose.step;
            let (a, b) = r.at(x + k, if r.pose.hang { 0.4 } else { 1.8 + k.max(0.0) });
            c.blob(a, b, 1.5, 1.9, 2.0, 0.0, Tones::flat(SHADE));
        }
        let ry = r.head.ry * r.pose.stretch;
        feeler(
            c,
            r,
            (-1.0, ry + 3.0),
            (-3.6, ry + 9.0),
            1.3,
            Tones(ACCENT, SHADE, ACCENT),
        );
        feeler(
            c,
            r,
            (5.0, ry),
            (9.6, ry + 6.4),
            1.3,
            Tones(ACCENT, SHADE, ACCENT),
        );
    }
    Small {
        peek: 12.0,
        before: |p| {
            p.dx += if p.curl { 0.0 } else { 6.0 };
            p.turn *= 0.5;
        },
        scene: |p| {
            let b = beat(p).filter(|b| (2..8).contains(b))?;
            let mut c = Canvas::new();
            let x = [24.0, 30.0, 35.0, 28.0, 18.0, 13.0][b - 2];
            marble(&mut c, x, 33.0, 10.9, (x - 24.0) / 10.8 + 0.4);
            c.outline(LINE);
            Some(c)
        },
        ..Small::new(Critter {
            single: true,
            head: part(10.4, 8.6, 2.2, 11.4),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(shell),
            behind: Some(legs),
            arm_shape: Some(|c, r, side, arm, _| ARMS.draw(c, r, side, arm)),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (4.8, 0.8),
                mouth_h: -3.4,
                ..FACE
            },
            foot: (2.4, 1.8),
            foot_x: 3.6,
            foot_tones: Tones::flat(SHADE),
            snack: Snack::Leaf,
            job: Job::Notes,
            ..Critter::default()
        })
    }
    .pet(
        "canica",
        Colors {
            line: 0x2b3040,
            base: 0x8f9bb0,
            shade: 0x6f758f,
            light: 0xa4b4c4,
            belly: 0xe2e7f1,
            belly_shade: 0xbdcce6,
            accent: 0xe86a92,
            accent_shade: 0xb54986,
            extra: 0x7cc08a,
        },
        Clip::new("marbleroll", false, 10, 110, |i, _| Pose {
            fill: act(i),
            stretch: [1.0, 0.84, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 1.0][i],
            eyes: match i {
                0 | 1 => Eyes::Closed,
                8 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            ..Pose::default()
        }),
    )
}

// Candil: a firefly in a hood who keeps the light on.

fn candil() -> Pet {
    /// How bright the lamp is: 0 off, 1 on, 2 dazzling.
    fn light(p: &Pose) -> u8 {
        if let Some(b) = beat(p) {
            return [1, 0, 1, 0, 0, 0, 0, 2, 2, 1][b];
        }
        let blink = match (p.eyes, p.fx) {
            (Eyes::Closed, Fx::Zzz(f)) => f < 3,
            (Eyes::Cross | Eyes::Worried, _) => p.stretch > 1.01 || p.lean > 0.5,
            _ => p.sway > -0.5,
        };
        u8::from(blink)
    }
    fn lamp_at(r: &Rig) -> (f32, f32) {
        let s = r.pose.sway;
        if r.pose.curl {
            r.at(-15.0, 7.0)
        } else {
            r.at(-11.5 + s * 0.6, 8.6 + s * 0.4)
        }
    }
    fn lamp(c: &mut Canvas, r: &Rig) {
        let (x, y) = lamp_at(r);
        let on = light(r.pose);
        let t = if on == 0 {
            Tones(ACCENT_SHADE, SHADE, ACCENT)
        } else {
            Tones(ACCENT, ACCENT_SHADE, WHITE)
        };
        let mut m = Canvas::new();
        m.limb((x + 1.0, y - 1.0), (x + 7.0, y - 6.0), 4.6, 1.6, t);
        let big = if on == 2 { 1.6 } else { 0.0 };
        m.blob(x, y, 6.4 + big, 6.0 + big, 2.0, 0.0, t);
        if on > 0 {
            m.blob(
                x - 0.4,
                y + 0.6,
                3.4 + big,
                3.2 + big,
                2.0,
                0.0,
                Tones::flat(WHITE),
            );
        }
        c.under(&m);
    }
    fn coat(c: &mut Canvas, r: &Rig) {
        let open = r.pose.ears.max(0.0) + r.pose.sway.abs() * 0.4;
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(
            x,
            y,
            r.w(r.body.rx),
            r.body.ry * r.pose.stretch,
            2.4,
            0.0,
            Tones::BELLY,
        );
        for s in [-1.0f32, 1.0] {
            c.poly(
                &[
                    r.at(s * 1.0, 18.0),
                    r.at(s * (r.body.rx + 0.4), 17.0),
                    r.at(s * (r.body.rx + 2.6 + open), 2.6),
                    r.at(s * (4.0 + open), 2.0),
                    r.at(s * 2.6, 9.0),
                ],
                if s < 0.0 { BASE } else { SHADE },
            );
        }
    }
    fn hood(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        c.blob(x, y, r.w(r.head.rx), r.head.ry * k, 2.3, 0.0, Tones::BODY);
        c.blob(
            x,
            y + 5.0,
            r.w(r.head.rx + 1.0),
            (r.head.ry - 4.6) * k,
            2.8,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -2.2, 0.8);
        m.blob(x, y, r.w(10.0), 7.4 * k, 2.2, 0.0, Tones::BELLY);
        c.over(&m, Edge::Line(SHADE));
    }
    Small {
        glow: |c, p| {
            let on = light(p);
            if on == 0 || p.dy > 10.0 {
                return;
            }
            // A dotted ring around the lamp, only where there is nothing.
            let (cx, cy) = if p.curl {
                (24.0 + p.dx - 15.0, 37.0 + p.dy)
            } else {
                (24.0 + p.dx - 11.5 + p.sway * 0.6, 35.4 + p.dy)
            };
            if on == 2 {
                for k in 0..8 {
                    let a = (k as f32 + 0.5) / 8.0 * TAU;
                    for d in 10..14 {
                        let (x, y) = (cx + cos(a) * d as f32, cy + sin(a) * d as f32);
                        let (x, y) = (x.floor() as i32, y.floor() as i32);
                        if x > 0 && y < 45 && c.get(x, y) == 0 {
                            c.set(x, y, WHITE);
                        }
                    }
                }
                return;
            }
            for ring in 0..on {
                let (rad, n) = (9.4 + ring as f32 * 3.0, 14 + ring as i32 * 4);
                for k in 0..n {
                    let a = k as f32 / n as f32 * TAU;
                    let (x, y) = (cx + cos(a) * rad, cy + sin(a) * rad);
                    let (x, y) = (x.floor() as i32, y.floor() as i32);
                    if x > 0 && y < 45 && c.get(x, y) == 0 {
                        c.set(x, y, ACCENT);
                    }
                }
            }
        },
        ..Small::new(Critter {
            head: part(12.4, 10.4, 2.3, 25.0),
            body: part(6.4, 8.0, 2.4, 9.6),
            ears: Ears::None,
            belly: None,
            head_shape: Some(hood),
            body_shape: Some(coat),
            behind: Some(|c, r| {
                feeler(
                    c,
                    r,
                    (-3.0, 9.0),
                    (-7.0, 15.4),
                    1.4,
                    Tones(ACCENT, ACCENT_SHADE, ACCENT),
                );
                feeler(
                    c,
                    r,
                    (3.0, 9.0),
                    (7.0, 15.4),
                    1.4,
                    Tones(ACCENT, ACCENT_SHADE, ACCENT),
                );
                lamp(c, r);
            }),
            face: Face {
                nose: Nose::None,
                eye_at: (5.0, -1.4),
                mouth_h: -5.6,
                ..FACE
            },
            arm_shape: Some(|c, r, side, arm, hand| {
                slim_arm(c, r, side, arm, hand, (4.8, 13.2), 1.7);
            }),
            foot: (2.8, 1.9),
            foot_x: 3.4,
            foot_tones: Tones::flat(SHADE),
            snack: Snack::Berry,
            job: Job::Book,
            ..Critter::default()
        })
    }
    .pet(
        "candil",
        Colors {
            line: 0x431c2d,
            base: 0xc77d8f,
            shade: 0xa0567b,
            light: 0xdb999c,
            belly: 0xfbe6e6,
            belly_shade: 0xedc3cc,
            accent: 0xffe45c,
            accent_shade: 0xeab330,
            extra: 0xa5e06a,
        },
        // The lamp goes out; it shakes it, taps it, and steps back from the blaze.
        Clip::new("lampfix", false, 10, 150, |i, _| Pose {
            fill: act(i),
            dx: [0.0, 0.0, 0.0, 0.0, -1.0, 1.0, 0.0, 3.0, 3.0, 1.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, -2.0, 2.0, -2.0, 2.0, 1.0, 0.0][i],
            look: (
                [0, 0, -1, -1, -1, -1, -1, -1, -1, 0][i],
                i32::from((2..7).contains(&i)),
            ),
            eyes: match i {
                0 => Eyes::Open,
                1..=3 => Eyes::Worried,
                4 | 5 => Eyes::Cross,
                6 => Eyes::Closed,
                7 | 8 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            mouth: match i {
                7 | 8 => Mouth::Oh,
                9 => Mouth::Laugh,
                _ => Mouth::Small,
            },
            arms: match i {
                4 | 6 => (Arm::Out, Arm::Rest),
                7 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            ears: if i == 7 { 1.0 } else { 0.0 },
            ..Pose::default()
        }),
    )
}

// Sorbete: a rosy maple moth, a triangle of raspberry and lemon with a lot of collar.

const MOTH: &[&str] = &[
    "  #       #  ",
    " #a#     #a# ",
    "  #a#####a#  ",
    "   #sBBBs#   ",
    "  #BBBBBBB#  ",
    "  #B#BBB#B#  ",
    " #aBBBBBBBa# ",
    "#aaawwwwwaaa#",
    "#BBaaawaaaBB#",
    "#aaBBaaaBBaa#",
    " ###########  ",
];

fn sorbete() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-9.4, 12.0), (9.4, 12.0)],
        size: 1.9,
        tones: Tones(BASE, SHADE, LIGHT),
        tip: 0,
        mouth_h: -4.4,
    };
    /// Arms up and arms out are wings in this pet.
    fn flies(p: &Pose) -> bool {
        matches!(p.arms, (Arm::Up | Arm::Out, Arm::Up | Arm::Out))
    }
    fn cape(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let open = flies(p);
        let lift = if p.arms.0 == Arm::Up { 0.0 } else { -8.0 };
        let flare = if p.arms.0 == Arm::Hip {
            2.0
        } else {
            p.sway.abs()
        };
        if open {
            let (x, y) = r.at(0.0, 9.0);
            c.blob(
                x,
                y,
                7.0,
                8.0 * p.stretch,
                2.2,
                0.0,
                Tones(BASE, SHADE, BASE),
            );
        }
        for s in [-1.0f32, 1.0] {
            let at = |x: f32, h: f32| r.at(s * x, h);
            let mut w = Canvas::new();
            if open {
                let out = 19.4 + p.sway * s * 0.6;
                w.curve(
                    &[
                        at(4.0, 15.0),
                        at(12.0, 21.0 + lift * 0.6),
                        at(out - 2.0, 25.0 + lift),
                    ],
                    4.0,
                    5.0,
                    Tones::flat(ACCENT),
                );
                w.poly(
                    &[
                        at(3.0, 18.0),
                        at(out, 23.0 + lift),
                        at(out - 1.0, 12.0 + lift * 0.6),
                        at(12.0, 6.0),
                        at(3.0, 8.0),
                    ],
                    ACCENT,
                );
                w.blob(
                    at(11.0, 9.4).0,
                    at(11.0, 9.4).1,
                    5.6,
                    5.0,
                    2.0,
                    0.0,
                    Tones::flat(ACCENT),
                );
            } else {
                w.poly(
                    &[
                        at(0.0, 20.0),
                        at(7.0, 21.0),
                        at(12.6 + flare * 0.4, 13.0),
                        at(17.4 + flare * 0.6, 4.4),
                        at(17.0 + flare * 0.6, 2.4),
                        at(14.8, 1.4),
                        at(7.0, 1.0),
                        at(0.0, 2.6),
                    ],
                    ACCENT,
                );
            }
            let (cx, floor) = r.at(0.0, 0.0);
            recolor(&mut w, |x, y, _| {
                let (d, h) = ((x - cx).abs(), floor - y);
                // The lemon band runs along the edge of the wing.
                let line = if open {
                    14.4 - (d * d + (h - 15.0) * (h - 15.0) * 0.8).sqrt()
                } else {
                    h - 7.0 + d * 0.1
                };
                let dark = s > 0.0 && d > 11.0;
                if line.abs() < 2.0 {
                    if dark && !open {
                        SHADE
                    } else {
                        BASE
                    }
                } else if (line < -5.0 + d * 0.12 && !open) || (dark && line > 2.0) {
                    ACCENT_SHADE
                } else {
                    ACCENT
                }
            });
            c.over(&w, Edge::Line(ACCENT_SHADE));
        }
        for (x, h, size) in [
            (-9.6, 16.4, 3.4),
            (9.6, 16.4, 3.4),
            (-5.4, 14.6, 3.6),
            (5.4, 14.6, 3.6),
            (0.0, 14.0, 3.8),
        ] {
            let mut f = Canvas::new();
            let (x, y) = r.at(x, h);
            f.blob(
                x + p.head.0,
                y + p.head.1,
                size,
                size,
                2.0,
                0.0,
                Tones::BELLY,
            );
            c.over(&f, Edge::Line(BELLY_SHADE));
        }
    }
    fn combs(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let mut comb = Canvas::new();
            let rot = s * (0.95 - r.pose.ears * 0.2 + r.pose.sway * s * 0.08);
            let (x, y) = r.on_head(s * 9.4, r.head.ry + 3.0, 0.0);
            comb.limb(
                r.on_head(s * 3.6, r.head.ry - 1.6, 0.0),
                (x, y),
                0.8,
                0.8,
                Tones::flat(ACCENT),
            );
            comb.blob(x, y, 3.0, 5.6, 1.6, rot, Tones::flat(ACCENT));
            // The gaps between its teeth, on both sides of the stem.
            let (ax, ay) = (sin(rot), -cos(rot));
            for i in [-3.4f32, -1.1, 1.2, 3.4] {
                for e in [-1.0f32, 1.0] {
                    for d in [2.0f32, 2.8] {
                        let (a, b) = (x + ax * i - ay * e * d, y + ay * i + ax * e * d);
                        comb.set(a.floor() as i32, b.floor() as i32, 0);
                    }
                }
                comb.set((x + ax * i) as i32, (y + ay * i) as i32, EXTRA);
            }
            c.over(&comb, Edge::Melt);
        }
    }
    Small {
        // It sleeps standing: the head sinks into the collar and the wings close like a tent.
        before: |p| {
            if p.curl {
                p.curl = false;
                p.head.1 += 6.0;
            }
        },
        scene: |p| {
            let b = beat(p).filter(|b| (1..8).contains(b))?;
            let mut c = Canvas::new();
            let t = [0.0, 0.0, 0.3, 0.5, 0.75, 1.0, 1.25, 1.25][b];
            let (mut x, mut y) = (24.0 + cos(t * TAU) * 15.0, 20.0 + sin(t * TAU) * 7.0);
            if b == 7 {
                (x, y) = (24.0, 36.0);
            }
            let behind = sin(t * TAU) < -0.1;
            let mut lamp = Canvas::new();
            lamp.limb((24.0, 19.0), (24.0, 42.0), 0.9, 0.9, Tones::flat(SHADE));
            put(&mut lamp, 20, 41, &[" ssssss ", "ssssssss"]);
            lamp.outline(LINE);
            put(
                &mut lamp,
                19,
                10,
                &[
                    "    ##    ",
                    "   #aa#   ",
                    "  #aaaA#  ",
                    " #aaaaaA# ",
                    "##########",
                    " #wwwwwB# ",
                    " #wwwwBB# ",
                    " #wwwwBB# ",
                    " #wwwBBB# ",
                    "  ######  ",
                ],
            );
            let mut moth = Canvas::new();
            put(&mut moth, x as i32 - 6, y as i32 - 5, MOTH);
            if behind {
                c = moth;
                c.over(&lamp, Edge::Melt);
            } else {
                c.over(&lamp, Edge::Melt);
                c.over(&moth, Edge::Melt);
            }
            if b == 6 {
                // It remembers something.
                put(&mut c, 30, 21, &["##", "rr", "rr", "rr", "  ", "rr"]);
            }
            for k in 0..16 {
                let a = k as f32 / 16.0 * TAU;
                let (x, y) = ((24.0 + cos(a) * 10.4) as i32, (16.0 + sin(a) * 10.4) as i32);
                if c.get(x, y) == 0 {
                    c.set(x, y, LIGHT);
                }
            }
            Some(c)
        },
        firm: 0.93,
        ..Small::new(Critter {
            head: part(11.4, 9.4, 2.2, 24.4),
            body: part(9.0, 9.0, 2.2, 10.0),
            ears: Ears::None,
            belly: None,
            body_shape: Some(cape),
            behind: Some(combs),
            arm_shape: Some(|c, r, side, arm, _| {
                if !flies(r.pose) && !matches!(arm, Arm::Rest | Arm::Hip) {
                    ARMS.draw(c, r, side, arm);
                }
            }),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (5.4, -0.6),
                mouth_h: -4.8,
                ..FACE
            },
            foot: (2.6, 1.8),
            foot_x: 3.4,
            snack: Snack::Drop,
            job: Job::Paint,
            ..Critter::default()
        })
    }
    .pet_with(
        // Raspberry stars and sparkles: gold ones would vanish on a lemon face.
        |p| p[GOLD as usize - 1] = 0xe4457f,
        "sorbete",
        Colors {
            line: 0x4c3401,
            base: 0xffe08a,
            shade: 0xeab056,
            light: 0xfffae8,
            belly: 0xfff8dd,
            belly_shade: 0xe7dbbc,
            accent: 0xf0679a,
            accent_shade: 0xbb468f,
            extra: 0xffb3cf,
        },
        Clip::new("lampdance", false, 10, 140, |i, _| Pose {
            fill: act(i),
            eyes: if i == 0 { Eyes::Star } else { Eyes::Happy },
            mouth: if i == 0 { Mouth::Oh } else { Mouth::Laugh },
            arms: match i {
                8 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            dy: if i == 8 { -3.0 } else { 0.0 },
            hang: i == 8,
            fx: match i {
                9 => Fx::Hearts(2),
                _ => Fx::None,
            },
            ..Pose::default()
        }),
    )
}

// Aleteo: a butterfly whose four wing spots are shy extra eyes.

fn aleteo() -> Pet {
    /// Whether it is hiding behind its wings, in its own clip.
    fn beat_hides(p: &Pose) -> bool {
        beat(p).is_some_and(|b| (1..8).contains(&b))
    }
    /// One eyespot, open or shut.
    fn spot(c: &mut Canvas, x: f32, y: f32, rad: f32, look: (i32, i32), shut: bool) {
        c.blob(x, y, rad, rad, 2.0, 0.0, Tones::flat(EXTRA));
        let (px, py) = (x.floor() as i32, y.floor() as i32);
        if shut {
            put(c, px - 2, py, &["#   #", " ### "]);
        } else {
            c.blob(x, y, rad - 1.1, rad - 1.1, 2.0, 0.0, Tones::flat(WHITE));
            put(c, px - 1 + look.0, py - 1 + look.1, &["##", "##"]);
        }
    }
    /// Both wings of each side. `near` pulls them together, `shut` says which spots are closed.
    fn wings(c: &mut Canvas, r: &Rig, near: f32, look: (i32, i32), shut: [bool; 4], hide: bool) {
        let p = r.pose;
        let curl = if p.curl { 1.0 } else { 0.0 };
        for (i, s) in [(0, -1.0f32), (1, 1.0)] {
            for (low, x, h, rx, ry) in [
                (true, 11.6, 11.4, 8.6, 8.0),
                (
                    false,
                    12.4 - curl * 2.0,
                    27.4 - curl * 11.0,
                    10.2 - curl,
                    9.8 - curl * 2.0,
                ),
            ] {
                if low && p.curl {
                    continue;
                }
                let rx = if hide { rx } else { rx * (0.4 + near * 0.6) };
                let x = s * x * near - curl * 3.4;
                let mut w = Canvas::new();
                let (a, b) = r.at(x, h + p.sway * if low { -0.6 } else { 0.9 });
                let rot = s * if low { -0.5 } else { 0.5 };
                w.blob(a, b, rx, ry, 2.3, rot, Tones::flat(ACCENT_SHADE));
                w.blob(
                    a - s * 0.4,
                    b,
                    rx - 1.9,
                    ry - 1.9,
                    2.3,
                    rot,
                    Tones(ACCENT, ACCENT, SKY),
                );
                let k = i + if low { 2 } else { 0 };
                let (rad, out) = if low { (3.1, 2.0) } else { (3.6, 3.2) };
                spot(&mut w, a + s * out * near, b, rad, look, shut[k]);
                c.over(&w, Edge::Line(LINE));
            }
        }
    }
    Small {
        before: |_| {},
        firm: 0.97,
        ..Small::new(Critter {
            head: part(10.6, 8.8, 2.2, 23.0),
            body: part(5.0, 7.6, 2.2, 8.8),
            ears: Ears::None,
            belly: Some((3.0, 5.0, 8.0)),
            behind: Some(|c, r| {
                let p = r.pose;
                let ry = r.head.ry - 1.4;
                feeler(
                    c,
                    r,
                    (-2.6, ry),
                    (-5.4, ry + 8.0),
                    1.4,
                    Tones(EXTRA, ACCENT_SHADE, EXTRA),
                );
                feeler(
                    c,
                    r,
                    (2.6, ry),
                    (5.4, ry + 8.0),
                    1.4,
                    Tones(EXTRA, ACCENT_SHADE, EXTRA),
                );
                let mut w = Canvas::new();
                let beat = if p.step != 0.0 || p.hang { 0.2 } else { 0.05 };
                // The wing eyes blink when the real ones do not, and look the other way.
                let shut = match p.eyes {
                    Eyes::Closed if p.fx == Fx::None => [false; 4],
                    Eyes::Closed | Eyes::Happy => [true; 4],
                    _ => [p.sway < -0.5, p.sway > 0.9, p.sway > 0.9, p.sway < -0.5],
                };
                if beat_hides(p) {
                    return;
                }
                wings(
                    &mut w,
                    r,
                    1.0 - beat * (1.0 - p.sway) * 0.5,
                    (-p.look.0, p.look.1),
                    shut,
                    false,
                );
                c.under(&w);
            }),
            front: Some(|c, r| {
                let Some(b) = beat(r.pose).filter(|_| beat_hides(r.pose)) else {
                    return;
                };
                let look = ([0, 0, 0, -1, 1, 0, 0, 0][b], 0);
                let shut = match b {
                    1 => [true; 4],
                    6 => [false, true, false, false],
                    _ => [false; 4],
                };
                // Closed like curtains, with nothing of it showing in between.
                let (x, y) = r.at(0.0, 19.0);
                c.blob(x, y, 7.0, 12.0, 2.0, 0.0, Tones::flat(ACCENT_SHADE));
                wings(c, r, 0.72, look, shut, true);
            }),
            face: Face {
                nose: Nose::None,
                eye_at: (4.8, -0.4),
                mouth_h: -4.6,
                ..FACE
            },
            arm_shape: Some(|c, r, side, arm, hand| {
                if arm != Arm::Rest {
                    slim_arm(c, r, side, arm, hand, (3.4, 12.4), 1.6);
                }
            }),
            foot: (2.4, 1.7),
            foot_x: 2.8,
            snack: Snack::Drop,
            job: Job::Letters,
            ..Critter::default()
        })
    }
    .pet(
        "aleteo",
        Colors {
            line: 0x36374b,
            base: 0xcfd8f6,
            shade: 0xafaed2,
            light: 0xebf2fe,
            belly: 0xf9faff,
            belly_shade: 0xd7def4,
            accent: 0x3b82d8,
            accent_shade: 0x3e56af,
            extra: 0xf59e5b,
        },
        Clip::new("wingwink", false, 10, 170, |i, _| Pose {
            fill: act(i),
            eyes: if i >= 8 { Eyes::Happy } else { Eyes::Open },
            mouth: if i >= 8 { Mouth::Laugh } else { Mouth::Smile },
            stretch: [1.0, 0.94, 1.0, 1.0, 1.0, 1.0, 1.02, 1.0, 1.05, 1.0][i],
            arms: if i == 8 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            sway: if i >= 8 { 0.4 } else { 0.0 },
            ..Pose::default()
        }),
    )
}

// Helice: a dragonfly that hovers like a tiny helicopter.

fn helice() -> Pet {
    fn rotor(p: &Pose) -> f32 {
        match beat(p) {
            Some(8 | 9) => 0.0,
            Some(b) => b as f32 * 1.1,
            None => p.sway * 1.3 + (p.stretch - 1.0) * 9.0,
        }
    }
    fn wings(c: &mut Canvas, r: &Rig) {
        let a = rotor(r.pose);
        let (front, back) = (0.62 + 0.38 * cos(a), 0.62 + 0.38 * cos(a + 1.3));
        for s in [-1.0f32, 1.0] {
            for (len, h, tip_h) in [(back, 24.0, 28.4), (front, 21.0, 18.6)] {
                let mut w = Canvas::new();
                let reach = 3.0 + 16.8 * len;
                let (from, to) = if r.pose.curl || beat(r.pose) == Some(9) {
                    {
                        let up = if r.pose.curl { 0.0 } else { 9.0 };
                        (
                            r.at(s * 4.0, 14.0 + up),
                            r.at(s * (10.0 + h * 0.3), tip_h + up),
                        )
                    }
                } else {
                    (r.at(s * 3.0, h - 2.0), r.at(s * reach, tip_h))
                };
                w.limb(from, to, 1.4, 2.5, Tones(ACCENT, ACCENT_SHADE, WHITE));
                let mark = (
                    from.0 + (to.0 - from.0) * 0.96,
                    from.1 + (to.1 - from.1) * 0.96,
                );
                put(&mut w, mark.0 as i32 - 1, mark.1 as i32 - 1, &["gg", "gg"]);
                c.over(&w, Edge::Line(LINE));
            }
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let mut t = Canvas::new();
        let pts = if r.pose.curl {
            [
                r.at(-6.0, 5.0),
                r.at(-13.0, 4.0),
                r.at(-19.0, 5.0),
                r.at(-20.0, 11.0),
            ]
        } else {
            [
                r.at(0.0, 18.0),
                r.at(0.6 + s * 0.6, 12.0),
                r.at(-0.6 + s * 1.6, 6.4),
                r.at(1.6 + s * 2.8, 2.0),
            ]
        };
        t.curve(&pts, 2.6, 1.7, Tones::BODY);
        for w in pts.windows(2) {
            for k in [0.2f32, 0.7] {
                let (x, y) = (
                    w[0].0 + (w[1].0 - w[0].0) * k,
                    w[0].1 + (w[1].1 - w[0].1) * k,
                );
                let mut ring = Canvas::new();
                if r.pose.curl {
                    ring.limb((x, y - 4.0), (x, y + 4.0), 0.6, 0.6, Tones::flat(BELLY));
                } else {
                    ring.limb((x - 4.0, y), (x + 4.0, y), 0.6, 0.6, Tones::flat(BELLY));
                }
                t.inside(&ring);
            }
        }
        let end = pts[3];
        t.blob(end.0, end.1, 2.3, 1.9, 2.0, 0.0, Tones::flat(EXTRA));
        c.under(&t);
    }
    Small {
        firm: 0.94,
        glow: |c, p| {
            // Speed lines on the side it comes from.
            let (from, ahead) = match beat(p) {
                Some(1 | 2) => (38, -1),
                Some(3 | 4) => (4, 1),
                _ => return,
            };
            for (y, long) in [(8, 5), (13, 7), (32, 6), (37, 4)] {
                for i in 0..long {
                    let x = from + if ahead < 0 { 6 - i } else { i };
                    if c.get(x, y) == 0 {
                        c.set(x, y, WHITE);
                    }
                }
            }
        },
        ..Small::new(Critter {
            head: part(12.4, 9.4, 2.3, 31.4),
            body: part(4.8, 5.0, 2.1, 19.4),
            ears: Ears::None,
            belly: Some((2.8, 3.2, 20.0)),
            float: 2.0,
            behind: Some(|c, r| {
                tail(c, r);
                let mut w = Canvas::new();
                wings(&mut w, r);
                c.under(&w);
            }),
            marks: Some(|c, r| {
                // Two big dragonfly domes, one for each eye.
                for s in [-1.0f32, 1.0] {
                    let mut d = Canvas::new();
                    let (x, y) = r.on_head(s * 6.4, 1.4, 0.8);
                    d.blob(x, y, 5.2, 5.6, 2.1, 0.0, Tones::BELLY);
                    c.over(&d, Edge::Melt);
                }
            }),
            face: Face {
                nose: Nose::None,
                eye_at: (6.0, 0.4),
                mouth_h: -5.0,
                ..FACE
            },
            arm_shape: Some(|c, r, side, arm, hand| {
                slim_arm(c, r, side, arm, hand, (3.2, 21.6), 1.4);
            }),
            foot: (0.0, 0.0),
            snack: Snack::Drop,
            job: Job::Gear,
            ..Critter::default()
        })
    }
    .pet(
        "helice",
        Colors {
            line: 0x014434,
            base: 0x58c08f,
            shade: 0x019a80,
            light: 0x91d39b,
            belly: 0xe2f8d8,
            belly_shade: 0xbbdfc1,
            accent: 0xb8e6f2,
            accent_shade: 0x8fbed5,
            extra: 0xf28a6a,
        },
        Clip::new("hoverpark", false, 10, 110, |i, _| Pose {
            fill: act(i),
            dx: [0.0, -4.0, -6.0, 0.0, 5.0, 6.0, 0.0, 0.0, 0.0, 0.0][i],
            dy: [0.0, -1.0, -1.0, -1.0, -1.0, -1.0, -2.0, 0.0, 2.0, 1.0][i],
            lean: [0.0, -5.0, 3.0, 5.0, 5.0, -3.0, -2.0, 0.0, 0.0, 0.0][i],
            turn: [0.0, -1.0, -1.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.04, 1.0, 0.86, 1.0][i],
            eyes: if i >= 8 { Eyes::Happy } else { Eyes::Open },
            mouth: if i >= 8 { Mouth::Laugh } else { Mouth::Small },
            ..Pose::default()
        }),
    )
}

// Pasito: a caterpillar in odd socks, one step at a time.

fn pasito() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-9.6, 10.0), (9.6, 10.0)],
        size: 1.9,
        tones: Tones::BODY,
        tip: SKY,
        mouth_h: -4.0,
    };
    /// A sock with its cuff: 0 red, 1 blue, 2 gold, 3 white, 4 striped.
    fn sock(c: &mut Canvas, x: f32, y: f32, kind: usize) {
        let mut s = Canvas::new();
        let ink = [HEART, SKY, GOLD, WHITE, HEART][kind % 5];
        s.limb((x, y - 4.6), (x, y - 1.0), 1.8, 2.0, Tones::flat(ink));
        s.blob(x + 0.7, y - 0.4, 2.5, 1.6, 2.2, 0.0, Tones::flat(ink));
        if kind % 5 == 4 {
            let mut m = Canvas::new();
            for h in [1.6, 4.0] {
                m.limb(
                    (x - 3.0, y - h),
                    (x + 4.0, y - h),
                    0.45,
                    0.45,
                    Tones::flat(WHITE),
                );
            }
            s.inside(&m);
        }
        c.over(&s, Edge::Line(LINE));
    }
    /// It rears up to use its two front feet as hands, and the rest of it bunches together.
    fn rears(p: &Pose) -> bool {
        use Arm::*;
        matches!(p.arms.1, Up | Out | Point | Tap(_) | Wave(_)) || beat(p).is_some_and(|b| b > 5)
    }
    fn train(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let tight = if rears(p) { 0.8 } else { 1.0 };
        for (i, x) in [-24.6f32, -18.6, -12.4, -6.4].into_iter().enumerate() {
            let k = i as f32 * 1.5;
            // sin(angle + k), where step and sway are the sine and cosine of the walk's angle.
            let moving = p.step != 0.0 && !p.hang;
            let up = match beat(p) {
                Some(b) => (6.0 - (b as f32 - 1.0 - i as f32).abs() * 4.0).max(0.0),
                None if moving => ((p.step * cos(k) + p.sway * sin(k)) * 2.0 + 1.0).max(0.0),
                None => [0.0, 2.2, 3.0, 1.2][i] + p.sway * 0.7 * cos(k),
            };
            let up = if p.curl { 0.0 } else { up };
            let lift = if beat(p).is_some() || moving { up } else { 0.0 };
            let rad = 5.0 + i as f32 * 0.4;
            let x = x * tight;
            let (bx, by) = r.at(x, if p.curl { rad } else { 4.2 + rad + up });
            if !p.curl {
                let hang = if p.hang { 1.0 } else { 0.0 };
                let (fx, fy) = r.at(x + p.step * 0.6, 1.8 + lift * 0.8 - hang);
                sock(c, fx, if p.dy > 4.0 { fy } else { fy.min(42.2) }, i);
            }
            let mut ball = Canvas::new();
            ball.blob(bx, by, rad + 0.5, rad, 2.1, 0.0, Tones::BODY);
            ball.blob(
                bx - 0.6,
                by - rad * 0.5,
                1.7,
                1.1,
                2.0,
                0.0,
                Tones::flat(BELLY),
            );
            c.over(&ball, Edge::Line(SHADE));
        }
    }
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let p = r.pose;
        train(c, r);
        if rears(p) {
            // The chest it stands on while its hands are busy.
            let (a, b) = r.at(-1.0, 6.6);
            c.blob(a, b, 6.4, 6.0, 2.2, 0.0, Tones::BODY);
        } else if !p.curl {
            for (s, kind) in [(-1.0f32, 4), (1.0, 1)] {
                let up = (p.step * s).max(0.0) * 2.0;
                let (fx, fy) = r.at(s * 4.0, 1.8 + up - if p.hang { 1.0 } else { 0.0 });
                sock(c, fx, fy, kind);
            }
        }
        let mut h = Canvas::new();
        h.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * p.stretch,
            2.15,
            0.0,
            Tones::BODY,
        );
        let mut face = Canvas::new();
        let (a, b) = r.on_head(0.0, -2.0, 0.9);
        face.blob(a, b, r.w(8.6), 6.0, 2.2, 0.0, Tones::BELLY);
        h.inside(&face);
        c.over(&h, Edge::Line(SHADE));
    }
    Small {
        peek: 9.0,
        before: |p| {
            p.dx += if p.curl { 7.0 } else { 9.4 };
            if rears(p) {
                p.dx -= 4.4;
                p.head.1 -= 2.0;
            }
        },
        firm: 0.88,
        ..Small::new(Critter {
            single: true,
            head: part(11.0, 9.8, 2.15, 15.6),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(head),
            behind: Some(|c, r| {
                let ry = r.head.ry * r.pose.stretch;
                feeler(c, r, (-3.0, ry - 1.4), (-5.4, ry + 5.6), 1.6, Tones::ACCENT);
                feeler(c, r, (3.0, ry - 1.4), (5.4, ry + 5.6), 1.6, Tones::ACCENT);
            }),
            arm_shape: Some(|c, r, side, arm, _| {
                match arm {
                    Arm::Rest => {}
                    // The far hand has to clear the rest of the body.
                    Arm::Up if side < 0.0 => Arms {
                        at: [(-9.0, 15.0); 2],
                        ..ARMS
                    }
                    .draw(c, r, side, arm),
                    _ => ARMS.draw(c, r, side, arm),
                }
            }),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (5.0, -0.6),
                mouth_h: -4.8,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Berry,
            job: Job::Notes,
            front: Some(|c, r| {
                // The sock that flew off.
                let at = match beat(r.pose) {
                    Some(6) => (12.0, 34.0),
                    Some(7) => (16.0, 27.0),
                    _ => return,
                };
                let (x, y) = r.at(at.0, at.1);
                sock(c, x, y, 1);
            }),
            ..Critter::default()
        })
    }
    .pet(
        "pasito",
        Colors {
            line: 0x2c4112,
            base: 0xc4e05f,
            shade: 0x81bf56,
            light: 0xf2f182,
            belly: 0xf7fcd8,
            belly_shade: 0xd6e2b9,
            accent: 0xe8573f,
            accent_shade: 0xbb2b42,
            extra: 0x5f9f4a,
        },
        // A wave runs from tail to head and the last sock flies off; it catches it again.
        Clip::new("sockwave", false, 10, 130, |i, _| Pose {
            fill: act(i),
            head: (0.0, if i == 5 { -3.0 } else { 0.0 }),
            eyes: match i {
                5..=7 => Eyes::Wide,
                8 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                5..=7 => Mouth::Oh,
                8 => Mouth::Flat,
                9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            look: match i {
                0..=4 => (-1, 0),
                6 | 7 => (1, -1),
                _ => (0, 0),
            },
            arms: match i {
                6 => (Arm::Rest, Arm::Out),
                7 => (Arm::Up, Arm::Up),
                8 => (Arm::Hold, Arm::Hold),
                9 => (Arm::Rest, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            ..Pose::default()
        })
        .hold(&[(7, 220), (8, 260), (9, 500)]),
    )
}

// Saltica: a jumping spider with four shiny eyes and dancing arms.

fn saltica() -> Pet {
    fn legs(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            for (i, (x, knee)) in [(16.4f32, 8.4f32), (10.4, 6.4)].into_iter().enumerate() {
                let k = p.step * s * if i == 0 { 1.4 } else { -1.4 };
                let foot = if p.hang {
                    r.at(s * (x - 2.0), 0.6)
                } else {
                    r.at(s * x + k, 1.7)
                };
                let mut l = Canvas::new();
                l.curve(
                    &[r.at(s * 4.0, 6.0), r.at(s * (x - 3.0), knee), foot],
                    1.8,
                    1.7,
                    Tones(SHADE, SHADE, BASE),
                );
                c.over(&l, Edge::Line(LINE));
            }
        }
    }
    fn abdomen(c: &mut Canvas, r: &Rig) {
        let fan = beat(r.pose).is_some_and(|b| b >= 7);
        let (x, y, rad) = if fan {
            let (x, y) = r.on_head(0.0, 9.6, 0.0);
            (x, y, 13.6)
        } else {
            // The rest of the time only a plain round back shows, low behind the body.
            let (x, y) = r.at(if r.pose.curl { -12.0 } else { 0.0 }, 8.0);
            let mut back = Canvas::new();
            back.blob(x, y, 8.4, 7.4, 2.0, 0.0, Tones(SHADE, SHADE, BASE));
            c.under(&back);
            return;
        };
        // The fan: a cream fringe, turquoise, and two orange eyes like a peacock's.
        let mut a = Canvas::new();
        a.blob(x, y, rad, rad, 2.2, 0.0, Tones::flat(BELLY));
        a.blob(
            x,
            y,
            rad - 1.6,
            rad - 1.6,
            2.2,
            0.0,
            Tones(ACCENT, ACCENT, ACCENT),
        );
        for s in [-1.0f32, 1.0] {
            a.blob(
                x + s * 5.6,
                y - 5.4,
                3.4,
                4.4,
                2.0,
                s * 0.5,
                Tones::flat(EXTRA),
            );
            a.blob(
                x + s * 5.6,
                y - 5.0,
                1.4,
                2.0,
                2.0,
                s * 0.5,
                Tones::flat(HEART),
            );
        }
        a.limb((x, y - rad + 3.0), (x, y), 1.2, 1.8, Tones::flat(BELLY));
        c.under(&a);
    }
    fn front_leg(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 6.0, 9.0);
        let t = Tones::flat(BASE);
        let (knee, to) = match (arm, hand) {
            // Raised like a goalkeeper is how it stands.
            (Arm::Rest, _) => (
                r.at(side * 17.4, 12.6),
                r.at(side * (18.4 + r.pose.sway * 0.8), 23.6),
            ),
            (Arm::Up, _) => (r.at(side * 18.0, 16.0), r.at(side * 17.6, 31.0)),
            (Arm::Wave(s), _) => (r.at(side * 18.0, 16.0), r.at(side * (17.6 + s * 2.4), 29.4)),
            (Arm::Hip, _) => (r.at(side * 18.6, 12.0), r.at(side * 13.0, 5.0)),
            (Arm::Mouth | Arm::Hold, Some(q)) => (q, q),
            (_, Some(q)) => (
                (
                    (from.0 + q.0) * 0.5 + side * 2.0,
                    (from.1 + q.1) * 0.5 + 1.0,
                ),
                q,
            ),
            (_, None) => return,
        };
        if knee == to {
            c.blob(to.0, to.1, 2.3, 2.1, 2.0, 0.0, Tones::BELLY);
            return;
        }
        c.curve(&[from, knee, to], 1.9, 1.8, t);
        let mut tip = Canvas::new();
        let big = if matches!(arm, Arm::Tap(_)) { 3.4 } else { 2.4 };
        tip.blob(to.0, to.1, big, big, 2.0, 0.0, Tones::BELLY);
        if big > 3.0 {
            tip.blob(to.0, to.1 + 0.8, 1.5, 1.2, 2.0, 0.0, Tones::flat(BLUSH));
        }
        c.over(&tip, Edge::Melt);
    }
    fn face(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -6.0, 1.0);
        m.blob(x, y, 8.6, 4.4, 2.2, 0.0, Tones::BELLY);
        c.inside(&m);
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * 9.6, 2.6, 0.8);
            let (x, y) = (x.round() as i32 - 1, y.round() as i32 - 1);
            match r.pose.eyes {
                Eyes::Closed | Eyes::Happy | Eyes::Half => put(c, x, y + 1, &["###"]),
                _ => put(c, x, y, &["w##", "###", "###"]),
            }
        }
        let (x, y) = r.on_head(0.0, -7.4, 1.0);
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 4, y, &["aaa  aaa", "aaaaaaaa", "AAA  AAA"]);
    }
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let ry = r.head.ry * (0.5 + r.pose.stretch * 0.5);
        // A soft crown of fur.
        for (a, h) in [
            (-8.0f32, 0.6f32),
            (-4.0, 1.4),
            (0.0, 1.8),
            (4.0, 1.4),
            (8.0, 0.6),
        ] {
            let k = if a < -3.0 { LIGHT } else { BASE };
            c.blob(x + a, y - ry + 1.6 - h, 2.3, 2.3, 2.0, 0.0, Tones::flat(k));
        }
        c.blob(x, y, r.w(r.head.rx), ry, 2.6, 0.0, Tones::BODY);
    }
    Small {
        peek: 6.0,
        // Four eyes in a row have little room to slide.
        before: |p| p.turn *= 0.3,
        ..Small::new(Critter {
            head: part(12.8, 10.0, 2.6, 18.4),
            body: part(8.0, 5.0, 2.2, 6.6),
            ears: Ears::None,
            belly: None,
            head_shape: Some(head),
            behind: Some(|c, r| {
                if !r.pose.curl {
                    legs(c, r);
                }
                abdomen(c, r);
            }),
            marks: Some(face),
            arm_shape: Some(front_leg),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye: (5, 7),
                eye_at: (4.0, 0.6),
                mouth_h: -5.0,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Drop,
            job: Job::Laptop,
            ..Critter::default()
        })
    }
    .pet(
        "saltica",
        Colors {
            line: 0x473527,
            base: 0xbba68e,
            shade: 0x9d7e68,
            light: 0xcdc0a8,
            belly: 0xefe9df,
            belly_shade: 0xdfcab2,
            accent: 0x2fbfae,
            accent_shade: 0x009598,
            extra: 0xf7a15a,
        },
        Clip::new("legdance", true, 10, 130, |i, _| Pose {
            fill: act(i),
            dx: [0.0, -2.0, -3.0, 0.0, 2.0, 3.0, 0.0, 0.0, 0.0, 0.0][i],
            lean: [0.0, -3.0, -3.0, 0.0, 3.0, 3.0, 0.0, 0.0, 0.0, 0.0][i],
            step: [0.0, 1.0, 0.0, 0.0, -1.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [0.94, 1.0, 0.94, 0.94, 1.0, 0.94, 0.88, 1.0, 1.02, 1.0][i],
            arms: match i {
                1 | 2 => (Arm::Up, Arm::Out),
                4 | 5 => (Arm::Out, Arm::Up),
                6 => (Arm::Hip, Arm::Hip),
                _ => (Arm::Up, Arm::Up),
            },
            eyes: if i < 6 { Eyes::Open } else { Eyes::Happy },
            mouth: Mouth::Laugh,
            ..Pose::default()
        }),
    )
}

// Borron: an ink blot that is never the same shape twice.

fn borron() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-11.0, 10.0), (11.0, 10.0)],
        size: 2.4,
        tones: Tones::BODY,
        tip: 0,
        mouth_h: -5.0,
    };
    /// A number that changes with what it is doing: each clip gets its own splash.
    fn mood(p: &Pose) -> usize {
        let arm = |a: Arm| match a {
            Arm::Rest => 0,
            Arm::Up => 1,
            Arm::Out => 2,
            Arm::Mouth => 3,
            Arm::Hip => 4,
            Arm::Point => 5,
            Arm::Hold => 6,
            Arm::Tap(_) => 7,
            Arm::Wave(_) => 8,
        };
        arm(p.arms.0) + arm(p.arms.1) * 2 + usize::from(p.sit) * 3 + usize::from(p.turn != 0.0) * 5
    }
    fn star(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 1.0, 0.0);
        for k in 0..5 {
            let a = k as f32 / 5.0 * TAU - TAU / 4.0;
            let tip = (x + cos(a) * r.w(15.0), y + sin(a) * 15.0);
            c.limb((x, y), tip, 9.6, 2.2, Tones::BODY);
        }
        c.blob(x, y, 10.4, 10.0, 2.0, 0.0, Tones(BASE, BASE, LIGHT));
    }
    fn heart(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 1.0, 0.0);
        for s in [-1.0f32, 1.0] {
            c.limb((x + s * 6.6, y - 5.0), (x, y + 10.6), 8.2, 2.6, Tones::BODY);
        }
        c.blob(x, y - 1.0, 9.0, 7.0, 2.0, 0.0, Tones::flat(BASE));
    }
    fn blot(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        match beat(p) {
            Some(4 | 5) => return star(c, r),
            Some(7 | 8) => return heart(c, r),
            _ => {}
        }
        if p.curl {
            // Asleep it is nearly a puddle.
            let (x, y) = r.at(0.0, 6.6);
            c.blob(x, y, r.w(17.0), 7.0, 2.6, 0.0, Tones::BODY);
            c.blob(
                x,
                y - 4.0,
                r.w(11.0),
                7.6,
                2.0,
                0.0,
                Tones(BASE, BASE, LIGHT),
            );
            return;
        }
        const SIZES: [f32; 7] = [3.7, 2.2, 4.4, 2.6, 3.4, 2.0, 4.0];
        let m = mood(p);
        let lobes = [
            (-11.4f32, 9.4f32),
            (-1.6, 14.4),
            (9.0, 11.6),
            (-14.6, -2.0),
            (14.4, 0.6),
        ];
        for (i, (u, v)) in lobes.into_iter().enumerate() {
            // An arm that does something grows out of the lobe on its side.
            let arm = if u < 0.0 { p.arms.0 } else { p.arms.1 };
            let high = matches!(arm, Arm::Up | Arm::Wave(_)) && matches!(i, 0 | 2);
            if high || (arm != Arm::Rest && i > 2) {
                continue;
            }
            let size = SIZES[(i + m) % 7] + sin(i as f32 * 2.1 + p.sway * 1.2) * 0.4;
            let far = 0.92 + size * 0.03;
            let end = r.on_head(u * far, v * far * p.stretch, 0.0);
            c.limb(
                (x, y),
                end,
                7.0,
                size * 0.5,
                Tones::flat(if v < 0.0 && u > 0.0 { SHADE } else { BASE }),
            );
            c.blob(end.0, end.1, size, size * 0.94, 2.0, 0.0, Tones::BODY);
        }
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * p.stretch,
            2.1,
            0.0,
            Tones::BODY,
        );
    }
    fn shine(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        m.curve(
            &[
                r.on_head(-9.0, 2.6, 0.2),
                r.on_head(-7.6, 6.6, 0.2),
                r.on_head(-3.6, 8.8, 0.2),
            ],
            0.9,
            1.1,
            Tones::flat(WHITE),
        );
        let (x, y) = r.on_head(-9.6, -0.6, 0.2);
        m.blob(x, y, 1.0, 1.0, 2.0, 0.0, Tones::flat(WHITE));
        c.inside(&m);
    }
    Small {
        peek: 8.0,
        scene: |p| {
            let b = beat(p).filter(|b| matches!(b, 2 | 3 | 6))?;
            let mut c = Canvas::new();
            if b == 3 {
                // Wipes itself up from both sides.
                c.blob(24.0, 41.6, 12.0, 2.2, 2.0, 0.0, Tones::BODY);
                c.limb((24.0, 36.6), (24.0, 29.0), 7.0, 6.0, Tones::BODY);
            } else {
                c.blob(24.0, 40.6, 19.0, 3.4, 2.2, 0.0, Tones::BODY);
                c.blob(24.0, 38.6, 9.0, 3.6, 2.0, 0.0, Tones::flat(BASE));
            }
            put(
                &mut c,
                if b == 3 { 19 } else { 11 },
                if b == 3 { 26 } else { 39 },
                &["ww"],
            );
            let y = if b == 3 { 29 } else { 37 };
            for x in if b == 3 { [20, 26] } else { [18, 28] } {
                put(&mut c, x, y, &["w#", "##", "##"]);
            }
            c.outline(LINE);
            Some(c)
        },
        ..Small::new(Critter {
            single: true,
            head: part(12.0, 11.4, 2.1, 14.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(blot),
            behind: Some(|c, r| {
                if r.pose.curl || matches!(beat(r.pose), Some(4 | 5 | 7 | 8)) {
                    return;
                }
                // Two droplets that never quite let go, and the ink it stands on.
                let s = r.pose.sway;
                let (dx, dh) = if matches!(r.pose.arms.1, Arm::Up | Arm::Wave(_)) {
                    (-7.6, 2.6)
                } else {
                    (0.0, 0.0)
                };
                for (x, h, size) in [
                    (17.6 + dx, 15.0 + s + dh, 1.9),
                    (19.4 + dx, 8.4 - s * 0.6 + dh * 2.0, 1.3),
                ] {
                    let (x, y) = r.on_head(x, h, 0.0);
                    c.blob(x, y, size, size * 1.15, 2.0, 0.0, Tones::flat(BASE));
                }
            }),
            marks: Some(shine),
            arm_shape: Some(|c, r, side, arm, _| {
                if matches!(arm, Arm::Rest) {
                    return;
                }
                ARMS.draw(c, r, side, arm);
                // A drop gathers at the end of a raised arm.
                let end = match arm {
                    Arm::Up => (15.8, 19.4),
                    Arm::Wave(s) => (16.4 + s * 1.8, 19.0),
                    _ => return,
                };
                let (x, y) = r.at(side * end.0, end.1);
                c.blob(x, y, 3.2, 3.2, 2.0, 0.0, Tones::BODY);
            }),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (5.2, -0.6),
                mouth_h: -5.0,
                ..FACE
            },
            foot: (3.8, 2.2),
            foot_x: 5.6,
            snack: Snack::Drop,
            job: Job::Abacus,
            ..Critter::default()
        })
    }
    .pet(
        "borron",
        Colors {
            line: 0x231f49,
            base: 0x7787ea,
            shade: 0x6c5cba,
            light: 0x7da7f7,
            belly: 0xe6eaff,
            belly_shade: 0xc4cdf5,
            accent: 0x3a3f9e,
            accent_shade: 0x321271,
            extra: 0xf2e8d0,
        },
        // Spreads into a puddle, wipes itself up, tries being a star and a heart, and is a blot again.
        Clip::new("cleanslate", false, 10, 170, |i, _| Pose {
            fill: act(i),
            stretch: [1.0, 0.72, 1.0, 1.0, 1.0, 0.94, 1.0, 1.0, 1.06, 1.0][i],
            eyes: match i {
                0 => Eyes::Worried,
                1 => Eyes::Closed,
                4 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0 | 1 => Mouth::Flat,
                4 => Mouth::Oh,
                _ => Mouth::Laugh,
            },
            fx: if i == 8 { Fx::Hearts(3) } else { Fx::None },
            ..Pose::default()
        }),
    )
}

// Grumo: a sourdough starter that rises over the rim of its jar.

fn grumo() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-13.0, 11.0), (13.0, 11.0)],
        size: 2.2,
        tones: Tones(BASE, SHADE, LIGHT),
        tip: 0,
        mouth_h: -5.0,
    };
    /// How high the dough is: 1 is level with the rim.
    fn level(p: &Pose) -> f32 {
        match beat(p) {
            Some(b) => [0.72, 0.86, 1.0, 1.22, 1.5, 1.5, 1.2, 0.9, 0.76, 1.06][b],
            None if p.curl => 0.78,
            None => 1.16 + p.fill * 0.4 + p.sway * 0.03,
        }
    }
    fn jar(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = p.stretch;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx), r.head.ry * k);
        // Thick glass, light inside, and the dough up to its level.
        c.blob(x, y, rx, ry, 3.4, 0.0, Tones(ACCENT, ACCENT_SHADE, ACCENT));
        let mut inner = Canvas::new();
        inner.blob(
            x,
            y - 0.4,
            rx - 2.2,
            ry - 1.8,
            3.4,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
        let top = y + ry - 2.0 * ry * level(p).min(1.0);
        recolor(&mut inner, |_, py, old| if py < top { WHITE } else { old });
        c.over(&inner, Edge::Melt);
        lid(c, r);
    }
    /// What is above the glass: the rim, the dough that has outgrown it and the lid riding on top.
    fn lid(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let rim = r.head.ry * p.stretch;
        let at = |x: f32, h: f32| r.on_head(x, rim + h, 0.0);
        let puff = ((level(p) - 1.0) * 13.0).max(0.0);
        let mut on_top = 2.6;
        if puff > 0.4 {
            let mut d = Canvas::new();
            let (x, y) = at(0.0, 2.6);
            d.blob(
                x,
                y - puff * 0.35,
                r.w(9.6 + puff * 0.7),
                4.4 + puff * 0.65,
                2.2,
                0.0,
                Tones::BODY,
            );
            c.under(&d);
            on_top = 5.4 + puff * 1.0;
        }
        let mut ring = Canvas::new();
        ring.limb(
            at(-9.4, 1.0),
            at(9.4, 1.0),
            1.7,
            1.7,
            Tones(ACCENT, ACCENT_SHADE, WHITE),
        );
        c.over(&ring, Edge::Line(LINE));
        // When it is really full, a tongue of dough slips over the rim.
        if puff > 3.0 {
            let mut d = Canvas::new();
            d.limb(at(10.0, 3.0), at(12.2, -puff * 0.75), 2.4, 2.2, Tones::BODY);
            c.over(&d, Edge::Line(SHADE));
        }
        let hop = if beat(p) == Some(5) { 4.0 } else { 0.0 };
        // A clean little hat, worn to one side, that rattles as the dough breathes.
        let loose = i32::from(puff > 0.4);
        let rattle = if p.sway > 0.5 { loose } else { 0 };
        let mut lid = Canvas::new();
        let (x, y) = at(0.0, on_top + hop + 1.4);
        let (x, y) = (
            x.round() as i32 - 8 + loose * 2,
            y.round() as i32 - 4 - rattle,
        );
        let art = [
            "      gggg      ",
            "      gggg      ",
            "       gg       ",
            "  gwwwgggggggg  ",
            " gggggggggggggg ",
            " gggggggggggggg ",
        ];
        put(&mut lid, x, y, &art);
        c.over(&lid, Edge::Line(LINE));
    }
    fn glass(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        // Bubbles rise with every breath, clear of the face.
        let s = r.pose.sway;
        for (x, h) in [(-7.6, -7.6 + s), (4.6, 6.4 + s * 1.4), (9.0, 4.4 - s)] {
            let (a, b) = r.on_head(x, h, 0.0);
            m.blob(a.round(), b.round(), 1.2, 1.2, 2.0, 0.0, Tones::flat(LIGHT));
        }
        // The rubber band that marks where it started.
        let (a, b) = r.on_head(0.0, -6.6, 0.0);
        m.limb((a - 20.0, b), (a + 20.0, b), 0.9, 0.9, Tones::flat(EXTRA));
        m.limb(
            r.on_head(-10.0, 5.6, 0.0),
            r.on_head(-10.4, 0.6, 0.0),
            0.9,
            0.9,
            Tones::flat(WHITE),
        );
        c.inside(&m);
    }
    Small {
        peek: 6.0,
        ..Small::new(Critter {
            single: true,
            head: part(14.0, 10.0, 3.4, 12.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(jar),
            marks: Some(glass),
            arm_shape: Some(|c, r, side, arm, _| {
                if !matches!(arm, Arm::Rest) {
                    ARMS.draw(c, r, side, arm);
                }
            }),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (5.2, 1.6),
                mouth_h: -2.8,
                ..FACE
            },
            foot: (3.4, 1.9),
            foot_x: 5.4,
            snack: Snack::Cheese,
            job: Job::Book,
            ..Critter::default()
        })
    }
    .filling(
        "grumo",
        Colors {
            line: 0x47361c,
            base: 0xf0dcae,
            shade: 0xd4b082,
            light: 0xfff7d9,
            belly: 0xfffaf0,
            belly_shade: 0xeaddc1,
            accent: 0x8fc9c4,
            accent_shade: 0x5fa4aa,
            extra: 0xd9694f,
        },
        Clip::new("overflow", false, 10, 160, |i, _| Pose {
            fill: act(i),
            sway: wave(i as f32 / 4.0),
            stretch: [1.0, 1.0, 1.0, 1.02, 1.04, 0.92, 0.96, 1.0, 0.97, 1.0][i],
            eyes: match i {
                3 => Eyes::Wide,
                4 | 7 => Eyes::Closed,
                5 => Eyes::Wide,
                6 => Eyes::Worried,
                8 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                5 => Mouth::Oh,
                3 | 4 | 6 => Mouth::Flat,
                9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            fx: if i == 5 || i == 6 {
                Fx::Steam(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(4, 260), (5, 300), (9, 500)]),
    )
}

// Retal: a quilt ghost that gains a square for every finished task.

fn retal() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-12.6, 13.6), (12.6, 13.6)],
        size: 2.4,
        tones: Tones::BODY,
        tip: 0,
        mouth_h: -5.0,
    };
    /// Half the quilt's width at a height, from the hem to the top of the head.
    fn half(h: f32, top: f32, wide: bool) -> f32 {
        let dome = 12.4;
        let neck = top - dome;
        if h > neck {
            let v = ((h - neck) / dome).min(1.0);
            dome * crate::math::pow(1.0 - v * v, 0.46)
        } else {
            let flare = if wide { 6.4 } else { 4.8 };
            // Drawn in at the neck, then out to the hem.
            let k = (1.0 - h / neck).max(0.0);
            dome - 1.8 * sin((k * 2.4).min(1.0) * TAU / 2.0) + flare * k * k
        }
    }
    /// The colour of a square of the quilt. Some are still plain; tasks fill them in.
    fn patch(col: i32, row: i32, fill: f32) -> u8 {
        let col = col.clamp(0, 4);
        let bare = match (col, row) {
            (0, 1) => 0.3,
            (3, 0) => 0.45,
            (2, 1) => 0.8,
            _ => 0.0,
        };
        if fill < bare {
            LIGHT
        } else {
            [ACCENT, BELLY, EXTRA][((col + row * 2) % 3) as usize]
        }
    }
    fn quilt(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = p.stretch;
        let top = r.head.h + r.head.ry - p.head.1;
        let fill = match beat(p) {
            Some(_) => 0.0,
            None => p.fill,
        };
        // Asleep it sinks into a heap: the face comes down and the cloth spreads.
        let split = 15.4 - (p.head.1 - 2.0).max(0.0) * 1.1;
        let wide = split < 15.0;
        let drag = if wide { 1.6 } else { 3.6 + p.step.abs() * 0.8 };
        let droop = if wide { 0.2 } else { 0.36 };
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
                let h = (GROUND_LINE + p.dy - py) / k;
                let (cx, _) = r.at(p.head.0 * (h / top).clamp(0.0, 1.0), h);
                let u = (px - cx) / r.w(1.0);
                // A straight hem with a corner on each side; the left one trails behind.
                let hem = 2.0 + p.sway * u * 0.05
                    - if u.abs() > 12.0 {
                        (u.abs() - 12.0) * droop
                    } else {
                        0.0
                    };
                let mut w = half(h, top, wide);
                if u < 0.0 && h < 7.0 {
                    w += drag * (1.0 - h / 7.0);
                }
                if h < hem || h > top || u.abs() > w {
                    continue;
                }
                let face_area = h > split;
                let (lu, lv) = (u / 13.0, (h - top * 0.5) / top);
                let mut ink = if lu - lv * 0.8 > 0.98 {
                    SHADE
                } else if lv * 1.3 - lu > 0.9 {
                    LIGHT
                } else {
                    BASE
                };
                if !face_area {
                    let t = (u / half(h, top, wide) + 1.0) * 2.5;
                    let (col, row) = (t.floor() as i32, ((split - h) / 7.0).floor() as i32);
                    ink = patch(col, row, fill);
                }
                c.set(x, y, ink);
            }
        }
        // One old patch on its head.
        let (x, y) = r.on_head(5.0, 6.0, 0.2);
        let rows = ["BBBBBB", "BBBBBz", "BBBBBz", "BBBBBz", "BBBBBz", "zzzzzz"];
        c.stamp(
            x.round() as i32 - 3,
            y.round() as i32 - 3,
            &rows,
            &[('B', BELLY), ('z', BELLY_SHADE)],
        );
        if fill > 0.9 {
            let (x, y) = r.on_head(-4.4, 6.0, 0.2);
            c.stamp(
                x.round() as i32 - 3,
                y.round() as i32 - 3,
                &rows,
                &[('B', EXTRA), ('z', SHADE)],
            );
        }
        // Stitches between the squares: short dashes, so the colours stay the main thing.
        for i in 0..30 {
            if i % 3 == 2 {
                continue;
            }
            let u = -16.0 + i as f32 * 1.1;
            for h in [split, split - 7.0] {
                let (x, y) = r.at(u, h);
                let (x, y) = (x.floor() as i32, y.floor() as i32);
                if c.get(x, y) != 0 {
                    c.set(x, y, SHADE);
                }
            }
        }
        for col in 1..5 {
            for i in 0..12 {
                if i % 3 == 2 {
                    continue;
                }
                let h = split - 1.0 - i as f32 * 1.05;
                let u = (col as f32 / 2.5 - 1.0) * half(h, top, wide);
                let (x, y) = r.at(u, h);
                let (x, y) = (x.floor() as i32, y.floor() as i32);
                if c.get(x, y) != 0 {
                    c.set(x, y, SHADE);
                }
            }
        }
    }
    const GROUND_LINE: f32 = crate::canvas::GROUND;
    fn needle(c: &mut Canvas, r: &Rig) {
        let Some(b) = beat(r.pose) else { return };
        // The new square, a heart on lemon cloth, goes on stitch by stitch.
        if b >= 3 {
            let (x, y) = r.at(0.0, 12.0);
            let (x, y) = (x.round() as i32 - 4, y.round() as i32 - 3);
            let mut m = Canvas::new();
            put(
                &mut m,
                x,
                y,
                &[
                    "BBBBBBBBB",
                    "BBrrBrrBB",
                    "BBrrrrrBB",
                    "BBrrrrrBB",
                    "BBBrrrBBB",
                    "BBBBrBBBB",
                    "BBBBBBBBB",
                ],
            );
            c.over(&m, Edge::Line(LINE));
        }
    }
    /// The needle and its thread, thin and on top of everything.
    fn thread(c: &mut Canvas, p: &Pose) {
        let Some(b) = beat(p).filter(|b| *b < 6) else {
            return;
        };
        let (x, y) = [(40, 8), (42, 20), (33, 30), (18, 28), (27, 37), (31, 27)][b];
        let mut line = Canvas::new();
        let pts = [
            (27.0, 32.0),
            (38.0, 34.0),
            (42.0, 28.0),
            (x as f32 + 3.0, y as f32 - 3.0),
        ];
        line.curve(&pts, 0.55, 0.55, Tones::flat(HEART));
        c.over(&line, Edge::Melt);
        let art = [
            "     ## ", "    #ww#", "   #w#w#", "   #ww# ", "  #w#   ", " #w#    ", "#w#     ",
            "##      ",
        ];
        put(c, x - 3, y - 5, &art);
    }
    Small {
        before: |p| {
            if p.curl {
                p.curl = false;
                p.sit = true;
                p.head.1 += 11.0;
            }
        },
        glow: thread,
        firm: 0.92,
        ..Small::new(Critter {
            single: true,
            head: part(12.4, 11.0, 2.2, 25.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            float: 1.0,
            head_shape: Some(quilt),
            front: Some(needle),
            arm_shape: Some(|c, r, side, arm, _| {
                if !matches!(arm, Arm::Rest) {
                    ARMS.draw(c, r, side, arm);
                }
            }),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (5.2, -1.6),
                mouth_h: -6.2,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Cookie,
            job: Job::Paint,
            ..Critter::default()
        })
    }
    .filling(
        "retal",
        Colors {
            line: 0x39364b,
            base: 0xdcd3f2,
            shade: 0xb1add1,
            light: 0xf7edfe,
            belly: 0xffe5a8,
            belly_shade: 0xf2c385,
            accent: 0xef8354,
            accent_shade: 0xc75a4c,
            extra: 0x4fa3a5,
        },
        Clip::new("sewpatch", false, 10, 150, |i, _| Pose {
            fill: act(i),
            look: (
                [1, 1, 0, 0, 0, 0, 0, 0, 0, 0][i],
                [-1, 0, 1, 1, 1, 1, 1, 1, 0, 0][i],
            ),
            lean: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -3.0, 3.0, 0.0][i],
            turn: [0.3, 0.3, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 1.0, 0.0][i],
            sway: [0.0, 0.3, 0.0, -0.3, 0.0, 0.3, 0.0, -1.0, 1.0, 0.0][i],
            eyes: if i >= 7 { Eyes::Happy } else { Eyes::Open },
            mouth: if i >= 7 { Mouth::Laugh } else { Mouth::Small },
            arms: match i {
                0..=5 => (Arm::Rest, Arm::Rest),
                6 => (Arm::Hold, Arm::Hold),
                _ => (Arm::Out, Arm::Out),
            },
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        }),
    )
}

// Impar: the ghost of a lost sock, darned with care.

fn impar() -> Pet {
    /// Half the width of the leg.
    const LEG: f32 = 10.8;
    const ARMS: Arms = Arms {
        at: [(-9.6, 16.6), (9.6, 16.6)],
        size: 2.1,
        tones: Tones::BODY,
        tip: 0,
        mouth_h: -4.6,
    };
    fn sock(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = p.stretch;
        let toe = p.step * 2.0;
        // The foot points right, with a green toe and a green heel.
        let lift = toe.max(0.0) * 0.5;
        let mut m = Canvas::new();
        let (x, y) = r.at(5.0, 6.6 + lift);
        c.blob(x, y, r.w(13.4), 6.4, 2.5, 0.0, Tones::BODY);
        let (a, b) = r.at(16.4, 6.6 + lift);
        m.blob(a, b, 5.6, 9.0, 2.0, 0.0, Tones::flat(ACCENT));
        let (a, b) = r.at(-9.0, 4.0);
        m.blob(a, b, 7.0, 6.0, 2.0, 0.0, Tones::flat(ACCENT));
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let ry = r.head.ry * k;
        // From the cuff down to the sole, however far the leg has slipped.
        let (_, sole) = r.at(0.0, 5.0);
        let (mid, tall) = ((y - ry + sole) * 0.5, (sole - y + ry) * 0.5);
        let mut leg = Canvas::new();
        leg.blob(x, mid, r.w(LEG), tall, 6.0, 0.0, Tones::flat(BASE));
        c.over(&leg, Edge::Melt);
        // Two stripes under the cuff.
        for h in [ry - 4.6, ry - 7.4] {
            let (a, b) = r.on_head(0.0, h, 0.0);
            m.limb((a - 14.0, b), (a + 14.0, b), 0.9, 0.9, Tones::flat(ACCENT));
        }
        c.inside(&m);
        // The side away from the light, down to the ankle.
        let edge = x + r.w(LEG) - 2.0;
        recolor(c, |px, py, old| {
            if px > edge && py < sole - 6.0 && old == BASE {
                SHADE
            } else {
                old
            }
        });
    }
    fn cuff(c: &mut Canvas, r: &Rig) {
        let ry = r.head.ry * r.pose.stretch;
        let mut m = Canvas::new();
        // Asleep, the cuff flops to one side like a nightcap.
        let asleep = r.pose.head.1 > 4.0;
        let flop = if asleep { 1.0 } else { 0.0 };
        let (x, y) = r.on_head(-flop * 3.0, ry + 0.8 - flop * 0.4, 0.0);
        let rot = r.pose.sway * 0.03 - flop * 0.3;
        m.blob(x, y, r.w(11.6), 3.6, 6.0, rot, Tones::BELLY);
        let x0 = x.round() as i32;
        recolor(&mut m, |x, _, old| {
            if (x as i32 - x0).rem_euclid(3) == 1 {
                BELLY_SHADE
            } else {
                old
            }
        });
        c.over(&m, Edge::Line(BELLY_SHADE));
        if asleep {
            return;
        }
        // The darn: a little square of crossed coral stitches.
        let (x, y) = r.at(3.6, 9.4);
        let (x, y) = (x.round() as i32 - 2, y.round() as i32 - 2);
        for j in 0..5 {
            for i in 0..5 {
                if (i + j) % 2 == 0 && c.get(x + i, y + j) != 0 {
                    c.set(x + i, y + j, EXTRA);
                }
            }
        }
    }
    /// Rolled up into a ball, the way socks wait in a drawer.
    fn ball(c: &mut Canvas, x: f32, y: f32, ry: f32, inside_out: bool) {
        c.blob(x, y, 21.0 - ry, ry, 2.0, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        m.limb(
            (x - 14.0, y + 1.0),
            (x + 14.0, y - 3.0),
            2.6,
            2.6,
            Tones::BELLY,
        );
        m.limb(
            (x - 14.0, y - 4.6),
            (x + 14.0, y - 8.6),
            0.9,
            0.9,
            Tones::flat(ACCENT),
        );
        m.blob(x + 6.0, y + 8.0, 6.0, 4.0, 2.0, 0.0, Tones::ACCENT);
        c.inside(&m);
        if inside_out {
            recolor(c, |_, _, old| flip(old));
        }
    }
    /// Inside out, green and cream change places.
    fn flip(ink: u8) -> u8 {
        match ink {
            BASE | LIGHT => ACCENT,
            SHADE => ACCENT_SHADE,
            ACCENT => BASE,
            ACCENT_SHADE => SHADE,
            _ => ink,
        }
    }
    Small {
        before: |p| {
            p.dx -= 3.0;
            p.turn *= 0.5;
            p.lean *= 0.7;
            if p.curl {
                p.curl = false;
                p.sit = true;
                p.head.1 += 9.0;
            }
        },
        scene: |p| {
            let b = beat(p).filter(|b| matches!(b, 2..=4 | 7))?;
            let mut c = Canvas::new();
            let (y, ry) = [(33.0, 10.6), (22.0, 11.4), (34.6, 9.0), (26.0, 11.0)]
                [if b == 7 { 3 } else { b - 2 }];
            ball(&mut c, 24.0, y, ry, b == 4 || b == 7);
            c.outline(LINE);
            Some(c)
        },
        glow: |c, p| {
            if matches!(beat(p), Some(5 | 6)) {
                recolor(c, |_, _, old| flip(old));
            }
        },
        ..Small::new(Critter {
            single: true,
            head: part(13.0, 11.6, 3.2, 23.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            float: 1.0,
            head_shape: Some(sock),
            marks: Some(cuff),
            arm_shape: Some(|c, r, side, arm, _| ARMS.draw(c, r, side, arm)),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (4.8, -1.0),
                mouth_h: -5.4,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Cookie,
            job: Job::Letters,
            ..Critter::default()
        })
    }
    .pet(
        "impar",
        Colors {
            line: 0x433728,
            base: 0xefe6d5,
            shade: 0xd6bb9d,
            light: 0xfefaeb,
            belly: 0xb5dcc4,
            belly_shade: 0x8dc3b1,
            accent: 0x3fa66b,
            accent_shade: 0x007f61,
            extra: 0xe8604f,
        },
        // Rolls up, bounces, comes out the wrong way round, notices, and fixes it.
        Clip::new("insideout", false, 10, 140, |i, _| Pose {
            fill: act(i),
            stretch: [1.0, 0.76, 1.0, 1.0, 1.0, 1.08, 1.0, 1.0, 0.86, 1.0][i],
            eyes: match i {
                1 => Eyes::Closed,
                6 => Eyes::Wide,
                8 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                6 => Mouth::Oh,
                8 | 9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            look: (0, i32::from(i == 6)),
            arms: match i {
                5 => (Arm::Up, Arm::Up),
                6 => (Arm::Out, Arm::Out),
                _ => (Arm::Rest, Arm::Rest),
            },
            fx: if i == 6 { Fx::Bang(0) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(5, 260), (6, 420), (9, 500)]),
    )
}

// Pavesa: a cool blue marsh light whose tip points the way.

fn pavesa() -> Pet {
    const ARMS: Arms = Arms {
        at: [(-10.6, 10.0), (10.6, 10.0)],
        size: 2.0,
        tones: Tones::BODY,
        tip: 0,
        mouth_h: -5.0,
    };
    /// Which way the tips lean: where it looks, where it points, or a lazy curl to the right.
    fn way(p: &Pose) -> f32 {
        let point = f32::from(u8::from(matches!(p.arms.1, Arm::Point))) * 3.0;
        2.6 + p.turn * 3.4 + point + p.sway * 1.2
    }
    fn flame(c: &mut Canvas, r: &Rig, k: f32, t: Tones) {
        let p = r.pose;
        let w = way(p) * k;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx) * k, r.head.ry * p.stretch * k);
        let tall = if p.curl { 0.5 } else { p.stretch } * k * (1.0 + p.sway * 0.05);
        let base = y + r.head.ry * p.stretch * (1.0 - k) * 0.7;
        for (dx, from, len, bend, r0) in [
            (-8.4f32, 1.0f32, 13.6f32, 0.2f32, 3.6f32),
            (7.4, 2.0, 14.0, 0.8, 4.2),
            (0.0, 4.0, 22.0, 1.0, 8.6),
        ] {
            let at = |u: f32, h: f32| (x + dx * k + u, base - h * tall);
            c.curve(
                &[
                    at(0.0, from),
                    at(-w * 0.2 * bend, from + len * 0.4),
                    at(w * 0.35 * bend, from + len * 0.72),
                    at(w * 1.5 * bend, from + len),
                ],
                r0 * k,
                0.6,
                Tones::flat(t.0),
            );
        }
        c.blob(x, base, rx, ry, 2.05, 0.0, t);
    }
    fn body(c: &mut Canvas, r: &Rig) {
        flame(c, r, 1.0, Tones::BODY);
        let mut m = Canvas::new();
        flame(&mut m, r, 0.74, Tones::flat(LIGHT));
        c.inside(&m);
        let mut face = Canvas::new();
        let (x, y) = r.on_head(0.0, -2.4, 0.8);
        face.blob(x, y, r.w(8.8), 6.6, 2.1, 0.0, Tones::BELLY);
        c.inside(&face);
    }
    fn sparks(c: &mut Canvas, r: &Rig, near: bool) {
        let p = r.pose;
        for k in 0..2 {
            let a = p.sway * 0.45 + 0.3 + k as f32 * TAU * 0.5;
            if (sin(a) > 0.0) != near {
                continue;
            }
            // They rise beside the tip when the hands need the room.
            let busy = !matches!(p.arms.1, Arm::Rest | Arm::Mouth | Arm::Hold);
            let (out, up, swing) = if busy {
                (17.0, 16.0, 3.0)
            } else {
                (18.6, 2.0, 9.0)
            };
            let (x, y) = r.at(cos(a) * out + p.head.0, r.head.h + up - sin(a) * swing);
            let mut s = Canvas::new();
            put(&mut s, x as i32 - 1, y as i32 - 1, &[" g ", "gwg", " g "]);
            c.over(&s, Edge::Line(LINE));
        }
    }
    Small {
        peek: 4.0,
        scene: |p| {
            let b = beat(p).filter(|b| (2..7).contains(b))?;
            let mut c = Canvas::new();
            // Light prints stay where the spark has landed.
            for (i, x) in [8, 20, 32].into_iter().enumerate() {
                if b > i * 2 + 2 || (b > 2 && i == 0) {
                    put(&mut c, x, 41, &[" gg ", "gwwg"]);
                }
            }
            let (x, y) = [
                (10.0, 37.0),
                (16.0, 25.0),
                (22.0, 35.0),
                (29.0, 24.0),
                (36.0, 35.0),
            ][b - 2];
            c.curve(
                &[(x, y), (x - 0.6, y - 4.0), (x + 2.4, y - 8.0)],
                4.0,
                0.7,
                Tones::flat(BASE),
            );
            c.blob(x, y, 5.0, 4.6, 2.0, 0.0, Tones(LIGHT, BASE, WHITE));
            put(&mut c, x as i32 - 2, y as i32 - 1, &["#  #", "#  #"]);
            c.outline(LINE);
            Some(c)
        },
        glow: |c, p| {
            if p.curl || p.cut < CELL as i32 || p.dy < -6.0 || matches!(beat(p), Some(2..=6)) {
                return;
            }
            // Its light on the floor.
            let mid = (24.0 + p.dx) as i32;
            for i in -6..6 {
                if c.get(mid + i, 44) == 0 {
                    c.set(
                        mid + i,
                        44,
                        if (-3..3).contains(&i) { BELLY } else { LIGHT },
                    );
                }
            }
        },
        ..Small::new(Critter {
            single: true,
            head: part(11.8, 10.4, 2.1, 12.4),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            float: 3.0,
            head_shape: Some(body),
            behind: Some(|c, r| {
                let mut m = Canvas::new();
                sparks(&mut m, r, false);
                c.under(&m);
            }),
            front: Some(|c, r| sparks(c, r, true)),
            arm_shape: Some(|c, r, side, arm, _| {
                if !matches!(arm, Arm::Rest) {
                    ARMS.draw(c, r, side, arm);
                }
            }),
            arm_tones: Tones::BODY,
            face: Face {
                nose: Nose::None,
                eye_at: (5.0, -1.2),
                mouth_h: -5.6,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Seed,
            job: Job::Book,
            ..Critter::default()
        })
    }
    .pet(
        "pavesa",
        Colors {
            line: 0x113f52,
            base: 0x8edcf5,
            shade: 0x67b3dc,
            light: 0xb2f4ff,
            belly: 0xf2feff,
            belly_shade: 0xc4e6f0,
            accent: 0x4a7fd6,
            accent_shade: 0x4754ac,
            extra: 0xffd76a,
        },
        // Shrinks to one spark, hops ahead leaving light, and flares up again.
        Clip::new("flareguide", false, 10, 130, |i, _| Pose {
            fill: act(i),
            stretch: [1.0, 0.82, 1.0, 1.0, 1.0, 1.0, 1.0, 0.84, 1.14, 1.0][i],
            turn: if i < 2 { 0.8 } else { 0.0 },
            eyes: match i {
                0 => Eyes::Open,
                1 => Eyes::Closed,
                _ => Eyes::Happy,
            },
            mouth: if i >= 7 { Mouth::Laugh } else { Mouth::Smile },
            arms: match i {
                0 => (Arm::Hip, Arm::Point),
                8 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            fx: if i >= 8 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        }),
    )
}
