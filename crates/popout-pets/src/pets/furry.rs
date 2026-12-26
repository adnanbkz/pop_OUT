//! Fourteen furry pets. Each one is built around one idea you can see from across the room.

use super::parts::{spot, stripe};
use crate::canvas::{ink::*, Canvas, Edge, Tones, CELL, GROUND};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{Job, Snack};
use crate::math::{cos, sin, wave, TAU};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);
/// One colour with its own shade and light.
const FUR: Tones = Tones::BODY;
const RUST: Tones = Tones(ACCENT, ACCENT_SHADE, ACCENT);
const DUST: Tones = Tones(WHITE, BELLY_SHADE, WHITE);

pub fn pets() -> Vec<Pet> {
    vec![
        brinco(),
        talco(),
        siesto(),
        murgo(),
        nevisca(),
        dunel(),
        tranvi(),
        boucle(),
        felpa(),
        zanco(),
        brezo(),
        tronqui(),
        meloso(),
        dado(),
    ]
}

/// A common body whose poses are adjusted first: a head off the middle, legs that fold.
struct Posed {
    critter: Critter,
    /// How much higher it peeks, for pets whose eyes are low.
    lift: i32,
    fix: fn(&mut Pose),
}

impl Model for Posed {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut p = *pose;
        let edge = p.cut;
        if edge < CELL as i32 {
            // Peeking: the whole standing pet, feet included, slides up from behind the edge.
            // The cut moves out of the way but still tells the parts that this is a peek.
            (p.dy, p.cut) = (0.0, CELL as i32 - 1);
        }
        if p.curl {
            // Rounding would push one pixel of a sleeping belly into the floor.
            p.dy -= 0.3;
        }
        (self.fix)(&mut p);
        let c = self.critter.draw(&p);
        if edge == CELL as i32 {
            return c;
        }
        let drop = pose.dy as i32 - self.lift;
        let mut out = Canvas::new();
        for y in drop.max(0)..=edge {
            for x in 0..CELL as i32 {
                let v = c.get(x, y - drop);
                let above = c.get(x, y - drop - 1);
                // Close the drawing along the edge, but only under what really shows.
                let shown = match edge - y {
                    0 if above == LINE => {
                        c.get(x, y - drop - 2) != 0
                            && c.get(x - 1, y - drop - 1) != 0
                            && c.get(x + 1, y - drop - 1) != 0
                    }
                    0 => above != 0,
                    1 => v != LINE || above != 0,
                    _ => true,
                };
                if shown {
                    out.set(x, y, if y == edge { LINE } else { v });
                }
            }
        }
        drop_specks(&mut out);
        out.spot = c.spot.map(|s| s.moved(0.0, drop as f32));
        out
    }
}

fn pet(
    id: &'static str,
    colors: Colors,
    critter: Critter,
    lift: i32,
    fix: fn(&mut Pose),
    signature: Clip,
) -> Pet {
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(Posed { critter, lift, fix }),
        signature,
        extra: vec![],
    }
}

type Point = (f32, f32);

fn mix(a: Point, b: Point, k: f32) -> Point {
    (a.0 + (b.0 - a.0) * k, a.1 + (b.1 - a.1) * k)
}

fn shift(p: Point, x: f32, y: f32) -> Point {
    (p.0 + x, p.1 + y)
}

/// A small picture centred on a point, with every colour of the palette.
fn art(c: &mut Canvas, p: Point, rows: &[&str]) {
    const KEY: &[(char, u8)] = &[
        ('#', LINE),
        ('o', BASE),
        ('s', SHADE),
        ('l', LIGHT),
        ('B', BELLY),
        ('S', BELLY_SHADE),
        ('a', ACCENT),
        ('A', ACCENT_SHADE),
        ('w', WHITE),
        ('p', BLUSH),
        ('g', EXTRA),
        ('r', HEART),
        ('b', SKY),
        ('y', GOLD),
        ('d', DARK),
    ];
    let w = rows.iter().map(|r| r.len()).max().unwrap_or(0) as f32;
    let (x, y) = (p.0 - w * 0.5, p.1 - rows.len() as f32 * 0.5);
    c.stamp(x.round() as i32, y.round() as i32, rows, KEY);
}

/// A tuft of hair: spikes that fan out of `root` around the direction `aim` (radians, 0 is up).
fn tuft(c: &mut Canvas, root: Point, aim: f32, len: f32, spikes: &[f32], color: u8) {
    for &s in spikes {
        let a = aim + s;
        let tip = shift(root, sin(a) * len, -cos(a) * len);
        let (x, y) = (cos(a) * len * 0.34, sin(a) * len * 0.34);
        c.poly(&[shift(root, x, y), tip, shift(root, -x, -y)], color);
    }
}

/// A furry tail through several points: shaded once along its underside, not at every step.
fn furry(c: &mut Canvas, pts: &[Point], r0: f32, r1: f32) {
    c.curve(pts, r0, r1, Tones::flat(SHADE));
    let mut lit = Canvas::new();
    let up: Vec<Point> = pts.iter().map(|&p| shift(p, -0.7, -0.9)).collect();
    lit.curve(&up, r0 - 0.5, r1 - 0.5, Tones::flat(BASE));
    c.inside(&lit);
}

/// A round cloud of dust.
fn puff(c: &mut Canvas, p: Point, size: f32) {
    let mut m = Canvas::new();
    for (x, k) in [(-1.15, 0.72), (1.15, 0.62), (0.0, 1.0)] {
        // The lobes share the same flat bottom.
        let (q, k) = (shift(p, x * size, (1.0 - k) * size), k * size);
        m.blob(q.0, q.1, k, k, 2.0, 0.0, DUST);
    }
    c.over(&m, Edge::Line(BELLY_SHADE));
}

/// The picture turned a quarter to the right, `times` over, around the point (`x`, `y`).
fn turned(c: &Canvas, x: i32, y: i32, times: i32) -> Canvas {
    let mut out = Canvas::new();
    let n = CELL as i32;
    for j in 0..n {
        for i in 0..n {
            let (mut a, mut b) = (i - x, j - y);
            for _ in 0..times.rem_euclid(4) {
                (a, b) = (-1 - b, a);
            }
            if c.get(i, j) != 0 {
                out.set(x + a, y + b, c.get(i, j));
            }
        }
    }
    out
}

/// One arm from `from` to `to`: a round paw while it eats or works, a big one with its pad when it
/// taps the glass, and otherwise a limb with a tip of the colour `tip`.
fn reach(c: &mut Canvas, arm: Arm, from: Point, to: Point, w: f32, tip: u8) {
    // Wide pets have little room at the sides: the hand never leaves the picture.
    let room = if matches!(arm, Arm::Tap(_)) {
        w * 1.7
    } else {
        w * 1.1
    } + 1.2;
    let to = (to.0.clamp(room, CELL as f32 - room), to.1);
    match arm {
        Arm::Mouth => c.blob(to.0, to.1, w * 1.1, w, 2.0, 0.0, FUR),
        Arm::Tap(_) => {
            c.limb(from, to, w, w * 1.1, FUR);
            c.blob(to.0, to.1, w * 1.7, w * 1.6, 2.0, 0.0, FUR);
            c.blob(
                to.0,
                to.1 + 0.8,
                w * 0.8,
                w * 0.65,
                2.0,
                0.0,
                Tones::flat(BLUSH),
            );
        }
        _ => {
            c.limb(from, to, w, w, FUR);
            if tip != BASE {
                c.blob(to.0, to.1, w * 0.9, w * 0.9, 2.0, 0.0, Tones::flat(tip));
            }
        }
    }
}

/// Arms of pets that go on all fours: hidden while they rest, short paws when they need them.
fn paws(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
    let from = r.at(side * (r.head.rx - 3.0), r.head.h - r.head.ry * 0.45);
    match (arm, hand) {
        (Arm::Rest | Arm::Hip, _) | (_, None) => {}
        (Arm::Hold, Some(q)) => reach(c, Arm::Mouth, from, q, 2.1, BASE),
        // From the side of the body, so it never looks like an ear.
        (Arm::Up | Arm::Wave(_), Some(q)) => {
            reach(c, arm, from, shift(q, side * 1.6, 6.0), 2.1, BLUSH);
        }
        (_, Some(q)) => reach(c, arm, from, q, 2.1, BLUSH),
    }
}

/// Bits of outline with no colour next to them are what is left of something cut away.
fn drop_specks(c: &mut Canvas) {
    let full = c.clone();
    let colour = |x: i32, y: i32| !matches!(full.get(x, y), 0 | LINE);
    for y in 0..CELL as i32 {
        for x in 0..CELL as i32 {
            let near = (-1..=1).any(|j| (-1..=1).any(|i| colour(x + i, y + j)));
            if full.get(x, y) == LINE && !near {
                c.set(x, y, 0);
            }
        }
    }
}

