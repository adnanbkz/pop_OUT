//! Two snails and eleven sea creatures: shells, fins, tentacles and claws instead of ears and paws.

use crate::canvas::{ink::*, Canvas, Edge, Tones, WearSpot, GROUND, MID};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{self, put, Job, Snack};
use crate::math::{cos, sin, wave, PI, TAU};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);

pub fn pets() -> Vec<Pet> {
    vec![
        timbre(),
        faro(),
        burbo(),
        soplo(),
        molon(),
        mantita(),
        virgule(),
        flequi(),
        octavo(),
        sifon(),
        animo(),
        saludo(),
        porcela(),
    ]
}

/// Middle, top and half-width of the head, for placing effects.
type Spot = (i32, i32, i32);

/// A critter that reads the shared poses its own way, may add light around itself at the end, and
/// says where the hearts and question marks go: these pets have claws and shells in the usual place.
struct Own {
    critter: Critter,
    read: fn(&mut Pose),
    after: fn(&mut Canvas, &Pose),
    /// Takes the usual middle, top and half-width of the head.
    fx_at: fn(Fx, Spot) -> Spot,
}

fn own(critter: Critter) -> Own {
    Own {
        critter,
        read: |_| {},
        after: |_, _| {},
        fx_at: |_, at| at,
    }
}

impl Model for Own {
    fn draw(&self, pose: &Pose) -> Canvas {
        let (head, face) = (self.critter.head, self.critter.face);
        let mut p = *pose;
        p.fx = Fx::None;
        // Narrow heads turn less, or an eye would fall off the side.
        p.turn *= 0.5;
        if p.cut < 48 {
            // Low pets stand on tiptoe to look over an edge.
            p.dy -= (22.0 - head.h - face.eye_at.1 - self.critter.float).max(0.0);
        }
        (self.read)(&mut p);
        let mut c = self.critter.draw(&p);
        (self.after)(&mut c, &p);

        let h = if p.curl {
            head.ry * 0.88
        } else {
            head.h + self.critter.float
        };
        let hx = (MID + p.dx + p.lean * h / 30.0 + p.head.0).round() as i32;
        let top = (GROUND + p.dy - h * p.stretch + p.head.1 - head.ry).round() as i32;
        let (x, y, half) = (self.fx_at)(pose.fx, (hx, top, head.rx as i32));
        let mut with = c.clone();
        fx::draw(&mut with, pose.fx, x, y, half);
        for y in 0..48 {
            for x in 0..48 {
                // Behind the shell, but in front of the face.
                if x > hx - head.rx as i32 || c.get(x, y) == 0 {
                    c.set(x, y, with.get(x, y));
                }
            }
        }
        c
    }
}

fn pet(id: &'static str, colors: Colors, model: Own, signature: Clip) -> Pet {
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(model),
        signature,
        extra: vec![],
    }
}

/// All of these are one piece, without paws or ears.
fn sea() -> Critter {
    Critter {
        single: true,
        body: NO_BODY,
        ears: Ears::None,
        belly: None,
        arm: 0.0,
        foot: (0.0, 0.0),
        ..Critter::default()
    }
}

/// Which frame of its own clip a pet is in, from 1; 0 in every other clip. It travels in `fill`.
fn act(p: &Pose) -> usize {
    (p.fill as usize).saturating_sub(1)
}

/// The value of `fill` for frame `i` of a pet's own clip.
fn scene(i: usize) -> f32 {
    i as f32 + 2.0
}

/// A point `(x, h)` turned by `a` around `(cx, ch)`; heights go up.
fn turned((x, h): (f32, f32), (cx, ch): (f32, f32), a: f32) -> (f32, f32) {
    let (s, c) = (sin(a), cos(a));
    (
        cx + (x - cx) * c - (h - ch) * s,
        ch + (x - cx) * s + (h - ch) * c,
    )
}

/// The whole drawing turned by `a` around a point. Quarter turns around a whole pixel lose nothing.
fn spun(c: &Canvas, a: f32, (cx, cy): (f32, f32)) -> Canvas {
    let (s, k) = (sin(a), cos(a));
    let mut out = Canvas::new();
    for y in 0..48 {
        for x in 0..48 {
            let (dx, dy) = (x as f32 + 0.5 - cx, y as f32 + 0.5 - cy);
            let from = (cx + dx * k - dy * s, cy + dx * s + dy * k);
            out.set(x, y, c.get(from.0.floor() as i32, from.1.floor() as i32));
        }
    }
    out
}

fn px(p: (f32, f32)) -> (i32, i32) {
    (p.0.round() as i32, p.1.round() as i32)
}

/// A dark line where a head lies on its shell, so both read as separate things.
fn rim(c: &mut Canvas, shell: &[u8]) {
    let old = c.clone();
    let near = |x: i32, y: i32, set: &[u8]| {
        [(1, 0), (-1, 0), (0, 1), (0, -1)]
            .iter()
            .any(|(a, b)| set.contains(&old.get(x + a, y + b)))
    };
    for y in 0..48 {
        for x in 0..48 {
            if old.get(x, y) == SHADE && near(x, y, shell) && near(x, y, &[BASE, LIGHT, SHADE]) {
                c.set(x, y, LINE);
            }
        }
    }
}

/// A snail's eye stalks. They are also its arms: they wave, point and tap.
fn stalks(c: &mut Canvas, r: &Rig, gap: f32, len: f32, ball: f32) {
    let p = r.pose;
    let top = r.head.ry;
    let mut m = Canvas::new();
    for side in [-1.0f32, 1.0] {
        let arm = if side < 0.0 { p.arms.0 } else { p.arms.1 };
        let (x, h) = match arm {
            _ if p.curl => (side * (gap + 3.0), top + 2.4),
            Arm::Up => (side * (gap + 2.6), top + len + 1.0),
            Arm::Wave(s) => (gap + 2.4 + s * 3.0, top + len + 0.6 - s.abs()),
            Arm::Point => (gap + len + 1.0, top + 1.6),
            Arm::Tap(k) => (r.head.rx + 3.0, top - 2.0 - k * 4.0),
            Arm::Hip if p.arms.1 == Arm::Point => (-gap + 3.4, top + len - 0.6),
            Arm::Hip => (side * (gap + 2.6), top + len - 1.6),
            _ => (side * (gap + 0.8) + p.sway * 0.8, top + len + p.ears * 1.2),
        };
        let (tx, ty) = r.on_head(x, h, -0.2);
        let tip = (tx.round(), ty.round());
        m.limb(
            r.on_head(side * gap, top - 2.0, 0.0),
            tip,
            1.0,
            0.8,
            Tones::BODY,
        );
        m.blob(tip.0, tip.1, ball, ball, 2.4, 0.0, Tones::BODY);
    }
    c.under(&m);
}

/// A snail's foot: flat on the ground, thin at the tail. It bunches up as it crawls.
fn foot(c: &mut Canvas, r: &Rig, back: f32) {
    let pull = r.pose.step * 1.5;
    c.limb(
        r.at(-back + pull, 1.4),
        r.at(-back * 0.4, 3.0),
        1.4,
        3.0,
        Tones::BODY,
    );
    c.limb(
        r.at(-back * 0.4, 3.0),
        r.at(3.0, 4.0),
        3.0,
        4.0,
        Tones::BODY,
    );
}

/// Snails do not hop when they walk: they stretch and shrink.
fn crawl(p: &mut Pose) {
    if p.step != 0.0 && !p.hang {
        p.dy *= 0.3;
        p.stretch *= 1.0 - p.step * 0.06;
    }
}

// Timbre: a snail that carries a parcel instead of a shell.

fn timbre() -> Pet {
    const MIDDLE: (f32, f32) = (-14.0, 15.6);
    const LEAN: f32 = 0.13;
    /// A point on the parcel, from its middle.
    fn on(r: &Rig, x: f32, h: f32) -> (f32, f32) {
        let (x, h) = turned((MIDDLE.0 + x, MIDDLE.1 + h), MIDDLE, LEAN);
        r.at(x + r.pose.sway * 0.3, h)
    }
    fn parcel(c: &mut Canvas, r: &Rig) {
        let scene = act(r.pose);
        foot(c, r, 23.0);
        // A letter pops out of the top.
        if let Some(up) = [6.0, 11.0, 15.0, 14.0, 15.0, 8.0].get(scene.wrapping_sub(5)) {
            let (x, y) = px(on(r, -1.0, 6.0 + up));
            let mut e = Canvas::new();
            put(
                &mut e,
                x - 5,
                y - 3,
                &[
                    "wwwwwwwwwww",
                    "wswwwwwwwsw",
                    "wwswwwwwsww",
                    "wwwsrwrswww",
                    "wwwwrrrwwww",
                    "wwwwwrwwwww",
                    "wwwwwwwwwww",
                ],
            );
            c.over(&e, Edge::Line(LINE));
        }
        let (x, y) = on(r, 0.0, 0.0);
        let mut b = Canvas::new();
        b.blob(x, y, 11.4, 9.6 * r.pose.stretch, 7.0, -LEAN, Tones::ACCENT);
        let mut string = Canvas::new();
        string.limb(
            on(r, -1.0, -12.0),
            on(r, -1.0, 12.0),
            1.0,
            1.0,
            Tones::flat(BELLY),
        );
        string.limb(
            on(r, -14.0, 3.0),
            on(r, 14.0, 3.0),
            1.0,
            1.0,
            Tones::flat(BELLY),
        );
        b.inside(&string);
        c.over(&b, Edge::Line(LINE));
        let mut bow = Canvas::new();
        let (x, y) = px(on(r, -1.0, 11.6));
        bow.stamp(
            x - 5,
            y - 3,
            if r.pose.ears < -0.3 {
                &[
                    "          ",
                    " ###  ### ",
                    "#### #### ",
                    "### ## ###",
                    "##  ##  ##",
                ]
            } else {
                &[
                    " ##    ## ",
                    "####  ####",
                    "##+####+##",
                    " ######## ",
                    "    ##    ",
                ]
            },
            &[('#', BELLY), ('+', BELLY_SHADE)],
        );
        c.over(&bow, Edge::Line(LINE));
        let (x, y) = px(on(r, -6.0, -3.0));
        let stamp = &[
            "wwwwwww", "wgggggw", "wgwgwgw", "wgwwwgw", "wggwggw", "wgggggw", "wwwwwww",
        ];
        put(c, x - 3, y - 4, stamp);
        if scene >= 4 {
            let mark = &[
                "  rrr  ", " rrrrr ", "rrwrwrr", "rrwwwrr", "rrrwrrr", " rrrrr ", "  rrr  ",
            ];
            put(c, x - 3, y - 4, mark);
        }
    }
    /// The post office's own hand stamp, coming down and going away.
    fn postmark(c: &mut Canvas, r: &Rig) {
        rim(c, &[ACCENT, ACCENT_SHADE, BELLY, BELLY_SHADE, WHITE]);
        if let Some(h) = [17.0, 20.0, 3.0, 13.0].get(act(r.pose).wrapping_sub(1)) {
            let (x, y) = px(on(r, -6.0, *h));
            let mut m = Canvas::new();
            put(
                &mut m,
                x - 4,
                y - 6,
                &[
                    "  dddd  ", "  dddd  ", "   dd   ", "   dd   ", " dddddd ", "rrrrrrrr",
                    "rrrrrrrr",
                ],
            );
            c.over(&m, Edge::Line(LINE));
        }
    }
    pet(
        "timbre",
        Colors {
            line: 0x512f27,
            base: 0xf0b8a0,
            shade: 0xd08d81,
            light: 0xffd5b9,
            belly: 0xfff0e4,
            belly_shade: 0xf3cebc,
            accent: 0xbd8a58,
            accent_shade: 0xa25f35,
            extra: 0x4f83c4,
        },
        Own {
            read: |p| {
                p.dx += 8.0;
                crawl(p);
            },
            ..own(Critter {
                head: part(10.4, 9.2, 2.2, 14.4),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.0, 0.6),
                    mouth_h: -3.6,
                    ..FACE
                },
                snack: Snack::Seed,
                job: Job::Letters,
                behind: Some(parcel),
                marks: Some(|c, r| stalks(c, r, 4.6, 6.0, 2.1)),
                front: Some(postmark),
                ..sea()
            })
        },
        // Thump goes the postmark, and a letter jumps out.
        Clip::new("postmark", false, 10, 130, |i, _| Pose {
            fill: scene(i),
            dy: [0.0, 0.0, 0.0, -3.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 1.02, 0.82, 1.08, 0.94, 1.0, 1.0, 1.0, 1.0, 1.0][i],
            look: (
                [-1, -1, 0, 0, -1, -1, -1, 0, 0, 0][i],
                if i < 7 { -1 } else { 0 },
            ),
            eyes: [
                Eyes::Open,
                Eyes::Wide,
                Eyes::Closed,
                Eyes::Wide,
                Eyes::Wide,
                Eyes::Open,
                Eyes::Open,
                Eyes::Happy,
                Eyes::Happy,
                Eyes::Happy,
            ][i],
            mouth: match i {
                0 | 1 => Mouth::Small,
                2 => Mouth::Flat,
                3..=5 => Mouth::Oh,
                _ => Mouth::Laugh,
            },
            ears: [0.0, 0.5, -1.0, 1.0, 0.5, 0.0, 0.5, 0.8, 0.0, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(1, 260), (2, 200), (7, 260), (8, 260)]),
    )
}

