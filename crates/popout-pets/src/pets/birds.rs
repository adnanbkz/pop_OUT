//! Birds, water animals, frogs and turtles.

use crate::canvas::{ink::*, Canvas, Edge, Tones, WearSpot, CELL, GROUND, MID};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{self, put, Job, Snack};
use crate::math::wave;
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);
/// A mouth this low is outside the picture: the beak is drawn apart.
const OWN: f32 = -80.0;

pub fn pets() -> Vec<Pet> {
    vec![
        husmo(),
        copo(),
        miga(),
        plumon(),
        gambette(),
        zueco(),
        skerry(),
        faltri(),
        ornito(),
        quillo(),
        croqueta(),
        vitral(),
        ovillo(),
        tortita(),
    ]
}

/// A critter that adapts each pose to its own body, or adds something to the finished picture.
struct Show {
    critter: Critter,
    act: fn(&Critter, &Pose) -> Canvas,
    halo: Halo,
}

/// Where hearts, notes and sleep letters float: these heads are not always in the middle.
struct Halo {
    x: f32,
    half: f32,
    /// Height of the head's top, awake and asleep.
    top: f32,
    asleep: f32,
}

const fn halo(x: f32, half: f32, top: f32, asleep: f32) -> Halo {
    Halo {
        x,
        half,
        top,
        asleep,
    }
}

impl Model for Show {
    fn draw(&self, p: &Pose) -> Canvas {
        let mut c = (self.act)(&self.critter, &Pose { fx: Fx::None, ..*p });
        let h = &self.halo;
        let top = if p.curl { h.asleep } else { h.top };
        let y = GROUND + p.dy + p.head.1 - top * p.stretch;
        let (x, half) = match p.fx {
            // Dust starts behind the whole body, paper falls around it.
            Fx::Dust(_) => (0.0, 17.0),
            Fx::Confetti(_) => (0.0, h.half),
            _ => (h.x, h.half),
        };
        let x = (MID + p.dx + x).round() as i32;
        fx::draw(&mut c, p.fx, x, y.round() as i32, half as i32);
        c
    }
}

fn pet(
    id: &'static str,
    colors: Colors,
    critter: Critter,
    act: fn(&Critter, &Pose) -> Canvas,
    halo: Halo,
    signature: Clip,
) -> Pet {
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(Show { critter, act, halo }),
        signature,
        extra: vec![],
    }
}

/// Lights a silhouette made of several shapes as if it were one, from the top left.
fn light(c: &mut Canvas, x: f32, y: f32, rx: f32, ry: f32) {
    for py in 0..CELL as i32 {
        for px in 0..CELL as i32 {
            if c.get(px, py) == BASE {
                let l = (py as f32 + 0.5 - y) / ry * 0.8 + (px as f32 + 0.5 - x) / rx * 0.45;
                if l > 0.62 {
                    c.set(px, py, SHADE);
                } else if l < -0.66 {
                    c.set(px, py, LIGHT);
                }
            }
        }
    }
}

/// Thin bird legs with flat feet: they step, hang, and stick out in front of a bird that sits.
fn legs(c: &mut Canvas, r: &Rig, xs: [f32; 2], top: f32, w: f32, foot: f32, t: Tones) {
    let p = r.pose;
    if p.curl {
        return;
    }
    for (x, side) in xs.into_iter().zip([-1.0f32, 1.0]) {
        let step = p.step * side;
        let hip = r.at(x, top);
        let floor = r.at(0.0, 0.0).1;
        let y = if p.hang {
            floor + 1.6 - step.max(0.0)
        } else if p.step != 0.0 {
            GROUND + p.dy.max(0.0) - step.max(0.0) * 2.6
        } else {
            floor
        };
        // Long legs do not dangle out of the picture.
        let y = if p.cut < CELL as i32 { y } else { y.min(45.4) };
        let fx = hip.0 + step * 1.8 + if p.sit { side * 2.0 } else { 0.0 };
        if !p.sit {
            c.limb(hip, (fx, y - 1.2), w, w, t);
        }
        let long = if p.hang { foot * 0.7 } else { foot };
        c.blob(fx + 0.8, y - 1.2, long, 1.4, 2.6, 0.0, t);
    }
}

/// A wing: folded from `from` to `rest`, or stretched towards the hand.
fn flap(
    c: &mut Canvas,
    arm: Arm,
    hand: Option<(f32, f32)>,
    from: (f32, f32),
    rest: (f32, f32),
    w: (f32, f32),
    t: Tones,
) {
    // A wide bird must fit on both sides at once.
    let hand = hand.map(|q| (q.0.clamp(3.6, CELL as f32 - 3.6), q.1));
    match (arm, hand) {
        (Arm::Hold | Arm::Mouth, Some(q)) => c.blob(q.0, q.1, w.1 + 0.6, w.1 + 0.2, 2.0, 0.0, t),
        (Arm::Rest | Arm::Hip, _) | (_, None) => c.limb(from, rest, w.0, w.1, t),
        (_, Some(q)) => c.limb(from, q, w.0 * 0.95, w.1, t),
    }
}

/// Where a wing tip goes: to the food when it eats, which is at `bite` on the head.
fn to_mouth(
    r: &Rig,
    side: f32,
    arm: Arm,
    hand: Option<(f32, f32)>,
    bite: (f32, f32),
) -> Option<(f32, f32)> {
    match arm {
        Arm::Mouth => Some(r.on_head(bite.0 + side * 5.0, bite.1 - 3.6, 1.0)),
        // Low, so that a tap never hides the face.
        Arm::Tap(h) => Some(r.at(side * 16.0, 16.0 - h * 4.0)),
        _ => hand,
    }
}

/// The same for a bird whose head is off-centre: `high` is how far a raised wing gets.
fn spread(r: &Rig, arm: Arm, hand: Option<(f32, f32)>, high: (f32, f32)) -> Option<(f32, f32)> {
    let (x, h) = high;
    match arm {
        Arm::Up => Some(r.at(x, h)),
        Arm::Wave(s) => Some(r.at(x, h - 3.0 + s * 3.0)),
        Arm::Point => Some(r.at(x + 1.0, h - 9.0)),
        Arm::Out => Some(r.at(x, h - 11.0)),
        Arm::Tap(t) => Some(r.at(x - 2.0, h - 12.0 - t * 4.0)),
        _ => hand,
    }
}

/// Birds without paws eat with the whole wing, all the way from the shoulder.
fn whole(arm: Arm) -> Arm {
    if arm == Arm::Mouth {
        Arm::Out
    } else {
        arm
    }
}

/// Low, wide pets come up more when they peek, or nobody would see them, and
/// flatten less, or they would not fit.
fn low(p: &Pose) -> Pose {
    let hidden = p.cut < CELL as i32 && p.dy > 0.0;
    Pose {
        dy: if hidden { p.dy * 0.7 } else { p.dy },
        stretch: p.stretch.max(0.88),
        ..*p
    }
}

/// The food, hanging from a mouth of its own at `bite` on the head.
fn food(c: &mut Canvas, r: &Rig, snack: Snack, bite: (f32, f32)) {
    if let Prop::Food(bites) = r.pose.prop {
        let (x, y) = r.on_head(bite.0, bite.1, 1.0);
        snack.draw(c, x.round() as i32 - 3, y.round() as i32, bites);
    }
}

/// How far round a step is, 0..1, for things that roll along while walking.
fn stride(p: &Pose) -> f32 {
    if p.step >= 0.0 {
        (1.0 - p.sway) / 4.0
    } else {
        (3.0 + p.sway) / 4.0
    }
}

fn open(p: &Pose) -> bool {
    matches!(p.mouth, Mouth::Oh | Mouth::Laugh)
}

// Husmo: a kiwi that reads the ground with the tip of its beak.

/// Where the beak ends: on the floor, unless it is used to point, tap or cheer.
fn husmo_tip(r: &Rig) -> (f32, f32) {
    let p = r.pose;
    match p.arms.1 {
        // Raised, it passes just under the eye.
        Arm::Point => r.on_head(17.0, -3.4, 0.0),
        Arm::Up => r.on_head(16.0, 0.4, 0.0),
        Arm::Wave(s) => r.on_head(16.0, -3.4 + s * 3.4, 0.0),
        Arm::Tap(h) => r.on_head(15.0, -7.0 - h * 5.0, 0.0),
        Arm::Out => r.on_head(14.0, -9.0, 0.0),
        _ if p.curl => (r.on_head(17.0, 0.0, 0.0).0, GROUND - 1.4),
        _ if p.fill > 0.0 => (9.0 + p.fill * 26.0, GROUND - 0.6),
        _ => (r.on_head(8.6, 0.0, 0.5).0, r.at(0.0, 0.6).1),
    }
}

fn husmo() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (bx, by) = if p.curl {
            r.at(-6.0, 9.6)
        } else {
            r.at(-4.0, if p.sit { 12.0 } else { 16.4 })
        };
        let (rx, ry) = (r.w(13.4), 10.4 * p.stretch);
        c.blob(bx, by, rx, ry, 2.1, 0.0, Tones::flat(BASE));
        c.limb((bx + 2.0, by), (x, y), 9.4, 9.4, Tones::flat(BASE));
        c.blob(x, y, r.head.rx, r.head.ry, 2.1, 0.0, Tones::flat(BASE));
        light(c, bx + 4.0, by - 4.0, 18.0, 17.0);
        // A ragged hem of loose feathers.
        for k in [-10.5f32, -6.5, -2.5, 1.5, 5.5] {
            let u = k / rx;
            let edge = by + ry * (1.0 - u * u).max(0.0).sqrt();
            c.poly(
                &[
                    (bx + k - 2.4, edge - 2.0),
                    (bx + k + 2.4, edge - 1.4),
                    (bx + k - 1.8, edge + 2.4),
                ],
                SHADE,
            );
        }
        // Hair in slanted rows.
        for (k, h) in [
            (-9.0, 3.4),
            (-4.0, 4.6),
            (-11.0, -1.6),
            (-6.0, -0.4),
            (-1.0, 0.6),
            (-3.4, -5.0),
            (1.6, -4.0),
        ] {
            let (hx, hy) = ((bx + k) as i32, (by - h) as i32);
            for i in 0..3 {
                if c.get(hx - i, hy + i) == BASE {
                    c.set(hx - i, hy + i, SHADE);
                }
            }
        }
        // A paler face.
        let mut m = Canvas::new();
        let (x, y) = r.on_head(0.0, -0.6, 0.9);
        m.blob(x, y, 8.6, 6.4, 2.2, 0.0, Tones::flat(LIGHT));
        c.inside(&m);
    }
    fn feet(c: &mut Canvas, r: &Rig) {
        legs(c, r, [-8.0, 0.0], 9.0, 1.0, 3.2, Tones::ACCENT);
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (a, b) = (r.on_head(0.9, -3.0, 1.0), husmo_tip(r));
        let mid = if b.1 < a.1 + 4.0 {
            (a.0 + 7.0, a.1 + 1.0)
        } else {
            ((a.0 + b.0) * 0.5 + 1.4, (a.1 + b.1) * 0.5 - 1.6)
        };
        m.curve(&[a, mid, b], 1.7, 0.7, Tones::ACCENT);
        c.over(&m, Edge::Line(LINE));
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.5;
        q.head.0 += if p.curl { 6.0 } else { 7.0 };
        if p.sit {
            q.head.1 += 5.0;
        }
        if p.fill > 0.0 {
            q.head.0 += p.fill * 7.0 - 6.0;
        }
        let bites = match p.prop {
            Prop::Food(b) => Some(i32::from(b)),
            _ => None,
        };
        let mut c = k.draw(&q);
        if let Some(b) = bites {
            // No hands: the berry waits on the floor, under the beak.
            k.snack.draw(&mut c, 38 - b, 38, b as u8);
        }
        // The line its beak draws: moving dots while it walks, a whole path in its own clip.
        let dots: Vec<i32> = if p.fill > 0.0 {
            (0..7)
                .map(|i| 8 + i * 4)
                .filter(|&x| (x as f32) < 8.0 + p.fill * 26.0)
                .collect()
        } else if p.step != 0.0 && p.turn > 0.5 {
            let roll = (stride(p) * 5.0) as i32;
            (0..6).map(|i| 34 - i * 5 - roll).collect()
        } else {
            vec![]
        };
        for x in dots {
            put(&mut c, x, 45, &["gg", "gg"]);
        }
        if p.fill > 0.8 {
            put(
                &mut c,
                38,
                39,
                &[
                    "###    ", "#gg##  ", "#gggg# ", "#ggggg#", "#gggg# ", "#gg##  ", "###    ",
                ],
            );
        }
        c
    }
    pet(
        "husmo",
        Colors {
            line: 0x372105,
            base: 0xa98a5a,
            shade: 0x8f6133,
            light: 0xb6a578,
            belly: 0xe9d7ac,
            belly_shade: 0xd6b88a,
            accent: 0xf6c9a0,
            accent_shade: 0xd99d7b,
            extra: 0x7fae5a,
        },
        Critter {
            single: true,
            head: part(10.6, 9.6, 2.1, 25.4),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.0, 1.6),
                mouth_h: OWN,
                ..FACE
            },
            arm: 0.0,
            foot: (0.0, 0.0),
            snack: Snack::Berry,
            job: Job::Book,
            head_shape: Some(body),
            behind: Some(feet),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(7.0, 10.0, 35.0, 17.0),
        // Sniffs across the floor; the dotted line behind its beak ends in an arrow.
        Clip::new("beaktrail", false, 10, 120, |i, _| Pose {
            fill: [0.0, 0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.9, 0.9][i],
            head: (0.0, (i % 2) as f32),
            turn: [0.0, -0.8, -0.8, -0.4, 0.0, 0.4, 0.8, 0.8, 0.0, 0.0][i],
            look: ([0, -1, -1, 0, 0, 1, 1, 1, 0, 0][i], i32::from(i < 8)),
            eyes: if i >= 8 { Eyes::Happy } else { Eyes::Open },
            dx: -4.0,
            ..Pose::default()
        })
        .hold(&[(0, 200), (9, 500)]),
    )
}