/// Small gaps between two parts would become black blots once outlined: they are shade instead.
fn close_gaps(c: &mut Canvas) {
    let n = CELL as i32;
    let mut seen = [[false; CELL]; CELL];
    for start in 0..n * n {
        let mut todo = vec![(start % n, start / n)];
        let (mut hole, mut open) = (vec![], false);
        while let Some((x, y)) = todo.pop() {
            if !(0..n).contains(&x) || !(0..n).contains(&y) {
                open = true;
            } else if c.get(x, y) == 0 && !seen[y as usize][x as usize] {
                seen[y as usize][x as usize] = true;
                hole.push((x, y));
                todo.extend([(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]);
            }
        }
        if !open && hole.len() <= 20 {
            // One or two pixels take the colour beside them, so they do not look like specks.
            let beside = c.get(start % n - 1, start / n);
            let color = if hole.len() <= 3 { beside } else { SHADE };
            for (x, y) in hole {
                c.set(x, y, color);
            }
        }
    }
}

/// The last step of the pets that have nothing else to add at the front.
fn finish(c: &mut Canvas, _: &Rig) {
    close_gaps(c);
}

/// Gold stars get lost on yellow fur: there they are drawn in the colour of the outline.
fn dark_stars(c: &mut Canvas, p: &Pose) {
    if p.eyes == Eyes::Star {
        recolor(c, &[(GOLD, LINE)]);
    }
}

/// Takes off the lone pixels that stick out of a round shape.
fn trim(c: &mut Canvas) {
    let full = c.clone();
    let on = |x: i32, y: i32| i32::from(full.get(x, y) != 0);
    for y in 0..CELL as i32 {
        for x in 0..CELL as i32 {
            if on(x, y) == 1 && on(x - 1, y) + on(x + 1, y) + on(x, y - 1) + on(x, y + 1) < 2 {
                c.set(x, y, 0);
            }
        }
    }
}

/// Swaps one colour for another.
fn recolor(c: &mut Canvas, swaps: &[(u8, u8)]) {
    for y in 0..CELL as i32 {
        for x in 0..CELL as i32 {
            if let Some(&(_, to)) = swaps.iter().find(|s| s.0 == c.get(x, y)) {
                c.set(x, y, to);
            }
        }
    }
}

// Brinco: a guinea pig shaped like a potato, with three whorls of hair that do what they want.

fn brinco() -> Pet {
    fn back_feet(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if p.curl || p.sit {
            return;
        }
        for s in [-1.0f32, 1.0] {
            let kick = if p.hang { s + p.lean * 0.2 } else { 0.0 };
            let (x, y) = r.at(s * 11.0 + kick - p.step * s * 1.8, 2.8);
            c.blob(x, y, 2.6, 1.9, 2.2, 0.0, Tones(BLUSH, SHADE, BLUSH));
        }
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        paws(c, r, side, arm, hand);
        if side < 0.0 {
            recolor(c, &[(BASE, ACCENT), (LIGHT, ACCENT), (SHADE, ACCENT_SHADE)]);
        }
    }
    fn coat(c: &mut Canvas, r: &Rig) {
        spot(c, r, -12.0, 1.0, 9.0, 9.4, ACCENT);
        spot(c, r, 14.5, -6.0, 5.0, 5.4, ACCENT);
        let mut m = Canvas::new();
        m.limb(
            r.on_head(0.0, 11.0, 0.5),
            r.on_head(0.0, -4.0, 1.0),
            1.4,
            4.6,
            Tones::flat(BELLY),
        );
        c.inside(&m);
        for s in [-1.0f32, 1.0] {
            let mut e = Canvas::new();
            let up = r.pose.ears * 1.6;
            let (a, b) = (
                r.on_head(s * 10.6, 8.0, 0.0),
                r.on_head(s * 16.0, 4.4 + up, -0.3),
            );
            let t = if s < 0.0 { RUST } else { FUR };
            e.limb(a, b, 2.8, 2.4, t);
            let mut inner = Canvas::new();
            inner.limb(mix(a, b, 0.4), b, 1.0, 1.0, Tones::flat(BLUSH));
            e.inside(&inner);
            c.over(&e, Edge::Line(if s < 0.0 { ACCENT_SHADE } else { SHADE }));
        }
    }
    fn whorls(c: &mut Canvas, r: &Rig) {
        let turn = r.pose.sway * 0.35;
        let mut m = Canvas::new();
        let crown = r.on_head(1.0, r.head.ry * r.pose.stretch - 1.4, 0.0);
        tuft(&mut m, crown, 0.1 + turn, 6.4, &[-0.75, 0.0, 0.75], LIGHT);
        for s in [-1.0f32, 1.0] {
            let hip = r.on_head(s * (r.head.rx - 1.4), -2.6, 0.0);
            tuft(
                &mut m,
                hip,
                s * 1.35 - turn,
                5.4,
                &[-0.6, 0.15],
                if s < 0.0 { ACCENT } else { LIGHT },
            );
        }
        c.over(&m, Edge::Melt);
    }
    pet(
        "brinco",
        Colors {
            line: 0x4d3318,
            base: 0xe6c08e,
            shade: 0xcb9466,
            light: 0xf3ddad,
            belly: 0xfff6e4,
            belly_shade: 0xf0d6b6,
            accent: 0xa8583a,
            accent_shade: 0x892b26,
            extra: 0x7fb85a,
        },
        Critter {
            single: true,
            head: part(16.0, 11.6, 2.5, 13.8),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                eye_at: (7.0, 1.6),
                mouth_h: -3.4,
                ..FACE
            },
            arm_shape: Some(arm),
            foot: (3.0, 2.0),
            foot_x: 5.2,
            foot_tones: Tones::flat(BLUSH),
            snack: Snack::Carrot,
            job: Job::Notes,
            behind: Some(back_feet),
            marks: Some(coat),
            front: Some(whorls),
            ..Critter::default()
        },
        5,
        |p| p.stretch = p.stretch.max(0.9),
        // Shivers, then pops up twice with a twist: what happy guinea pigs really do.
        Clip::new("popcorning", false, 10, 90, |i, _| Pose {
            dy: -[0.0, 0.0, 0.0, 9.0, 11.0, 0.0, 10.0, 12.0, 0.0, 0.0][i],
            lean: [-1.0, 1.0, 0.0, 6.0, 9.0, 0.0, -6.0, -9.0, 0.0, 0.0][i],
            stretch: [0.94, 0.94, 0.82, 1.08, 1.0, 0.8, 1.08, 1.0, 0.8, 1.0][i],
            turn: [0.0, 0.0, 0.0, 0.6, 1.0, 1.0, 0.0, -1.0, -1.0, 0.0][i],
            hang: matches!(i, 3 | 4 | 6 | 7),
            step: [0.0, 0.0, 0.0, 1.0, -1.0, 0.0, -1.0, 1.0, 0.0, 0.0][i],
            sway: [1.0, -1.0, 0.0, 2.0, 3.0, -1.0, -2.0, -3.0, 1.0, 0.0][i],
            ears: [0.0, 0.0, -1.0, 1.0, 1.6, -1.0, 1.0, 1.6, -1.0, 0.0][i],
            eyes: if i < 3 { Eyes::Wide } else { Eyes::Happy },
            mouth: if i < 3 { Mouth::Small } else { Mouth::Laugh },
            fx: if i == 5 || i == 8 {
                Fx::Dust(1)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(9, 400)]),
    )
}

// Talco: a chinchilla that is mostly ears and powder.

fn talco() -> Pet {
    /// How much fluffier than usual: 0 normally, 1 fresh out of the bath.
    fn fluff(p: &Pose) -> f32 {
        f32::from(p.fill >= 0.8)
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let k = fluff(r.pose);
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let ry = r.head.ry * r.pose.stretch + k * 0.6;
        if k > 0.0 {
            for i in -4..=4 {
                let a = i as f32 * 0.55;
                let (sx, sy) = (sin(a) * (r.head.rx - 1.0), cos(a) * (ry - 1.0));
                let lit = if i < 1 { LIGHT } else { BASE };
                c.blob(x + sx, y - sy, 4.2, 4.2, 2.0, 0.0, Tones::flat(lit));
            }
        }
        c.blob(x, y, r.w(r.head.rx) + k, ry, 2.1, 0.0, FUR);
    }
    fn ears_and_tail(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * 10.6, 13.0 + p.ears * 1.4, -0.4);
            let rot = s * (0.4 - p.ears * 0.2);
            c.blob(x, y, 6.4, 7.4, 2.0, rot, FUR);
            c.blob(x, y + 0.4, 4.4, 5.4, 2.0, rot, RUST);
        }
        let end = r.at(-18.0 + p.sway, 13.0);
        let mut t = Canvas::new();
        furry(&mut t, &[r.at(-9.0, 4.0), r.at(-16.0, 5.6), end], 2.8, 4.0);
        tuft(
            &mut t,
            shift(end, 0.0, -1.0),
            -0.35 + p.sway * 0.2,
            9.0,
            &[0.0],
            LIGHT,
        );
        t.blob(
            end.0 - 0.6,
            end.1 - 1.4,
            3.4,
            2.6,
            2.0,
            0.0,
            Tones::flat(LIGHT),
        );
        c.under(&t);
    }
    fn hands(c: &mut Canvas, r: &Rig) {
        for (s, arm) in [(-1.0f32, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if arm == Arm::Rest && !r.pose.curl {
                let mut h = Canvas::new();
                let (a, b) = (r.on_head(s * 9.6, -6.6, 0.4), r.on_head(s * 4.0, -8.0, 0.6));
                h.limb(a, b, 1.8, 1.7, Tones::flat(BASE));
                c.over(&h, Edge::Line(SHADE));
            }
        }
    }
    fn dust(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let p = r.pose;
        if p.fill > 0.0 && p.fill < 0.45 {
            // The bath: in it, then upside down in it.
            if p.fill > 0.2 {
                let quarter = ((p.fill - 0.2) * 10.0).round() as i32;
                *c = turned(c, 24, 26, quarter);
            }
            c.cut_below(36);
            let mut bowl = Canvas::new();
            bowl.blob(24.0, 37.0, 17.0, 7.4, 2.6, 0.0, RUST);
            bowl.blob(24.0, 32.6, 17.0, 3.4, 2.4, 0.0, Tones::flat(WHITE));
            for y in 0..33 {
                for x in 0..48 {
                    bowl.set(x, y, 0);
                }
            }
            c.over(&bowl, Edge::Line(LINE));
        } else if p.fill >= 0.45 && p.fill < 0.8 {
            let grow = if p.fill > 0.6 { 1.0 } else { 0.0 };
            for (x, y, s) in [
                (0.0, 22.0 - grow * 4.0, 7.6 + grow * 1.6),
                (-9.0, 30.0 - grow, 6.6 + grow),
                (9.0, 29.0 - grow, 7.0 + grow),
                (0.0, 36.0, 7.4),
            ] {
                puff(c, (24.0 + x, y), s);
            }
        }
    }
    fn back(c: &mut Canvas, r: &Rig) {
        ears_and_tail(c, r);
        let p = r.pose;
        if p.hang || p.fill > 0.0 {
            return;
        }
        // The dust it has just shaken off, bigger when it moves.
        let moving = p.step != 0.0 || p.dy < -0.5;
        let size = if moving { 4.4 } else { 3.8 } + p.sway * 0.4;
        let x = r.at(0.0, 0.0).0;
        let mut m = Canvas::new();
        puff(&mut m, (x + 14.6, GROUND - size), size);
        if moving {
            puff(&mut m, (x - 14.0, GROUND - size), size);
        }
        m.over(c, Edge::Line(LINE));
        *c = m;
    }
    pet(
        "talco",
        Colors {
            line: 0x38374a,
            base: 0xa9adc8,
            shade: 0x8986a5,
            light: 0xc6c4db,
            belly: 0xf6f3fb,
            belly_shade: 0xd7d5f0,
            accent: 0xf0a8b8,
            accent_shade: 0xc980a2,
            extra: 0xf3c969,
        },
        Critter {
            single: true,
            head: part(14.0, 13.0, 2.0, 14.8),
            body: NO_BODY,
            ears: Ears::None,
            belly: Some((8.8, 6.6, 7.0)),
            head_shape: Some(body),
            face: Face {
                eye_at: (6.4, 1.8),
                mouth_h: -2.8,
                ..FACE
            },
            foot: (3.2, 1.8),
            foot_tones: Tones(ACCENT, ACCENT_SHADE, ACCENT),
            arm_shape: Some(paws),
            snack: Snack::Seed,
            job: Job::Book,
            behind: Some(back),
            marks: Some(hands),
            front: Some(dust),
            ..Critter::default()
        },
        3,
        |p| p.stretch = p.stretch.max(0.86),
        // Rolls in its bowl of powder and comes out twice as fluffy.
        Clip::new("dustbath", false, 10, 150, |i, _| Pose {
            fill: [0.1, 0.1, 0.3, 0.4, 0.5, 0.7, 0.8, 0.8, 0.8, 0.8][i],
            dy: [-6.0, -4.0, -2.0, -2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 0.95, 1.0, 1.0, 1.0, 1.0, 1.0, 1.06, 0.88, 1.0][i],
            head: (0.0, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 1.0, 0.0][i]),
            eyes: [
                Eyes::Open,
                Eyes::Happy,
                Eyes::Happy,
                Eyes::Happy,
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Happy,
                Eyes::Closed,
                Eyes::Closed,
                Eyes::Happy,
            ][i],
            mouth: [
                Mouth::Smile,
                Mouth::Laugh,
                Mouth::Laugh,
                Mouth::Laugh,
                Mouth::Small,
                Mouth::Small,
                Mouth::Smile,
                Mouth::Oh,
                Mouth::Flat,
                Mouth::Laugh,
            ][i],
            ears: [0.5, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, -1.0, 0.6][i],
            fx: if i == 8 { Fx::Dust(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(9, 450)]),
    )
}

// Siesto: a dormouse under its own tail, with a sleep mask always at hand.

fn siesto() -> Pet {
    fn tail(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let s = p.sway;
        let mut t = Canvas::new();
        if p.fill == 0.5 {
            // Only its base: the rest goes round the front.
            furry(
                &mut t,
                &[r.at(-4.0, 4.0), r.at(-12.0, 4.0), r.at(-20.0, 10.0)],
                3.8,
                4.2,
            );
            c.under(&t);
            return;
        }
        let pts = if p.curl {
            [
                r.at(-10.0, 4.0),
                r.at(-18.0, 7.0),
                r.at(-15.0, 16.0),
                r.at(-6.0, 20.0),
                r.at(3.0, 21.0),
            ]
        } else {
            [
                r.at(-6.0, 4.0),
                r.at(-17.0, 6.0),
                r.at(-21.0 + s * 0.3, 20.0),
                r.at(-13.0 + s * 0.8, 33.0),
                r.at(0.0 + s * 1.4, 35.0),
            ]
        };
        furry(&mut t, &pts, 3.7, 4.4);
        let mut tip = Canvas::new();
        tip.blob(pts[4].0 + 1.6, pts[4].1, 4.6, 5.4, 2.0, 0.0, Tones::BELLY);
        t.inside(&tip);
        c.under(&t);
        if p.curl {
            let mut gap = Canvas::new();
            gap.limb(
                r.at(-12.0, 9.0),
                r.at(-8.0, 14.0),
                3.0,
                3.0,
                Tones::flat(SHADE),
            );
            c.under(&gap);
        }
    }
    /// Asleep, or about to be: the mask covers its eyes.
    fn down(p: &Pose) -> bool {
        p.curl || (p.fill > 0.0 && p.fill < 0.6)
    }
    fn mask(c: &mut Canvas, r: &Rig, h: f32) {
        let mut m = Canvas::new();
        m.limb(
            r.on_head(-13.0, h + 0.4, 0.2),
            r.on_head(13.0, h + 0.4, 0.2),
            1.0,
            1.0,
            Tones::flat(ACCENT_SHADE),
        );
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * 4.6, h, 0.9);
            m.blob(x, y, 5.4, 3.1, 2.6, 0.0, RUST);
        }
        c.inside(&m);
        for s in [-1.0f32, 1.0] {
            let p = r.on_head(s * 5.0, h - 0.4, 0.9);
            art(c, p, &["B  B", "BBBB"]);
        }
    }
    fn up_mask(c: &mut Canvas, r: &Rig) {
        if !down(r.pose) {
            mask(c, r, 5.4 + if r.pose.hang { 1.6 } else { 0.0 });
        }
    }
    fn extras(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let f = r.pose.fill;
        if down(r.pose) {
            mask(c, r, 0.0);
        }
        if f > 0.4 && f < 0.6 {
            // The tail comes round to tickle its nose.
            let mut t = Canvas::new();
            let nose = r.on_head(2.0 + r.pose.sway * 2.4, -3.4, 1.0);
            let pts = [
                r.at(-20.0, 10.0),
                r.at(-19.0, 24.0),
                r.at(-9.0, 34.0),
                r.at(6.0, 33.0),
                r.at(11.0, 24.0),
                nose,
            ];
            furry(&mut t, &pts, 4.2, 3.6);
            let mut tip = Canvas::new();
            tip.blob(nose.0, nose.1, 4.4, 4.0, 2.0, 0.0, Tones::BELLY);
            t.inside(&tip);
            c.over(&t, Edge::Line(SHADE));
        } else if f > 0.9 {
            // Reporting for duty.
            let mut a = Canvas::new();
            let hand = r.on_head(10.4, 2.6, 0.4);
            a.limb(r.at(8.0, 11.0), r.at(16.0, 13.0), 1.8, 1.9, FUR);
            a.limb(r.at(16.0, 13.0), hand, 1.9, 2.0, FUR);
            c.over(&a, Edge::Line(SHADE));
        }
    }
    pet(
        "siesto",
        Colors {
            line: 0x562b21,
            base: 0xe39a7a,
            shade: 0xc46e5f,
            light: 0xf1b991,
            belly: 0xfff0e0,
            belly_shade: 0xf3ceb6,
            accent: 0x6a86c8,
            accent_shade: 0x595ba8,
            extra: 0xf4cf74,
        },
        Critter {
            head: part(12.6, 10.0, 2.2, 18.0),
            body: part(8.4, 6.6, 2.2, 8.4),
            ears: Ears::Round(3.5, 9.4, 9.6),
            belly: Some((5.4, 4.8, 7.6)),
            face: Face {
                eye: (4, 4),
                eye_at: (5.6, -0.6),
                mouth_h: -4.4,
                ..FACE
            },
            foot: (3.2, 1.9),
            foot_x: 4.2,
            foot_tones: Tones::flat(BLUSH),
            arm: 1.8,
            snack: Snack::Cheese,
            job: Job::Book,
            behind: Some(tail),
            marks: Some(up_mask),
            front: Some(extras),
            ..Critter::default()
        },
        4,
        |p| p.dx += 3.0,
        // Mask down, a nap, and its own tail as the alarm clock.
        Clip::new("napalarm", false, 10, 170, |i, _| Pose {
            fill: [0.0, 0.3, 0.3, 0.3, 0.5, 0.5, 0.7, 0.7, 1.0, 1.0][i],
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -5.0, -3.0, 0.0, 0.0][i],
            stretch: [1.0, 0.98, 0.95, 0.98, 0.95, 0.95, 1.1, 1.04, 0.92, 1.0][i],
            arms: match i {
                0 => (Arm::Up, Arm::Up),
                6 | 7 => (Arm::Out, Arm::Out),
                8 | 9 => (Arm::Hip, Arm::Rest),
                _ => (Arm::Rest, Arm::Rest),
            },
            sway: [0.0, 0.5, 1.0, 1.0, 0.0, 1.0, -1.0, 0.0, 0.0, 0.0][i],
            hang: i == 6 || i == 7,
            eyes: match i {
                0 => Eyes::Half,
                1..=5 => Eyes::Closed,
                6 | 7 => Eyes::Wide,
                _ => Eyes::Open,
            },
            mouth: [
                Mouth::Oh,
                Mouth::Small,
                Mouth::Oh,
                Mouth::Small,
                Mouth::Flat,
                Mouth::Frown,
                Mouth::Oh,
                Mouth::Oh,
                Mouth::Small,
                Mouth::Smile,
            ][i],
            fx: match i {
                1..=3 => Fx::Zzz(i as u8),
                6 => Fx::Bang(0),
                _ => Fx::None,
            },
            ears: [0.0, -0.6, -0.6, -0.6, 0.0, 0.5, 1.0, 1.0, 0.6, 0.6][i],
            ..Pose::default()
        })
        .hold(&[(9, 500)]),
    )
}