// Faro: a snail whose shell is a lighthouse.

fn faro() -> Pet {
    const X: f32 = -16.0;
    /// Where the lamp is looking, if its beam is on: -1 left, 1 right, 0 straight at you.
    fn beam(p: &Pose) -> Option<f32> {
        match act(p) {
            2 | 3 => Some(-1.0),
            4 | 5 => Some(1.0),
            6 | 8 | 10 => Some(0.0),
            _ => None,
        }
    }
    fn tower(c: &mut Canvas, r: &Rig) {
        foot(c, r, 23.0);
        let sway = r.pose.sway;
        let at = |x: f32, h: f32| r.at(X + x + sway * h / 60.0, h);
        let mut t = Canvas::new();
        t.poly(
            &[at(-7.8, 4.0), at(-5.6, 25.0), at(5.6, 25.0), at(8.6, 4.0)],
            BELLY,
        );
        let mut marks = Canvas::new();
        marks.poly(
            &[at(3.6, 26.0), at(12.0, 26.0), at(12.0, 3.0), at(5.6, 3.0)],
            BELLY_SHADE,
        );
        for h in [19.0f32, 11.8, 4.6] {
            let band = |a: f32, b: f32, c0: u8, m: &mut Canvas| {
                let up = |x: f32| h + x * 0.15;
                m.poly(
                    &[
                        at(a, up(a)),
                        at(a, up(a) + 3.6),
                        at(b, up(b) + 3.6),
                        at(b, up(b)),
                    ],
                    c0,
                );
            };
            band(-11.0, 11.0, ACCENT, &mut marks);
            band(4.6, 11.0, ACCENT_SHADE, &mut marks);
        }
        t.inside(&marks);
        c.over(&t, Edge::Line(LINE));
        // Lamp room, dome and balcony. The light inside moves even when nobody is looking.
        let mut lamp = Canvas::new();
        lamp.poly(
            &[at(-4.0, 26.0), at(-4.0, 33.0), at(4.0, 33.0), at(4.0, 26.0)],
            GOLD,
        );
        let mut light = Canvas::new();
        let (x, y) = at(sway * 2.4, 29.6);
        light.blob(x.round(), y.round(), 1.2, 2.2, 4.0, 0.0, Tones::flat(WHITE));
        if act(r.pose) == 7 || act(r.pose) == 9 {
            light.blob(x, y, 9.0, 9.0, 2.0, 0.0, Tones::flat(EXTRA));
        }
        lamp.inside(&light);
        c.over(&lamp, Edge::Line(LINE));
        let mut top = Canvas::new();
        top.limb(at(-6.4, 25.8), at(6.4, 25.8), 1.0, 1.0, Tones::flat(EXTRA));
        top.poly(
            &[
                at(-5.6, 32.6),
                at(-3.0, 36.0),
                at(0.0, 37.4),
                at(3.0, 36.0),
                at(5.6, 32.6),
            ],
            ACCENT,
        );
        top.poly(
            &[at(1.6, 32.6), at(1.6, 36.4), at(3.0, 36.0), at(5.6, 32.6)],
            ACCENT_SHADE,
        );
        c.over(&top, Edge::Line(LINE));
    }
    /// The beam itself: light has no outline.
    fn light(c: &mut Canvas, p: &Pose) {
        let (x, y) = (MID + p.dx + X, GROUND + p.dy - 29.6);
        let Some(side) = beam(p) else { return };
        if side == 0.0 {
            for (a, d) in [(4.4, 0.0f32), (6.4, 0.5)] {
                for k in 0..8 {
                    let t = (k as f32 + d) * TAU / 8.0;
                    let (qx, qy) = px((x - 0.5 + cos(t) * (a + 3.0), y - 0.5 + sin(t) * (a + 1.6)));
                    if c.get(qx, qy) == 0 {
                        c.set(qx, qy, GOLD);
                    }
                }
            }
            c.blob(x, y, 5.0, 5.0, 2.0, 0.0, Tones::flat(GOLD));
            c.blob(x, y, 3.2, 3.2, 2.0, 0.0, Tones::flat(WHITE));
            return;
        }
        let swing = if matches!(act(p), 2 | 5) { 0.16 } else { -0.1 };
        for qx in 1..47 {
            let d = (qx as f32 + 0.5 - x) * side;
            let half = 2.0 + d * 0.2;
            for qy in 1..46 {
                let off = (qy as f32 + 0.5 - y + d * swing).abs();
                // It thins out with distance, as light does.
                let there = d < 13.0 || (qx + qy) % 2 == 0;
                if d > 3.0 && off < half && there && c.get(qx, qy) == 0 {
                    c.set(qx, qy, if off < half * 0.5 { WHITE } else { GOLD });
                }
            }
        }
    }
    pet(
        "faro",
        Colors {
            line: 0x1c3e4b,
            base: 0x8fc7d6,
            shade: 0x67a0bb,
            light: 0xaddfe5,
            belly: 0xeef9f7,
            belly_shade: 0xbfe2e3,
            accent: 0xe5574f,
            accent_shade: 0xb72e4e,
            extra: 0x4f6f8f,
        },
        Own {
            read: |p| {
                p.dx += 9.0;
                crawl(p);
            },
            after: light,
            ..own(Critter {
                head: part(10.4, 8.8, 2.2, 14.0),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.0, 0.6),
                    mouth_h: -3.6,
                    ..FACE
                },
                snack: Snack::Seed,
                job: Job::Book,
                behind: Some(tower),
                marks: Some(|c, r| stalks(c, r, 4.4, 3.8, 2.1)),
                front: Some(|c, _| rim(c, &[ACCENT, ACCENT_SHADE, BELLY, BELLY_SHADE])),
                ..sea()
            })
        },
        // Looks for you left and right, finds you and blinks twice.
        Clip::new("sweepbeam", false, 10, 200, |i, _| Pose {
            fill: scene(i),
            look: ([0, -1, -1, 1, 1, 0, 0, 0, 0, 0][i], 0),
            turn: [0.0, -0.3, -0.3, 0.4, 0.4, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            eyes: match i {
                5 => Eyes::Wide,
                6 | 8 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: [Mouth::Small, Mouth::Laugh][usize::from(i > 6)],
            ears: [0.0, 0.4, 0.4, 0.4, 0.4, 1.0, 0.4, 1.0, 0.4, 1.0][i],
            ..Pose::default()
        })
        .hold(&[(5, 420), (6, 130), (7, 220), (8, 130), (9, 500)]),
    )
}

// Burbo: a sea slug that looks like a rabbit, with specks that keep tidying themselves up.

fn burbo() -> Pet {
    type Specks = [(f32, f32); 9];
    const LOOSE: Specks = [
        (-20.6, 11.4),
        (-18.0, 15.4),
        (-17.0, 7.4),
        (-15.0, 12.0),
        (-13.0, 17.4),
        (-13.6, 8.0),
        (-8.4, 19.4),
        (-2.6, 21.0),
        (2.4, 21.4),
    ];
    const TIDY: Specks = [
        (-20.6, 11.0),
        (-20.6, 15.0),
        (-20.6, 7.0),
        (-16.6, 7.0),
        (-12.6, 11.0),
        (-12.6, 7.0),
        (-16.6, 11.0),
        (-16.6, 15.0),
        (-12.6, 15.0),
    ];
    const SMILE: Specks = [
        (-21.6, 11.0),
        (-18.6, 15.0),
        (-20.6, 9.0),
        (-18.6, 7.4),
        (-10.6, 11.0),
        (-14.6, 7.4),
        (-16.6, 7.0),
        (-13.6, 15.0),
        (-12.6, 9.0),
    ];
    /// Where the specks are now, halfway between two orders while they slide.
    fn specks(p: &Pose) -> Specks {
        let (a, b, k) = match act(p) {
            2 => (LOOSE, TIDY, 0.5),
            3 | 4 => (TIDY, TIDY, 0.0),
            5 => (TIDY, SMILE, 0.5),
            6 | 7 => (SMILE, SMILE, 0.0),
            8 => (TIDY, LOOSE, 0.5),
            _ => (LOOSE, LOOSE, 0.0),
        };
        std::array::from_fn(|i| {
            (
                a[i].0 + (b[i].0 - a[i].0) * k,
                a[i].1 + (b[i].1 - a[i].1) * k,
            )
        })
    }
    fn bean(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let flat = if p.curl { 0.88 } else { p.stretch };
        // Gills, like a little flower at the back.
        let mut g = Canvas::new();
        let (x, y) = r.at(-15.6, 20.0 * if p.curl { 0.88 } else { 1.0 });
        for (k, a) in [
            (0, 0.0),
            (1, PI),
            (2, PI * 0.76),
            (3, PI * 0.24),
            (4, PI * 0.5),
        ] {
            let mut petal = Canvas::new();
            let a = a + p.sway * 0.12;
            let far = 4.0 + if k == 4 { 0.8 } else { 0.0 } + p.ears * 0.5;
            petal.limb(
                (x, y),
                (x + cos(a) * far, y - sin(a) * far),
                1.2,
                2.3,
                Tones::flat(EXTRA),
            );
            g.over(&petal, Edge::Line(BLUSH));
        }
        c.over(&g, Edge::Melt);
        let (x, y) = r.at(-6.0, 10.0 * if p.curl { 0.88 } else { 1.0 });
        c.blob(x, y, r.w(16.6), 9.8 * flat, 2.4, 0.0, Tones::BODY);
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * flat,
            2.2,
            0.0,
            Tones::flat(BASE),
        );
        // The skirt.
        let mut s = Canvas::new();
        for i in -24..14 {
            let x = i as f32;
            let top = 3.4 + sin(x * 0.9 + p.step * 2.0 + p.sway) * 0.9;
            s.limb(r.at(x, top), r.at(x, 0.0), 0.6, 0.6, Tones::flat(BELLY));
            s.limb(
                r.at(x, 0.6),
                r.at(x, 0.0),
                0.6,
                0.6,
                Tones::flat(BELLY_SHADE),
            );
        }
        c.inside(&s);
        for (x, h) in specks(p) {
            let (x, y) = px(r.at(x + p.sway * 0.3, h * if p.curl { 0.88 } else { 1.0 }));
            put(c, x, y, &["aa", "aa"]);
        }
    }
    fn horns(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let mut m = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let arm = if s < 0.0 { p.arms.0 } else { p.arms.1 };
            let (bend, up) = match arm {
                _ if p.curl => (s * 4.0, -3.4),
                Arm::Up => (s * 1.6, 1.4),
                Arm::Wave(k) => (1.0 + k * 3.4, 0.6),
                Arm::Point => (5.6, -1.0),
                Arm::Tap(k) => (4.4, -1.6 + k * 2.0),
                Arm::Hip => (s * 1.8, -0.8),
                _ => (s * (0.8 - p.ears * 0.6) + p.sway * 0.6, p.ears * 0.9),
            };
            let from = r.on_head(s * 4.8, r.head.ry - 2.4, -0.2);
            let (tx, ty) = r.on_head(s * 5.0 + bend, r.head.ry + 5.4 + up, -0.2);
            m.limb(from, (tx, ty), 2.2, 2.4, Tones::BODY);
            m.blob(
                tx.round(),
                ty.round() - 0.6,
                2.6,
                2.6,
                2.4,
                0.0,
                Tones::ACCENT,
            );
        }
        c.under(&m);
    }
    pet(
        "burbo",
        Colors {
            line: 0x413827,
            base: 0xeeebe2,
            shade: 0xd2c2aa,
            light: 0xfcfaf1,
            belly: 0xb9d8ee,
            belly_shade: 0xa0bbda,
            accent: 0x4a4358,
            accent_shade: 0x28253c,
            extra: 0xf7a9bd,
        },
        Own {
            read: |p| {
                p.dx += 5.0;
                crawl(p);
            },
            ..own(Critter {
                head: part(11.6, 11.0, 2.2, 12.0),
                head_shape: Some(bean),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.2, 0.0),
                    mouth_h: -4.0,
                    ..FACE
                },
                snack: Snack::Drop,
                job: Job::Abacus,
                marks: Some(horns),
                ..sea()
            })
        },
        // The specks slide into rows, smile at you and scatter again.
        Clip::new("specksort", false, 9, 150, |i, _| Pose {
            fill: scene(i),
            look: (if (1..5).contains(&i) { -1 } else { 0 }, 0),
            eyes: if i == 5 || i == 6 {
                Eyes::Happy
            } else {
                Eyes::Open
            },
            mouth: if i == 5 || i == 6 {
                Mouth::Laugh
            } else {
                Mouth::Small
            },
            stretch: [1.0, 0.97, 1.0, 1.0, 0.97, 1.03, 1.0, 0.97, 1.0][i],
            ears: [0.0, 0.5, 0.5, 0.5, 0.8, 1.0, 1.0, 0.0, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(2, 260), (3, 200), (5, 420), (6, 420)]),
    )
}