// Copo: a snowball with a tail as straight as a lollipop stick.

/// One of the two small visitors.
fn copo_friend(c: &mut Canvas, x: f32, y: f32, side: f32, flying: bool) {
    let mut m = Canvas::new();
    let (a, b) = ((x + side * 2.0, y - 2.0), (x + side * 7.0, y - 9.0));
    m.limb(a, b, 1.0, 1.0, Tones::flat(ACCENT));
    if flying {
        m.limb(
            (x, y),
            (x + side * 6.6, y - 0.6),
            1.6,
            1.1,
            Tones::flat(ACCENT),
        );
    }
    m.blob(x, y, 5.6, 5.4, 2.0, 0.0, Tones::BODY);
    c.over(&m, Edge::Line(LINE));
    copo_face(c, x, y, !flying);
}

/// The visitors' faces: two dots and a beak.
fn copo_face(c: &mut Canvas, x: f32, y: f32, asleep: bool) {
    let (x, y) = (x.round() as i32, y.round() as i32);
    if asleep {
        put(c, x - 4, y - 1, &["##   ##", "   A   "]);
    } else {
        put(c, x - 3, y - 2, &["#    #", "#    #", "  AA  "]);
    }
}

fn copo() -> Pet {
    fn together(p: &Pose) -> bool {
        (0.35..0.75).contains(&p.fill)
    }
    fn tail(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway * 0.9;
        let a = r.on_head(-6.0, 6.0, 0.0);
        let b = r.on_head(-20.0 + s, 20.4 + s, 0.0);
        c.poly(
            &[
                (a.0 - 1.9, a.1 + 1.9),
                (b.0 - 1.9, b.1 + 1.9),
                (b.0 + 1.9, b.1 - 1.9),
                (a.0 + 1.9, a.1 - 1.9),
            ],
            ACCENT,
        );
        let mut edge = Canvas::new();
        edge.poly(
            &[
                (a.0 - 2.4, a.1 + 2.4),
                (b.0 - 2.4, b.1 + 2.4),
                (b.0 - 0.8, b.1 + 0.8),
                (a.0 - 0.8, a.1 + 0.8),
            ],
            LIGHT,
        );
        c.inside(&edge);
    }
    fn ball(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx), r.head.ry * r.pose.stretch);
        if together(r.pose) {
            for s in [-1.0f32, 1.0] {
                c.blob(
                    x + s * 12.4,
                    y + ry * 0.2,
                    9.4,
                    ry * 0.76,
                    2.1,
                    0.0,
                    Tones::flat(BASE),
                );
            }
            c.blob(x, y, 12.4, ry * 0.96, 2.1, 0.0, Tones::flat(BASE));
            light(c, x, y, 21.0, ry);
        } else {
            c.blob(x, y, rx, ry, 2.0, 0.0, Tones::BODY);
        }
        // Pink underneath, as if it had sat on something warm.
        let mut m = Canvas::new();
        m.blob(
            x,
            y + ry * 0.98,
            rx * 0.86,
            ry * 0.42,
            2.0,
            0.0,
            Tones::BELLY,
        );
        c.inside(&m);
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if together(r.pose) {
            return;
        }
        let tap = matches!(arm, Arm::Tap(_));
        let from = r.on_head(side * 12.0, if tap { -5.0 } else { 1.0 }, 0.0);
        let rest = r.on_head(side * 14.2, -5.6 + r.pose.sway.abs() * 0.5, 0.0);
        let hand = match arm {
            Arm::Tap(h) => Some(r.at(side * 18.0, 9.0 - h * 4.0)),
            _ => to_mouth(r, side, arm, hand, (0.0, -4.4)),
        };
        flap(c, arm, hand, from, rest, (2.8, 1.8), Tones::ACCENT);
    }
    fn front(c: &mut Canvas, r: &Rig) {
        let f = r.pose.fill;
        food(c, r, Snack::Seed, (0.0, -4.4));
        let (x, y) = r.on_head(0.0, -1.8, 1.2);
        let (bx, by) = (x.round() as i32, y.round() as i32);
        put(c, bx - 1, by, &["AA", "AA"]);
        if open(r.pose) {
            put(c, bx - 1, by + 2, &["rr"]);
        }
        if together(r.pose) {
            for s in [-1.0f32, 1.0] {
                let (x, y) = r.on_head(s * 15.0, -1.6, 0.0);
                copo_face(c, x, y, true);
            }
        } else if f > 0.0 {
            // Down from the sky, and back to it.
            // One arrives after the other, and they leave the same way.
            let i = (f * 10.0).round() as usize;
            let left = [0.0, 0.0, 30.0, 6.0, 0.0, 0.0, 0.0, 0.0, 24.0, 0.0][i];
            let right = [0.0, 32.0, 16.0, 6.0, 0.0, 0.0, 0.0, 0.0, 6.0, 32.0][i];
            for (s, h) in [(-1.0f32, left), (1.0, right)] {
                if h > 0.0 {
                    copo_friend(c, MID + s * 15.4, GROUND - h, s, h > 6.0);
                }
            }
        }
    }
    fn feet(c: &mut Canvas, r: &Rig) {
        tail(c, r);
        legs(c, r, [-4.0, 4.0], 5.0, 0.6, 1.5, Tones::flat(ACCENT_SHADE));
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        k.draw(&Pose {
            dx: p.dx + if p.fill > 0.0 { 0.0 } else { 3.5 },
            ..low(p)
        })
    }
    pet(
        "copo",
        Colors {
            line: 0x393748,
            base: 0xe4e2f0,
            shade: 0xbcb9d9,
            light: 0xfbf9ff,
            belly: 0xf9ccd2,
            belly_shade: 0xdfaec0,
            accent: 0x565a80,
            accent_shade: 0x3d3660,
            extra: 0x9ad0e8,
        },
        Critter {
            single: true,
            head: part(14.0, 13.6, 2.0, 17.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (6.0, 0.6),
                mouth_h: OWN,
                ..FACE
            },
            arm_shape: Some(wing),
            arm_tones: Tones::ACCENT,
            foot: (0.0, 0.0),
            snack: Snack::Seed,
            job: Job::Blocks,
            head_shape: Some(ball),
            behind: Some(feet),
            front: Some(front),
            ..Critter::default()
        },
        act,
        halo(3.5, 14.0, 31.0, 22.0),
        // Two friends land, the three become one long warm snowball, and they leave again.
        Clip::new("huddle", false, 10, 150, |i, _| Pose {
            fill: [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9][i],
            stretch: [1.0, 1.0, 0.98, 0.94, 0.9, 1.0, 1.12, 1.08, 0.96, 1.0][i],
            eyes: if (4..8).contains(&i) {
                Eyes::Closed
            } else {
                Eyes::Open
            },
            look: (0, if (3..8).contains(&i) { 0 } else { -1 }),
            fx: if (5..8).contains(&i) {
                Fx::Hearts(i as u8 - 3)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(6, 320), (7, 320)]),
    )
}

// Miga: a plump pigeon whose neck changes colour as it struts.