// Murgo: a Pallas's cat. Its eyebrows speak first.

fn murgo() -> Pet {
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let k = 0.5 + r.pose.stretch * 0.5;
        for s in [-1.0f32, 1.0] {
            for (h, len) in [(-2.0, 4.6), (-5.4, 5.0)] {
                let root = r.on_head(s * (r.head.rx - 2.4), h, 0.0);
                tuft(c, root, s * 1.9, len, &[0.0], SHADE);
            }
        }
        c.blob(x, y, r.w(r.head.rx), r.head.ry * k, 2.8, 0.0, FUR);
    }
    fn marks(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let mut e = Canvas::new();
            let (x, y) = r.on_head(s * 15.0, 4.0 + r.pose.ears * 1.4, -0.3);
            e.blob(x, y, 3.8, 3.8, 2.0, 0.0, FUR);
            e.blob(
                x + s * 0.4,
                y + 0.4,
                1.9,
                2.0,
                2.0,
                0.0,
                Tones::flat(BELLY_SHADE),
            );
            c.under(&e);
            stripe(c, r, (s * 16.0, -1.4), (s * 11.4, -0.8), 0.9, ACCENT);
            stripe(c, r, (s * 15.4, -4.6), (s * 11.0, -3.4), 0.9, ACCENT);
        }
        spot(c, r, 0.0, -5.0, 7.0, 4.4, BELLY);
        for (x, h) in [(-3.0, 7.4), (0.0, 6.2), (3.0, 7.4)] {
            art(c, r.on_head(x, h, 0.6), &["aa"]);
        }
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        let from = r.at(side * (r.body.rx - 1.6), r.body.h + 3.4);
        // Raised to the sides: on top of that head they would look like ears.
        let to = match (arm, hand) {
            (Arm::Up, _) => r.at(side * 20.4, r.head.h + 2.6),
            (Arm::Wave(k), _) => r.at(side * 20.4, r.head.h + 0.6 + k * 2.4),
            (_, Some(q)) => q,
            _ => r.at(side * (r.body.rx + 0.6), 7.4),
        };
        reach(c, arm, from, to, 2.2, BELLY);
    }
    fn brows(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let (inner, lift) = match r.pose.eyes {
            Eyes::Cross => (-1.4, -0.6),
            Eyes::Worried => (1.4, 1.0),
            Eyes::Happy | Eyes::Star | Eyes::Wide | Eyes::Heart => (0.0, 1.8),
            Eyes::Closed => (0.5, 0.4),
            _ => (-0.4, 0.9),
        };
        for s in [-1.0f32, 1.0] {
            let h = 4.0 + lift;
            let a = r.on_head(s * 4.6, h + inner, 1.0);
            let b = r.on_head(s * 9.4, h - inner * 0.6, 1.0);
            let mut m = Canvas::new();
            m.limb(a, b, 1.2, 1.2, Tones::flat(ACCENT_SHADE));
            c.inside(&m);
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let pts = [
            r.at(-6.0, 4.0),
            r.at(-15.0, 4.6),
            r.at(-18.0 + s * 0.6, 11.0),
        ];
        let mut t = Canvas::new();
        furry(&mut t, &pts, 3.6, 4.2);
        let mut rings = Canvas::new();
        for h in [5.0f32, 9.0, 13.0] {
            let (x, y) = r.at(-18.0, h);
            rings.limb((x - 6.0, y), (x + 6.0, y), 0.9, 0.9, Tones::flat(ACCENT));
        }
        t.inside(&rings);
        c.under(&t);
        // No gap between the tail and the arm.
        let mut gap = Canvas::new();
        gap.limb(
            r.at(-12.0, 8.0),
            r.at(-11.0, 12.0),
            2.4,
            2.0,
            Tones::flat(SHADE),
        );
        c.under(&gap);
    }
    pet(
        "murgo",
        Colors {
            line: 0x443728,
            base: 0xbdb09a,
            shade: 0x9e8872,
            light: 0xd0cab5,
            belly: 0xf3ead6,
            belly_shade: 0xe2cca7,
            accent: 0x75614f,
            accent_shade: 0x583d2e,
            extra: 0x8fb56a,
        },
        Critter {
            head: part(16.0, 9.8, 2.8, 19.4),
            body: part(10.4, 7.4, 2.3, 8.8),
            ears: Ears::None,
            belly: Some((6.2, 4.8, 7.8)),
            head_shape: Some(head),
            face: Face {
                eye: (4, 4),
                eye_at: (7.0, 0.4),
                mouth_h: -4.4,
                blush: false,
                ..FACE
            },
            foot: (4.0, 2.0),
            arm_shape: Some(arm),
            snack: Snack::Fish,
            job: Job::Abacus,
            behind: Some(tail),
            marks: Some(marks),
            front: Some(brows),
            ..Critter::default()
        },
        5,
        |p| p.stretch = p.stretch.max(0.8),
        // Closer, but only while you are not looking.
        Clip::new("slowcreep", false, 10, 190, |i, _| {
            let caught = matches!(i, 2 | 5 | 7);
            let there = i >= 8;
            Pose {
                dx: [-9.0, -7.0, -6.0, -4.0, -2.0, -1.0, 2.0, 3.0, 4.0, 4.0][i],
                stretch: if there { 1.0 } else { 0.8 },
                head: (0.0, if caught || there { 0.0 } else { 2.0 }),
                step: [0.0, 1.0, 0.0, -1.0, 1.0, 0.0, -1.0, 0.0, 0.0, 0.0][i],
                turn: if caught || there { 0.0 } else { 0.9 },
                look: if caught || there { (0, 0) } else { (1, 0) },
                eyes: match i {
                    _ if caught => Eyes::Wide,
                    _ if there => Eyes::Happy,
                    _ => Eyes::Open,
                },
                mouth: if there { Mouth::Smile } else { Mouth::Small },
                ears: if there { 0.6 } else { -0.6 },
                sit: there,
                sway: [1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 1.0, -1.0][i],
                fx: if there {
                    Fx::Hearts(i as u8 - 6)
                } else {
                    Fx::None
                },
                ..Pose::default()
            }
        })
        .hold(&[(2, 420), (5, 420), (7, 420), (9, 450)]),
    )
}

// Nevisca: a snow leopard that carries its tail like a rolled blanket.

const ROSETTE: &[&str] = &[" aa ", "assa", "assa", " aa "];