// Soplo: a pufferfish that breathes slowly, so you do too.

fn soplo() -> Pet {
    /// How full of air it is: its radius.
    fn air(p: &Pose) -> f32 {
        match act(p) {
            0 if p.curl => 10.6 + (p.stretch - 1.0) * 30.0,
            0 => 12.6 + p.sway * 1.2,
            k => [11.6, 13.2, 14.8, 16.2, 17.2, 16.8, 13.0, 10.0, 9.6, 11.0][k.min(10) - 1],
        }
    }
    fn ball(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let size = air(p);
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (rx, ry) = (
            r.w(size),
            size * p.stretch * if p.curl { 0.86 } else { 1.0 },
        );
        let on = |a: f32, d: f32| (x + cos(a) * (rx + d), y - sin(a) * (ry + d));
        // The tail peeks out behind, as on any fish seen from the front.
        for k in -1i32..=1 {
            let a = PI * 0.5 + k as f32 * 0.3 + p.sway * 0.05;
            c.limb(
                on(PI * 0.5, -2.0),
                on(a, 4.6 - k.abs() as f32 * 0.4),
                1.2,
                1.7,
                Tones::flat(EXTRA),
            );
        }
        // Spikes lie flat when it is small and stand up when it is full.
        let long = 1.8 + (size - 9.6) * 0.3;
        for deg in [28.0f32, 50.0, 130.0, 152.0, 214.0, 244.0, 296.0, 326.0] {
            let a = deg * PI / 180.0;
            let side = 2.3 / size;
            let tone = if a > PI { BELLY_SHADE } else { SHADE };
            c.poly(&[on(a - side, -1.4), on(a, long), on(a + side, -1.4)], tone);
        }
        c.blob(x, y, rx, ry, 2.0, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        m.blob(x, y, rx, ry, 2.0, 0.0, Tones::BELLY);
        for qx in 0..48 {
            let edge = y + 1.4 + sin((qx as f32 + 0.5 - x) * 0.8) * 1.1;
            for qy in 0..edge.round() as i32 {
                m.set(qx, qy, 0);
            }
        }
        c.inside(&m);
        let k = size / 12.6;
        for (dx, h, w) in [(-0.4, 8.6, 1.9), (-5.4, 7.4, 1.4), (4.8, 7.6, 1.4)] {
            let mut spot = Canvas::new();
            let (sx, sy) = r.on_head(dx * k, h * k, 0.3);
            spot.blob(sx, sy, w, w * 0.8, 2.0, 0.0, Tones::flat(ACCENT));
            c.inside(&spot);
        }
    }
    fn fin(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let size = air(r.pose);
        let flutter = sin(r.pose.sway * 3.0) * 1.2;
        let (x, h) = match arm {
            Arm::Rest => (size + 3.4, -1.0 + flutter),
            Arm::Out => (size + 4.4, 1.0),
            Arm::Up => (size + 1.4, 8.4),
            Arm::Wave(s) => (size + 2.0 + s, 7.0 + s * 2.0),
            Arm::Point => (size + 5.0, 2.0),
            Arm::Mouth => (5.0, -8.0),
            Arm::Hold => (6.6, -8.0),
            Arm::Tap(k) => (size + 1.0, 3.0 - k * 4.0),
            Arm::Hip => (size + 2.4, -4.4),
        };
        let front = matches!(arm, Arm::Mouth | Arm::Hold);
        let from = if front {
            r.on_head(side * (x + 2.0), h - 1.0, 0.0)
        } else {
            r.on_head(side * (size - 1.0), 0.0, 0.0)
        };
        // At its fullest only the tips fit in the frame.
        c.limb(
            from,
            r.on_head(side * x.min(19.6), h, 0.0),
            1.2,
            2.3,
            Tones(EXTRA, BLUSH, EXTRA),
        );
    }
    /// The air that pushes it around.
    fn puff(c: &mut Canvas, p: &Pose) {
        let trail: &[(i32, i32)] = match act(p) {
            7 => &[(34, 27), (38, 24), (38, 31)],
            8 => &[(6, 26), (11, 23), (11, 30)],
            9 => &[(38, 32), (33, 35), (42, 36)],
            _ => return,
        };
        for &(x, y) in trail {
            for i in 0..4 {
                if c.get(x + i, y) == 0 {
                    c.set(x + i, y, WHITE);
                }
            }
        }
    }
    pet(
        "soplo",
        Colors {
            line: 0x333f0a,
            base: 0xc9cf5c,
            shade: 0x8caf4b,
            light: 0xf1e182,
            belly: 0xfffbe6,
            belly_shade: 0xdfe2b9,
            accent: 0x5c8a5a,
            accent_shade: 0x176a43,
            extra: 0xf08d7a,
        },
        Own {
            read: |p| {
                // Grows upwards, not into the floor.
                if act(p) > 0 {
                    p.dy -= (air(p) - 14.0).max(0.0);
                }
            },
            after: puff,
            fx_at: |_, (x, y, _)| (x, y - 4, 16),
            ..own(Critter {
                head: part(12.6, 12.6, 2.0, 14.6),
                float: 3.0,
                head_shape: Some(ball),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.6, 0.8),
                    mouth_h: -4.0,
                    ..FACE
                },
                arm: 2.0,
                arm_shape: Some(fin),
                snack: Snack::Drop,
                job: Job::Seedling,
                ..sea()
            })
        },
        // Breathes in as far as it goes, holds it and flies off like a balloon.
        Clip::new("deepbreath", false, 10, 170, |i, _| Pose {
            fill: scene(i),
            dx: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -7.0, 9.0, -6.0, 0.0][i],
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -4.0, -9.0, -2.0, 0.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -2.0, 3.0, -3.0, 0.0][i],
            eyes: match i {
                0..=2 => Eyes::Open,
                3..=5 => Eyes::Closed,
                6 | 7 => Eyes::Wide,
                8 => Eyes::Dizzy,
                _ => Eyes::Happy,
            },
            mouth: match i {
                1..=3 | 6..=8 => Mouth::Oh,
                4 | 5 => Mouth::Small,
                _ => Mouth::Smile,
            },
            arms: match i {
                4..=8 => (Arm::Out, Arm::Out),
                _ => (Arm::Rest, Arm::Rest),
            },
            ..Pose::default()
        })
        .hold(&[
            (1, 260),
            (2, 260),
            (3, 260),
            (4, 500),
            (5, 400),
            (6, 100),
            (7, 100),
            (8, 120),
            (9, 400),
        ]),
    )
}

// Molon: an ocean sunfish, a coin with two tall fins that forgets why it came.

fn molon() -> Pet {
    /// The whole fish without its face, turned by `a` around its middle.
    fn fish(c: &mut Canvas, r: &Rig, a: f32) {
        let p = r.pose;
        let mid = r.on_head(0.0, 0.0, 0.0);
        let tall = p.stretch.min(1.04);
        let on = |x: f32, h: f32| {
            let (x, h) = turned((r.w(x), h * tall), (0.0, 0.0), a);
            (mid.0 + x, mid.1 - h)
        };
        let up = |arm: Arm| match arm {
            Arm::Up => (2.0, 0.6),
            Arm::Wave(s) => (0.6, s * 5.0),
            Arm::Point | Arm::Tap(_) => (0.0, 3.4),
            Arm::Hip => (-1.6, -1.0),
            _ => (0.0, 0.0),
        };
        let flap = p.sway * 2.4 + p.step * 2.0;
        let (high, tip) = up(p.arms.1);
        for (from, to) in [
            ((-1.6, 7.0), (-4.0 + flap + tip, 18.4 + high)),
            ((-1.6, -7.0), (-4.0 - flap, -18.0)),
        ] {
            let mut f = Canvas::new();
            f.limb(
                on(from.0, from.1),
                on(to.0, to.1),
                5.0,
                2.4,
                Tones(ACCENT, ACCENT_SHADE, ACCENT),
            );
            c.over(&f, Edge::Melt);
        }
        // Where other fish have a tail it only has a frill.
        for k in 0..4 {
            let h = k as f32 * 5.4 - 8.1;
            let (x, y) = on(
                -11.0 + p.sway * 0.7 * if k % 2 == 0 { 1.0 } else { -1.0 },
                h,
            );
            c.blob(x, y, 3.0, 2.9, 2.0, 0.0, Tones::flat(EXTRA));
        }
        let mut b = Canvas::new();
        b.blob(mid.0, mid.1, r.w(13.0), 12.0 * tall, 2.1, 0.0, Tones::BODY);
        let mut m = Canvas::new();
        // The pale snout stays under its eyes, also when it lies down.
        let (x, y) = if a > 1.0 {
            (mid.0, mid.1 + 4.8)
        } else {
            on(3.4, -4.6)
        };
        m.blob(x, y, 6.4, 5.0, 2.2, 0.0, Tones::BELLY);
        for (x, h) in [(-5.4, 7.4), (-1.6, 9.4), (3.0, 8.6)] {
            let (x, y) = on(x, h);
            m.blob(x.round(), y.round(), 1.2, 1.2, 2.0, 0.0, Tones::flat(WHITE));
        }
        b.inside(&m);
        for y in 0..48 {
            for x in 0..48 {
                let (dx, dy) = (x as f32 + 0.5 - mid.0, mid.1 - y as f32 - 0.5);
                if turned((dx, dy), (0.0, 0.0), -a).0 < -9.6 {
                    b.set(x, y, 0);
                }
            }
        }
        c.over(&b, Edge::Line(LINE));
        if a < 1.0 {
            let mut fin = Canvas::new();
            fin.limb(
                on(-5.2, -7.4),
                on(-7.8, -8.4 + p.sway),
                1.2,
                1.7,
                Tones::flat(ACCENT),
            );
            c.over(&fin, Edge::Line(LINE));
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        // Asleep it lies down, fins to the sides.
        let flat = r.pose.curl || (3..=6).contains(&act(r.pose));
        fish(c, r, if flat { PI * 0.5 } else { 0.0 });
    }
    /// Halfway over: the same fish, turned, with its eyes where they should be.
    fn tip_over(c: &mut Canvas, r: &Rig) {
        if !matches!(act(r.pose), 2 | 7) {
            return;
        }
        let a = PI * 0.25;
        let mut f = Canvas::new();
        fish(&mut f, r, a);
        let mid = r.on_head(0.0, 0.0, 0.0);
        let on = |x: f32, h: f32| {
            let (x, h) = turned((x, h), (0.0, 0.0), a);
            (mid.0 + x, mid.1 - h)
        };
        for side in [-1.0f32, 1.0] {
            let (x, y) = on(2.6 + side * 5.4, 1.6);
            FACE.eye(&mut f, r.pose.eyes, side, x, y, (0, 0));
        }
        let (x, y) = px(on(3.4, -4.6));
        put(&mut f, x - 1, y - 1, &["##", "##"]);
        *c = f;
    }
    pet(
        "molon",
        Colors {
            line: 0x2f3854,
            base: 0x8fa9d6,
            shade: 0x7580b6,
            light: 0xa2c4e6,
            belly: 0xe9eefb,
            belly_shade: 0xc2d3f0,
            accent: 0x5d74b8,
            accent_shade: 0x4d4997,
            extra: 0xf7a8b8,
        },
        Own {
            read: |p| {
                // Its mouth never quite closes, and it looks a little to one side.
                if p.mouth == Mouth::Smile {
                    p.mouth = Mouth::Oh;
                }
                p.turn += 0.8;
                // Lying down it rests on its frill.
                if (3..=6).contains(&act(p)) {
                    p.dy += 7.4;
                    p.turn = 0.0;
                }
            },
            ..own(Critter {
                head: part(13.0, 12.0, 2.1, 20.8),
                float: 1.6,
                head_shape: Some(body),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.4, 1.6),
                    mouth_h: -3.6,
                    ..FACE
                },
                snack: Snack::Drop,
                job: Job::Blocks,
                front: Some(tip_over),
                ..sea()
            })
        },
        // Tips over, sunbathes, comes back up and remembers something.
        Clip::new("sunbathe", false, 9, 180, |i, _| Pose {
            fill: scene(i),
            eyes: match i {
                2..=5 => Eyes::Happy,
                1 | 6 | 7 => Eyes::Closed,
                8 => Eyes::Wide,
                _ => Eyes::Open,
            },
            sway: [0.0, 0.0, 0.4, -0.4, 0.4, -0.4, 0.0, 0.0, 0.0][i],
            mouth: if (2..=5).contains(&i) {
                Mouth::Laugh
            } else {
                Mouth::Smile
            },
            dy: [0.0, 0.0, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0, -1.0][i],
            fx: match i {
                2..=5 => Fx::Sparkle(i as u8),
                8 => Fx::Bang(0),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(2, 300), (3, 300), (4, 300), (5, 300), (7, 260), (8, 500)]),
    )
}