fn miga() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let down = if p.sit || p.curl { 5.0 } else { 0.0 };
        legs(c, r, [-4.0, 4.0], 8.0, 1.0, 2.8, Tones::flat(BLUSH));
        let mut b = Canvas::new();
        // The tail: three feathers in a short fan.
        for (h, len, t) in [
            (8.0f32, 18.4, SHADE),
            (15.0, 18.0, SHADE),
            (11.4, 19.4, BASE),
        ] {
            b.limb(
                r.at(-9.0, 13.0 - down),
                r.at(-len, h - down + p.sway * 0.8),
                2.2,
                1.9,
                Tones(t, SHADE, t),
            );
        }
        let (x, y) = r.at(0.0, 14.8 - down);
        let mut chest = Canvas::new();
        chest.blob(
            x,
            y,
            r.w(13.4),
            9.8 * p.stretch,
            2.1,
            -0.25,
            Tones::flat(BASE),
        );
        // The neck, with its two scalloped bands.
        let (hx, hy) = r.on_head(0.0, 0.0, 0.0);
        chest.limb(
            (x + 5.0, y - 2.0),
            (hx, hy + 3.0),
            8.2,
            6.4,
            Tones::flat(BASE),
        );
        light(&mut chest, x + 2.0, y - 2.0, 15.0, 12.0);
        let flip = p.sway > 0.3 || p.turn < 0.0;
        for (k, col) in [
            (13.0f32, if flip { ACCENT } else { EXTRA }),
            (10.0, if flip { EXTRA } else { ACCENT }),
        ] {
            let mut m = Canvas::new();
            let (x, y) = (hx.round() as i32, (hy + k).round() as i32);
            for i in -14i32..14 {
                let deep = i32::from(matches!(i.rem_euclid(4), 1 | 2));
                for j in -2..=deep {
                    m.set(x + i, y + j, col);
                }
            }
            chest.inside(&m);
        }
        b.over(&chest, Edge::Line(SHADE));
        c.over(&b, Edge::Melt);
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let down = if r.pose.sit { 5.0 } else { 0.0 };
        let still = matches!(arm, Arm::Rest | Arm::Hip);
        if still || matches!(arm, Arm::Mouth | Arm::Hold) {
            if side < 0.0 {
                let (x, y) = r.at(-4.6, 13.8 - down);
                c.blob(x, y, 8.6, 5.4, 2.1, 0.12, Tones(LIGHT, BASE, LIGHT));
                let mut bars = Canvas::new();
                for k in [-5.0f32, -0.6] {
                    bars.limb(
                        (x + k + 1.0, y - 1.4),
                        (x + k - 1.4, y + 6.0),
                        1.0,
                        1.0,
                        Tones::flat(SHADE),
                    );
                }
                c.inside(&bars);
            }
            if still {
                return;
            }
        }
        let from = r.at(side * 8.0, 17.0 - down);
        let hand = to_mouth(r, side, arm, hand, (0.4, -4.6));
        let high = if side < 0.0 {
            (-14.0, 28.0)
        } else {
            (20.0, 33.0)
        };
        let hand = spread(r, arm, hand, high);
        flap(
            c,
            arm,
            hand,
            from,
            from,
            (3.4, 1.8),
            Tones(LIGHT, SHADE, LIGHT),
        );
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        food(c, r, Snack::Seed, (0.4, -4.6));
        let (x, y) = r.on_head(0.4, -2.2, 1.2);
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 2, y - 1, &[" ww ", "pppp", " pp "]);
        if open(r.pose) {
            put(c, x - 1, y + 1, &["rr", "pp"]);
        }
        // The crumb: found far away, then pushed to you.
        let f = (r.pose.fill * 10.0).round() as i32;
        match f {
            1..=7 => put(c, 40, 40, &[" yy", "yyy", "yy "]),
            8 => put(c, 38, 41, &[" yy ", "ywyy", "yyyy"]),
            9 => put(
                c,
                33,
                40,
                &[" yyyy ", "ywyyyy", "yyyydy", "ydyyyy", " yyyy "],
            ),
            _ => {}
        }
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.25;
        q.head.0 += if p.curl { 6.0 } else { 7.0 };
        if p.sit {
            q.head.1 += 5.0;
        }
        if p.step != 0.0 && !p.hang {
            q.head.0 += p.sway * 1.6;
        }
        k.draw(&q)
    }
    pet(
        "miga",
        Colors {
            line: 0x303a4a,
            base: 0x9db0c4,
            shade: 0x7b89a4,
            light: 0xb4c9d7,
            belly: 0xe2e9f0,
            belly_shade: 0xbbcfe4,
            accent: 0x5fb58e,
            accent_shade: 0x04917b,
            extra: 0xb77fc4,
        },
        Critter {
            single: true,
            head: part(9.8, 8.8, 2.1, 31.4),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.0, 1.0),
                mouth_h: OWN,
                ..FACE
            },
            arm_shape: Some(wing),
            foot: (0.0, 0.0),
            snack: Snack::Seed,
            job: Job::Notes,
            behind: Some(body),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(7.0, 10.0, 40.0, 17.0),
        // Three proud steps, a crumb, a long look, and a push towards you.
        Clip::new("headbob", false, 10, 130, |i, _| Pose {
            fill: [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9][i],
            dx: [-3.0, -3.0, -2.0, -2.0, -1.0, 0.0, 0.0, -1.0, 0.0, -1.0][i],
            step: [0.8, -0.8, 0.8, -0.8, 0.8, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            sway: [1.0, -1.0, 1.0, -1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            head: (
                [2.0, -2.0, 2.0, -2.0, 2.0, 0.0, 1.0, 3.0, 1.0, 0.0][i],
                [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 4.0, 13.0, 13.0, 0.0][i],
            ),
            look: (
                [1, 1, 1, 1, 1, 1, 1, 0, 0, 0][i],
                i32::from((5..9).contains(&i)),
            ),
            turn: [0.8, 0.8, 0.8, 0.8, 0.8, 0.6, 0.6, 0.4, 0.0, 0.0][i],
            eyes: match i {
                5 | 6 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            ..Pose::default()
        })
        .hold(&[(5, 260), (6, 260), (9, 500)]),
    )
}

// Plumon: a penguin chick in a coat of down that never has a clean edge.

/// Loose down: every few pixels, one hair sticks out of the outline.
fn fluff(c: &mut Canvas, x: i32, y: i32) {
    let src = c.clone();
    for py in 0..GROUND as i32 {
        for px in 0..CELL as i32 {
            if src.get(px, py) != 0 || (px - x + 60 + (py - y + 60) * 2) % 3 != 0 {
                continue;
            }
            let near = [(1, 0), (-1, 0), (0, 1), (0, -1)]
                .into_iter()
                .map(|(a, b)| src.get(px + a, py + b))
                .find(|&k| k != 0);
            if let Some(k) = near {
                c.set(px, py, k);
            }
        }
    }
}

fn plumon() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (bx, by) = if p.curl {
            r.at(-4.0, 8.6)
        } else {
            r.at(0.0, 13.4)
        };
        let (rx, ry) = if p.curl { (13.0, 8.6) } else { (12.6, 12.0) };
        c.blob(bx, by, r.w(rx), ry * p.stretch, 2.1, 0.0, Tones::flat(BASE));
        c.blob(x, y, r.w(r.head.rx), r.head.ry, 2.1, 0.0, Tones::flat(BASE));
        light(c, (x + bx) * 0.5, by - 4.0, 15.0, 19.0);
        if p.curl {
            // On its belly: feet out behind, a flipper along the side.
            for h in [3.0, 7.0] {
                let (fx, fy) = r.at(-16.6, h);
                let mut f = Canvas::new();
                f.blob(fx, fy, 3.0, 1.6, 2.2, -0.3, Tones::ACCENT);
                c.under(&f);
            }
        }
        fluff(c, bx.round() as i32, by.round() as i32);
    }
    fn mask(c: &mut Canvas, r: &Rig) {
        // The dark cap, then the pale face, whose two ovals leave a point over the beak.
        let mut cap = Canvas::new();
        let (x, y) = r.on_head(0.0, 1.0, 0.3);
        cap.blob(
            x,
            y,
            r.w(r.head.rx + 1.0),
            r.head.ry + 1.4,
            2.1,
            0.0,
            Tones::ACCENT,
        );
        for py in (y + 4.0) as i32..CELL as i32 {
            for px in 0..CELL as i32 {
                cap.set(px, py, 0);
            }
        }
        c.inside(&cap);
        let mut m = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * 4.8, -1.0, 0.9);
            m.blob(x, y, 5.4, 5.8, 2.1, 0.0, Tones::flat(BELLY));
        }
        c.inside(&m);
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        food(c, r, Snack::Fish, (0.0, -4.6));
        let (x, y) = r.on_head(0.0, -2.4, 1.2);
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 2, y - 1, &[" AA ", "AggA", " AA "]);
        if open(r.pose) {
            put(c, x - 1, y + 1, &["rr", "AA"]);
        }
        if r.pose.fill > 0.6 {
            // Snow it picked up on the way.
            let (x, y) = r.on_head(0.0, r.head.ry, 0.0);
            let (x, y) = (x.round() as i32, y.round() as i32);
            put(
                c,
                x - 6,
                y - 3,
                &[
                    "    www     ",
                    "  wwwwwww   ",
                    " wwwwwwwww  ",
                    "wwwwwwwwwwwb",
                    " wwbwwwwwbb ",
                    "  bb bwbb   ",
                ],
            );
        }
    }
    fn flipper(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 9.0, 18.0);
        let rest = r.at(side * 16.6, 11.0 + r.pose.sway);
        let hand = to_mouth(r, side, arm, hand, (0.0, -4.6));
        flap(c, arm, hand, from, rest, (2.8, 1.6), Tones::BODY);
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.6;
        if p.curl {
            q.head.0 += 6.0;
        }
        k.draw(&q)
    }
    pet(
        "plumon",
        Colors {
            line: 0x46352b,
            base: 0xc0b4ab,
            shade: 0xa9897b,
            light: 0xd5cdc4,
            belly: 0xfdf9f1,
            belly_shade: 0xeddac4,
            accent: 0x4a4f63,
            accent_shade: 0x2f2d44,
            extra: 0xf2b26a,
        },
        Critter {
            single: true,
            head: part(11.4, 10.0, 2.1, 29.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.4, -0.4),
                mouth_h: OWN,
                ..FACE
            },
            arm_shape: Some(flipper),
            foot: (0.0, 0.0),
            snack: Snack::Fish,
            job: Job::Abacus,
            head_shape: Some(body),
            behind: Some(|c, r| legs(c, r, [-5.0, 5.0], 4.0, 1.4, 3.6, Tones::ACCENT)),
            marks: Some(mask),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(0.0, 12.0, 39.0, 18.0),
        // Flops down, slides across on its belly and stands up with snow on its beak.
        Clip::new("bellyslide", false, 10, 120, |i, _| {
            let down = (2..7).contains(&i);
            Pose {
                fill: i as f32 / 10.0,
                curl: down,
                dx: [-3.0, 0.0, -6.0, -3.0, 0.0, 3.0, 5.0, 0.0, 0.0, 0.0][i],
                lean: [0.0, 4.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, 0.0][i],
                stretch: [0.94, 1.04, 0.9, 1.0, 1.0, 1.0, 1.0, 0.92, 1.04, 1.0][i],
                arms: if i == 1 || i == 8 {
                    (Arm::Out, Arm::Out)
                } else {
                    (Arm::Rest, Arm::Rest)
                },
                eyes: match i {
                    0 | 1 | 8 => Eyes::Wide,
                    7 => Eyes::Closed,
                    _ => Eyes::Happy,
                },
                mouth: if down { Mouth::Laugh } else { Mouth::Smile },
                look: (0, i32::from(i != 8) - 1),
                fx: if down { Fx::Dust(i as u8) } else { Fx::None },
                ..Pose::default()
            }
        })
        .hold(&[(0, 200), (8, 320), (9, 500)]),
    )
}

// Gambette: a flamingo that stands on one leg and folds the other into a triangle.

fn gambette() -> Pet {
    /// Three feathers: wing and tail in one.
    fn feathers(c: &mut Canvas, r: &Rig, down: f32) {
        for (h, len, w) in [(12.4f32, 13.0, 1.6), (18.4, 15.6, 1.6), (15.4, 16.6, 2.0)] {
            c.limb(
                r.at(-1.0, 16.6 - down),
                r.at(-len, h - down + r.pose.sway * 0.7),
                2.2,
                w,
                Tones(ACCENT, ACCENT_SHADE, ACCENT),
            );
        }
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let down = if p.sit { 9.0 } else { 0.0 };
        let legs_t = Tones::flat(ACCENT);
        if p.step != 0.0 || p.hang || p.sit {
            legs(c, r, [-4.0, 1.0], 12.0, 0.8, 2.4, legs_t);
        } else {
            // The other leg takes its turn in the signature clip.
            let s = if p.fill > 0.4 { -1.0 } else { 1.0 };
            let x = -1.0 - s;
            let foot = r.at(x, 0.0);
            let foot = (foot.0, if p.dy > 5.0 { foot.1 } else { foot.1.min(45.4) });
            c.limb(r.at(x, 12.0), (foot.0, foot.1 - 1.0), 0.9, 0.9, legs_t);
            c.blob(foot.0 + 1.0, foot.1 - 1.0, 3.0, 1.1, 3.0, 0.0, legs_t);
            let knee = r.at(x + s * 9.4, 7.0);
            c.limb(r.at(x + s * 3.0, 12.0), knee, 0.9, 0.9, legs_t);
            c.limb(knee, r.at(x, 3.4), 0.9, 0.9, legs_t);
        }
        let mut b = Canvas::new();
        // The neck: a clear S from the chest to the back of the head.
        let pts = if p.curl {
            [
                r.at(3.0, 15.0),
                r.at(9.0, 17.0),
                r.at(12.0, 22.0),
                r.on_head(6.0, 2.0, 0.0),
                r.on_head(0.0, 0.0, 0.0),
            ]
        } else {
            [
                r.at(3.0, 15.0 - down),
                r.at(9.6, 20.0 - down),
                r.on_head(1.0, -10.4, 0.0),
                r.on_head(-5.6, -7.0, 0.0),
                r.on_head(-1.0, 0.0, 0.0),
            ]
        };
        b.curve(&pts, 2.6, 2.2, Tones::flat(BASE));
        let (x, y) = r.at(-2.6, 16.0 - down);
        let mut m = Canvas::new();
        m.blob(x, y, r.w(10.6), 6.2 * p.stretch, 2.1, -0.08, Tones::BODY);
        b.over(&m, Edge::Melt);
        if p.curl {
            let mut w = Canvas::new();
            feathers(&mut w, r, 0.0);
            b.over(&w, Edge::Line(SHADE));
        }
        c.over(&b, Edge::Line(SHADE));
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let down = if r.pose.sit { 9.0 } else { 0.0 };
        let still = matches!(arm, Arm::Rest | Arm::Hip);
        if still || matches!(arm, Arm::Mouth | Arm::Hold) {
            if side < 0.0 {
                feathers(c, r, down);
            }
            if still {
                return;
            }
        }
        let from = r.at(side * 6.0 - 2.0, 18.0 - down);
        let hand = to_mouth(r, side, arm, hand, (5.4, -8.6));
        let high = if side < 0.0 {
            (-14.0, 31.0)
        } else {
            (18.0, 32.0)
        };
        let hand = spread(r, arm, hand, high);
        flap(c, whole(arm), hand, from, from, (3.0, 1.6), Tones::ACCENT);
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        food(c, r, Snack::Seed, (5.4, -8.6));
        let pts = [
            r.on_head(1.0, -3.4, 1.0),
            r.on_head(6.0, -3.6, 1.0),
            r.on_head(8.4, -8.0, 1.0),
        ];
        m.curve(&pts, 2.0, 1.2, Tones::BELLY);
        let mut tip = Canvas::new();
        tip.blob(
            pts[2].0 + 0.4,
            pts[2].1,
            2.6,
            2.4,
            2.0,
            0.0,
            Tones::flat(LINE),
        );
        m.inside(&tip);
        c.over(&m, Edge::Line(SHADE));
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.4;
        q.head.0 += 4.0;
        if p.sit {
            q.head.1 += 9.0;
        }
        if p.curl {
            // It sleeps standing, with its head on its own back.
            q.head.0 = 0.0;
            q.head.1 -= 18.0;
        }
        k.draw(&q)
    }
    pet(
        "gambette",
        Colors {
            line: 0x582736,
            base: 0xff97a4,
            shade: 0xd86c94,
            light: 0xfec0bb,
            belly: 0xffe6e2,
            belly_shade: 0xf2c3c5,
            accent: 0xd63f68,
            accent_shade: 0xa41662,
            extra: 0x5fc1b8,
        },
        Critter {
            single: true,
            head: part(8.8, 7.8, 2.1, 34.2),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (4.6, 2.6),
                mouth_h: OWN,
                blush: false,
                ..FACE
            },
            arm_shape: Some(wing),
            arm_tones: Tones::ACCENT,
            foot: (0.0, 0.0),
            snack: Snack::Seed,
            job: Job::Paint,
            behind: Some(body),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(4.0, 9.0, 42.0, 32.0),
        // Wobbles, hops, swaps legs in the air and holds the pose.
        Clip::new("legswap", false, 8, 130, |i, _| Pose {
            fill: [0.0, 0.0, 0.0, 0.0, 0.5, 0.5, 0.5, 0.5][i],
            lean: [-2.0, 2.0, -3.0, 0.0, 0.0, 2.0, -1.0, 0.0][i],
            dy: [0.0, 0.0, 0.0, -3.0, -3.0, 0.0, 0.0, 0.0][i],
            hang: i == 3,
            stretch: [1.0, 0.98, 0.9, 1.02, 1.0, 0.9, 1.0, 1.0][i],
            arms: if (1..6).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: if i < 6 { Eyes::Wide } else { Eyes::Happy },
            ..Pose::default()
        })
        .hold(&[(7, 500)]),
    )
}