fn nevisca() -> Pet {
    fn rosettes(t: &mut Canvas, at: &[Point]) {
        let mut m = Canvas::new();
        for &p in at {
            art(&mut m, p, ROSETTE);
        }
        t.inside(&m);
    }
    fn rolled(c: &mut Canvas, pts: &[Point], r0: f32, r1: f32) {
        let mut t = Canvas::new();
        furry(&mut t, pts, r0, r1);
        let n = pts.len();
        let mut m = Canvas::new();
        let (end, before) = (pts[n - 1], pts[n - 2]);
        m.limb(end, mix(before, end, 1.5), r1 + 0.6, r1 + 0.6, RUST);
        t.inside(&m);
        rosettes(&mut t, &pts[1..n - 1]);
        c.over(&t, Edge::Line(LINE));
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(x, y, r.w(r.body.rx), r.body.ry * p.stretch, 2.2, 0.0, FUR);
        if p.fill > 0.9 {
            // Free again: it springs up straight.
            let pts = [
                r.at(-6.0, 5.0),
                r.at(9.0, 6.0),
                r.at(17.0, 14.0),
                r.at(18.0, 31.0),
            ];
            rolled(c, &pts, 3.8, 4.6);
        }
        let mut m = Canvas::new();
        m.blob(x, y + 1.0, 5.6, 5.4, 2.0, 0.0, Tones::BELLY);
        c.inside(&m);
        if p.fill == 0.0 {
            let s = p.sway;
            // The tail makes room for a raised paw.
            let (bend, end) = if matches!(p.arms.1, Arm::Up | Arm::Wave(_)) {
                (r.at(16.0, 7.6), r.at(18.0 + s * 0.4, 11.4))
            } else {
                (r.at(16.6 + s * 0.4, 16.0), r.at(16.4 + s, 24.0))
            };
            let pts = [r.at(-10.0, 5.6), r.at(0.0, 7.0), r.at(11.0, 8.0), bend, end];
            rolled(c, &pts, 3.8, 4.6);
        }
    }
    fn hug(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        let from = r.at(side * (r.body.rx - 1.4), r.body.h + 3.6);
        let to = match (arm, hand) {
            (Arm::Rest | Arm::Hip, _) | (_, None) => r.at(side * 5.4, 9.6),
            (_, Some(q)) => q,
        };
        let big = if matches!(arm, Arm::Tap(_)) { 1.4 } else { 1.0 };
        if arm != Arm::Mouth {
            c.limb(from, to, 2.2, 2.2, FUR);
        }
        c.blob(to.0, to.1, 2.7 * big, 2.4 * big, 2.0, 0.0, Tones::BELLY);
    }
    fn marks(c: &mut Canvas, r: &Rig) {
        spot(c, r, 0.0, -5.4, 6.0, 4.0, BELLY);
        for (x, h) in [(-4.0, 7.0), (0.0, 5.4), (4.0, 7.0)] {
            art(c, r.on_head(x, h, 0.5), &["aa", "aa"]);
        }
    }
    fn front(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let p = r.pose;
        if p.curl {
            rolled(
                c,
                &[
                    r.at(-16.0, 6.0),
                    r.at(-9.0, 2.8),
                    r.at(2.0, 2.4),
                    r.at(14.0, 3.4),
                ],
                3.2,
                3.8,
            );
        } else if p.fill > 0.0 && p.fill < 0.9 {
            for i in 0..(p.fill * 4.0).round() as i32 {
                let h = 7.0 + i as f32 * 3.1;
                let k = 11.0 + i as f32 * 0.8;
                rolled(c, &[r.at(-k, h), r.at(0.0, h - 1.2), r.at(k, h)], 3.4, 3.4);
            }
        }
    }
    pet(
        "nevisca",
        Colors {
            line: 0x363849,
            base: 0xc3cbe0,
            shade: 0xa1a3bd,
            light: 0xd9e5f5,
            belly: 0xfbfaff,
            belly_shade: 0xd6def4,
            accent: 0x6b6f9c,
            accent_shade: 0x51497b,
            extra: 0xf2a9c0,
        },
        Critter {
            head: part(12.6, 9.8, 2.2, 20.4),
            body: part(8.6, 7.4, 2.2, 9.0),
            ears: Ears::Round(3.4, 9.2, 8.0),
            belly: None,
            body_shape: Some(body),
            face: Face {
                eye_at: (6.0, 0.4),
                ..FACE
            },
            foot: (3.8, 2.1),
            foot_tones: Tones::BELLY,
            arm_shape: Some(hug),
            snack: Snack::Fish,
            job: Job::Letters,
            marks: Some(marks),
            front: Some(front),
            ..Critter::default()
        },
        0,
        |_| {},
        Clip::new("tailscarf", false, 10, 160, |i, _| Pose {
            fill: [0.0, 0.25, 0.5, 0.75, 0.75, 0.75, 0.75, 1.0, 0.0, 0.0][i],
            lean: [0.0, 1.0, -1.0, 1.0, -0.8, 0.8, -0.8, 0.0, 0.0, 0.0][i],
            dy: if i == 7 { -3.0 } else { 0.0 },
            stretch: [1.0, 1.0, 1.0, 0.97, 0.95, 0.95, 0.95, 1.06, 0.94, 1.0][i],
            sway: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, -1.0, 0.0][i],
            eyes: match i {
                3..=6 | 9 => Eyes::Happy,
                7 | 8 => Eyes::Wide,
                _ => Eyes::Open,
            },
            mouth: if i == 7 || i == 8 {
                Mouth::Oh
            } else {
                Mouth::Smile
            },
            ears: [0.0, 0.0, 0.0, -0.6, -0.6, -0.6, -0.6, 1.0, 0.6, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(9, 450)]),
    )
}

// Dunel: a fennec whose ears are two dish antennas, each one tuned to something else.