// Mantita: a manta ray that is also a little blanket (in Spanish, a "mantita").

fn mantita() -> Pet {
    /// A soft edge from `a` to `b`, pulled towards `m`.
    fn bow(out: &mut Vec<(f32, f32)>, a: (f32, f32), m: (f32, f32), b: (f32, f32)) {
        for k in 0..=8 {
            let t = k as f32 / 8.0;
            let at = |a: f32, m: f32, b: f32| {
                (1.0 - t) * (1.0 - t) * a + 2.0 * t * (1.0 - t) * m + t * t * b
            };
            out.push((at(a.0, m.0, b.0), at(a.1, m.1, b.1)));
        }
    }
    /// Whether the wing on this side is folded over the body, in its own clip.
    fn tucked_in(p: &Pose, side: f32) -> bool {
        (if side < 0.0 { 2..=6 } else { 3..=6 }).contains(&act(p))
    }
    /// Turns the lower edge of a shape into a checked hem with tassels.
    fn hem(c: &mut Canvas, middle: f32) {
        let old = c.clone();
        for x in 0..48 {
            let Some(low) = (0..48).rev().find(|&y| old.get(x, y) != 0) else {
                continue;
            };
            for y in low - 3..=low {
                if old.get(x, y) != 0 {
                    c.set(
                        x,
                        y,
                        if (x / 2 + y / 2) % 2 == 0 {
                            ACCENT
                        } else {
                            BELLY
                        },
                    );
                }
            }
            let out = (x as f32 + 0.5 - middle).abs() as i32;
            if matches!(out, 3 | 4 | 10 | 11 | 17 | 18) {
                c.set(x, low + 1, ACCENT_SHADE);
                c.set(x, low + 2, ACCENT_SHADE);
            }
        }
    }
    fn wings(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let mut w = Canvas::new();
        for side in [-1.0f32, 1.0] {
            if tucked_in(p, side) {
                continue;
            }
            let arm = if side < 0.0 { p.arms.0 } else { p.arms.1 };
            let (x, h): (f32, f32) = match arm {
                _ if p.curl => (21.0, -4.4),
                Arm::Up => (17.6, 12.0),
                Arm::Wave(s) => (18.6, 8.0 + s * 4.0),
                Arm::Point => (21.6, 3.4),
                Arm::Tap(k) => (17.0, 6.0 - k * 5.0),
                Arm::Hip => (19.0, -5.0),
                Arm::Mouth | Arm::Hold => (15.6, -6.0),
                Arm::Out => (21.4, 2.0),
                Arm::Rest => (21.0, 7.6 + p.sway * 2.6 + p.step * side * 1.6),
            };
            // Squashed or not, the tips stay in the frame.
            let x = x.min(21.4 / r.w(1.0));
            let on = |x: f32, h: f32| r.on_head(side * x, h, 0.0);
            let tip = on(x, h);
            let mut edge = vec![on(-1.0, 8.0)];
            bow(&mut edge, on(6.0, 7.0), on(x * 0.6, h * 0.4 + 0.6), tip);
            bow(&mut edge, tip, on(x * 0.96, h * 0.3 - 8.6), on(3.0, -10.4));
            edge.push(on(-1.0, -10.4));
            w.poly(&edge, BASE);
        }
        hem(&mut w, r.on_head(0.0, 0.0, 0.0).0);
        c.over(&w, Edge::Melt);
        let (x, y) = r.on_head(0.0, 0.6, 0.0);
        c.blob(
            x,
            y,
            r.w(11.0),
            8.6 * (0.5 + p.stretch * 0.5),
            2.2,
            0.0,
            Tones(BASE, BASE, LIGHT),
        );
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -1.4, 0.7);
        m.blob(x, y, r.w(9.2), 6.0, 2.3, 0.0, Tones::BELLY);
        c.inside(&m);
        for side in [-1.0f32, 1.0] {
            let on = |x: f32, h: f32| r.on_head(side * x, h + p.ears * 0.6, 0.2);
            let mut f = Canvas::new();
            f.curve(
                &[on(5.0, 7.0), on(6.6, 11.4), on(4.6, 13.0), on(3.0, 11.6)],
                1.8,
                1.1,
                Tones::BODY,
            );
            c.under(&f);
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let end = if r.pose.curl { -6.0 } else { -16.4 };
        c.curve(
            &[
                r.on_head(0.0, -6.0, 0.0),
                r.on_head(0.6 + s, -12.0, 0.0),
                r.on_head(-3.0 + s * 2.6, end, 0.0),
            ],
            1.3,
            0.7,
            Tones::flat(SHADE),
        );
    }
    /// Both wings folded over itself, up to the eyes.
    fn tucked(c: &mut Canvas, r: &Rig) {
        let scene = act(r.pose);
        let mut both = Canvas::new();
        for side in [-1.0f32, 1.0] {
            if !tucked_in(r.pose, side) {
                continue;
            }
            let on = |x: f32, h: f32| r.on_head(side * x, h, 0.0);
            let rise = if scene >= 5 { 1.0 } else { 0.0 };
            let mut w = Canvas::new();
            w.poly(
                &[
                    on(12.0, -1.6),
                    on(13.6, -6.0),
                    on(10.0, -11.6),
                    on(-4.0, -12.0),
                    on(-9.6, -8.6),
                    on(-11.0, -4.6 + rise),
                ],
                BASE,
            );
            let mut trim = Canvas::new();
            for k in 0..12 {
                let t = k as f32 / 11.0;
                let (x, y) = px(on(13.0 - 24.2 * t, -2.0 + (rise - 2.6) * t));
                for d in 0..4 {
                    for i in 0..3 {
                        let gold = ((x + i) / 2 + (y + d) / 2) % 2 == 0;
                        trim.set(x + i, y + d - 1, if gold { ACCENT } else { BELLY });
                    }
                }
            }
            w.inside(&trim);
            both.over(&w, Edge::Line(LINE));
        }
        c.over(&both, Edge::Line(LINE));
    }
    pet(
        "mantita",
        Colors {
            line: 0x231a44,
            base: 0x8682cf,
            shade: 0x6a5aae,
            light: 0xaa97d9,
            belly: 0xf3f1ff,
            belly_shade: 0xd3d4f4,
            accent: 0xf3b95f,
            accent_shade: 0xdd882e,
            extra: 0xe77f9a,
        },
        Own {
            fx_at: |fx, (x, y, half)| match fx {
                Fx::Hearts(_) | Fx::Question(_) | Fx::Steam(_) | Fx::Sparkle(_) => (x, y - 7, half),
                _ => (x, y, half),
            },
            ..own(Critter {
                head: part(11.0, 9.4, 2.2, 17.0),
                float: 3.0,
                head_shape: Some(wings),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.4, 0.0),
                    mouth_h: -4.0,
                    ..FACE
                },
                snack: Snack::Drop,
                job: Job::Book,
                behind: Some(tail),
                front: Some(tucked),
                ..sea()
            })
        },
        // Folds one wing over the other, sighs and opens out into a glide.
        Clip::new("tuckin", false, 9, 200, |i, t| Pose {
            fill: scene(i),
            arms: match i {
                1..=5 => (Arm::Hold, Arm::Hold),
                6 | 7 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            dy: [0.0, 0.0, 1.0, 2.0, 2.0, 2.0, -3.0, -5.0, -3.0][i],
            stretch: [1.0, 1.0, 1.0, 0.96, 1.0, 0.94, 1.0, 1.0, 1.0][i],
            sway: wave(t),
            eyes: match i {
                4 | 5 => Eyes::Closed,
                6..=8 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if i > 5 { Mouth::Laugh } else { Mouth::Smile },
            ..Pose::default()
        })
        .hold(&[(3, 300), (4, 420), (5, 420)]),
    )
}

// Virgule: a seahorse in the shape of a comma. Pause, breathe, carry on.