// Zueco: a shoebill whose beak is a painted wooden clog.

fn zueco() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let down = if p.sit {
            6.0
        } else if p.curl {
            7.0
        } else {
            0.0
        };
        legs(c, r, [-4.4, 3.6], 10.0, 1.0, 3.0, Tones::flat(SHADE));
        let mut b = Canvas::new();
        let (x, y) = r.at(-1.0, 16.0 - down);
        b.blob(
            x,
            y,
            r.w(10.4),
            9.0 * p.stretch,
            2.2,
            0.0,
            Tones::flat(BASE),
        );
        // Shoulders up to its ears.
        for s in [-1.0f32, 1.0] {
            let (a, d) = r.at(-1.0 + s * 8.0, 20.0 - down);
            b.blob(a, d, 5.4, 6.4 * p.stretch, 2.1, s * -0.2, Tones::flat(BASE));
        }
        light(&mut b, x, y, 14.0, 11.0);
        if !p.curl {
            let mut m = Canvas::new();
            let (x, y) = r.at(0.0, 12.0 - down);
            m.blob(x, y, 6.0, 6.0, 2.0, 0.0, Tones::BELLY);
            b.inside(&m);
        }
        c.over(&b, Edge::Melt);
        // The tuft at the nape.
        let mut t = Canvas::new();
        for (x, h) in [(-13.0f32, 11.4), (-15.0, 6.8)] {
            let root = r.on_head(-8.0, 5.0, 0.0);
            let tip = r.on_head(x + p.sway * 0.8, h, 0.0);
            t.limb(root, tip, 2.0, 0.6, Tones::flat(SHADE));
        }
        c.under(&t);
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let down = if r.pose.sit { 6.0 } else { 0.0 };
        let from = r.at(-1.0 + side * 10.0, 20.0 - down);
        let rest = r.at(-1.0 + side * 11.0, 10.4 - down + r.pose.sway.abs() * 0.6);
        let hand = to_mouth(r, side, arm, hand, (1.0, -12.6));
        flap(
            c,
            whole(arm),
            hand,
            from,
            rest,
            (3.2, 2.0),
            Tones(SHADE, SHADE, BASE),
        );
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        food(c, r, Snack::Fish, (1.0, -12.6));
        let gap = if open(p) { 2.0 } else { 0.0 };
        if gap > 0.0 {
            let mut jaw = Canvas::new();
            let (x, y) = r.on_head(1.0, -8.2 - gap, 1.0);
            jaw.blob(x, y, 7.6, 3.4, 2.6, 0.0, Tones::flat(ACCENT_SHADE));
            c.over(&jaw, Edge::Line(LINE));
        }
        let mut m = Canvas::new();
        let (x, y) = r.on_head(1.4, -6.0, 1.0);
        m.blob(
            x,
            y,
            9.6,
            4.8,
            3.0,
            0.0,
            Tones(ACCENT, ACCENT_SHADE, ACCENT),
        );
        // The toe of the clog turns up.
        m.poly(
            &[(x + 1.0, y - 4.4), (x + 12.4, y - 6.4), (x + 9.4, y + 2.0)],
            ACCENT,
        );
        c.over(&m, Edge::Line(LINE));
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 8, y + 1, &["A             A", " AAAAAAAAAAAAA "]);
        put(c, x - 7, y - 3, &["g g g", "ggggg", " ggg "]);
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.5;
        if p.sit {
            q.head.1 += 6.0;
        }
        if p.curl {
            q.head.1 -= 6.0;
        }
        let mut c = k.draw(&q);
        if p.fill > 0.0 {
            // Too fast to see: only the noise is left.
            put(
                &mut c,
                40,
                14,
                &["  w", " w ", "   ", "www", "   ", " w ", "  w"],
            );
            put(
                &mut c,
                5,
                14,
                &["w  ", " w ", "   ", "www", "   ", " w ", "w  "],
            );
        }
        c
    }
    pet(
        "zueco",
        Colors {
            line: 0x1b3541,
            base: 0x7ba4b0,
            shade: 0x557f94,
            light: 0x96bcc0,
            belly: 0xe1edf0,
            belly_shade: 0xb4d5e0,
            accent: 0xe3a45c,
            accent_shade: 0xca7535,
            extra: 0xc9583c,
        },
        Critter {
            single: true,
            head: part(11.4, 9.4, 2.2, 30.8),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.6, 3.4),
                mouth_h: OWN,
                blush: false,
                ..FACE
            },
            arm_shape: Some(wing),
            foot: (0.0, 0.0),
            snack: Snack::Fish,
            job: Job::Laptop,
            behind: Some(body),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(0.0, 12.0, 39.0, 22.0),
        // A long stare, a clatter too fast to see, and a deep, polite bow.
        Clip::new("clatter", false, 10, 80, |i, _| Pose {
            fill: if (3..7).contains(&i) {
                i as f32 / 10.0
            } else {
                0.0
            },
            eyes: match i {
                0 => Eyes::Open,
                1 | 2 => Eyes::Half,
                3..=6 => Eyes::Wide,
                _ => Eyes::Closed,
            },
            mouth: if i == 4 || i == 6 {
                Mouth::Oh
            } else {
                Mouth::Smile
            },
            head: (
                [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 2.0, 1.0][i],
                [0.0, 0.0, 1.0, 0.0, -1.0, 0.0, -1.0, 4.0, 9.0, 3.0][i],
            ),
            stretch: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.96, 0.92, 0.98][i],
            ..Pose::default()
        })
        .hold(&[(0, 400), (1, 400), (2, 500), (7, 160), (8, 600), (9, 200)]),
    )
}

// Skerry: a puffin with a big three-striped beak.

fn skerry() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (bx, by) = if p.curl {
            r.at(-4.0, 8.4)
        } else {
            r.at(-0.6, 14.4)
        };
        let (rx, ry) = if p.curl { (13.0, 8.4) } else { (11.0, 12.2) };
        c.blob(bx, by, r.w(rx), ry * p.stretch, 2.2, 0.0, Tones::flat(BASE));
        c.blob(x, y, r.w(r.head.rx), r.head.ry, 2.1, 0.0, Tones::flat(BASE));
        light(c, (x + bx) * 0.5, by - 4.0, 14.0, 19.0);
        if !p.curl {
            let mut m = Canvas::new();
            m.blob(
                bx + 1.0,
                by + 1.0,
                r.w(7.6),
                9.4 * p.stretch,
                2.1,
                0.0,
                Tones::BELLY,
            );
            c.inside(&m);
        }
    }
    fn cheeks(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        for s in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(s * 5.6 - 0.6, 0.6, 0.9);
            m.blob(x, y, 5.0, 6.4, 2.1, 0.0, Tones::flat(BELLY));
        }
        c.inside(&m);
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let at = |x: f32, h: f32| r.on_head(x, h - 1.4, 1.0);
        food(c, r, Snack::Fish, (6.4, -9.0));
        if p.fill > 0.55 {
            // Four fish, tidy, from the biggest to the smallest.
            const FISH: [&str; 12] = [
                "gbb", "gbb", "gbb", "gbb", "gbb", "gbb", "gbb", "gbb", "gbb", " b ", "bbb", "bbb",
            ];
            let (x, y) = at(-1.0, -5.0);
            for i in 0..4 {
                let mut f = Canvas::new();
                let x = x.round() as i32 + i * 4;
                put(&mut f, x, y.round() as i32, &FISH[i as usize * 2..]);
                c.over(&f, Edge::Line(LINE));
            }
        }
        let mut m = Canvas::new();
        m.poly(
            &[
                at(0.6, -0.2),
                at(5.0, 0.4),
                at(10.4, -2.0),
                at(14.0, -7.6),
                at(6.0, -8.8),
                at(1.0, -8.6),
                at(-0.8, -6.6),
                at(-0.8, -2.4),
            ],
            ACCENT,
        );
        // One stripe is lit, and the light moves with its mood.
        let lit = if p.sway < -0.4 {
            0.6
        } else if p.sway > 0.4 {
            8.6
        } else {
            4.6
        };
        let mut s = Canvas::new();
        s.limb(
            at(lit, 2.0),
            at(lit + 0.6, -11.0),
            1.5,
            1.5,
            Tones::flat(GOLD),
        );
        m.inside(&s);
        if open(p) {
            let mut gape = Canvas::new();
            gape.poly(&[at(2.0, -5.0), at(14.6, -4.0), at(14.6, -7.0)], HEART);
            m.inside(&gape);
        }
        c.over(&m, Edge::Line(LINE));
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 9.6, 19.0);
        let rest = r.at(side * 12.4, 10.0 + r.pose.sway.abs() * 0.6);
        let hand = to_mouth(r, side, arm, hand, (5.0, -9.6));
        flap(
            c,
            whole(arm),
            hand,
            from,
            rest,
            (2.8, 1.8),
            Tones(SHADE, SHADE, BASE),
        );
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.6;
        if p.curl {
            q.head.0 += 5.0;
        }
        let mut c = k.draw(&q);
        let phase = (p.fill * 10.0).round() as i32;
        if phase == 4 || phase == 5 {
            // Completely underwater: only the splash is left on screen.
            c.wear = WearSpot::Hidden;
        }
        match phase {
            3 => put(
                &mut c,
                8,
                39,
                &[
                    "b  b                    b  b",
                    " bbwbbbb          bbbbbwbb ",
                    "  bbbbbwwbbbbbbwwbbbbbbbb  ",
                ],
            ),
            4 => put(
                &mut c,
                11,
                30,
                &[
                    "     b        b      ",
                    "  b    b    b    b   ",
                    "   b   bb  bb   b    ",
                    "       bw  wb        ",
                    "   b   bwbbwb   b    ",
                    "    bb bwbbwb bb     ",
                    "     bbbwbbwbbb      ",
                    "  bbbbbwwbbwwbbbbb   ",
                    " bbwbbbbbbbbbbbbwbb  ",
                ],
            ),
            5 => put(
                &mut c,
                12,
                37,
                &[
                    "        w  b        ",
                    "     b    w         ",
                    "  bbbbbbbbbbbbbbb   ",
                    " bbwbbbbwwbbbbwbbb  ",
                ],
            ),
            6 => put(
                &mut c,
                7,
                40,
                &[
                    " b  b                    b  b",
                    "  bbwbb                bbwbb ",
                    "   bbbbwwbbbbbbbbbwwbbbbbb   ",
                ],
            ),
            _ => {}
        }
        c
    }
    pet(
        "skerry",
        Colors {
            line: 0x212540,
            base: 0x7d90bb,
            shade: 0x64689a,
            light: 0x8faacc,
            belly: 0xfbf9f2,
            belly_shade: 0xdfdfc5,
            accent: 0xff7a3c,
            accent_shade: 0xd64e3f,
            extra: 0xa9d6e6,
        },
        Critter {
            single: true,
            head: part(11.4, 10.2, 2.1, 29.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.6, 3.9),
                mouth_h: OWN,
                blush: false,
                ..FACE
            },
            arm_shape: Some(wing),
            foot: (0.0, 0.0),
            snack: Snack::Fish,
            job: Job::Letters,
            head_shape: Some(body),
            behind: Some(|c, r| legs(c, r, [-6.4, 5.6], 4.0, 1.4, 4.2, Tones::ACCENT)),
            marks: Some(cheeks),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(0.0, 12.0, 39.0, 19.0),
        // Dives through the floor and comes back with four fish sorted by size.
        Clip::new("fishrow", false, 10, 120, |i, _| Pose {
            fill: i as f32 / 10.0,
            dy: [0.0, 0.0, -4.0, 18.0, 40.0, 40.0, 15.0, -3.0, 0.0, 0.0][i],
            cut: if (3..7).contains(&i) { 42 } else { 48 },
            stretch: [1.0, 0.86, 1.08, 1.0, 1.0, 1.0, 1.0, 1.06, 0.9, 1.0][i],
            hang: i == 2 || i == 7,
            arms: match i {
                2 | 3 => (Arm::Up, Arm::Up),
                7 | 8 => (Arm::Out, Arm::Out),
                _ => (Arm::Rest, Arm::Rest),
            },
            eyes: match i {
                1..=3 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Wide,
            },
            ..Pose::default()
        })
        .hold(&[(0, 200), (5, 300), (9, 600)]),
    )
}