fn dunel() -> Pet {
    fn ears(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            // Each ear listens on its own: one follows the tail's swing, the other the mood.
            let v = match (p.fill * 4.0).round() as i32 {
                0 => p.ears * 0.2 + p.sway * if s < 0.0 { 0.6 } else { -0.25 },
                1 if s < 0.0 => -1.3,
                2 if s > 0.0 => 1.3,
                3 => s * 1.3,
                4 => -s * 0.9,
                _ => 0.0,
            };
            let flat = (-p.ears).max(0.0) * 4.0;
            let at = |x: f32, h: f32, k: f32| r.on_head(s * x + v * 4.0 * k, h - flat * k, -0.2);
            let shape = [
                at(1.2, 5.0, 0.0),
                at(4.4, 15.0, 0.5),
                at(9.6, 21.6, 0.9),
                at(12.8, 23.0, 1.0),
                at(15.0, 20.0, 0.9),
                at(15.6, 11.0, 0.5),
                at(10.6, 1.0, 0.0),
            ];
            let mut e = Canvas::new();
            e.poly(&shape, BASE);
            let heart = at(9.4 + s * v, 9.0, 0.5);
            let inner: Vec<Point> = shape.iter().map(|&q| mix(heart, q, 0.6)).collect();
            let mut m = Canvas::new();
            m.poly(&inner, ACCENT);
            e.inside(&m);
            c.over(&e, Edge::Line(SHADE));
        }
    }
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        for s in [-1.0f32, 1.0] {
            let root = r.on_head(s * 8.0, -3.0, 0.0);
            tuft(c, root, s * 2.0, 5.6, &[0.0], BASE);
        }
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * (0.5 + r.pose.stretch * 0.5),
            2.1,
            0.0,
            FUR,
        );
        let chin = r.on_head(0.0, -r.head.ry - 1.4, 0.8);
        c.poly(
            &[r.on_head(-6.0, -4.6, 0.8), chin, r.on_head(6.0, -4.6, 0.8)],
            BASE,
        );
    }
    fn marks(c: &mut Canvas, r: &Rig) {
        spot(c, r, 0.0, -6.4, 5.6, 4.4, BELLY);
        for s in [-1.0, 1.0] {
            spot(c, r, s * 8.6, -5.0, 5.4, 3.0, BELLY);
        }
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        let from = r.at(side * (r.body.rx - 1.4), r.body.h + 3.0);
        // Raised beside the cheeks: any higher and the ears would hide them.
        let to = match (arm, hand) {
            (Arm::Up, _) => r.at(side * 16.4, 14.6),
            (Arm::Wave(k), _) => r.at(side * 16.6, 13.4 + k * 2.0),
            (Arm::Rest, _) | (_, None) => r.at(side * (r.body.rx + 0.4), 6.6),
            (_, Some(q)) => q,
        };
        reach(c, arm, from, to, 1.7, BASE);
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let end = r.at(-18.0, 7.6 + s);
        let mut t = Canvas::new();
        furry(&mut t, &[r.at(-4.0, 3.6), r.at(-12.0, 3.4), end], 2.4, 3.8);
        let mut m = Canvas::new();
        m.blob(
            end.0 - 1.4,
            end.1 - 1.6,
            3.8,
            3.4,
            2.0,
            0.0,
            Tones::flat(DARK),
        );
        t.inside(&m);
        c.under(&t);
        ears(c, r);
    }
    fn stars(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        dark_stars(c, r.pose);
    }
    pet(
        "dunel",
        Colors {
            line: 0x493517,
            base: 0xf3d9a4,
            shade: 0xd9ad78,
            light: 0xfff5d0,
            belly: 0xfffaf0,
            belly_shade: 0xebddc1,
            accent: 0xf08a6c,
            accent_shade: 0xc66360,
            extra: 0x5fb8b0,
        },
        Critter {
            head: part(11.0, 8.0, 2.1, 17.0),
            body: part(7.0, 6.0, 2.2, 7.8),
            ears: Ears::None,
            belly: Some((4.6, 4.2, 7.0)),
            head_shape: Some(head),
            face: Face {
                nose: Nose::Triangle,
                eye: (4, 4),
                eye_at: (5.2, 0.0),
                mouth_h: -5.0,
                ..FACE
            },
            foot: (2.8, 1.8),
            foot_x: 3.8,
            arm_shape: Some(arm),
            snack: Snack::Seed,
            job: Job::Laptop,
            behind: Some(tail),
            marks: Some(marks),
            front: Some(stars),
            ..Critter::default()
        },
        2,
        |p| p.turn *= 0.7,
        Clip::new("farhear", false, 8, 190, |i, _| Pose {
            // Left ear, right ear, both... found it: over there!
            fill: [0.0, 0.25, 0.25, 0.5, 0.75, 1.0, 1.0, 1.0][i],
            look: ([0, -1, -1, 1, 0, 0, 1, 1][i], 0),
            turn: [0.0, -0.4, -0.4, 0.4, 0.0, 0.0, 0.8, 0.8][i],
            dy: if i == 5 { -2.0 } else { 0.0 },
            eyes: match i {
                4 => Eyes::Closed,
                5 => Eyes::Wide,
                7 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: [
                Mouth::Smile,
                Mouth::Small,
                Mouth::Small,
                Mouth::Small,
                Mouth::Flat,
                Mouth::Oh,
                Mouth::Oh,
                Mouth::Laugh,
            ][i],
            arms: if i >= 6 {
                (Arm::Hip, Arm::Point)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            sway: [0.0, 0.5, -0.5, 0.5, -0.5, 1.0, 0.0, 1.0][i],
            fx: if i == 5 { Fx::Bang(0) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(4, 380), (7, 500)]),
    )
}

// Tranvi: a dachshund as long as a tram, with windows on its jersey.

fn tranvi() -> Pet {
    fn tube(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        // Squashing makes it wider in the head only: the tram is always as long.
        let long = 21.0 * (1.0 - p.fill) / r.w(1.0);
        let h = if p.curl { 5.0 } else { 8.8 };
        let thick = 5.6 - (-p.fill).max(0.0) * 12.0;
        // The bottom end stays level while the head nods.
        let (a, b) = (r.at(-long, h), r.at(-1.0, h));
        let s = p.sway;
        let mut m = Canvas::new();
        m.curve(
            &[
                shift(a, -2.0, -2.0),
                shift(a, -5.0 + s * 0.4, -5.0),
                shift(a, -5.0 + s * 1.2, -11.0),
            ],
            1.5,
            1.2,
            FUR,
        );
        if !p.curl {
            for (at, phase) in [
                (a.0 - 1.6, 1.0),
                (a.0 + 3.0, -1.0),
                (b.0 - 3.6, -1.0),
                (b.0 + 2.6, 1.0),
            ] {
                let swing = p.step * phase;
                let lift = swing.max(0.0) * 1.6;
                let y = GROUND + p.dy - 1.8 - lift + if p.hang { 2.0 } else { 0.0 };
                let foot = (at + swing * 1.6, y);
                m.limb((at, a.1 + 2.0), foot, 2.0, 2.2, FUR);
            }
        }
        let mut t = Canvas::new();
        t.limb(r.at(-3.0, h + 2.0), r.on_head(0.0, 0.0, 0.0), 5.0, 5.4, FUR);
        t.limb(a, b, thick, thick, FUR);
        let mut j = Canvas::new();
        let (k0, k1) = (mix(a, b, 0.12), mix(a, b, 0.78));
        j.poly(
            &[
                (k0.0, k0.1 - 8.0),
                (k1.0, k1.1 - 8.0),
                (k1.0, k1.1 + 8.0),
                (k0.0, k0.1 + 8.0),
            ],
            ACCENT,
        );
        // On whole pixels, so the stripe does not flicker while it breathes.
        let level = k0.1.round();
        let line = |x: f32, y: f32| (x, level + y);
        j.poly(
            &[
                line(k0.0, 2.0),
                line(k1.0, 2.0),
                line(k1.0, 3.0),
                line(k0.0, 3.0),
            ],
            EXTRA,
        );
        t.inside(&j);
        // As many windows as fit when the body shrinks.
        let n = (((k1.0 - k0.0) / 4.2) as i32).clamp(1, 3);
        for i in 0..n {
            let gap = ((k1.0 - k0.0) * 0.28).max(4.0);
            let q = shift(
                mix(k0, k1, 0.5),
                (i as f32 - (n - 1) as f32 * 0.5) * gap,
                0.0,
            );
            art(&mut t, (q.0, level - 1.5), &["BBB", "BBB", "BBB"]);
        }
        if p.cut < CELL as i32 {
            return;
        }
        c.over(&m, Edge::Melt);
        c.over(&t, Edge::Line(SHADE));
    }
    /// Its head fills the frame, so it lifts its front paws under the chin.
    fn front_paws(c: &mut Canvas, r: &Rig) {
        for (s, arm) in [(-1.0f32, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            let to = match arm {
                // Begging: the far paw stays tucked under the chin.
                Arm::Up | Arm::Out if s < 0.0 => (4.0, 12.6),
                Arm::Up => (11.0, 13.4),
                Arm::Wave(k) => (11.4 + k, 13.4 - k.abs()),
                Arm::Point | Arm::Out => (13.0, 10.6),
                _ => continue,
            };
            let mut m = Canvas::new();
            let q = r.at(s * to.0, to.1);
            m.limb(
                r.at(if s < 0.0 { -1.0 } else { 3.0 }, 9.0),
                q,
                2.2,
                2.3,
                FUR,
            );
            m.blob(q.0, q.1, 1.5, 1.5, 2.0, 0.0, Tones::flat(BLUSH));
            c.over(&m, Edge::Line(LINE));
        }
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        if matches!(arm, Arm::Mouth | Arm::Hold | Arm::Tap(_)) {
            paws(c, r, side, arm, hand);
        }
    }
    fn ears(c: &mut Canvas, r: &Rig) {
        spot(c, r, 1.0, -5.0, 6.0, 4.2, BELLY);
        for s in [-1.0f32, 1.0] {
            let up = r.pose.ears.max(0.0) * 3.0;
            let a = r.on_head(s * 10.2, 5.6, 0.0);
            let b = r.on_head(s * (11.4 + up * 0.3) + r.pose.sway * 0.6, -4.0 + up, 0.0);
            let mut e = Canvas::new();
            e.limb(a, b, 2.0, 2.9, Tones::flat(SHADE));
            c.over(&e, Edge::Line(LINE));
        }
    }
    pet(
        "tranvi",
        Colors {
            line: 0x43160c,
            base: 0xc97a58,
            shade: 0xaa4d40,
            light: 0xd6996e,
            belly: 0xf3c795,
            belly_shade: 0xe3a579,
            accent: 0x5a55a8,
            accent_shade: 0x442b87,
            extra: 0xf4d35e,
        },
        Critter {
            single: true,
            head: part(11.0, 8.8, 2.3, 22.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::Triangle,
                eye: (4, 4),
                eye_at: (4.2, 1.0),
                mouth_h: -4.4,
                blush: false,
                ..FACE
            },
            arm_shape: Some(arm),
            foot: (0.0, 0.0),
            snack: Snack::Cookie,
            job: Job::Letters,
            behind: Some(tube),
            marks: Some(ears),
            front: Some(front_paws),
            ..Critter::default()
        },
        3,
        |p| {
            if p.cut == CELL as i32 {
                p.dx += 7.0;
            }
            p.lean *= 0.5;
            p.head.0 *= 0.5;
            p.stretch = p.stretch.max(0.86);
            p.turn = p.turn * 0.5 + 0.3;
        },
        Clip::new("tramstretch", false, 10, 120, |i, _| {
            // The rear waits at the stop, the front leaves, the rear catches up.
            let long = [21.0, 15.5, 11.0, 15.5, 19.0, 22.5, 22.5, 12.0, 9.0, 17.5][i];
            Pose {
                fill: 1.0 - long / 21.0,
                dx: [0.0, -5.5, -10.0, -5.5, -2.0, 1.0, 1.0, 1.0, 1.0, 0.0][i],
                step: [0.0, 0.0, 0.0, 1.0, -1.0, 1.0, 0.0, 0.0, 0.0, 0.0][i],
                stretch: [1.0, 0.95, 0.9, 1.0, 1.0, 1.0, 1.0, 1.04, 0.86, 1.0][i],
                turn: if i == 6 { -2.0 } else { 0.0 },
                look: ([0, 0, 0, 1, 1, 1, -1, 0, 0, 0][i], 0),
                eyes: match i {
                    1 | 2 => Eyes::Closed,
                    6 | 7 => Eyes::Wide,
                    8 | 9 => Eyes::Happy,
                    _ => Eyes::Open,
                },
                mouth: match i {
                    1 | 2 => Mouth::Flat,
                    6 | 7 => Mouth::Oh,
                    8 | 9 => Mouth::Laugh,
                    _ => Mouth::Smile,
                },
                sway: [0.0, 0.0, -1.0, 0.0, 1.0, 0.0, 1.0, -1.0, 1.0, 0.0][i],
                ears: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.9, -0.5, 0.0][i],
                fx: if i == 8 { Fx::Dust(1) } else { Fx::None },
                ..Pose::default()
            }
        })
        .hold(&[(6, 320), (9, 360)]),
    )
}

// Bouclé: a poodle built out of pompoms.

/// A ball of curly wool.
fn pompom(c: &mut Canvas, p: Point, size: f32) {
    let mut m = Canvas::new();
    wool(&mut m, p, size);
    c.over(&m, Edge::Line(SHADE));
}

fn wool(m: &mut Canvas, p: Point, size: f32) {
    let n = (size * 1.5).round().max(5.0);
    for i in 0..n as i32 {
        let a = (i as f32 + 0.5) * TAU / n;
        let k = size * 0.72;
        m.blob(
            p.0 + sin(a) * k,
            p.1 - cos(a) * k,
            size * 0.42,
            size * 0.42,
            2.0,
            0.0,
            Tones::flat(BASE),
        );
    }
    m.blob(p.0, p.1, size * 0.9, size * 0.9, 2.0, 0.0, FUR);
    if size > 4.0 {
        for (x, y) in [(-0.45, 0.0), (0.35, -0.3), (0.15, 0.5)] {
            art(m, shift(p, x * size, y * size), &[" ss", "s  "]);
        }
    }
}

fn boucle() -> Pet {
    fn size(p: &Pose, order: f32) -> f32 {
        if p.fill * 5.0 >= order - 0.1 {
            1.28
        } else {
            1.0
        }
    }
    fn face(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.on_head(0.0, 0.0, 0.2);
        c.blob(x, y, r.w(r.head.rx), r.head.ry, 2.2, 0.0, Tones::BELLY);
        let grow = |order: f32| (size(p, order) - 1.0) * 8.0;
        let top = r.on_head(
            p.sway * 1.2 - p.lean * 0.3,
            10.4 + p.ears * 0.6 + grow(1.0),
            0.0,
        );
        // Three balls of wool in one: a cloud, not a mushroom.
        let k = size(p, 1.0);
        let mut m = Canvas::new();
        for (x, y, size) in [(-6.6, 1.4, 5.0), (6.6, 1.4, 5.0), (0.0, 0.0, 6.4)] {
            wool(&mut m, shift(top, x * k, y * k), size * k);
        }
        c.over(&m, Edge::Line(SHADE));
        for s in [-1.0f32, 1.0] {
            let e = r.on_head(
                s * (13.4 + grow(2.0) * 0.7) + p.sway * 0.8,
                -1.6 + p.ears * 1.4,
                -0.2,
            );
            pompom(c, e, 4.9 * size(p, 2.0));
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(
            x,
            y,
            r.w(r.body.rx),
            r.body.ry * r.pose.stretch,
            2.2,
            0.0,
            Tones::BELLY,
        );
        // The collar follows the head when it nods.
        let h = -r.head.ry - 1.4;
        let mut m = Canvas::new();
        m.limb(
            r.on_head(-8.0, h, 0.0),
            r.on_head(8.0, h, 0.0),
            1.2,
            1.2,
            RUST,
        );
        c.inside(&m);
        art(c, r.on_head(0.0, h - 1.4, 0.0), &["yy", "yy"]);
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, a: Arm, hand: Option<Point>) {
        let from = r.at(side * (r.body.rx - 1.0), r.body.h + 2.4);
        let q = match (a, hand) {
            (Arm::Rest, _) => return,
            (Arm::Point, _) => r.at(17.0, 9.6),
            // Above the ears, or nobody would see them.
            (Arm::Up | Arm::Wave(_), Some(q)) => shift(q, side * 3.6, -1.0),
            (_, Some(q)) => q,
            _ => r.at(side * 9.2, 8.6),
        };
        c.limb(from, q, 1.4, 1.4, Tones::BELLY);
        let tap = matches!(a, Arm::Tap(_));
        pompom(c, q, if tap { 3.8 } else { 2.5 * size(r.pose, 3.0) });
        if tap {
            c.blob(q.0, q.1 + 0.6, 1.8, 1.5, 2.0, 0.0, Tones::flat(BLUSH));
        }
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let end = if r.pose.curl {
            r.at(-18.0, 4.6)
        } else {
            r.at(-14.0 + r.pose.sway * 1.4, 7.4)
        };
        let mut t = Canvas::new();
        t.limb(r.at(-4.0, 6.0), end, 1.4, 1.2, Tones::BELLY);
        pompom(&mut t, end, 3.4 * size(r.pose, 5.0));
        c.under(&t);
    }
    pet(
        "boucle",
        Colors {
            line: 0x483141,
            base: 0xd9afc4,
            shade: 0xb189a9,
            light: 0xf1c9d4,
            belly: 0xfdf0f2,
            belly_shade: 0xeeceda,
            accent: 0x7b4f7d,
            accent_shade: 0x522e67,
            extra: 0xf2c14e,
        },
        Critter {
            head: part(10.0, 7.8, 2.2, 18.4),
            body: part(6.6, 6.0, 2.2, 8.4),
            ears: Ears::None,
            belly: None,
            head_shape: Some(face),
            body_shape: Some(body),
            face: Face {
                nose: Nose::Triangle,
                eye: (4, 4),
                eye_at: (4.4, -0.6),
                mouth_h: -4.8,
                blush: false,
                ..FACE
            },
            arm_shape: Some(arm),
            foot: (3.5, 2.8),
            foot_x: 4.6,
            snack: Snack::Cookie,
            job: Job::Paint,
            behind: Some(tail),
            front: Some(finish),
            ..Critter::default()
        },
        0,
        |_| {},
        Clip::new("fluffup", false, 10, 110, |i, _| Pose {
            // Shakes itself from nose to tail and every pompom pops.
            fill: [0.0, 0.2, 0.4, 0.6, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0][i],
            lean: [0.0, 2.5, -2.5, 2.5, -2.5, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [0.94, 1.0, 1.0, 1.0, 1.0, 1.04, 1.04, 1.0, 0.92, 1.0][i],
            sway: [0.0, -1.0, 1.0, -1.0, 1.0, 0.0, 0.5, -0.5, 0.0, 0.0][i],
            eyes: match i {
                0..=4 => Eyes::Closed,
                5 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0..=4 => Mouth::Flat,
                5 => Mouth::Oh,
                8 | 9 => Mouth::Smile,
                _ => Mouth::Laugh,
            },
            arms: if (5..8).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            fx: if (5..8).contains(&i) {
                Fx::Sparkle(i as u8 - 5)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(7, 420), (9, 300)]),
    )
}

// Felpa: a lop rabbit whose ears reach the floor, so she uses them as sleeves.

fn felpa() -> Pet {
    fn ear(c: &mut Canvas, r: &Rig, s: f32, arm: Arm) {
        let p = r.pose;
        let swing = p.sway * 0.8;
        let root = r.on_head(s * 3.6, 8.0, 0.0);
        let crown = r.on_head(s * 8.6, 12.0 + p.ears * 0.6, 0.0);
        let side = r.on_head(s * 14.0, 3.0, 0.0);
        let (mid, tip) = match arm {
            _ if p.curl => (side, r.on_head(s * 15.0, -6.0, 0.0)),
            Arm::Up => (
                r.on_head(s * 11.0, 9.0, 0.0),
                r.on_head(s * 16.0, 13.0, 0.0),
            ),
            Arm::Wave(k) => (
                r.on_head(s * 12.0, 7.0, 0.0),
                r.on_head(s * (17.0 + k * 1.5), 10.0 - k.abs(), 0.0),
            ),
            Arm::Point => (
                r.on_head(s * 12.0, 4.0, 0.0),
                r.on_head(s * 19.0, -1.0, 0.0),
            ),
            Arm::Out => (side, r.at(s * 18.0, 12.0)),
            Arm::Mouth => (side, r.on_head(s * 7.6, -8.6, 0.8)),
            Arm::Hold => (side, r.at(s * 9.4, r.body.h - 3.4)),
            Arm::Tap(h) => (side, r.at(s * 13.0, r.head.h - 6.0 - h * 4.0)),
            _ => (
                side,
                r.at(
                    s * (13.0 + p.ears.max(0.0)) + swing,
                    5.4 + (p.step * s).max(0.0) * 1.6,
                ),
            ),
        };
        let mut e = Canvas::new();
        let end = if matches!(arm, Arm::Tap(_)) { 5.0 } else { 4.3 };
        e.curve(
            &[root, crown, mid, tip],
            2.3,
            end,
            Tones::flat(ACCENT_SHADE),
        );
        let mut lit = Canvas::new();
        let up = |q: Point| shift(q, -0.6, -0.7);
        lit.curve(
            &[up(root), up(crown), up(mid), up(tip)],
            1.8,
            end - 0.5,
            Tones::flat(ACCENT),
        );
        e.inside(&lit);
        let mut m = Canvas::new();
        let inner = |q: Point| shift(q, -s * 1.6, 0.2);
        m.limb(
            inner(mix(mid, tip, 0.35)),
            inner(tip),
            0.9,
            1.8,
            Tones::flat(BLUSH),
        );
        e.inside(&m);
        trim(&mut e);
        c.over(&e, Edge::Line(LINE));
    }
    fn bow(c: &mut Canvas, r: &Rig, tied: bool) {
        let neck = r.head.h - r.head.ry - 1.0;
        for s in [-1.0f32, 1.0] {
            let pts = [
                r.on_head(s * 5.0, 8.6, 0.0),
                r.on_head(s * 13.0, 2.0, 0.0),
                r.on_head(s * 9.4, -8.0, 0.0),
                r.at(
                    if tied { 0.0 } else { -s * 7.0 },
                    neck - if tied { 0.0 } else { 4.0 },
                ),
            ];
            let mut e = Canvas::new();
            e.curve(&pts, 2.8, 2.6, RUST);
            c.over(&e, Edge::Line(LINE));
        }
        if tied {
            for s in [-1.0f32, 1.0] {
                let mut e = Canvas::new();
                e.limb(
                    r.at(s * 1.0, neck),
                    r.at(s * 4.6, neck - 6.4),
                    1.6,
                    2.2,
                    RUST,
                );
                let k = r.pose.sway * 0.8;
                let (x, y) = r.at(s * 7.0, neck + 0.6 + s * k);
                e.blob(x, y, 5.6, 4.2, 2.0, s * -0.35, RUST);
                e.blob(x + s * 0.8, y, 2.8, 1.9, 2.0, s * -0.35, Tones::flat(BLUSH));
                c.over(&e, Edge::Line(LINE));
            }
            let mut k = Canvas::new();
            let (x, y) = r.at(0.0, neck);
            k.blob(x, y, 2.6, 2.6, 2.6, 0.0, RUST);
            c.over(&k, Edge::Line(LINE));
        }
    }
    fn ears(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let p = r.pose;
        if p.fill > 0.0 {
            bow(c, r, p.fill > 0.5);
        } else {
            ear(c, r, -1.0, p.arms.0);
            ear(c, r, 1.0, p.arms.1);
        }
    }
    fn marks(c: &mut Canvas, r: &Rig) {
        spot(c, r, 0.0, -5.2, 6.4, 4.4, BELLY);
        // Two front teeth, under the smile.
        art(c, r.on_head(0.0, -6.2, 1.2), &["ww", "ww"]);
    }
    pet(
        "felpa",
        Colors {
            line: 0x4c3226,
            base: 0xd0ab92,
            shade: 0xb18270,
            light: 0xe1c6ab,
            belly: 0xfff3e8,
            belly_shade: 0xf2d2bd,
            accent: 0x9c6b58,
            accent_shade: 0x7d443d,
            extra: 0x86bd62,
        },
        Critter {
            head: part(12.8, 10.4, 2.1, 21.0),
            body: part(10.0, 8.2, 2.2, 9.6),
            ears: Ears::None,
            belly: Some((6.4, 5.6, 8.6)),
            face: Face {
                eye_at: (5.2, 0.4),
                mouth_h: -4.0,
                ..FACE
            },
            foot: (3.4, 1.9),
            foot_tones: Tones::BELLY,
            arm: 0.0,
            snack: Snack::Carrot,
            job: Job::Seedling,
            marks: Some(marks),
            front: Some(ears),
            ..Critter::default()
        },
        0,
        // Less of a turn, so that no ear covers an eye.
        |p| {
            p.turn *= 0.25;
            p.stretch = p.stretch.max(0.9);
        },
        // Crosses her ears, pulls, and wears them as a bow.
        Clip::new("earbow", false, 9, 170, |i, _| Pose {
            fill: [0.0, 0.3, 0.3, 0.8, 0.8, 0.8, 0.8, 0.3, 0.0][i],
            arms: if i == 0 {
                (Arm::Hold, Arm::Hold)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            stretch: [1.0, 0.97, 0.9, 1.08, 1.0, 1.0, 1.0, 0.97, 1.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, 2.0, 2.0, -2.0, 0.0, 0.0][i],
            sway: [0.0, 0.0, 0.0, 1.0, 0.0, -1.0, 1.0, 0.0, 1.0][i],
            look: (0, i32::from(i < 2)),
            eyes: match i {
                2 => Eyes::Closed,
                3..=6 => Eyes::Happy,
                7 => Eyes::Wide,
                _ => Eyes::Open,
            },
            mouth: match i {
                0..=2 => Mouth::Small,
                3..=6 => Mouth::Laugh,
                7 => Mouth::Oh,
                _ => Mouth::Smile,
            },
            fx: if (3..=6).contains(&i) {
                Fx::Sparkle(i as u8 - 3)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(6, 420), (8, 300)]),
    )
}

// Zanco: a jerboa, a ball on stilts with a paintbrush for a tail.

fn zanco() -> Pet {
    fn legs(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let s = p.sway;
        // Its tail first: long, thin and with a two-tone tassel.
        let end = if p.curl {
            r.at(-18.0, 9.0)
        } else if p.fill > 0.0 {
            r.at(-18.0, 17.0 + p.fill * 4.0)
        } else {
            r.at(-18.0 + s * 1.6, 29.0 + p.ears)
        };
        let mut t = Canvas::new();
        t.curve(
            &[
                r.at(-7.0, if p.curl { 3.0 } else { 16.0 }),
                r.at(-14.0, if p.curl { 2.0 } else { 10.0 }),
                mix(r.at(-20.0 + s, 9.0), end, 0.4),
                end,
            ],
            1.1,
            1.0,
            Tones::flat(SHADE),
        );
        let rot = -0.2 + s * 0.2;
        t.blob(end.0, end.1 - 2.6, 3.2, 4.8, 1.8, rot, RUST);
        let mut m = Canvas::new();
        m.blob(
            end.0 + rot * 4.0,
            end.1 - 6.6,
            3.6,
            3.0,
            2.0,
            0.0,
            Tones::flat(WHITE),
        );
        t.inside(&m);
        c.over(&t, Edge::Melt);
        if p.curl {
            return;
        }
        for side in [-1.0f32, 1.0] {
            let swing = p.step * side;
            let hip = r.at(side * 4.0, 14.0);
            // Planted feet stay on the ground while the ball bounces over them.
            let floor = if p.hang {
                hip.1 + 13.0
            } else {
                GROUND + p.dy.min(0.0)
            } - 1.4
                - swing.max(0.0) * 3.0;
            let ankle = (hip.0 - side * 0.2 + swing * 4.0, floor - 0.8);
            let knee = (
                (hip.0 + ankle.0) * 0.5 + side * (3.6 - p.hang as i32 as f32 * 2.0),
                (hip.1 + ankle.1) * 0.5 - 0.6,
            );
            c.limb(hip, knee, 2.4, 1.6, FUR);
            c.limb(knee, ankle, 1.5, 1.4, FUR);
            c.limb(
                ankle,
                (ankle.0 + side * 3.6 + p.turn, floor),
                1.5,
                1.6,
                Tones::BELLY,
            );
        }
    }
    fn marks(c: &mut Canvas, r: &Rig) {
        spot(c, r, 0.0, -7.0, 7.6, 5.4, BELLY);
        for (s, arm) in [(-1.0f32, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if arm == Arm::Rest && !r.pose.curl {
                let mut h = Canvas::new();
                let (a, b) = (r.on_head(s * 7.4, -6.6, 0.4), r.on_head(s * 3.4, -8.0, 0.6));
                h.limb(a, b, 1.4, 1.3, Tones::flat(BASE));
                c.over(&h, Edge::Line(SHADE));
            }
        }
    }
    fn tick(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        dark_stars(c, r.pose);
        let n = (r.pose.fill * 3.0).round();
        if n < 1.0 {
            return;
        }
        let mut m = Canvas::new();
        let (a, b, d) = ((3.0, 8.6), (5.8, 11.8), (11.0, 4.0));
        m.limb(a, b, 1.3, 1.3, Tones::flat(GOLD));
        if n > 1.0 {
            m.limb(b, mix(b, d, (n - 1.0) * 0.5), 1.3, 1.3, Tones::flat(GOLD));
        }
        c.over(&m, Edge::Line(LINE));
    }
    pet(
        "zanco",
        Colors {
            line: 0x50310a,
            base: 0xf0c27c,
            shade: 0xd89351,
            light: 0xfae1a0,
            belly: 0xfffaef,
            belly_shade: 0xeedbc1,
            accent: 0x6b4f8a,
            accent_shade: 0x3f2f72,
            extra: 0x7fb866,
        },
        Critter {
            head: part(11.0, 9.8, 2.1, 21.5),
            body: part(6.0, 3.0, 2.0, 14.8),
            ears: Ears::Long(2.8, 11.0, 5.6),
            belly: None,
            face: Face {
                eye: (5, 6),
                eye_at: (5.0, 1.0),
                mouth_h: -3.4,
                ..FACE
            },
            foot: (0.0, 0.0),
            arm: 1.5,
            snack: Snack::Seed,
            job: Job::Blocks,
            behind: Some(legs),
            marks: Some(marks),
            front: Some(tick),
            ..Critter::default()
        },
        0,
        |p| {
            p.turn *= 0.6;
            if p.sit {
                p.dy += 7.0;
            }
        },
        // Three bounces, each one higher; at the top of the last one, a tick in the air.
        Clip::new("tasseltick", false, 10, 110, |i, _| Pose {
            dy: [6.0, 0.0, 7.0, -2.0, 8.0, -3.0, -4.0, -4.0, 6.0, 0.0][i],
            stretch: [0.95, 1.0, 0.92, 1.04, 0.88, 1.06, 1.04, 1.0, 0.9, 1.0][i],
            hang: matches!(i, 3 | 5..=7),
            fill: [0.0, 0.0, 0.0, 0.0, 0.0, 0.3, 0.6, 1.0, 1.0, 1.0][i],
            sway: [0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, -1.0, 0.0, 0.5][i],
            ears: [-0.5, 0.5, -0.8, 0.8, -1.0, 1.0, 1.0, 0.5, -0.6, 0.3][i],
            eyes: if i < 5 { Eyes::Open } else { Eyes::Happy },
            mouth: if i < 5 { Mouth::Small } else { Mouth::Laugh },
            arms: if (5..8).contains(&i) {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            ..Pose::default()
        })
        .hold(&[(7, 260), (9, 420)]),
    )
}

// Brezo: a jackalope whose antlers flower as you work.

fn brezo() -> Pet {
    /// Where each flower opens, in order.
    const TIPS: [(f32, f32); 6] = [
        (-11.4, 21.0),
        (17.0, 16.6),
        (-16.6, 10.0),
        (11.4, 21.0),
        (-17.0, 16.6),
        (16.6, 10.0),
    ];
    fn antlers(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let at = |x: f32, h: f32| r.on_head(s * x, h, -0.2);
            let beam = [at(8.0, 6.0), at(10.0, 12.0), at(11.4, 20.6)];
            c.curve(&beam, 1.5, 1.2, Tones::flat(ACCENT));
            c.limb(
                at(10.4, 13.6),
                at(16.6, 16.4),
                1.2,
                1.1,
                Tones::flat(ACCENT),
            );
            c.limb(at(9.0, 9.4), at(16.0, 10.0), 1.2, 1.1, Tones::flat(ACCENT));
            let mut e = Canvas::new();
            let (x, y) = r.on_head(s * 3.2, 14.0 + r.pose.ears * 0.8, -0.2);
            let rot = s * (0.1 - r.pose.ears * 0.1) + r.pose.sway * 0.05;
            e.blob(x, y, 2.6, 7.4, 2.3, rot, FUR);
            e.blob(x, y + 0.6, 1.2, 4.8, 2.0, rot, Tones::flat(BELLY));
            c.over(&e, Edge::Line(SHADE));
        }
    }
    fn flowers(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let p = r.pose;
        let n = (2.0 + p.fill * 4.0).round() as usize;
        for &(x, h) in TIPS.iter().take(n) {
            let mut m = Canvas::new();
            art(
                &mut m,
                r.on_head(x, h, -0.2),
                &[" pp ", "pypp", "pppp", " pp "],
            );
            c.over(&m, Edge::Melt);
        }
        if p.fill > 1.0 {
            let k = (p.fill - 1.0) * 10.0;
            for (x, y) in [(5.0, 16.0), (43.0, 20.0), (39.0, 11.0)] {
                art(c, (x + wave(k * 0.3) * 1.6, y + k * 3.6), &["ppp", "pp "]);
            }
        }
    }
    fn marks(c: &mut Canvas, r: &Rig) {
        spot(c, r, 0.0, -5.2, 5.6, 4.0, BELLY);
    }
    let clip = |id: &'static str, fill: f32| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    let mut brezo = pet(
        "brezo",
        Colors {
            line: 0x452a44,
            base: 0xc58fb4,
            shade: 0x9a6b9e,
            light: 0xdea8c0,
            belly: 0xfbe9f3,
            belly_shade: 0xeac7de,
            accent: 0x8f6242,
            accent_shade: 0x723a24,
            extra: 0x7fae5c,
        },
        Critter {
            head: part(12.0, 9.6, 2.1, 19.4),
            body: part(7.8, 7.4, 2.2, 9.0),
            ears: Ears::None,
            belly: Some((5.0, 5.2, 8.6)),
            face: Face {
                eye_at: (5.6, 0.0),
                ..FACE
            },
            foot: (3.8, 1.9),
            foot_x: 4.2,
            foot_tones: Tones::BELLY,
            snack: Snack::Leaf,
            job: Job::Seedling,
            behind: Some(antlers),
            marks: Some(marks),
            front: Some(flowers),
            ..Critter::default()
        },
        0,
        |_| {},
        // One flower after another, a sneeze, and petals.
        Clip::new("antlerbloom", false, 10, 150, |i, _| Pose {
            fill: [-0.5, -0.25, 0.0, 0.25, 0.5, 0.75, 1.0, 1.1, 1.3, 1.5][i],
            look: (0, if i < 7 { -1 } else { 0 }),
            head: (0.0, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 2.0, 1.0, 0.0][i]),
            stretch: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.06, 0.88, 0.95, 1.0][i],
            sway: [0.0, 0.5, 0.0, -0.5, 0.0, 0.5, 0.0, 0.0, 0.0, 0.0][i],
            ears: [0.0, 0.3, 0.3, 0.6, 0.6, 0.6, 1.0, -1.0, 0.0, 0.4][i],
            eyes: match i {
                0..=5 => Eyes::Open,
                6 | 7 => Eyes::Closed,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0..=5 => Mouth::Small,
                6 => Mouth::Oh,
                7 => Mouth::Flat,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(6, 260), (9, 480)]),
    );
    brezo.extra = vec![clip("idle_half", 0.5), clip("idle_full", 1.0)];
    brezo
}

// Tronqui: a koala that never lets go of its own little log.

fn tronqui() -> Pet {
    fn log(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let mut m = Canvas::new();
        if p.curl {
            m.limb(r.at(-18.0, 4.0), r.at(17.0, 4.0), 3.8, 3.8, RUST);
            let (x, y) = r.at(18.4, 4.0);
            m.blob(x, y, 2.6, 3.8, 2.0, 0.0, Tones::flat(BELLY));
            m.blob(x, y, 1.2, 1.8, 2.0, 0.0, Tones::flat(ACCENT));
        } else {
            // Sliding down it, the log stays where it is.
            let dy = if p.fill > 0.0 { p.dy } else { 0.0 };
            let a = shift(r.at(6.0, 1.0), 0.0, -dy);
            let b = shift(a, p.lean, -37.0 * p.stretch.min(1.0));
            m.poly(
                &[
                    shift(a, -4.6, 1.0),
                    shift(b, -4.6, 0.0),
                    shift(b, 4.6, 0.0),
                    shift(a, 4.6, 1.0),
                ],
                ACCENT,
            );
            m.poly(
                &[
                    shift(a, 2.4, 1.0),
                    shift(b, 2.4, 0.0),
                    shift(b, 4.6, 0.0),
                    shift(a, 4.6, 1.0),
                ],
                ACCENT_SHADE,
            );
            m.blob(b.0, b.1, 4.6, 2.4, 2.0, 0.0, Tones::flat(BELLY));
            m.blob(b.0, b.1, 1.8, 1.0, 2.0, 0.0, Tones::flat(ACCENT));
            art(&mut m, shift(b, -6.4, 3.6), &["gg  ", "ggg ", " ggg"]);
        }
        c.over(&m, Edge::Line(LINE));
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(
            x,
            y,
            r.w(r.body.rx),
            r.body.ry * r.pose.stretch,
            2.2,
            0.0,
            FUR,
        );
        log(c, r);
        // Feet around the log.
        for (x, k) in [(0.8f32, 1.0f32), (11.6, -1.0)] {
            let mut f = Canvas::new();
            let (x, y) = r.at(x, 2.6 + (r.pose.step * k).max(0.0) * 1.6);
            f.blob(x, y, 2.9, 2.3, 2.0, 0.0, FUR);
            c.over(&f, Edge::Line(LINE));
        }
    }
    fn hug(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        let from = r.at(side * (r.body.rx - 1.4), r.body.h + 3.4);
        match (arm, hand) {
            (Arm::Rest | Arm::Hip, _) | (_, None) => {
                if side < 0.0 {
                    c.limb(from, r.at(1.8, 8.8), 2.2, 2.2, FUR);
                } else {
                    c.limb(r.at(11.4, 11.0), r.at(11.0, 8.6), 2.1, 2.1, FUR);
                }
            }
            // Below the ears, or it would look like a second pair.
            (Arm::Up, _) => reach(c, arm, from, r.at(side * 17.4, 17.6), 2.3, BASE),
            (Arm::Wave(k), _) => reach(c, arm, from, r.at(side * 17.6, 16.4 + k * 2.4), 2.3, BASE),
            (_, Some(q)) => reach(c, arm, from, q, 2.3, BASE),
        }
    }
    fn ears(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let mut e = Canvas::new();
            let q = r.on_head(s * 12.6, 6.0 + r.pose.ears, -0.2);
            tuft(
                &mut e,
                shift(q, s * 3.0, 0.0),
                s * 1.9,
                5.0,
                &[-0.6, 0.2],
                BASE,
            );
            e.blob(q.0, q.1, 6.0, 5.8, 2.0, 0.0, FUR);
            e.blob(q.0 + s * 0.6, q.1 + 0.8, 3.4, 3.4, 2.0, 0.0, Tones::BELLY);
            c.over(&e, Edge::Line(SHADE));
        }
        if r.pose.curl {
            log(c, r);
        }
    }
    fn nose(c: &mut Canvas, r: &Rig) {
        spot(c, r, 0.0, -7.0, 5.0, 3.0, BELLY);
        art(
            c,
            r.on_head(0.0, -1.0, 1.2),
            &[" ## ", "#w##", "####", "####", " ## "],
        );
    }
    pet(
        "tronqui",
        Colors {
            line: 0x323748,
            base: 0x9aa5b8,
            shade: 0x797f97,
            light: 0xb0becc,
            belly: 0xeef1f6,
            belly_shade: 0xc9d6eb,
            accent: 0xa9714b,
            accent_shade: 0x8c472e,
            extra: 0x7fbf7a,
        },
        Critter {
            head: part(13.2, 9.8, 2.2, 21.6),
            body: part(8.8, 7.6, 2.2, 9.6),
            ears: Ears::None,
            belly: None,
            body_shape: Some(body),
            face: Face {
                nose: Nose::None,
                eye: (3, 4),
                eye_at: (6.4, 1.0),
                mouth_h: -5.6,
                ..FACE
            },
            arm_shape: Some(hug),
            foot: (0.0, 0.0),
            snack: Snack::Leaf,
            job: Job::Book,
            behind: Some(ears),
            marks: Some(nose),
            front: Some(finish),
            ..Critter::default()
        },
        0,
        |_| {},
        // Nods off, slides down the log, and climbs back in two pulls.
        Clip::new("logslide", false, 10, 170, |i, _| Pose {
            fill: 1.0,
            dy: [-3.0, -5.0, -5.0, -3.0, -1.0, 0.0, 0.0, -3.0, -5.0, 0.0][i],
            stretch: [1.06, 1.0, 1.0, 1.0, 1.0, 0.9, 0.96, 1.06, 1.0, 1.0][i],
            head: (0.0, [0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0][i]),
            step: [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, 0.0][i],
            eyes: match i {
                2..=5 => Eyes::Closed,
                6 => Eyes::Wink,
                8 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: [
                Mouth::Small,
                Mouth::Smile,
                Mouth::Small,
                Mouth::Oh,
                Mouth::Small,
                Mouth::Flat,
                Mouth::Flat,
                Mouth::Small,
                Mouth::Smile,
                Mouth::Smile,
            ][i],
            ears: [0.0, 0.0, -0.6, -0.8, -0.8, -1.0, 0.4, 0.4, 0.6, 0.0][i],
            fx: if (2..5).contains(&i) {
                Fx::Zzz(i as u8 - 1)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(2, 340), (5, 340), (6, 340), (9, 300)]),
    )
}

// Meloso: a sun bear with a sunrise on its chest.

fn meloso() -> Pet {
    fn chest(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(x, y, r.w(r.body.rx), r.body.ry * p.stretch, 2.6, 0.0, FUR);
        let mut sun = Canvas::new();
        // The horizon is the line where the belly begins; the sun comes up from behind it.
        // At the end of the session it is whole, round and just below the chin.
        let up = p.fill.clamp(0.0, 1.0);
        let size = 4.4 - up * 1.2;
        let horizon = 7.0 - up * 1.4;
        let (sx, sy) = r.at(p.turn * 1.5, horizon + 0.4 + up * 3.6);
        for i in -5..=5 {
            let len = size + 3.0 - up * 0.4;
            tuft(
                &mut sun,
                (sx, sy),
                i as f32 * 0.62,
                len,
                &[0.0],
                ACCENT_SHADE,
            );
        }
        sun.blob(sx, sy, size, size, 2.0, 0.0, Tones::flat(ACCENT));
        let ground = r.at(0.0, horizon).1.round() as i32;
        sun.cut_below(ground);
        c.inside(&sun);
        let mut sky = Canvas::new();
        sky.blob(
            sx,
            r.at(0.0, 7.0).1,
            r.w(8.0),
            5.4 * p.stretch,
            2.4,
            0.0,
            Tones::BELLY,
        );
        for y in 0..ground {
            for x in 0..CELL as i32 {
                sky.set(x, y, 0);
            }
        }
        c.inside(&sky);
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<Point>) {
        let from = r.at(side * (r.body.rx - 1.6), r.body.h + 5.0);
        let to = match (arm, hand) {
            (Arm::Rest | Arm::Hip, _) | (_, None) => r.at(side * (r.body.rx + 1.6), 5.4),
            (_, Some(q)) => q,
        };
        if arm != Arm::Mouth {
            c.limb(from, to, 2.4, 2.7, FUR);
        }
        let big = if matches!(arm, Arm::Tap(_)) { 3.8 } else { 2.7 };
        c.blob(to.0, to.1, big, big, 2.0, 0.0, FUR);
        let rows: &[&str] = match arm {
            Arm::Rest | Arm::Hip => &["B B B"],
            Arm::Tap(_) => &[" pp ", "pppp"],
            _ => return,
        };
        let q = if big > 3.0 { to } else { shift(to, 0.0, 2.4) };
        let mut claws = Canvas::new();
        art(&mut claws, q, rows);
        c.inside(&claws);
    }
    fn ears(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * 11.6, 5.0 + r.pose.ears, -0.3);
            c.blob(x, y, 2.6, 2.6, 2.0, 0.0, FUR);
            c.blob(x + s * 0.3, y + 0.3, 1.2, 1.2, 2.0, 0.0, Tones::flat(BELLY));
        }
    }
    fn tongue(c: &mut Canvas, r: &Rig) {
        close_gaps(c);
        let p = r.pose;
        let step = (-p.fill * 10.0).round() as i32;
        let mouth = r.on_head(1.0, -6.4, 1.2);
        if step <= 0 {
            if matches!(p.mouth, Mouth::Smile) && p.prop == Prop::None && !p.curl {
                art(c, shift(mouth, 1.0, 0.6), &["pp", "pp", "rp"]);
            }
            return;
        }
        let drop = (41.0, 11.0);
        if step < 7 {
            let mut d = Canvas::new();
            art(&mut d, drop, &[" yy ", " yy ", "yyyy", "ywyy", " yy "]);
            c.over(&d, Edge::Line(LINE));
        }
        let tip = match step {
            1 => (30.0, 32.0),
            2 => (39.0, 25.0),
            3 => (45.0, 19.0),
            4 => (36.0, 24.0),
            5 => (35.0, 12.0),
            6 => (40.0, 14.0),
            _ => (32.0, 27.0),
        };
        let mut t = Canvas::new();
        let bend = shift(mix(mouth, tip, 0.5), 2.0, 5.0);
        t.curve(&[mouth, bend, tip], 1.2, 1.5, Tones(BLUSH, HEART, BLUSH));
        c.over(&t, Edge::Line(LINE));
    }
    let clip = |id: &'static str, fill: f32| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    let mut meloso = pet(
        "meloso",
        Colors {
            line: 0x372019,
            base: 0xaa8878,
            shade: 0x8b6158,
            light: 0xbca28f,
            belly: 0xf8dcae,
            belly_shade: 0xe8bb8f,
            accent: 0xffc53d,
            accent_shade: 0xe5951b,
            extra: 0x8ab45c,
        },
        Critter {
            head: part(12.4, 9.2, 2.4, 24.4),
            body: part(11.2, 9.0, 2.6, 10.6),
            ears: Ears::None,
            belly: None,
            body_shape: Some(chest),
            face: Face {
                nose: Nose::Wide,
                eye: (3, 4),
                eye_at: (6.8, 1.8),
                mouth_h: -4.6,
                muzzle: Some((6.6, 4.6, -3.8)),
                ..FACE
            },
            arm_shape: Some(arm),
            foot: (4.0, 2.0),
            foot_x: 5.4,
            snack: Snack::Berry,
            job: Job::Seedling,
            behind: Some(ears),
            front: Some(tongue),
            ..Critter::default()
        },
        0,
        |_| {},
        // An endless tongue after a drop of honey: miss, miss, got it.
        Clip::new("honeyreach", false, 10, 160, |i, _| Pose {
            fill: [-0.1, -0.2, -0.3, -0.4, -0.5, -0.4, -0.6, -0.7, 0.0, 0.0][i],
            look: (
                [1, 1, 1, 0, 1, 1, 1, 0, 0, 0][i],
                if i < 7 { -1 } else { 0 },
            ),
            turn: if i < 8 { 0.4 } else { 0.0 },
            mouth: match i {
                8 => Mouth::Chew,
                9 => Mouth::Smile,
                _ => Mouth::Small,
            },
            eyes: match i {
                3 | 5 => Eyes::Worried,
                6 => Eyes::Wide,
                7 => Eyes::Closed,
                8 => Eyes::Star,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            stretch: [0.97, 1.0, 1.04, 0.96, 1.04, 0.96, 1.06, 0.95, 1.0, 1.0][i],
            fx: if i == 8 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(8, 380), (9, 380)]),
    );
    meloso.extra = vec![clip("idle_half", 0.5), clip("idle_full", 1.0)];
    meloso
}

// Dado: a cube-shaped wombat that is also a die.

fn dado() -> Pet {
    fn cube(c: &mut Canvas, r: &Rig) {
        let k = r.pose.stretch;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (w, tall) = (r.w(r.head.rx), r.head.ry * k);
        c.blob(x, y, w, tall, 4.6, 0.0, Tones::flat(BASE));
        // Seen a little from above and from its left: a light top and a flank in the shade.
        let mut m = Canvas::new();
        let (top, side) = (y - tall + 7.4 * k, x + w - 6.0);
        m.poly(
            &[(side, 0.0), (48.0, 0.0), (48.0, 48.0), (side, 48.0)],
            SHADE,
        );
        m.poly(&[(0.0, 0.0), (48.0, 0.0), (48.0, top), (0.0, top)], LIGHT);
        c.inside(&m);
        let dots = if r.pose.fill >= 0.9 {
            &[(0.0, 9.6)][..]
        } else {
            &[
                (-6.5, 11.0),
                (6.5, 11.0),
                (0.0, 9.4),
                (-6.5, 7.8),
                (6.5, 7.8),
            ][..]
        };
        for &(px, h) in dots {
            art(c, r.on_head(px, h * k, 0.0), &["AAA", "AAA"]);
        }
        for h in [2.6, -1.8, -6.2] {
            art(c, (side + 3.0, y - h * k), &["AA", "AA"]);
        }
        for s in [-1.0f32, 1.0] {
            let mut e = Canvas::new();
            let q = r.on_head(s * 12.0, 13.4 * tall / r.head.ry + r.pose.ears * 0.8, 0.0);
            e.blob(q.0, q.1, 2.6, 2.8, 1.8, s * 0.4, FUR);
            e.blob(q.0, q.1 + 0.4, 1.2, 1.4, 2.0, 0.0, Tones::flat(BLUSH));
            trim(&mut e);
            c.over(&e, Edge::Line(SHADE));
        }
    }
    fn roll(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if p.fill <= 0.0 || p.fill >= 0.9 {
            return;
        }
        // The whole wombat turned by code, resting on its lowest corner.
        let a = p.fill * TAU / 0.8;
        let mid = (24.0 + p.dx, GROUND + p.dy - 12.4 - 2.8 * sin(2.0 * a).abs());
        let at = |x: f32, y: f32| shift(mid, x * cos(a) - y * sin(a), x * sin(a) + y * cos(a));
        let part = |c: &mut Canvas, x: f32, y: f32, rx: f32, ry: f32, n: f32, color: u8| {
            let q = at(x, y);
            c.blob(q.0, q.1, rx, ry, n, a, Tones::flat(color));
        };
        *c = Canvas::new();
        for s in [-1.0, 1.0] {
            part(c, s * 9.6, -11.6, 2.8, 2.8, 2.0, BASE);
            part(c, s * 7.6, 11.6, 3.2, 2.4, 2.0, SHADE);
        }
        part(c, 0.0, 0.0, 12.6, 12.0, 4.6, BASE);
        let mut m = Canvas::new();
        part(&mut m, 0.0, -9.6, 14.0, 3.8, 6.0, LIGHT);
        part(&mut m, 0.0, 6.0, 5.6, 3.6, 2.0, BELLY);
        c.inside(&m);
        for s in [-1.0, 1.0] {
            part(c, s * 6.6, -9.0, 1.5, 1.2, 2.0, ACCENT_SHADE);
            part(c, s * 6.0, 0.4, 2.1, 0.8, 2.0, LINE);
        }
        part(c, 0.0, -9.0, 1.5, 1.2, 2.0, ACCENT_SHADE);
        part(c, 0.0, 4.6, 2.6, 1.5, 2.0, LINE);
    }
    pet(
        "dado",
        Colors {
            line: 0x3c263b,
            base: 0xb48aa6,
            shade: 0x8b668d,
            light: 0xcca3b4,
            belly: 0xf3e0dc,
            belly_shade: 0xe7bdbe,
            accent: 0x6d4a5c,
            accent_shade: 0x4a2944,
            extra: 0x93b85e,
        },
        Critter {
            single: true,
            head: part(14.4, 13.0, 4.0, 15.4),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            head_shape: Some(cube),
            face: Face {
                nose: Nose::Wide,
                eye: (3, 4),
                eye_at: (6.4, 0.0),
                mouth_h: -6.0,
                muzzle: Some((5.6, 3.8, -5.4)),
                ..FACE
            },
            arm_shape: Some(paws),
            foot: (3.6, 2.2),
            foot_x: 8.4,
            foot_tones: Tones(SHADE, SHADE, SHADE),
            snack: Snack::Carrot,
            job: Job::Blocks,
            front: Some(roll),
            ..Critter::default()
        },
        5,
        |p| {
            p.turn = p.turn * 0.6 - 0.9;
            p.stretch = p.stretch.max(0.85);
        },
        // Rolls like a die and always lands on one: one thing first.
        Clip::new("diceroll", false, 10, 90, |i, _| Pose {
            fill: [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 1.0, 1.0][i],
            dx: [0.0, -4.0, -3.0, -1.0, 1.0, 3.0, 4.0, 3.0, 0.0, 0.0][i],
            dy: [0.0, -1.0, -3.0, -4.0, -3.0, -1.0, 0.0, -1.0, 0.0, 0.0][i],
            stretch: [0.86, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.86, 1.0][i],
            eyes: match i {
                0 => Eyes::Closed,
                8 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            mouth: if i == 9 { Mouth::Laugh } else { Mouth::Flat },
            ears: if i == 9 { 1.0 } else { -0.5 },
            fx: match i {
                8 => Fx::Dust(1),
                9 => Fx::Sparkle(1),
                _ => Fx::None,
            },
            ..Pose::default()
        })
        .hold(&[(0, 220), (9, 500)]),
    )
}