fn virgule() -> Pet {
    /// How far it pulls its tail up to become a plain comma.
    fn tuck(p: &Pose) -> f32 {
        [0.0, 0.0, 0.8, 1.0, 1.0, 1.0, 1.0, 0.8, 0.0][act(p).min(8)]
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let s = p.sway;
        let neck = r.on_head(0.0, -4.0, 0.0);
        let k = tuck(p);
        let pts = if p.curl {
            [neck, r.at(-8.0, 8.0), r.at(-13.0, 6.0), r.at(-14.0, 5.0)]
        } else {
            [
                neck,
                r.at(3.4, 15.0 - k * 4.6),
                r.at(1.6, 8.0 - k * 1.6),
                r.at(-4.0 + s * 0.8, 3.0),
            ]
        };
        let coil = if p.curl {
            r.at(-15.0, 5.4)
        } else {
            r.at(-6.4 + s, 5.6)
        };
        // The little fan on its back never stops.
        let mut fan = Canvas::new();
        let back = if p.curl {
            r.at(-8.0, 13.0)
        } else {
            r.at(-3.4, 15.6 - k * 5.0)
        };
        for j in -1..=1 {
            let a = PI + j as f32 * 0.5 + s * 0.3;
            fan.limb(
                back,
                (back.0 + cos(a) * 5.6, back.1 - sin(a) * 5.0),
                1.0,
                1.6,
                Tones::flat(ACCENT),
            );
        }
        c.over(&fan, Edge::Melt);
        let mut b = Canvas::new();
        b.curve(&pts, 6.4, 2.4, Tones::BODY);
        let mut m = Canvas::new();
        let front: Vec<_> = pts.iter().map(|q| (q.0 + 4.0, q.1 + 0.6)).collect();
        m.curve(&front, 4.4, 1.0, Tones::BELLY);
        for j in 0..5 {
            let (_, y) = r.at(0.0, 6.0 + j as f32 * 3.0);
            for x in 0..48 {
                if m.get(x, y as i32) != 0 {
                    m.set(x, y as i32, BELLY_SHADE);
                }
            }
        }
        if !p.curl {
            b.inside(&m);
        }
        c.over(&b, Edge::Line(LINE));
        let mut t = Canvas::new();
        let (x, y) = (coil.0.round(), coil.1.round());
        t.blob(x, y, 5.0, 5.0, 2.1, 0.0, Tones::BODY);
        put(
            &mut t,
            x as i32 - 2,
            y as i32 - 2,
            &[" ###", "#  #", "# # ", " #  "],
        );
        c.over(&t, Edge::Line(LINE));
    }
    fn crest(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        for (x, h) in [(-5.0, 3.0), (0.0, 4.6), (5.0, 3.0)] {
            let up = r.head.ry + h * (1.0 - tuck(r.pose) * 0.5) + r.pose.ears * 0.8;
            m.poly(
                &[
                    r.on_head(x - 3.4, r.head.ry - 3.0, 0.0),
                    r.on_head(x * 1.2 - 0.6, up, -0.2),
                    r.on_head(x * 1.2 + 0.6, up, -0.2),
                    r.on_head(x + 3.4, r.head.ry - 3.0, 0.0),
                ],
                ACCENT,
            );
        }
        c.under(&m);
    }
    fn fin(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let (x, h) = match arm {
            Arm::Up => (13.0, 2.0),
            Arm::Out => (13.4, -5.0),
            Arm::Wave(s) => (13.0 + s, 1.0 + s * 2.0),
            Arm::Point => (14.0, -7.0),
            Arm::Tap(k) => (12.6, -k * 3.0),
            Arm::Hip => (9.0, -12.0),
            _ => return,
        };
        c.limb(
            r.on_head(side * 4.0, -9.0, 0.0),
            r.on_head(side * x, h, 0.0),
            1.2,
            2.2,
            Tones::ACCENT,
        );
    }
    /// The drop at the end of its snout.
    fn meal(c: &mut Canvas, p: &Pose) {
        if p.fill < 0.0 {
            let y = GROUND + p.dy + p.head.1 - 25.0;
            Snack::Drop.draw(c, (MID + p.dx) as i32 + 15, y as i32, (-p.fill) as u8 - 1);
        }
    }
    /// The snout, over the plain mouth, and the dot of the semicolon.
    fn snout(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = px(r.on_head(0.0, r.head.ry * -0.44, 1.2));
        for j in -2..4 {
            for i in -4..4 {
                if matches!(c.get(x + i, y + j), LINE | HEART | BLUSH | WHITE) {
                    c.set(x + i, y + j, BASE);
                }
            }
        }
        let tip = (13.0, -4.6 + p.ears * 0.6);
        let mut m = Canvas::new();
        let end = r.on_head(tip.0, tip.1, 1.0);
        m.limb(r.on_head(3.0, -3.6, 1.0), end, 2.8, 2.0, Tones::BODY);
        m.blob(end.0, end.1, 2.0, 2.5, 2.4, 0.0, Tones::BODY);
        c.over(&m, Edge::Line(SHADE));
        let (ex, ey) = px(end);
        match p.mouth {
            Mouth::Oh | Mouth::Laugh | Mouth::Chew => put(c, ex, ey - 1, &["##", "rr"]),
            _ => put(c, ex, ey, &["##"]),
        }
        let size = match act(p) {
            2 | 7 => 2.4,
            3..=6 => 4.4,
            _ => return,
        };
        let mut dot = Canvas::new();
        dot.blob(MID + p.dx, 1.4 + size, size, size, 2.1, 0.0, Tones::BODY);
        c.over(&dot, Edge::Line(LINE));
    }
    pet(
        "virgule",
        Colors {
            line: 0x5a291c,
            base: 0xf78f5c,
            shade: 0xcf6652,
            light: 0xfeb379,
            belly: 0xffe3c4,
            belly_shade: 0xecc3a7,
            accent: 0xc4477a,
            accent_shade: 0x92266e,
            extra: 0x60c4b4,
        },
        Own {
            read: |p| {
                p.head.1 += tuck(p) * 8.4;
                // It drinks through its snout, so the food goes there: see `meal`.
                if let Prop::Food(bites) = p.prop {
                    p.prop = Prop::None;
                    p.fill = -1.0 - f32::from(bites);
                }
            },
            after: meal,
            ..own(Critter {
                head: part(9.8, 9.0, 2.1, 27.0),
                face: Face {
                    nose: Nose::None,
                    eye_at: (4.6, 1.4),
                    mouth_h: -3.8,
                    ..FACE
                },
                arm: 1.4,
                arm_shape: Some(fin),
                arm_tones: Tones::ACCENT,
                snack: Snack::Drop,
                job: Job::Notes,
                behind: Some(body),
                marks: Some(crest),
                front: Some(snout),
                ..sea()
            })
        },
        // A dot comes down, they make a semicolon, take a breath and go on.
        Clip::new("pausehook", false, 8, 200, |i, _| Pose {
            fill: scene(i),
            eyes: match i {
                1 => Eyes::Wide,
                2..=5 => Eyes::Closed,
                6 | 7 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: (0, if i == 0 { -1 } else { 0 }),
            stretch: [1.0, 1.0, 0.97, 1.0, 1.02, 1.0, 1.0, 1.0][i],
            mouth: Mouth::Small,
            ears: if (2..6).contains(&i) { -0.6 } else { 0.4 },
            sway: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, -1.0][i],
            ..Pose::default()
        })
        .hold(&[(3, 420), (4, 600), (5, 420)]),
    )
}

// Flequi: a jellyfish with so much hair that it has to blow it off its eyes.

fn flequi() -> Pet {
    /// One lock of hair through points on the head.
    fn lock(c: &mut Canvas, r: &Rig, pts: &[(f32, f32)], thick: f32, tone: Tones) {
        let on: Vec<_> = pts.iter().map(|q| r.on_head(q.0, q.1, 0.3)).collect();
        let mut m = Canvas::new();
        m.curve(&on, thick, 0.7, tone);
        c.over(&m, Edge::Line(ACCENT_SHADE));
    }
    const HAIR: Tones = Tones(ACCENT, ACCENT, ACCENT);
    fn mane(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let floor = -(r.head.h - 1.4) + p.dy.clamp(-4.0, 0.0) * 0.6;
        if matches!(act(p), 8 | 9) {
            // Thrown back over its shoulder.
            for k in 0..5 {
                let kf = k as f32;
                let tip = (
                    -25.0 + (kf - 1.0).abs() * 1.4 + (act(p) % 2) as f32,
                    9.0 - kf * 5.4,
                );
                lock(
                    c,
                    r,
                    &[(-4.0, -4.0 - kf * 0.6), (-13.0, -5.0 - kf * 1.4), tip],
                    3.8,
                    HAIR,
                );
            }
            return;
        }
        // A dark mass behind, so the locks do not look like separate strings.
        let (x, y) = r.on_head(0.0, -8.0, 0.0);
        if p.curl {
            c.blob(x, y + 1.6, 17.0, 3.6, 2.6, 0.0, HAIR);
        } else {
            c.blob(x, y, 14.0, 7.0, 3.0, 0.0, Tones::flat(ACCENT_SHADE));
        }
        for (k, (x, end)) in [
            (-4.6, 0.0),
            (4.8, 1.0),
            (0.2, 3.0),
            (-9.2, 3.4),
            (9.4, 3.8),
            (-13.6, 1.0),
            (13.6, 0.4),
        ]
        .into_iter()
        .enumerate()
        {
            let arm = if x < 0.0 { p.arms.0 } else { p.arms.1 };
            let side = if x < 0.0 { -1.0f32 } else { 1.0 };
            let lag = -p.sway * 1.8 - p.lean * 0.8 + p.step * if k % 2 == 0 { 1.2 } else { -1.2 };
            // The two outer locks do what arms do.
            let raised = match arm {
                _ if k < 5 || p.curl => None,
                Arm::Up => Some((18.6, 6.0)),
                Arm::Wave(s) => Some((18.4 + s, 5.0 + s * 3.0)),
                Arm::Point => Some((20.0, -3.0)),
                Arm::Tap(h) => Some((18.0, 1.0 - h * 4.0)),
                Arm::Out => Some((20.0, -6.0)),
                _ => None,
            };
            if let Some((ex, eh)) = raised {
                lock(
                    c,
                    r,
                    &[(side * 9.0, -6.0), (side * 15.0, -9.0), (side * ex, eh)],
                    3.0,
                    HAIR,
                );
            } else if p.curl {
                lock(
                    c,
                    r,
                    &[(x * 0.9, -5.0), (x * 1.2, -8.0), (x * 1.44, -10.0)],
                    2.6,
                    HAIR,
                );
            } else {
                let wavy = if k % 2 == 0 { 1.4 } else { -1.4 };
                let mid = (x * 1.1 + wavy, -12.0);
                lock(
                    c,
                    r,
                    &[(x * 0.9, -5.0), mid, (x * 1.02 - wavy + lag, floor + end)],
                    3.4,
                    HAIR,
                );
            }
        }
    }
    /// The bell, with the face on its lower half and a soft lobed rim.
    fn bell(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = if p.curl { 0.88 } else { 0.5 + p.stretch * 0.5 };
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        c.blob(x, y, r.w(14.6), 13.4 * k, 2.2, 0.0, Tones::BODY);
        let rim = y + 6.4 * k;
        for qy in rim.round() as i32..48 {
            for qx in 0..48 {
                c.set(qx, qy, 0);
            }
        }
        for j in 0..6 {
            let s = j as f32 - 2.5;
            let swell = p.sway * if j % 2 == 0 { 0.4 } else { -0.4 };
            c.blob(
                x + r.w(s * 5.1),
                rim + swell,
                2.9,
                2.9,
                2.0,
                0.0,
                Tones(BASE, SHADE, BASE),
            );
        }
    }
    /// The fringe goes over the eyes, whatever the eyes are doing.
    fn fringe(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        // It follows the face, so the hidden eye never slips out.
        let s = p.sway * 0.4 + p.turn * 3.0;
        // 0 hanging, 1 blown right up.
        let up = match act(p) {
            2 | 4 => 1.0,
            3 | 5 => 0.3,
            8 | 9 => 1.2,
            10 => 0.8,
            _ if p.eyes == Eyes::Wide || p.eyes == Eyes::Star => 0.8,
            _ => 0.0,
        };
        let mut m = Canvas::new();
        let end = |x: f32, h: f32, ux: f32, uh: f32| (x + (ux - x) * up + s, h + (uh - h) * up);
        // A soft cap of hair, as round as the bell.
        let (x, y) = r.on_head(1.0, 9.6, 0.4);
        m.blob(x, y, r.w(10.6), 5.0, 2.2, 0.0, HAIR);
        for (from, mid, tip, w) in [
            (
                (5.0, 9.4),
                end(11.4, 8.0, 9.0, 13.0),
                end(13.4, 1.4, 15.6, 11.0),
                3.2,
            ),
            (
                (3.0, 10.4),
                end(-5.4, 8.4, -8.0, 13.0),
                end(-6.8, -4.6, -16.0, 11.0),
                5.0,
            ),
        ] {
            let mut one = Canvas::new();
            let on = [
                r.on_head(from.0, from.1, 0.4),
                r.on_head(mid.0, mid.1, 0.6),
                r.on_head(tip.0, tip.1, 0.8),
            ];
            one.curve(&on, w, 1.3, HAIR);
            m.over(&one, Edge::Line(ACCENT_SHADE));
        }
        let mut shine = Canvas::new();
        let on = [
            r.on_head(-4.6, 9.4, 0.4),
            r.on_head(0.0, 12.0, 0.4),
            r.on_head(5.4, 11.8, 0.4),
        ];
        shine.curve(&on, 0.9, 0.9, Tones::flat(EXTRA));
        m.inside(&shine);
        c.over(&m, Edge::Line(LINE));
    }
    pet(
        "flequi",
        Colors {
            line: 0x4e2a4b,
            base: 0xd98fc0,
            shade: 0xac6aad,
            light: 0xf2aac8,
            belly: 0xffe2ee,
            belly_shade: 0xe4c5d8,
            accent: 0xb34a3c,
            accent_shade: 0x892434,
            extra: 0xe08a62,
        },
        Own {
            ..own(Critter {
                head: part(14.0, 13.0, 2.2, 23.4),
                float: 1.6,
                head_shape: Some(bell),
                face: Face {
                    nose: Nose::None,
                    eye_at: (6.0, -0.6),
                    mouth_h: -4.8,
                    ..FACE
                },
                snack: Snack::Drop,
                job: Job::Paint,
                behind: Some(mane),
                front: Some(fringe),
                ..sea()
            })
        },
        // Blows the fringe up twice, gives up and throws the whole mane back.
        Clip::new("fringeflip", false, 10, 170, |i, _| Pose {
            fill: scene(i),
            mouth: match i {
                1 | 3 => Mouth::Oh,
                4 | 5 => Mouth::Flat,
                7..=9 => Mouth::Laugh,
                _ => Mouth::Small,
            },
            eyes: match i {
                1 | 3 => Eyes::Wide,
                4 | 5 => Eyes::Half,
                6 => Eyes::Closed,
                7 | 8 => Eyes::Happy,
                9 => Eyes::Star,
                _ => Eyes::Open,
            },
            head: (
                [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 2.0, -1.0, -1.0, 0.0][i],
                [0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 3.0, -1.0, -1.0, 0.0][i],
            ),
            dx: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 6.0, 6.0, 0.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 2.0, -2.0, -2.0, 0.0][i],
            sway: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.4, 0.0][i],
            fx: if i >= 8 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(4, 300), (5, 300), (7, 260), (8, 260), (9, 500)]),
    )
}

// Octavo: a deep-sea octopus with a ribbon round one arm, so it remembers your task.