// Faltri: a pelican that keeps your loose ideas in the pouch under its beak.

fn faltri() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let down = if p.sit { 3.0 } else { 0.0 };
        legs(c, r, [-6.0, 2.0], 6.0, 1.1, 3.6, Tones::ACCENT);
        let mut b = Canvas::new();
        let (x, y) = r.at(-1.0, 13.0 - down);
        b.blob(
            x,
            y,
            r.w(12.4),
            9.0 * p.stretch,
            2.1,
            0.0,
            Tones::flat(BASE),
        );
        b.limb(
            (x - 2.0, y - 4.0),
            r.on_head(0.0, -4.0, 0.0),
            5.0,
            4.0,
            Tones::flat(BASE),
        );
        light(&mut b, x, y - 2.0, 14.0, 13.0);
        // Long blue feathers reach past its back.
        for (h, len) in [(8.6f32, 15.0), (11.4, 16.4)] {
            c.limb(
                r.at(-6.0, 13.0 - down),
                r.at(-len, h - down + p.sway * 0.6),
                2.0,
                1.4,
                Tones::flat(EXTRA),
            );
        }
        c.over(&b, Edge::Melt);
        let mut t = Canvas::new();
        let tip = r.on_head(-13.6 + p.sway * 0.8, 7.0, 0.0);
        let mid = r.on_head(-10.0, 8.0, 0.0);
        t.curve(
            &[r.on_head(-5.0, 5.0, 0.0), mid, tip],
            2.8,
            0.8,
            Tones::BODY,
        );
        c.under(&t);
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let down = if r.pose.sit { 3.0 } else { 0.0 };
        let t = Tones(LIGHT, BASE, LIGHT);
        if matches!(arm, Arm::Rest | Arm::Hip | Arm::Mouth) || (arm == Arm::Hold && side < 0.0) {
            if side < 0.0 {
                let (x, y) = r.at(-4.8, 13.6 - down);
                c.blob(x, y, 7.6, 5.0, 2.1, -0.1, t);
            }
            return;
        }
        let from = r.at(side * 9.0, 17.0 - down);
        let high = if side < 0.0 {
            (-17.0, 27.0)
        } else {
            (20.0, 22.0)
        };
        let hand = spread(r, arm, hand, high);
        flap(c, arm, hand, from, from, (3.2, 1.8), t);
    }
    fn beak(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        // In its own clip the count starts at 10.
        let act = if p.fill >= 10.0 {
            (p.fill - 10.0).round() as i32
        } else {
            -1
        };
        let full = match act {
            -1 => p.fill,
            4.. => 0.7,
            _ => 0.0,
        };
        let gape = if act == 2 || act == 3 {
            9.0
        } else if open(p) {
            4.0
        } else {
            0.0
        };
        let a = r.on_head(1.0, -3.6, 1.0);
        let b = r.on_head(21.0, -6.4, 0.8);
        let mut pouch = Canvas::new();
        let (x, y) = ((a.0 + b.0) * 0.5 - 1.4, (a.1 + b.1) * 0.5);
        let skin = Tones(GOLD, ACCENT, GOLD);
        pouch.blob(x, y, 8.8 + full, 8.4 + full * 5.0, 2.2, 0.12, skin);
        if (0.2..0.7).contains(&full) {
            // Something is in there.
            pouch.blob(x - 4.0, y + 9.0, 3.2, 3.0, 2.0, 0.0, skin);
        }
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                let line = a.1 + (b.1 - a.1) * (x as f32 - a.0) / (b.0 - a.0);
                if (y as f32) < line {
                    pouch.set(x, y, 0);
                }
            }
        }
        if act >= 8 {
            // It shines through the skin.
            let rays = if act == 8 {
                [" ww ", "wwww", "wwww", "wwww", " ww ", " dd "].as_slice()
            } else {
                &[
                    "w   ww   w",
                    " w wwww w ",
                    "   wwww   ",
                    "ww wwww ww",
                    "    ww    ",
                    " w  dd  w ",
                ]
            };
            let half = rays[0].len() as i32 / 2;
            put(&mut pouch, x as i32 - half, y as i32 + 3, rays);
        }
        c.over(&pouch, Edge::Line(LINE));
        if gape > 0.0 {
            let mut low = Canvas::new();
            low.limb(a, b, 1.6, 1.0, Tones::flat(ACCENT_SHADE));
            c.over(&low, Edge::Line(LINE));
        }
        // The idea: a small light bulb out of the air.
        let bulb = |c: &mut Canvas, x: i32, y: i32| {
            let mut m = Canvas::new();
            put(
                &mut m,
                x,
                y,
                &[" yyy ", "ywwyy", "ywyyy", "yyyyy", " yyy ", " ddd "],
            );
            c.over(&m, Edge::Line(LINE));
        };
        match act {
            1 => bulb(c, 38, 2),
            2 => bulb(c, 34, 6),
            3 => bulb(c, 28, 12),
            _ => {}
        }
        food(c, r, Snack::Fish, (19.0, -7.0));
        let mut m = Canvas::new();
        m.limb(a, (b.0 - gape * 0.4, b.1 - gape), 2.2, 1.3, Tones::ACCENT);
        c.over(&m, Edge::Line(LINE));
        if act == 5 || act == 7 {
            let mut w = Canvas::new();
            w.limb(
                r.at(4.0, 14.0),
                (x + 1.0, y + 9.0),
                3.0,
                2.0,
                Tones(LIGHT, BASE, LIGHT),
            );
            c.over(&w, Edge::Line(LINE));
        }
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.4;
        q.head.0 -= 5.0;
        if p.sit {
            q.head.1 += 3.0;
        }
        if p.curl {
            q.head.1 -= 4.0;
        }
        k.draw(&q)
    }
    pet(
        "faltri",
        Colors {
            line: 0x47352c,
            base: 0xf0ddd0,
            shade: 0xd9b09f,
            light: 0xfef9f3,
            belly: 0xfffaf4,
            belly_shade: 0xf1dac9,
            accent: 0xf39b3f,
            accent_shade: 0xd16f33,
            extra: 0x5f7fb0,
        },
        Critter {
            single: true,
            head: part(9.6, 8.6, 2.1, 32.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (4.8, 3.1),
                mouth_h: OWN,
                blush: false,
                ..FACE
            },
            arm_shape: Some(wing),
            foot: (0.0, 0.0),
            snack: Snack::Fish,
            job: Job::Notes,
            behind: Some(body),
            front: Some(beak),
            ..Critter::default()
        },
        act,
        halo(-3.0, 11.0, 40.0, 20.0),
        // Catches an idea in the air, pats the pouch twice, and it glows inside.
        Clip::new("pouchkeep", false, 10, 140, |i, _| Pose {
            fill: 10.0 + i as f32,
            look: (
                [0, 1, 1, 1, 0, 0, 0, 0, 0, 0][i],
                [0, -1, -1, 0, 0, 1, 1, 1, 0, 0][i],
            ),
            head: (0.0, [0.0, 0.0, -1.0, -1.0, 2.0, 1.0, 0.0, 1.0, 0.0, 0.0][i]),
            stretch: [1.0, 1.0, 1.04, 1.04, 0.92, 1.0, 1.0, 1.0, 1.0, 1.0][i],
            eyes: match i {
                1..=3 => Eyes::Wide,
                4 => Eyes::Closed,
                8 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            fx: if i >= 8 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(0, 200), (8, 300), (9, 500)]),
    )
}

// Ornito: a platypus with a paddle at each end, and the back one is a waffle.