fn octavo() -> Pet {
    fn bell(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = if p.curl { 0.88 } else { p.stretch };
        for s in [-1.0f32, 1.0] {
            // The flaps it is known for: they row up and down in turns.
            let lift = p.sway * s * 1.6
                + p.ears * 1.8
                + if matches!(p.arms.1, Arm::Up) {
                    2.0
                } else {
                    0.0
                };
            let mut e = Canvas::new();
            let tip = r.on_head(s * 14.4, 8.6 + lift, -0.3);
            e.limb(
                r.on_head(s * 8.6, 6.4, -0.2),
                (tip.0.round(), tip.1.round()),
                2.2,
                3.3,
                Tones::ACCENT,
            );
            c.over(&e, Edge::Line(LINE));
        }
        let mut b = Canvas::new();
        // The skirt first, with its round tips, then the tall bell melting into it.
        let low = r.head.ry * k;
        b.limb(
            (x - 8.6, y + low * 0.5),
            (x + 8.6, y + low * 0.5),
            4.0,
            4.0,
            Tones(BASE, SHADE, BASE),
        );
        for j in 0..5 {
            let s = j as f32 - 2.0;
            let swing = p.sway * 0.7 + p.step * if j % 2 == 0 { 1.2 } else { -1.2 };
            let up = if j % 2 == 0 {
                p.step.max(0.0)
            } else {
                (-p.step).max(0.0)
            };
            let tip = (
                (x + s * 6.4 + swing).round(),
                (y + low - 1.4 - up * 1.4).round(),
            );
            b.limb(
                (x + s * 5.0, y + low * 0.6),
                tip,
                3.0,
                2.3,
                Tones(BASE, SHADE, BASE),
            );
        }
        c.over(&b, Edge::Line(LINE));
        c.blob(
            x,
            y - low * 0.12,
            r.w(12.0),
            low * 0.88,
            2.2,
            0.0,
            Tones(BASE, BASE, LIGHT),
        );
        let mut m = Canvas::new();
        for (dx, h, w) in [(-4.6, 9.6, 1.5), (-1.0, 11.0, 1.0)] {
            let (x, y) = r.on_head(dx, h * k, 0.2);
            m.blob(x, y, w, w * 0.8, 2.0, 0.0, Tones::flat(BELLY));
        }
        c.inside(&m);
    }
    /// A free arm, with two suckers at the end.
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let (x, h) = match arm {
            Arm::Rest => return,
            Arm::Up => (17.0, 5.0),
            Arm::Wave(s) => (17.6 + s, 4.0 + s * 2.4),
            Arm::Point => (19.0, -2.0),
            Arm::Tap(k) => (16.4, 1.0 - k * 4.0),
            Arm::Out => (19.0, -5.0),
            Arm::Mouth => (4.6, -8.4),
            Arm::Hold => (6.4, -9.4),
            Arm::Hip => (16.6, -9.4),
        };
        if matches!(arm, Arm::Mouth | Arm::Hold) {
            let (x, y) = r.on_head(side * x, h, 0.4);
            c.blob(x, y, 2.6, 2.3, 2.0, 0.0, Tones::BODY);
            return;
        }
        let tip = r.on_head(side * x, h, 0.0);
        c.curve(
            &[
                r.on_head(side * 9.0, -9.0, 0.0),
                r.on_head(side * 14.4, -9.0, 0.0),
                tip,
            ],
            2.6,
            1.8,
            Tones::BODY,
        );
        let (x, y) = px(tip);
        put(c, x - 1, y, &["a", " ", "a"]);
    }
    fn ribbon(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let busy = act(p);
        if busy > 1 {
            eight(c, r, busy);
        }
        // Tied round the arm at the right, where it can see it.
        let k = if p.curl { 0.88 } else { p.stretch };
        let (x, y) = px(r.on_head(10.6 + p.sway * 0.4, -r.head.ry * k * 0.7, 0.0));
        let mut m = Canvas::new();
        put(
            &mut m,
            x - 3,
            y - 2,
            &["yy  yy", "yyyyyy", " yyyy ", "yy  yy"],
        );
        c.over(&m, Edge::Line(LINE));
    }
    /// Eight arms at eight jobs, then all of them in the air.
    fn eight(c: &mut Canvas, r: &Rig, scene: usize) {
        let mut all = Canvas::new();
        let mut tools = Canvas::new();
        for j in 0..8 {
            let s = if j < 4 { -1.0f32 } else { 1.0 };
            let row = j % 4;
            // Angle from straight up, leaving room for the flaps while it works.
            let a = if scene <= 6 {
                [0.36, 1.46, 1.94, 2.44][row]
                    + if (scene + j).is_multiple_of(2) {
                        0.09
                    } else {
                        -0.09
                    }
            } else {
                0.2 + row as f32 * 0.42 + (scene % 2) as f32 * 0.05
            };
            let from = (s * sin(a) * 8.0, cos(a) * 8.0);
            let tip = r.on_head(
                s * sin(a) * 19.4,
                cos(a) * if scene <= 6 { 19.0 } else { 21.0 },
                0.0,
            );
            let mut a = Canvas::new();
            a.limb(r.on_head(from.0, from.1, 0.0), tip, 1.9, 1.5, Tones::BODY);
            let (x, y) = px(tip);
            if scene > 6 {
                put(&mut a, x - 1, y - 1, &["aa"]);
            }
            all.over(&a, Edge::Line(LINE));
            if (2..=6).contains(&scene) {
                let art: &[&str] = match j {
                    0 => &["   y", "  y ", " y  ", "d   "],
                    1 => &["wwww", "wwrw", "rwrw", "wrww"],
                    2 => &["yyyy", "yddy", " yy "],
                    3 => &["rrr", "rrr", " r "],
                    4 => &["aa", "aa"],
                    5 => &["bbbb", "bwwb", "bbbb"],
                    6 => &["gg  ", "gggg", "gg  "],
                    _ => &["www", "w#w", "www"],
                };
                put(&mut tools, x - 2, y - 2, art);
            }
        }
        all.over(&tools, Edge::Line(LINE));
        c.under(&all);
    }
    pet(
        "octavo",
        Colors {
            line: 0x0e3f50,
            base: 0x76c6d9,
            shade: 0x4c9ec1,
            light: 0x98dee4,
            belly: 0xe4fbff,
            belly_shade: 0xb4e3ef,
            accent: 0xf08bb0,
            accent_shade: 0xc562a1,
            extra: 0xf4d06a,
        },
        Own {
            fx_at: |fx, (x, y, half)| match fx {
                Fx::Hearts(_) | Fx::Question(_) | Fx::Steam(_) | Fx::Sparkle(_) => {
                    (x, y - 6, half + 3)
                }
                _ => (x, y, half),
            },
            ..own(Critter {
                head: part(12.0, 14.6, 2.2, 15.0),
                float: 1.6,
                head_shape: Some(bell),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.6, -1.6),
                    mouth_h: -6.0,
                    ..FACE
                },
                arm: 2.0,
                arm_shape: Some(arm),
                snack: Snack::Drop,
                job: Job::Notes,
                front: Some(ribbon),
                ..sea()
            })
        },
        // Eight jobs at once, then eight arms up.
        Clip::new("eighthands", false, 9, 130, |i, _| Pose {
            fill: scene(i),
            look: ([0, -1, 1, -1, 1, 0, 0, 0, 0][i], 0),
            eyes: match i {
                1..=4 => Eyes::Wide,
                6..=8 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if i > 5 { Mouth::Laugh } else { Mouth::Small },
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, -1.0][i],
            ears: if i > 0 { 1.0 } else { 0.0 },
            fx: if i > 6 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(5, 240), (8, 500)]),
    )
}

// Sifon: a nautilus that lights a room of its shell for every bit of work done.

fn sifon() -> Pet {
    const BUBBLE: &[&str] = &[" bbb ", "bw  b", "b   b", " bbb "];
    /// The middle of the shell and its size.
    fn coil(r: &Rig) -> (f32, f32, f32, f32) {
        let (x, y) = r.at(-15.4 / r.w(1.0), if r.pose.curl { 14.8 } else { 27.6 });
        (x, y, 12.8, 12.4 * r.pose.stretch.clamp(0.92, 1.05))
    }
    fn shell(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y, rx, ry) = coil(r);
        let mut s = Canvas::new();
        s.blob(x, y, rx, ry, 2.0, 0.0, Tones::BELLY);
        let mut m = Canvas::new();
        for k in 0..5 {
            let a = 0.3 + k as f32 * 0.6;
            let on = |d: f32, b: f32| (x + cos(a + b) * d, y - sin(a + b) * d);
            m.curve(
                &[on(16.0, -0.1), on(11.0, 0.0), on(7.0, 0.3)],
                2.2,
                0.7,
                Tones::flat(ACCENT),
            );
        }
        s.inside(&m);
        let (cx, cy) = px((x, y));
        put(
            &mut s,
            cx - 2,
            cy - 2,
            &[" sss ", "s   s", "s ss ", "s    ", " ss  "],
        );
        // Six rooms along the coil. The first one is always lit.
        let lit = if p.fill > 1.0 {
            1
        } else {
            1 + (p.fill * 5.0).round() as usize
        };
        for (k, (dx, dy)) in [(5, 6), (1, 8), (-3, 8), (-7, 6), (-10, 3), (-11, -1)]
            .into_iter()
            .enumerate()
        {
            let on = &["yy", "yy"][..];
            put(
                &mut s,
                cx + dx,
                cy + dy,
                if k < lit { on } else { &["ss", "ss"] },
            );
        }
        c.over(&s, Edge::Line(LINE));
    }
    fn arms(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for k in 0..4 {
            let s = k as f32 - 1.5;
            let arm = if s < 0.0 { p.arms.0 } else { p.arms.1 };
            let long = match arm {
                _ if s.abs() < 1.0 || p.curl => None,
                Arm::Up => Some((s.signum() * 14.0, 5.0)),
                Arm::Wave(w) => Some((13.4 + w * 1.4, 7.0)),
                Arm::Point => Some((14.6, -1.6)),
                Arm::Tap(h) => Some((13.4, 1.0 - h * 4.0)),
                Arm::Out => Some((s.signum() * 14.0, -6.0)),
                _ => None,
            };
            let mut t = Canvas::new();
            let from = r.on_head(s * 4.8, -4.6, 0.4);
            if let Some((x, h)) = long {
                t.curve(
                    &[
                        from,
                        r.on_head(s.signum() * 12.0, -6.0, 0.4),
                        r.on_head(x / r.w(1.0), h, 0.4),
                    ],
                    1.8,
                    1.5,
                    Tones::BODY,
                );
            } else {
                // Blown backwards, they trail behind.
                let trail = [0.0, 0.0, 0.0, -1.0, 6.0, 3.0][act(p) % 6];
                let w = p.sway * 1.2 + p.step * if k % 2 == 0 { 1.6 } else { -1.6 } + trail;
                let end = if p.curl { -8.0 } else { -12.6 };
                let tip = r.on_head(s * 5.4 + w, end + trail.max(0.0) * 0.6, 0.4);
                let mid = r.on_head(s * 4.8 + trail * 0.3, -9.4, 0.4);
                t.curve(
                    &[from, mid, (tip.0.round(), tip.1.round())],
                    1.8,
                    1.5,
                    Tones::BODY,
                );
            }
            c.over(&t, Edge::Line(LINE));
        }
    }
    /// The dark lip where the head comes out of the shell.
    fn hood(c: &mut Canvas, r: &Rig) {
        let (x, y, rx, ry) = coil(r);
        let mut m = Canvas::new();
        m.blob(x, y, rx + 2.2, ry + 2.2, 2.0, 0.0, Tones::flat(ACCENT));
        c.inside(&m);
    }
    fn jet(c: &mut Canvas, r: &Rig) {
        shell(c, r);
        let (x, y) = px(r.on_head(12.0, -5.0, 0.0));
        match act(r.pose) {
            2 => put(c, x, y, &["ww", "ww"]),
            3 => put(c, x - 1, y - 1, BUBBLE),
            _ => {}
        }
    }
    /// Streaks and bubbles left behind by the jet.
    fn wake(c: &mut Canvas, p: &Pose) {
        let trail: &[(i32, i32, &[&str])] = match act(p) {
            4 => &[
                (40, 20, &["wwwwww"]),
                (42, 25, BUBBLE),
                (40, 33, &["wwwwww"]),
            ],
            5 => &[
                (41, 18, BUBBLE),
                (1, 2, &["y ", " y"]),
                (1, 28, &[" y", "y "]),
            ],
            6 => &[(42, 10, BUBBLE)],
            7 => &[(41, 3, BUBBLE)],
            _ => return,
        };
        for (x, y, art) in trail {
            for (j, row) in art.iter().enumerate() {
                for (i, ch) in row.char_indices() {
                    if ch != ' ' && c.get(x + i as i32, y + j as i32) == 0 {
                        put(c, x + i as i32, y + j as i32, &[&row[i..=i]]);
                    }
                }
            }
        }
    }
    let rooms = |id: &'static str, fill: f32| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    let mut pet = pet(
        "sifon",
        Colors {
            line: 0x4f302b,
            base: 0xf4c1b0,
            shade: 0xd39791,
            light: 0xffe0ce,
            belly: 0xfff8ee,
            belly_shade: 0xf1d8c2,
            accent: 0x8f3248,
            accent_shade: 0x68003a,
            extra: 0x6aa9b8,
        },
        Own {
            read: |p| p.dx += 7.6,
            after: wake,
            ..own(Critter {
                head: part(11.0, 9.4, 2.2, 14.6),
                float: 1.6,
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.0, -0.8),
                    mouth_h: -4.8,
                    ..FACE
                },
                snack: Snack::Fish,
                job: Job::Gear,
                behind: Some(arms),
                marks: Some(hood),
                front: Some(jet),
                ..sea()
            })
        },
        // Blows a bubble, shoots backwards, bumps into the edge and paddles back with dignity.
        Clip::new("jetback", false, 9, 130, |i, t| Pose {
            fill: scene(i),
            dx: [3.0, 4.0, 4.0, -1.0, -6.0, -6.0, -4.0, -1.0, 2.0][i],
            stretch: [1.0, 0.93, 0.92, 1.05, 0.92, 0.95, 1.0, 1.0, 1.0][i],
            lean: [0.0, 0.0, 0.0, -2.0, 1.0, 0.0, 0.0, 0.0, 0.0][i],
            step: if i > 5 { wave(t * 4.5) } else { 0.0 },
            eyes: match i {
                2 => Eyes::Closed,
                3 => Eyes::Wide,
                4 | 5 => Eyes::Dizzy,
                6..=8 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                1..=3 => Mouth::Oh,
                4 | 5 => Mouth::Flat,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(3, 80), (5, 300), (8, 400)]),
    );
    pet.extra = vec![rooms("idle_half", 0.5), rooms("idle_full", 1.0)];
    pet
}

// Animo: a crab that cheers for you with two pompoms it never puts down.

fn animo() -> Pet {
    /// A fluffy ball: a circle with tufts and a paler heart.
    fn pompom(c: &mut Canvas, (x, y): (f32, f32), turn: f32) {
        let (x, y) = (x.round(), y.round());
        for k in 0..10 {
            let a = k as f32 * TAU / 10.0 + turn;
            c.blob(
                x + cos(a) * 4.6,
                y + sin(a) * 4.6,
                2.0,
                2.0,
                2.0,
                0.0,
                Tones::flat(if sin(a) > 0.4 { ACCENT_SHADE } else { ACCENT }),
            );
        }
        c.blob(x, y, 5.0, 5.0, 2.0, 0.0, Tones::flat(ACCENT));
        for k in 0..5 {
            let a = k as f32 * TAU / 5.0 + turn + 0.4;
            c.limb(
                (x, y),
                (x + cos(a) * 2.8, y + sin(a) * 2.8),
                0.7,
                0.6,
                Tones::flat(BLUSH),
            );
        }
    }
    /// Where each pompom goes.
    fn hand(r: &Rig, side: f32, arm: Arm) -> (f32, f32) {
        let p = r.pose;
        let cheer = act(p);
        let (x, h) = match cheer {
            1 | 7 => (15.6, -4.6),
            2 | 3 => (13.0, 13.0),
            4 => (-7.0, 12.6),
            5 | 6 => (16.8, 2.4),
            8 | 9 => (12.4, 13.0),
            _ => match arm {
                _ if p.curl => (15.4, -2.0),
                Arm::Rest => (15.8, -3.0 + p.sway * side * 0.8),
                Arm::Out => (16.8, 1.0),
                Arm::Up => (13.4, 12.0),
                Arm::Wave(s) => (14.6 + s * 1.6, 11.0 - s.abs()),
                Arm::Point => (16.8, 4.0),
                Arm::Tap(k) => (15.0, 2.0 - k * 4.0),
                Arm::Hip => (15.8, -5.0),
                Arm::Mouth => (10.8, -5.6),
                Arm::Hold => (13.2, -5.0),
            },
        };
        // Squashed or not, both must fit in the frame.
        r.on_head(side * x.min(15.8 / r.w(1.0)), h, 0.0)
    }
    fn draw_arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        let to = hand(r, side, arm);
        c.limb(r.on_head(side * 9.0, -1.0, 0.0), to, 1.7, 1.5, Tones::BODY);
        let mut m = Canvas::new();
        pompom(&mut m, to, r.pose.sway * 0.5 + act(r.pose) as f32);
        c.over(&m, Edge::Line(LINE));
    }
    fn legs(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            if p.curl {
                // Not even asleep.
                draw_arm(c, r, s, Arm::Rest, None);
            }
            for k in 0..3 {
                let kf = k as f32;
                let step = p.step * if k % 2 == 0 { 1.6 } else { -1.6 };
                let from = r.on_head(s * (3.0 + kf * 2.6), -6.0, 0.0);
                let floor = if p.hang { -12.4 } else { -(r.head.h - 0.8) };
                // The splits.
                let wide = if act(p) >= 8 { 5.0 + kf * 2.4 } else { 0.0 };
                let (_, y) = r.on_head(0.0, floor, 0.0);
                let x = r.at(s * (4.0 + kf * 4.0 + wide), 0.0).0 + step;
                let foot = (
                    x,
                    if p.hang {
                        y
                    } else {
                        GROUND + p.dy.min(0.0) - 0.9 - (step * s).max(0.0)
                    },
                );
                c.limb(from, foot, 1.5, 1.1, Tones(SHADE, SHADE, SHADE));
            }
        }
    }
    fn shell(c: &mut Canvas, r: &Rig) {
        // Honeycomb, faint, only near the top.
        let mut m = Canvas::new();
        for (x, h) in [(-4.4, 5.4), (0.0, 5.4), (4.4, 5.4)] {
            let (x, y) = px(r.on_head(x, h, 0.3));
            put(&mut m, x - 1, y - 1, &["ss", "ss"]);
        }
        let (x, y) = r.on_head(0.0, -5.6, 0.6);
        m.blob(x, y, 7.4, 3.4, 2.2, 0.0, Tones::flat(BELLY));
        c.inside(&m);
        let mut f = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let tip = r.on_head(
                s * (4.4 + r.pose.sway * 0.4),
                r.head.ry + 3.0 + r.pose.ears,
                -0.2,
            );
            f.limb(
                r.on_head(s * 3.0, r.head.ry - 1.0, 0.0),
                tip,
                0.7,
                0.9,
                Tones::flat(BASE),
            );
        }
        c.under(&f);
    }
    pet(
        "animo",
        Colors {
            line: 0x533003,
            base: 0xf4b860,
            shade: 0xdd8731,
            light: 0xfbd888,
            belly: 0xfff0c8,
            belly_shade: 0xeed0a7,
            accent: 0xee5f8c,
            accent_shade: 0xba3d83,
            extra: 0x57bfae,
        },
        Own {
            fx_at: |fx, (x, y, half)| match fx {
                Fx::TapLines(_) => (x, y - 17, half),
                Fx::Hearts(_) | Fx::Question(_) => (x, y - 6, half),
                _ => (x, y, half),
            },
            ..own(Critter {
                head: part(12.4, 9.0, 2.7, 13.4),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.6, 0.4),
                    mouth_h: -4.0,
                    ..FACE
                },
                arm: 1.6,
                arm_shape: Some(draw_arm),
                snack: Snack::Seed,
                job: Job::Abacus,
                behind: Some(legs),
                marks: Some(shell),
                ..sea()
            })
        },
        // Up, crossed, out, jump and splits.
        Clip::new("cheerroutine", false, 9, 170, |i, _| Pose {
            fill: scene(i),
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -7.0, 4.6][i],
            stretch: [1.0, 1.04, 1.0, 0.98, 1.0, 1.0, 0.86, 1.06, 1.0][i],
            hang: i == 7,
            eyes: match i {
                0 | 6 => Eyes::Open,
                7 => Eyes::Star,
                _ => Eyes::Happy,
            },
            mouth: if i == 6 { Mouth::Small } else { Mouth::Laugh },
            ears: (i % 2) as f32,
            fx: if i == 8 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(8, 600)]),
    )
}

// Saludo: a fiddler crab whose hello weighs more than it does.