fn ornito() -> Pet {
    fn waffle(c: &mut Canvas, x: f32, y: f32, rx: f32, ry: f32, rot: f32) {
        let mut t = Canvas::new();
        t.blob(x, y, rx, ry, 2.8, rot, Tones(LIGHT, LIGHT, LIGHT));
        let mut grid = Canvas::new();
        for py in 0..CELL as i32 {
            for px in 0..CELL as i32 {
                let (a, b) = (px - x.round() as i32, py - y.round() as i32);
                if (a + b).rem_euclid(6) == 0 || (a - b).rem_euclid(6) == 0 {
                    grid.set(px, py, SHADE);
                }
            }
        }
        t.inside(&grid);
        c.over(&t, Edge::Line(LINE));
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.at(-4.0, 9.4);
        if p.fill > 0.0 {
            // From behind: a round back and the tail, up or down on the floor.
            legs(c, r, [-9.0, 9.0], 5.0, 1.8, 3.4, Tones::ACCENT);
            let mut b = Canvas::new();
            let (x, y) = r.at(0.0, 13.0);
            b.blob(x, y, r.w(14.6), 12.0 * p.stretch, 2.2, 0.0, Tones::BODY);
            c.over(&b, Edge::Melt);
            let (x, y) = r.at(0.0, if p.sway > 0.0 { 16.0 } else { 5.0 });
            waffle(c, x, y, 6.4, if p.sway > 0.0 { 8.4 } else { 6.0 }, 0.0);
            return;
        }
        legs(c, r, [-13.0, -4.0], 3.0, 1.6, 3.2, Tones::ACCENT);
        legs(c, r, [3.0, 10.0], 3.0, 1.6, 3.2, Tones::ACCENT);
        let mut b = Canvas::new();
        b.blob(x, y, r.w(14.4), 8.0 * p.stretch, 2.2, 0.0, Tones::BODY);
        c.over(&b, Edge::Melt);
        let (x, y) = r.at(-17.4, if p.curl { 7.0 } else { 18.0 } + p.sway);
        let mut t = Canvas::new();
        waffle(&mut t, x, y, 5.0, 8.4, if p.curl { -1.2 } else { -0.45 });
        c.under(&t);
    }
    fn patches(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let mut m = Canvas::new();
            let (x, y) = r.on_head(s * 6.0, 2.4, 0.9);
            m.blob(x, y, 3.8, 4.4, 2.0, 0.0, Tones::flat(BELLY));
            c.inside(&m);
        }
    }
    fn bill(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if p.fill > 0.0 {
            return;
        }
        food(c, r, Snack::Drop, (1.0, -7.6));
        if open(p) {
            let mut low = Canvas::new();
            let (x, y) = r.on_head(1.0, -7.4, 1.0);
            low.blob(x, y, 7.4, 2.6, 2.4, 0.0, Tones::flat(HEART));
            c.over(&low, Edge::Line(LINE));
        }
        let mut m = Canvas::new();
        let (x, y) = r.on_head(1.0, -4.6, 1.0);
        m.blob(x, y, 11.4, 3.4, 2.6, 0.0, Tones::ACCENT);
        c.over(&m, Edge::Line(LINE));
        put(c, x.round() as i32 - 2, y.round() as i32 - 2, &["A  A"]);
    }
    fn paw(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if matches!(arm, Arm::Rest | Arm::Hip) {
            return;
        }
        // Low and flat: one paw goes up in front, the other stays on the floor.
        if side < 0.0 && !matches!(arm, Arm::Mouth | Arm::Hold) {
            return;
        }
        let hand = match arm {
            Arm::Up => Some(r.on_head(14.6, 6.0, 0.0)),
            Arm::Out => Some(r.on_head(15.4, -5.0, 0.0)),
            Arm::Wave(s) => Some(r.on_head(15.0, 3.0 + s * 3.0, 0.0)),
            Arm::Point => Some(r.on_head(16.0, -1.0, 0.0)),
            Arm::Tap(h) => Some(r.on_head(15.4, -8.0 - h * 4.0, 0.0)),
            _ => to_mouth(r, side, arm, hand, (1.0, -7.6)),
        };
        let from = r.at(side * 4.0 + 8.0, 8.0);
        flap(c, arm, hand, from, from, (2.2, 2.0), Tones::BODY);
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = low(p);
        q.turn *= 0.6;
        q.head.0 += 4.0;
        if p.fill > 0.0 {
            q.head.0 = 100.0;
        }
        if p.sit {
            // Already as low as it gets.
            q.sit = false;
            q.stretch *= 0.96;
        }
        k.draw(&q)
    }
    let mut ornito = pet(
        "ornito",
        Colors {
            line: 0x35160f,
            base: 0xb07d66,
            shade: 0x915549,
            light: 0xc0987c,
            belly: 0xf0cfa8,
            belly_shade: 0xdfaf8b,
            accent: 0x4d7d9b,
            accent_shade: 0x305780,
            extra: 0xe6b94e,
        },
        Critter {
            single: true,
            head: part(11.6, 9.4, 2.2, 17.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.6, 2.4),
                mouth_h: OWN,
                blush: false,
                ..FACE
            },
            arm_shape: Some(paw),
            foot: (0.0, 0.0),
            snack: Snack::Drop,
            job: Job::Gear,
            behind: Some(body),
            marks: Some(patches),
            front: Some(bill),
            ..Critter::default()
        },
        act,
        halo(4.0, 12.0, 27.0, 17.0),
        // Turns round, three slaps of its tail on the floor, and back with open arms.
        Clip::new("tailslap", false, 10, 100, |i, _| Pose {
            fill: if (1..8).contains(&i) { 1.0 } else { 0.0 },
            sway: [0.0, 1.0, -1.0, 1.0, -1.0, 1.0, -1.0, 1.0, 0.0, 0.0][i],
            stretch: if matches!(i, 2 | 4 | 6) { 0.94 } else { 1.0 },
            arms: if i > 7 {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: Eyes::Happy,
            mouth: Mouth::Laugh,
            fx: if matches!(i, 2 | 4 | 6) {
                Fx::Dust(i as u8 / 2)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(0, 200), (1, 200), (9, 500)]),
    );
    // Its gold has to show up on its own skin.
    ornito.palette[GOLD as usize - 1] = 0xf0a02c;
    ornito
}

/// The picture seen in a mirror.
fn mirror(c: &Canvas) -> Canvas {
    let mut m = Canvas::new();
    let last = CELL as i32 - 1;
    for y in 0..=last {
        for x in 0..=last {
            m.set(last - x, y, c.get(x, y));
        }
    }
    m.wear = match c.wear {
        WearSpot::Hidden => WearSpot::Hidden,
        WearSpot::At(s) => WearSpot::At(s.mirrored()),
        WearSpot::Same => c.spot.map_or(WearSpot::Same, |s| WearSpot::At(s.mirrored())),
    };
    m
}

// Quillo: a rubber duck that brings its own puddle.

fn quillo() -> Pet {
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = p.stretch;
        let (x, y) = r.at(-1.0, 11.6);
        let mut b = Canvas::new();
        b.blob(x, y, r.w(14.6), 8.4 * k, 2.5, 0.0, Tones::flat(BASE));
        light(&mut b, x, y, 16.0, 10.0);
        let mut tail = Canvas::new();
        let tip = r.at(-19.0, 24.0 + p.sway);
        tail.poly(&[r.at(-4.0, 17.0), tip, r.at(-14.6, 9.0)], BASE);
        tail.poly(&[r.at(-9.0, 19.4), tip, r.at(-16.0, 19.0)], LIGHT);
        b.under(&tail);
        c.over(&b, Edge::Melt);
    }
    fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if matches!(arm, Arm::Rest | Arm::Hip) {
            if side < 0.0 {
                let (x, y) = r.at(-5.6, 12.4);
                c.blob(x, y, 6.0, 3.8, 2.1, -0.2, Tones(BASE, SHADE, BASE));
            }
            return;
        }
        // The near wing only flaps beside the tail.
        let near = side < 0.0;
        let from = if near {
            r.at(-3.0, 12.4)
        } else {
            r.at(9.0, 14.0)
        };
        let hand = to_mouth(r, side, arm, hand, (2.0, -7.0));
        let high = if near { (-12.6, 19.0) } else { (19.0, 30.0) };
        let hand = spread(r, arm, hand, high);
        flap(c, arm, hand, from, from, (2.8, 2.0), Tones::BODY);
    }
    fn front(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if (p.fill * 10.0).round() as i32 == 6 {
            // Seen from behind while it spins.
            let (x, y) = r.on_head(0.0, 0.0, 0.0);
            let mut m = Canvas::new();
            m.blob(x, y, r.head.rx, r.head.ry, 2.1, 0.0, Tones::BODY);
            c.over(&m, Edge::Melt);
            return;
        }
        food(c, r, Snack::Drop, (2.0, -7.0));
        let (x, y) = r.on_head(1.4, -4.4, 1.2);
        let mut m = Canvas::new();
        let gap = if open(p) { 1.6 } else { 0.4 };
        m.blob(
            x,
            y + 1.4 + gap,
            3.4,
            1.8,
            2.2,
            0.0,
            Tones::flat(ACCENT_SHADE),
        );
        m.blob(x, y, 4.6, 2.0, 2.2, 0.0, Tones::flat(ACCENT));
        c.over(&m, Edge::Line(LINE));
        // The shine of new rubber.
        let (x, y) = r.on_head(-6.0, 7.0 * (0.5 + p.stretch * 0.5), 0.2);
        put(c, x as i32 - 1, y as i32, &[" ww", "ww ", "w  "]);
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = *p;
        q.turn *= 0.6;
        q.head.0 += 3.0;
        if p.curl {
            q.head.1 -= 5.0;
        }
        q.dx += p.step * 0.6;
        let mut c = k.draw(&q);
        let phase = (p.fill * 10.0).round() as i32;
        if phase == 5 || phase == 6 {
            c = mirror(&c);
            if phase == 6 {
                // Seen from behind while it spins: keep the hat, hide the glasses.
                if let WearSpot::At(ref mut s) = c.wear {
                    s.eyes = None;
                }
            }
        }
        if phase == 2 || phase == 3 {
            // Squeak!
            put(&mut c, 3, 18, &["#   ", " #  ", "    ", "### "]);
            put(&mut c, 41, 18, &["   #", "  # ", "    ", " ###"]);
        }
        // The puddle: the front half covers the duck's bottom.
        let (x0, y0) = (MID + p.dx, GROUND - 2.2 + p.dy.max(0.0));
        let roll = (p.sway * 2.0).round() as i32 + (p.step * 2.0).round() as i32;
        for y in 0..p.cut.min(CELL as i32) {
            for x in 0..CELL as i32 {
                let (u, v) = ((x as f32 + 0.5 - x0) / 21.4, (y as f32 + 0.5 - y0) / 3.6);
                let d = u * u + v * v;
                if d > 1.0 || (v < -0.2 && c.get(x, y) != 0) {
                    continue;
                }
                let line = match y - GROUND as i32 {
                    -2 => (x + roll).rem_euclid(11) < 4,
                    0 => (x - roll).rem_euclid(13) < 3,
                    _ => false,
                };
                c.set(x, y, if line { WHITE } else { EXTRA });
            }
        }
        c
    }
    let mut quillo = pet(
        "quillo",
        Colors {
            line: 0x4b3500,
            base: 0xffd94a,
            shade: 0xe9a81c,
            light: 0xfff5d0,
            belly: 0xfff3b8,
            belly_shade: 0xe9d592,
            accent: 0xee6c4d,
            accent_shade: 0xc3434b,
            extra: 0x58b7d9,
        },
        Critter {
            single: true,
            head: part(11.4, 10.4, 2.1, 27.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.4, 1.4),
                mouth_h: OWN,
                ..FACE
            },
            arm_shape: Some(wing),
            foot: (0.0, 0.0),
            snack: Snack::Drop,
            job: Job::Laptop,
            behind: Some(body),
            front: Some(front),
            ..Critter::default()
        },
        act,
        halo(3.0, 12.0, 38.0, 24.0),
        // Squashed flat, a squeak, back into shape and once round its puddle.
        Clip::new("squeak", false, 9, 110, |i, _| Pose {
            fill: i as f32 / 10.0,
            stretch: [1.0, 0.8, 0.56, 0.6, 1.14, 0.98, 1.0, 0.98, 1.0][i],
            eyes: match i {
                1..=3 => Eyes::Closed,
                4 => Eyes::Wide,
                8 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if (2..5).contains(&i) {
                Mouth::Oh
            } else {
                Mouth::Smile
            },
            sway: wave(i as f32 / 4.0),
            ..Pose::default()
        })
        .hold(&[(0, 200), (3, 260), (8, 500)]),
    );
    // Its gold has to show up on its own skin.
    quillo.palette[GOLD as usize - 1] = 0xf08a24;
    quillo
}

// Croqueta: a rain frog, round, serious and breaded in sand.