fn saludo() -> Pet {
    const EYES: (f32, f32) = (4.8, 9.4);
    /// The giant claw: a fist with two curved fingers, open towards `a`.
    fn claw(c: &mut Canvas, (x, y): (f32, f32), a: f32, size: f32, gape: f32) {
        let on = |u: f32, v: f32| {
            let (u, v) = turned((u * size, v * size), (0.0, 0.0), a);
            (x + u, y - v)
        };
        let t = Tones(ACCENT, ACCENT_SHADE, ACCENT);
        let finger = Tones::flat(ACCENT);
        c.curve(
            &[
                on(-1.0, 1.6),
                on(4.0, 5.2 + gape),
                on(9.4, 5.0 + gape),
                on(12.4, 1.8 + gape * 0.6),
            ],
            3.6 * size,
            1.0 * size,
            finger,
        );
        c.curve(
            &[
                on(-1.0, -1.6),
                on(4.0, -4.4 - gape),
                on(8.4, -4.4 - gape),
                on(11.4, -1.8 - gape * 0.6),
            ],
            3.4 * size,
            0.9 * size,
            finger,
        );
        c.blob(
            on(0.0, 0.0).0,
            on(0.0, 0.0).1,
            5.0 * size,
            5.0 * size,
            2.1,
            0.0,
            t,
        );
    }
    fn small(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, h) = match p.arms.0 {
            Arm::Up => (-14.0, 6.0),
            Arm::Out => (-13.4, 0.0),
            Arm::Mouth | Arm::Hold => (-9.0, -5.4),
            _ => (-13.4, -3.0 + p.sway * 0.5),
        };
        c.limb(
            r.on_head(-9.0, -2.0, 0.0),
            r.on_head(x, h, 0.0),
            1.5,
            1.4,
            Tones::BODY,
        );
        let tip = r.on_head(x, h + 1.0, 0.0);
        c.blob(tip.0, tip.1, 2.4, 2.6, 2.0, 0.0, Tones::ACCENT);
    }
    fn legs(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            for k in 0..3 {
                let kf = k as f32;
                let step = p.step * if k % 2 == 0 { 1.6 } else { -1.6 };
                let from = r.on_head(s * (3.0 + kf * 2.8), -4.0, 0.0);
                let x = r.at(s * (3.0 + kf * 4.8), 0.0).0 + step;
                let y = if p.hang {
                    r.on_head(0.0, -10.6, 0.0).1
                } else {
                    GROUND + p.dy.min(0.0) - 1.0 - (step * s).max(0.0)
                };
                c.limb(from, (x, y), 1.6, 1.1, Tones(SHADE, SHADE, SHADE));
            }
        }
    }
    fn crab(c: &mut Canvas, r: &Rig) {
        let k = if r.pose.curl { 1.0 } else { r.pose.stretch };
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        // Eyes on stalks, as crabs have them.
        let up = EYES;
        for s in [-1.0f32, 1.0] {
            let (ex, ey) = r.on_head(s * up.0, up.1, 1.0);
            c.limb(
                r.on_head(s * 4.4, 3.0, 0.0),
                (ex, ey),
                2.0,
                2.0,
                Tones::BODY,
            );
            c.blob(ex, ey, 3.7, 3.9, 2.1, 0.0, Tones::BELLY);
        }
        // Wider at the top, like a real one.
        let tall = r.head.ry * k;
        c.blob(
            x,
            y + tall * 0.24,
            r.w(9.4),
            tall * 0.76,
            2.4,
            0.0,
            Tones(BASE, SHADE, BASE),
        );
        c.blob(
            x,
            y - tall * 0.2,
            r.w(r.head.rx),
            tall * 0.76,
            2.3,
            0.0,
            Tones(BASE, BASE, LIGHT),
        );
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -4.8, 0.6);
        m.blob(x, y, 6.6, 2.8, 2.2, 0.0, Tones::BELLY);
        for s in [-1.0f32, 1.0] {
            let (x, y) = px(r.on_head(s * 7.6, -0.6, 0.8));
            put(&mut m, x - 1, y, &["pp"]);
        }
        c.inside(&m);
    }
    /// How far it has fallen over in its own clip.
    fn fall(p: &Pose) -> f32 {
        match act(p) {
            6 => PI * 0.5,
            7..=9 => PI,
            _ => 0.0,
        }
    }
    fn big(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, h, a, gape) = match act(p) {
            1 => (16.0, 7.0, 1.2, 0.0),
            2 => (16.4, 9.0, 0.9, 1.0),
            3 => (12.0, 17.0, 1.5, 1.0),
            4 | 6 => (-5.0, 19.0, 2.0, 1.0),
            5 => (-14.4, 11.0, 2.6, 0.6),
            // Upside down: up is down.
            k @ 7..=9 => (15.4, -4.0, PI + if k == 8 { 1.0 } else { 1.7 }, 1.0),
            _ => match p.arms.1 {
                _ if p.curl => (15.0, -1.6, 1.4, 0.0),
                Arm::Up => (16.4, 9.6, 1.3, 1.0),
                Arm::Out => (12.4, 3.0, 0.4, 0.6),
                Arm::Wave(s) => (16.4 + s * 1.4, 9.0, 1.2 - s * 0.45, 0.8),
                Arm::Point => (15.0, 3.4, 0.2, 0.4),
                Arm::Tap(k) => (16.0, 4.0 - k * 4.0, 1.2, 0.0),
                Arm::Mouth | Arm::Hold => (16.0, 0.0, 1.3, 0.0),
                Arm::Hip => (16.0, 2.0, 1.2, 0.0),
                Arm::Rest => (16.0, 6.0 + p.sway * 0.7, 1.25, 0.3),
            },
        };
        let mut m = Canvas::new();
        m.limb(
            r.on_head(8.6 * x.signum(), -1.0, 0.0),
            r.on_head(x, h - 1.0, 0.0),
            2.2,
            2.2,
            Tones::BODY,
        );
        let mut k = Canvas::new();
        claw(&mut k, r.on_head(x, h, 0.0), a, 1.0, gape);
        m.over(&k, Edge::Line(LINE));
        c.over(&m, Edge::Line(LINE));
        let a = fall(p);
        if a > 0.0 {
            let (x, y) = r.on_head(0.0, 0.0, 0.0);
            *c = spun(c, a, (x.round(), y.round()));
            c.wear = WearSpot::Hidden;
        }
    }
    pet(
        "saludo",
        Colors {
            line: 0x142e4f,
            base: 0x5f9ed1,
            shade: 0x4874b6,
            light: 0x75b9dc,
            belly: 0xddf0fb,
            belly_shade: 0xb5d5f1,
            accent: 0xf6a54a,
            accent_shade: 0xd5793a,
            extra: 0xf07f8f,
        },
        Own {
            read: |p| p.dx -= 5.0,
            // The claw is where a question mark would go.
            fx_at: |fx, (x, y, half)| match fx {
                Fx::Question(_) | Fx::Zzz(_) => (2, y - 8, 0),
                Fx::Steam(_) | Fx::Hearts(_) | Fx::Sparkle(_) => (x, y - 14, 5),
                Fx::TapLines(_) => (x, y - 12, 21),
                _ => (x, y, half),
            },
            ..own(Critter {
                head: part(12.0, 7.8, 2.3, 11.6),
                head_shape: Some(crab),
                face: Face {
                    nose: Nose::None,
                    eye: (4, 5),
                    eye_at: EYES,
                    mouth_h: -1.4,
                    blush: false,
                    ..FACE
                },
                snack: Snack::Seed,
                job: Job::Letters,
                behind: Some(|c, r| {
                    legs(c, r);
                    small(c, r);
                }),
                front: Some(big),
                ..sea()
            })
        },
        // Waves so hard that the claw takes the rest of the crab with it.
        Clip::new("bigwave", false, 9, 140, |i, _| Pose {
            fill: scene(i),
            dx: [0.0, 0.0, 1.0, 5.0, 7.0, 6.0, 5.0, 5.0, 5.0][i],
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, -4.0, -2.0, -2.0, -2.0][i],
            lean: [0.0, 1.0, 0.0, -2.0, -4.0, 0.0, 0.0, 0.0, 0.0][i],
            eyes: match i {
                0 | 1 => Eyes::Happy,
                2 => Eyes::Open,
                6 => Eyes::Dizzy,
                7 | 8 => Eyes::Happy,
                _ => Eyes::Wide,
            },
            mouth: if (3..6).contains(&i) {
                Mouth::Oh
            } else {
                Mouth::Laugh
            },
            step: if i > 5 { [0.6, -0.6][i % 2] } else { 0.0 },
            ..Pose::default()
        })
        .hold(&[(1, 200), (6, 260), (7, 260), (8, 500)]),
    )
}

// Porcela: a hermit crab that moved into a teacup.

fn porcela() -> Pet {
    /// The cup, upside down and turned by `a`; it sits on `at`, the middle of its rim.
    fn cup(c: &mut Canvas, at: (f32, f32), a: f32) {
        let on = |x: f32, h: f32| {
            let (x, h) = turned((x, h), (0.0, 0.0), a);
            (at.0 + x, at.1 - h)
        };
        let mut handle = Canvas::new();
        handle.curve(
            &[
                on(-10.0, 3.6),
                on(-18.4, 3.0),
                on(-18.4, 12.0),
                on(-9.0, 12.0),
            ],
            1.5,
            1.5,
            Tones::flat(ACCENT),
        );
        c.over(&handle, Edge::Line(LINE));
        let mut m = Canvas::new();
        m.poly(
            &[on(-4.6, 14.0), on(-4.6, 17.6), on(4.6, 17.6), on(4.6, 14.0)],
            ACCENT_SHADE,
        );
        let side: Vec<_> = [
            (-13.0, 0.0),
            (-12.6, 5.0),
            (-11.0, 10.0),
            (-8.0, 14.0),
            (-4.0, 15.6),
            (4.0, 15.6),
            (8.0, 14.0),
            (11.0, 10.0),
            (12.6, 5.0),
            (13.0, 0.0),
        ]
        .iter()
        .map(|q| on(q.0, q.1))
        .collect();
        let mut b = Canvas::new();
        b.poly(&side, ACCENT);
        let mut paint = Canvas::new();
        paint.poly(
            &[
                on(6.4, -1.0),
                on(9.0, 6.0),
                on(3.0, 16.0),
                on(16.0, 16.0),
                on(16.0, -1.0),
            ],
            ACCENT_SHADE,
        );
        paint.poly(
            &[on(-9.6, 6.0), on(-7.4, 11.0), on(-5.4, 11.8), on(-7.6, 6.0)],
            WHITE,
        );
        for k in 0..26 {
            let x = k as f32 - 13.0;
            let h = 3.6 + sin(x * 0.75) * 1.2;
            paint.limb(
                on(x, h),
                on(x + 1.0, 3.6 + sin((x + 1.0) * 0.75) * 1.2),
                0.8,
                0.8,
                Tones::flat(EXTRA),
            );
        }
        for x in [-5.0f32, 0.4, 5.8] {
            let (x, y) = px(on(x, 9.0));
            paint.blob(x as f32, y as f32, 1.2, 1.2, 4.0, 0.0, Tones::flat(EXTRA));
        }
        b.inside(&paint);
        // The chip.
        let (x, y) = px(on(6.0, 0.0));
        put(&mut b, x - 2, y - 2, &[" ## ", "#ss#", "#ss#"]);
        m.over(&b, Edge::Line(LINE));
        c.over(&m, Edge::Line(LINE));
    }
    fn legs(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if act(p) == 2 {
            return;
        }
        for (k, x) in [-8.0f32, -3.6, 3.6, 8.0].into_iter().enumerate() {
            let step = p.step * if k % 2 == 0 { 1.6 } else { -1.6 };
            let out = x * 1.3;
            let y = if p.hang {
                r.on_head(0.0, -11.0, 0.0).1
            } else {
                GROUND + p.dy.min(0.0) - 1.2 - step.max(0.0)
            };
            c.limb(
                r.on_head(x, -4.0, 0.0),
                (r.at(out, 0.0).0 + step, y),
                1.8,
                1.3,
                Tones(SHADE, SHADE, SHADE),
            );
        }
    }
    fn pincer(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, _: Option<(f32, f32)>) {
        if act(r.pose) == 2 {
            return;
        }
        let (x, h) = match arm {
            Arm::Rest => (13.6, -4.0 + r.pose.sway * side * 0.5),
            Arm::Out => (16.4, 0.0),
            Arm::Up => (17.0, 7.0),
            Arm::Wave(s) => (17.0 + s, 6.0 + s),
            Arm::Point => (18.0, 1.0),
            Arm::Tap(k) => (15.6, 0.0 - k * 4.0),
            Arm::Hip => (14.4, -5.0),
            Arm::Mouth => (6.0, -6.4),
            Arm::Hold => (7.4, -6.0),
        };
        let to = r.on_head(side * x, h, 0.0);
        if !matches!(arm, Arm::Mouth | Arm::Hold) {
            c.limb(r.on_head(side * 8.0, -3.0, 0.0), to, 1.7, 1.6, Tones::BODY);
        }
        c.blob(to.0, to.1, 3.1, 3.1, 2.0, 0.0, Tones::BODY);
        let (x, y) = px(to);
        put(c, x - 1, y - 4, &["  ", "##", "##"]);
        for i in -1..1 {
            c.set(x + i, y - 4, 0);
            c.set(x + i, y - 3, 0);
        }
    }
    fn home(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let scene = act(p);
        if !(3..=9).contains(&scene) {
            let sink = if scene == 2 {
                5.0
            } else {
                (1.0 - p.stretch) * 4.0
            };
            cup(c, r.on_head(-0.4, 4.0 - sink, -0.2), 0.18 + p.lean * 0.02);
            return;
        }
        // Nobody outside: only the cup, rolling over and back.
        *c = Canvas::new();
        let (a, h, x) = match scene {
            4 | 8 => (-PI * 0.5, 15.0, -8.0),
            5..=7 => (-PI, 18.6, -2.0),
            _ => (0.0, 1.0, 2.0),
        };
        let at = (MID + p.dx + x, GROUND - h);
        if scene == 6 || scene == 7 {
            // One eye, looking out through the handle.
            c.blob(
                at.0 + 14.4,
                at.1 + 7.6,
                3.4,
                4.0,
                2.0,
                0.0,
                Tones::flat(BASE),
            );
        }
        cup(c, at, a);
        if scene == 6 || scene == 7 {
            let (x, y) = px((at.0 + 14.4, at.1 + 7.6));
            put(
                c,
                x - 1,
                y - 2,
                if scene == 6 {
                    &["  ", "##", "##"]
                } else {
                    &["##", "w#", "##", "##"]
                },
            );
        }
        if scene == 7 {
            put(
                c,
                at.0 as i32 + 13,
                at.1 as i32 - 8,
                &["rr", "rr", "rr", "  ", "rr"],
            );
        }
    }
    pet(
        "porcela",
        Colors {
            line: 0x501e22,
            base: 0xe8776a,
            shade: 0xbc5160,
            light: 0xf69978,
            belly: 0xffdccf,
            belly_shade: 0xe9bdb7,
            accent: 0xdfe8f2,
            accent_shade: 0xb3c0dc,
            extra: 0x3f6fb5,
        },
        Own {
            fx_at: |fx, (x, y, half)| match fx {
                Fx::Dust(_) | Fx::Confetti(_) | Fx::TapLines(_) => (x, y, half),
                _ => (x, y - 13, 16),
            },
            ..own(Critter {
                head: part(11.4, 8.4, 2.3, 11.4),
                face: Face {
                    nose: Nose::None,
                    eye_at: (5.4, -1.2),
                    mouth_h: -5.0,
                    ..FACE
                },
                arm: 2.0,
                arm_shape: Some(pincer),
                snack: Snack::Cookie,
                job: Job::Book,
                behind: Some(legs),
                front: Some(home),
                ..sea()
            })
        },
        // Hides, turns the cup round, looks out of the handle and comes out the right way.
        Clip::new("peekcup", false, 10, 170, |i, _| Pose {
            fill: scene(i),
            eyes: match i {
                1 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            dy: [0.0, 1.0, 0.0, -2.0, 0.0, 0.0, 0.0, -2.0, 0.0, 0.0][i],
            mouth: if i == 9 { Mouth::Laugh } else { Mouth::Small },
            arms: if i == 9 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            ..Pose::default()
        }),
    )
}