fn croqueta() -> Pet {
    /// Where the crumbs stick, from the middle of the ball. The last ones only after a burrow.
    const CRUMBS: [(i32, i32, i32); 30] = [
        (-13, 3, 0),
        (-8, 2, 1),
        (-11, 7, 2),
        (-6, 6, 0),
        (-2, 5, 1),
        (3, 4, 0),
        (7, 6, 2),
        (12, 3, 1),
        (10, 8, 0),
        (-8, 10, 1),
        (-3, 9, 2),
        (1, 9, 0),
        (5, 10, 1),
        (-5, 12, 0),
        (2, 12, 2),
        (8, 11, 0),
        (-15, 1, 1),
        (14, 6, 0),
        (-13, 9, 0),
        (13, 1, 2),
        (-12, -4, 0),
        (-7, -9, 1),
        (-2, -10, 0),
        (4, -8, 2),
        (9, -9, 0),
        (13, -5, 1),
        (0, -6, 1),
        (-15, -3, 2),
        (-4, -7, 0),
        (6, -11, 1),
    ];
    fn crumbs(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        let (x, y) = (x.round() as i32, y.round() as i32);
        let many = if r.pose.fill > 0.65 { 30 } else { 20 };
        let mut m = Canvas::new();
        for &(a, b, kind) in &CRUMBS[..many] {
            let art = [&["aA", " A"][..], &["ll", "Al"][..], &["aa"][..]][kind as usize];
            m.stamp(
                x + a,
                y + b,
                art,
                &[('a', ACCENT), ('A', ACCENT), ('l', LIGHT)],
            );
        }
        c.inside(&m);
    }
    fn mouth(c: &mut Canvas, r: &Rig) {
        crumbs(c, r);
        let (x, y) = r.on_head(0.0, -1.6, 1.1);
        let (x, y) = (x.round() as i32, y.round() as i32);
        let art: &[&str] = match r.pose.mouth {
            Mouth::Oh | Mouth::Laugh => &[
                " ############ ",
                "##rrrrrrrrrr##",
                "  #rrpppprr#  ",
                "   ########   ",
            ],
            Mouth::Chew => &["  ####  ####  ", "##    ##    ##"],
            _ => &["  ##########  ", "##          ##"],
        };
        put(c, x - 7, y, art);
    }
    fn limbs(c: &mut Canvas, r: &Rig) {
        legs(c, r, [-8.0, 8.0], 5.0, 1.4, 2.8, Tones::BODY);
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 14.0, 12.0);
        let rest = r.at(side * 17.0, 7.6);
        let hand = match arm {
            Arm::Tap(h) => Some(r.at(side * 20.0, 13.0 - h * 4.0)),
            _ => to_mouth(r, side, arm, hand, (0.0, -3.0)),
        };
        flap(c, arm, hand, from, rest, (1.5, 1.7), Tones::BODY);
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut c = k.draw(&low(p));
        // The sand it digs into, higher the deeper it goes.
        let deep =
            [0.0, 1.6, 2.4, 3.2, 3.8, 3.8, 3.8, 2.6, 1.6, 0.0][(p.fill * 10.0).round() as usize];
        if deep > 0.0 {
            let mut m = Canvas::new();
            m.blob(
                MID,
                GROUND + 0.6,
                17.0 + deep * 0.7,
                deep + 1.0,
                2.0,
                0.0,
                Tones::BELLY,
            );
            m.cut_below(45);
            let mut dots = Canvas::new();
            for (x, y) in [(-14, 1), (-7, 3), (0, 1), (6, 4), (12, 2), (-3, 5), (16, 0)] {
                put(&mut dots, 24 + x, 43 - y, &["aa"]);
            }
            m.inside(&dots);
            m.outline(LINE);
            c.cut_below(45);
            c.over(&m, Edge::Melt);
        }
        c
    }
    let mut croqueta = pet(
        "croqueta",
        Colors {
            line: 0x4f3300,
            base: 0xd9b25a,
            shade: 0xc48321,
            light: 0xe4cf83,
            belly: 0xfbeab8,
            belly_shade: 0xe6cc94,
            accent: 0xa66f2e,
            accent_shade: 0x8b4300,
            extra: 0x7fa85a,
        },
        Critter {
            single: true,
            head: part(16.0, 13.8, 2.15, 16.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (8.6, 4.0),
                mouth_h: OWN,
                blush: false,
                ..FACE
            },
            foot: (0.0, 0.0),
            snack: Snack::Berry,
            job: Job::Letters,
            arm_shape: Some(arm),
            behind: Some(limbs),
            marks: Some(mouth),
            front: Some(|c, r| food(c, r, Snack::Berry, (0.0, -3.0))),
            ..Critter::default()
        },
        act,
        halo(0.0, 16.0, 30.0, 24.0),
        // Digs itself in backwards until only its eyes show, waits, and pops out breaded twice.
        Clip::new("burrow", false, 10, 140, |i, _| Pose {
            fill: i as f32 / 10.0,
            dy: [0.0, 3.0, 6.0, 9.0, 11.0, 11.0, 11.0, -4.0, 0.0, 0.0][i],
            dx: [0.0, -1.0, 1.0, -1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][i],
            look: ([0, 0, 0, 0, -1, 1, 0, 0, 0, 0][i], 0),
            stretch: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.08, 0.88, 1.0][i],
            hang: i == 7,
            eyes: if i == 7 { Eyes::Wide } else { Eyes::Open },
            arms: if i == 7 || i == 8 {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            ..Pose::default()
        })
        .hold(&[(4, 360), (5, 360), (6, 260), (9, 500)]),
    );
    // Its gold has to show up on its own skin.
    croqueta.palette[GOLD as usize - 1] = 0xfff0a0;
    croqueta
}

// Vitral: a glass frog; you can see its heart beat.

fn vitral() -> Pet {
    fn head(c: &mut Canvas, r: &Rig) {
        let (x, y) = r.on_head(0.0, 0.0, 0.0);
        for s in [-1.0f32, 1.0] {
            let (ex, ey) = r.on_head(s * 8.0, 5.0, 0.5);
            c.blob(ex, ey, 5.0, 5.0, 2.0, 0.0, Tones::flat(BASE));
        }
        let ry = r.head.ry * (0.5 + r.pose.stretch * 0.5);
        c.blob(x, y, r.w(r.head.rx), ry, 2.2, 0.0, Tones::flat(BASE));
        light(c, x, y - 2.0, 14.0, 11.0);
    }
    /// A hand or a foot: three round toes.
    fn toes(c: &mut Canvas, x: f32, y: f32) {
        let (x, y) = (x.round() as i32, y.round() as i32);
        put(c, x - 4, y - 2, &["   gg   ", "gg gg gg", "gggggggg"]);
    }
    fn body(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for s in [-1.0f32, 1.0] {
            let step = p.step * s;
            let mut leg = Canvas::new();
            let hip = r.at(s * 5.0, 6.0);
            if p.curl {
                leg.blob(
                    hip.0 + s * 9.0,
                    GROUND - 4.0,
                    5.0,
                    4.0,
                    2.0,
                    0.0,
                    Tones::BODY,
                );
            } else if p.hang {
                let knee = r.at(s * 9.0, 4.0);
                let foot = r.at(s * 7.0, -1.0 + step);
                leg.limb(hip, knee, 2.2, 1.7, Tones::BODY);
                leg.limb(knee, foot, 1.7, 1.4, Tones::BODY);
                toes(&mut leg, foot.0, foot.1);
            } else {
                let knee = r.at(s * 14.0, 17.0 + step.max(0.0) * 2.0);
                let foot = r.at(s * 15.0 + step * 1.5, 2.0 + step.max(0.0) * 2.4);
                leg.limb(hip, knee, 2.4, 1.9, Tones::BODY);
                leg.limb(knee, foot, 1.8, 1.4, Tones::BODY);
                toes(&mut leg, foot.0, foot.1);
            }
            c.over(&leg, Edge::Line(SHADE));
        }
    }
    fn torso(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = r.at(0.0, r.body.h);
        c.blob(
            x,
            y,
            r.w(r.body.rx),
            r.body.ry * p.stretch,
            2.2,
            0.0,
            Tones::BODY,
        );
        let mut w = Canvas::new();
        let (x, y) = r.at(0.0, r.body.h - 1.2);
        w.blob(
            x,
            y,
            r.w(6.4),
            6.8 * p.stretch,
            2.1,
            0.0,
            Tones::flat(BELLY),
        );
        c.over(&w, Edge::Line(SHADE));
    }
    /// The heart shows through everything, so it goes on last.
    fn heart(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if p.curl || p.prop != Prop::None {
            return;
        }
        let (x, y) = r.at(0.0, r.body.h - 1.4);
        let (x, y) = (x.round() as i32, y.round() as i32);
        let beat = [0, 0, 0, 1, 2, 1, 3, 2, 2, 1][(p.fill * 10.0).round() as usize];
        let size = if p.fill > 0.0 {
            beat
        } else {
            i32::from(p.sway > 0.3) + 1
        };
        match size {
            0 | 1 => put(c, x - 2, y - 2, &["a  a", "aaaa", "aaaa", " aa "]),
            2 => put(
                c,
                x - 3,
                y - 3,
                &[" a  a ", "awaaaa", "aaaaaa", " aaaa ", "  aa  "],
            ),
            _ => put(
                c,
                x - 4,
                y - 4,
                &[
                    "  a  a  ", " awaaaa ", "aaaaaaaa", "aaaaaaaa", " aaaaaa ", "  aaaa  ",
                    "   aa   ",
                ],
            ),
        }
    }
    fn arm(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 6.4, 16.0);
        if matches!(arm, Arm::Rest | Arm::Hip) {
            // Hands on its sides, clear of the window.
            c.limb(from, r.at(side * 9.6, 10.0), 1.8, 1.8, Tones::BODY);
        } else if let Some(q) = to_mouth(r, side, arm, hand, (0.0, -3.0)) {
            c.limb(from, q, 1.7, 1.4, Tones::BODY);
            c.blob(q.0, q.1, 2.4, 2.2, 2.0, 0.0, Tones::flat(EXTRA));
        }
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut c = k.draw(&Pose {
            turn: p.turn * 0.6,
            ..*p
        });
        // Colour runs out until it is only glass, and comes back from the heart.
        let phase = (p.fill * 10.0).round() as i32;
        let reach = [99, 99, 99, 0, 0, 0, 0, 11, 20, 99][phase as usize];
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                let ink = c.get(x, y);
                let (dx, dy) = (x - 23, y - 33);
                if matches!(ink, LINE | ACCENT | WHITE | SKY | NONE) || phase == 0 {
                    continue;
                }
                let new = match (phase, ink) {
                    (1, SHADE) => BASE,
                    (1, BASE | EXTRA) => LIGHT,
                    (2, _) => BELLY,
                    _ if dx * dx + dy * dy > reach * reach => NONE,
                    _ => ink,
                };
                c.set(x, y, new);
            }
        }
        c
    }
    pet(
        "vitral",
        Colors {
            line: 0x15432d,
            base: 0xa6e3b0,
            shade: 0x65c098,
            light: 0xd1f7c3,
            belly: 0xe9fbe6,
            belly_shade: 0xc7e1cb,
            accent: 0xff6f7d,
            accent_shade: 0xce4a77,
            extra: 0x4fa88a,
        },
        Critter {
            head: part(12.4, 8.0, 2.2, 26.4),
            body: part(7.8, 9.0, 2.2, 11.6),
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (8.0, 4.6),
                mouth_h: -2.6,
                blush: false,
                ..FACE
            },
            arm_shape: Some(arm),
            foot: (0.0, 0.0),
            snack: Snack::Drop,
            job: Job::Paint,
            head_shape: Some(head),
            body_shape: Some(torso),
            behind: Some(body),
            front: Some(heart),
            ..Critter::default()
        },
        act,
        halo(0.0, 13.0, 36.0, 16.0),
        // Fades to clear glass; the heart beats twice and the colour flows back out of it.
        Clip::new("heartglow", false, 10, 130, |i, _| Pose {
            fill: i as f32 / 10.0,
            eyes: match i {
                2..=6 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            stretch: [1.0, 1.0, 0.98, 0.97, 1.0, 0.97, 1.03, 1.0, 1.0, 1.0][i],
            fx: if i == 9 { Fx::Hearts(3) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(3, 260), (4, 200), (5, 220), (6, 320), (9, 500)]),
    )
}

// Ovillo: a tortoise whose shell is a hand-knitted woolly hat.

fn ovillo() -> Pet {
    fn dome(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        // In its own clip it goes inside, down to the floor.
        let hidden = p.fill > 0.0;
        let down = if p.curl || hidden {
            4.4
        } else if p.sit {
            3.0
        } else {
            0.0
        };
        if !p.curl && !hidden {
            for (x, side) in [(-16.0f32, -1.0f32), (-9.0, 1.0), (0.0, -1.0), (6.0, 1.0)] {
                let step = p.step * side;
                let (fx, floor) = r.at(x, 0.0);
                let lift = if p.hang { -1.6 } else { step.max(0.0) * 2.4 };
                let mut l = Canvas::new();
                l.blob(
                    fx + step * 1.4,
                    floor - 3.6 - lift,
                    3.4,
                    3.8,
                    2.6,
                    0.0,
                    Tones::BODY,
                );
                c.over(&l, Edge::Line(LINE));
            }
        }
        let mut hat = Canvas::new();
        let (x, y) = r.at(-5.0, 9.0 - down);
        hat.blob(x, y, r.w(15.0), 19.0 * p.stretch, 2.3, 0.0, Tones::ACCENT);
        for py in y as i32..CELL as i32 {
            for px in 0..CELL as i32 {
                hat.set(px, py, 0);
            }
        }
        // Knitted rows: little Vs and two mustard zigzags.
        let (x0, y0) = (x.round() as i32, y as i32);
        let mut knit = Canvas::new();
        for i in -18i32..18 {
            let zig = [0, 1, 2, 1][i.rem_euclid(4) as usize];
            for (k, col) in [(4, EXTRA), (5, EXTRA), (13, EXTRA), (14, EXTRA)] {
                knit.set(x0 + i, y0 - k - zig, col);
            }
        }
        hat.inside(&knit);
        let mut rim = Canvas::new();
        let (a, b) = ((x - r.w(13.4), y + 0.6), (x + r.w(13.4), y + 0.6));
        rim.limb(a, b, 2.4, 2.4, Tones::flat(BELLY));
        let mut ribs = Canvas::new();
        for i in (-18i32..18).step_by(3) {
            for j in -3..4 {
                ribs.set(x0 + i, y0 + j, BELLY_SHADE);
            }
        }
        rim.inside(&ribs);
        hat.over(&rim, Edge::Line(LINE));
        let mut bob = Canvas::new();
        let (bx, by) = r.at(-5.0 + p.sway * 1.6, 9.0 - down + 21.6);
        bob.blob(bx, by, 4.4, 4.2, 2.0, 0.0, Tones::BELLY);
        hat.over(&bob, Edge::Line(LINE));
        c.over(&hat, Edge::Line(LINE));
    }
    fn paw(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        // It waves in front of its hat; there is no room beside the head.
        let hand = match arm {
            Arm::Mouth | Arm::Hold => hand,
            _ if side < 0.0 => None,
            Arm::Wave(s) => Some(r.at(-3.6 + s * 2.4, 18.0)),
            Arm::Up => Some(r.at(-3.0, 19.0)),
            Arm::Point | Arm::Out => Some(r.at(19.6, 6.0)),
            Arm::Tap(h) => Some(r.at(18.0, 6.0 - h * 4.0)),
            _ => None,
        };
        if hand.is_none() {
            return;
        }
        let from = r.at(3.0, 7.0);
        flap(c, arm, hand, from, from, (2.8, 2.4), Tones::BODY);
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = low(p);
        q.turn *= 0.3;
        q.head.0 += if p.curl { 6.0 } else { 9.6 };
        if p.fill > 0.45 {
            q.head.0 = 100.0;
        } else if p.fill > 0.0 {
            q.head.1 += 5.0;
        }
        let mut c = k.draw(&q);
        if !p.hang && p.dy < 5.0 {
            // A loose thread that curls on the floor.
            let x = p.dx.round() as i32 + 1;
            let mut t = Canvas::new();
            put(&mut t, x, 34, &["      a"; 4]);
            c.under(&t);
            put(
                &mut c,
                x,
                38,
                &[
                    "      a", "     a ", " aa  a ", "a  a a ", "a aa a ", " a   a ", "  aaa  ",
                ],
            );
        }
        c
    }
    pet(
        "ovillo",
        Colors {
            line: 0x313f18,
            base: 0xb4c07a,
            shade: 0x7ca058,
            light: 0xd8d396,
            belly: 0xeef0c8,
            belly_shade: 0xcdd6a9,
            accent: 0xcf4f3a,
            accent_shade: 0xa32539,
            extra: 0xf2c65a,
        },
        Critter {
            single: true,
            head: part(9.8, 8.6, 2.1, 16.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.0, 0.8),
                mouth_h: -3.8,
                ..FACE
            },
            arm_shape: Some(paw),
            foot: (0.0, 0.0),
            snack: Snack::Leaf,
            job: Job::Book,
            behind: Some(dome),
            ..Critter::default()
        },
        act,
        halo(10.0, 5.0, 34.0, 22.0),
        // Everything goes inside, the bobble keeps watch, and the head comes out again.
        Clip::new("bobblehide", false, 10, 150, |i, _| Pose {
            fill: [0.0, 0.4, 0.5, 0.5, 0.5, 0.5, 0.5, 0.4, 0.0, 0.0][i],
            head: ([0.0, -5.0, 0.0, 0.0, 0.0, 0.0, 0.0, -4.0, 0.0, 0.0][i], 0.0),
            sway: [0.0, 0.0, 0.0, -2.4, 0.0, 2.4, 0.0, 0.0, 0.6, 0.0][i],
            stretch: [1.0, 0.96, 0.92, 1.0, 0.97, 1.0, 0.97, 1.0, 1.04, 1.0][i],
            eyes: match i {
                1 => Eyes::Closed,
                7 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            fx: if i == 9 { Fx::Hearts(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(3, 280), (5, 280), (9, 500)]),
    )
}

// Tortita: a softshell turtle as flat as a pancake, with butter on top.

fn tortita() -> Pet {
    fn shell(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let down = if p.curl || p.sit { 3.0 } else { 0.0 };
        for (x, side) in [(-18.0f32, -1.0f32), (-8.0, 1.0), (2.0, -1.0), (13.0, 1.0)] {
            let step = p.step * side;
            let mut l = Canvas::new();
            // The outer paddles do what hands would: wave, point, cheer.
            let up = match if x < -10.0 { p.arms.0 } else { p.arms.1 } {
                Arm::Up => 9.0,
                Arm::Wave(s) => 8.0 + s * 3.0,
                Arm::Point => 6.0,
                Arm::Out => 4.0,
                Arm::Tap(h) => 5.0 - h * 4.0,
                _ => 0.0,
            };
            if up > 0.0 && x.abs() > 10.0 {
                let end = if x < 0.0 { -19.4 } else { 19.0 };
                l.limb(
                    r.at(x * 0.7, 4.0),
                    r.at(end, 3.0 + up),
                    2.4,
                    2.4,
                    Tones::BODY,
                );
            } else {
                let (fx, floor) = r.at(x + step * 1.4, 0.0);
                let lift = step.max(0.0) * 2.0;
                l.blob(fx, floor - 2.0 - lift, 4.4, 2.2, 2.4, 0.0, Tones::BODY);
            }
            c.over(&l, Edge::Line(LINE));
        }
        let (x, y) = r.at(-3.4, 8.4 - down);
        let mut s = Canvas::new();
        s.blob(x, y, r.w(18.0), 6.0 * p.stretch, 2.4, 0.0, Tones::BELLY);
        s.blob(
            x,
            y - 2.4,
            r.w(17.8),
            5.4 * p.stretch,
            2.3,
            0.0,
            Tones::ACCENT,
        );
        c.over(&s, Edge::Line(LINE));
        if p.fill == 0.0 {
            butter(c, x, y - 7.6 * p.stretch, p.sway);
        }
    }
    /// A slab of butter whose drop runs down the side it leans to.
    fn butter(c: &mut Canvas, x: f32, y: f32, sway: f32) {
        let mut m = Canvas::new();
        let (x, y) = ((x - 5.0 + sway * 1.4).round() as i32, y.round() as i32);
        let drop = if sway > 0.0 { 6 } else { 0 };
        put(&mut m, x - 4 + drop, y + 4, &["yyy", " yy", " yy"]);
        put(
            &mut m,
            x - 5,
            y - 1,
            &[
                "  ggggggg",
                " gwwgggg ",
                "ggggggggg",
                "yyyyyyyyy",
                "yyyyyyyyy",
            ],
        );
        c.over(&m, Edge::Line(ACCENT_SHADE));
    }
    fn nose(c: &mut Canvas, r: &Rig) {
        let mut m = Canvas::new();
        let (a, b) = (r.on_head(8.0, -1.6, 0.6), r.on_head(12.6, 0.6, 0.6));
        m.limb(a, b, 2.2, 1.3, Tones::flat(BASE));
        c.over(&m, Edge::Melt);
        // Freckles, like the real ones have.
        for (x, h) in [(-4.0f32, 6.2), (0.4, 7.0), (4.4, 5.8), (-7.6, 2.4)] {
            let (x, y) = r.on_head(x, h, 0.4);
            if c.get(x as i32, y as i32) != 0 && c.get(x as i32 + 1, y as i32) != 0 {
                put(c, x as i32, y as i32, &["ss"]);
            }
        }
    }
    /// The picture upside down, around row `mid`.
    fn flip(c: &Canvas, mid: i32) -> Canvas {
        let mut m = Canvas::new();
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                m.set(x, mid * 2 - y, c.get(x, y));
            }
        }
        m.wear = WearSpot::Hidden;
        m
    }
    fn act(k: &Critter, p: &Pose) -> Canvas {
        let mut q = low(p);
        q.turn *= 0.5;
        q.head.0 += 6.0;
        let phase = (p.fill * 10.0).round() as i32;
        if phase == 0 {
            return k.draw(&q);
        }
        // Tossed like a pancake: the turtle turns over, the butter waits for it in the air.
        let mut c = k.draw(&q);
        if (3..=5).contains(&phase) {
            c = flip(&c, 28);
        }
        let mut b = Canvas::new();
        let (x, y) = [
            (20.6, 28.4),
            (20.6, 16.0),
            (18.6, 6.0),
            (17.0, 4.0),
            (15.0, 6.0),
            (13.0, 15.0),
            (12.0, 29.6),
            (16.0, 29.0),
            (20.6, 28.0),
        ][phase as usize - 1];
        butter(&mut b, x, y, 0.0);
        b.outline(LINE);
        c.over(&b, Edge::Melt);
        c
    }
    pet(
        "tortita",
        Colors {
            line: 0x214036,
            base: 0x8fb7a0,
            shade: 0x5d9484,
            light: 0xb1ccb3,
            belly: 0xf4ecc4,
            belly_shade: 0xd0d4a5,
            accent: 0xd99a4e,
            accent_shade: 0xc06b24,
            extra: 0xf7e07a,
        },
        Critter {
            single: true,
            head: part(9.6, 8.6, 2.1, 17.0),
            body: NO_BODY,
            ears: Ears::None,
            belly: None,
            face: Face {
                nose: Nose::None,
                eye: (4, 5),
                eye_at: (5.0, 1.6),
                mouth_h: -4.4,
                blush: false,
                ..FACE
            },
            arm_shape: Some(|c, r, side, arm, hand| {
                if matches!(arm, Arm::Mouth | Arm::Hold) {
                    let from = r.at(side * 6.0 + 4.0, 7.0);
                    flap(c, arm, hand, from, from, (2.6, 2.4), Tones::BODY);
                }
            }),
            foot: (0.0, 0.0),
            snack: Snack::Cookie,
            job: Job::Notes,
            behind: Some(shell),
            front: Some(nose),
            ..Critter::default()
        },
        act,
        halo(6.0, 10.0, 26.0, 17.0),
        // Tossed in the air like a pancake; it lands well and the butter slides home.
        Clip::new("flipflop", false, 10, 100, |i, _| Pose {
            fill: i as f32 / 10.0,
            dy: [0.0, 0.0, -5.0, -3.0, -1.0, -3.0, -4.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 0.88, 1.06, 0.9, 1.0, 0.9, 1.04, 0.92, 0.96, 1.0][i],
            eyes: match i {
                1 => Eyes::Closed,
                2..=6 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if (2..7).contains(&i) {
                Mouth::Oh
            } else {
                Mouth::Smile
            },
            ..Pose::default()
        })
        .hold(&[(1, 180), (4, 140), (7, 200), (9, 500)]),
    )
}
