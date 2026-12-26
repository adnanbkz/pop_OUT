//! Things that grow in pots, mushrooms and small treats. Almost all are one piece with a face,
//! so each one brings its own shape.

use crate::canvas::{ink::*, Canvas, Edge, Tones, CELL};
use crate::critter::{part, ArmPaint, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{put, Job, Snack};
use crate::math::{cos, pow, sin, wave, PI};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);
/// These pets do not curl up to sleep: `fill` at this value tells their drawing that they nap.
const NAP: f32 = -1.0;

pub fn pets() -> Vec<Pet> {
    vec![
        abrazo(),
        guisante(),
        pinito(),
        hueso(),
        boleto(),
        quinteto(),
        micena(),
        umebo(),
        vaho(),
        tapioco(),
        gold(temblique(), 0xe8842c),
        gold(cruji(), 0xffdc62),
    ]
}

/// A critter that changes some poses to suit its shape (a pot hops, a flan wobbles) and may
/// add loose bits without an outline: light, steam, crumbs.
struct Own {
    body: Critter,
    adapt: fn(&mut Pose),
    air: Option<fn(&mut Canvas, &Pose)>,
}

impl Model for Own {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut p = *pose;
        // These are wide already: a hard landing must not push them out of the frame.
        p.stretch = p.stretch.max(0.88);
        (self.adapt)(&mut p);
        // Peeking over an edge: drawn whole and then lowered, or the feet would stay behind.
        let (cut, dy) = (p.cut, p.dy.round() as i32);
        if cut < CELL as i32 {
            (p.cut, p.dy) = (CELL as i32, 0.0);
        }
        let mut c = self.body.draw(&p);
        if let Some(f) = self.air {
            f(&mut c, &p);
        }
        if cut == CELL as i32 {
            return c;
        }
        let mut low = Canvas::new();
        for y in 0..=cut {
            for x in 0..CELL as i32 {
                let ink = if y < cut {
                    c.get(x, y - dy)
                } else if c.get(x, y - dy - 1) != 0 {
                    LINE
                } else {
                    NONE
                };
                low.set(x, y, ink);
            }
        }
        // The very top of an arm that is still hidden is only a speck of outline: leave it out.
        let mut x = 0;
        while x < CELL as i32 {
            let from = x;
            while x < CELL as i32 && low.get(x, cut) != 0 {
                x += 1;
            }
            if (from..x).all(|x| low.get(x, cut - 2) == 0) {
                for x in from..x {
                    low.set(x, cut - 1, NONE);
                    low.set(x, cut, NONE);
                }
            }
            x += 1;
        }
        low.spot = c.spot.map(|s| s.moved(0.0, dy as f32));
        low
    }
}

/// Gives a pet its own gold: stars must show on a yellow body too.
fn gold(mut pet: Pet, color: u32) -> Pet {
    pet.palette[GOLD as usize - 1] = color;
    pet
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

/// What most of these have in common: one piece, no ears, no belly, a plain face.
fn whole(head: Part, eye_at: (f32, f32), mouth_h: f32) -> Critter {
    Critter {
        single: true,
        head,
        body: NO_BODY,
        ears: Ears::None,
        belly: None,
        face: Face {
            nose: Nose::None,
            eye_at,
            mouth_h,
            ..FACE
        },
        ..Critter::default()
    }
}

/// For pets with a low face: peeks high enough to see over the edge.
fn peek(p: &mut Pose, more: f32) {
    if p.cut < CELL as i32 {
        p.dy -= more;
    }
}

/// Stands up a little behind its work, so a low face is not hidden by it.
fn desk(p: &mut Pose, up: f32) {
    if matches!(p.prop, Prop::Job(_)) {
        p.head.1 -= up;
        p.sit = false;
    }
}

/// Naps where it is, a little lower, instead of curling up.
fn nap(p: &mut Pose, sink: f32) {
    if p.curl {
        p.curl = false;
        p.fill = NAP;
        p.head.1 += sink;
    }
}

fn napping(r: &Rig) -> bool {
    r.pose.fill == NAP
}

/// Pots have no legs: they hop from step to step.
fn hop(p: &mut Pose) {
    if p.step != 0.0 && !p.hang {
        p.dy -= p.step.abs().min(1.0) * 1.6;
        p.stretch *= 1.03;
    } else if p.lean.abs() > 0.7 && p.turn > 0.7 && p.arms.1 == Arm::Rest {
        p.stretch *= 0.93;
    }
    p.step = 0.0;
}

/// A point on the pet from the middle of its face, up is positive. Squashes and leans with it.
fn on(r: &Rig, x: f32, h: f32) -> (f32, f32) {
    let (a, b) = r.on_head(0.0, 0.0, 0.0);
    (a + r.w(x) + r.pose.lean * h / 30.0, b - h * r.pose.stretch)
}

/// A shape with equal sides, like something turned on a wheel. `half` is its half-width at each
/// height between `low` and `high`, measured from the point `from`.
fn turned(
    c: &mut Canvas,
    r: &Rig,
    from: (f32, f32),
    (low, high): (f32, f32),
    t: Tones,
    half: impl Fn(f32) -> f32,
) {
    for y in 0..CELL as i32 {
        let h = (from.1 - y as f32 - 0.5) / r.pose.stretch;
        if h < low || h > high {
            continue;
        }
        let v = 1.0 - (h - low) / (high - low) * 2.0;
        let (mid, w) = (from.0 + r.pose.lean * h / 30.0, r.w(half(h)));
        for x in 0..CELL as i32 {
            let u = (x as f32 + 0.5 - mid) / w.max(0.1);
            if u.abs() <= 1.0 {
                let l = v * 0.55 + u * 0.5;
                c.set(
                    x,
                    y,
                    if l > 0.62 {
                        t.1
                    } else if l < -0.66 {
                        t.2
                    } else {
                        t.0
                    },
                );
            }
        }
    }
}

/// A cap: round above `at`, flatter below it.
#[allow(clippy::too_many_arguments)]
fn dome(c: &mut Canvas, r: &Rig, at: (f32, f32), rx: f32, up: f32, down: f32, n: f32, t: Tones) {
    turned(c, r, at, (-down, up), t, |h| {
        let v = h.abs() / if h > 0.0 { up } else { down };
        rx * pow((1.0 - pow(v.min(1.0), n)).max(0.0), 1.0 / n)
    });
}

/// Lights a silhouette made of several pieces as if it were one.
fn model(mask: &mut Canvas, t: Tones) {
    let on: Vec<(i32, i32)> = (0..(CELL * CELL) as i32)
        .map(|i| (i % CELL as i32, i / CELL as i32))
        .filter(|&(x, y)| mask.get(x, y) != 0)
        .collect();
    let span = |f: fn(&(i32, i32)) -> i32| {
        let (a, b) = (on.iter().map(f).min(), on.iter().map(f).max());
        let (a, b) = (a.unwrap_or(0) as f32, b.unwrap_or(0) as f32);
        ((a + b) * 0.5, ((b - a) * 0.5).max(1.0))
    };
    let ((mx, w), (my, h)) = (span(|p| p.0), span(|p| p.1));
    for (x, y) in on {
        let l = (y as f32 - my) / h * 0.6 + (x as f32 - mx) / w * 0.5;
        let tone = if l > 0.6 {
            t.1
        } else if l < -0.6 {
            t.2
        } else {
            t.0
        };
        mask.set(x, y, tone);
    }
}

/// Arms that belong in front of the pet; the others are behind it.
fn in_front(arm: Arm) -> bool {
    matches!(arm, Arm::Mouth | Arm::Hold | Arm::Tap(_))
}

/// Draws the arms that go behind the body as part of it, so the joint can have its own colour.
fn arms_behind(c: &mut Canvas, r: &Rig, line: u8, paint: ArmPaint) {
    let body = c.clone();
    *c = Canvas::new();
    for (side, arm) in [(-1.0, r.pose.arms.0), (1.0, r.pose.arms.1)] {
        if !in_front(arm) {
            paint(c, r, side, arm, None);
        }
    }
    c.over(&body, Edge::Line(line));
}

/// An arm that comes out from under a wide cap and goes round its rim, `x` from the middle.
fn cap_arm(r: &Rig, side: f32, arm: Arm, x: f32, rim: f32) -> Option<[(f32, f32); 2]> {
    let p = |a: f32, h: f32| on(r, side * a, h);
    Some(match arm {
        Arm::Up => [p(x + 1.0, rim - 4.0), p(x + 2.0, rim + 5.5)],
        Arm::Wave(s) => [p(x, rim - 4.6), p(x + 2.0 + s * 1.6, rim + 4.6)],
        Arm::Point => [p(x - 2.0, rim - 5.0), p(x + 3.6, rim - 1.6)],
        Arm::Out => [p(x - 3.0, rim - 6.0), p(x + 1.6, rim - 5.0)],
        _ => return None,
    })
}

/// A small picture centred on a point.
fn dab(c: &mut Canvas, (x, y): (f32, f32), rows: &[&str]) {
    let w = rows.iter().map(|r| r.len()).max().unwrap_or(0) as f32;
    put(
        c,
        (x - w * 0.5).round() as i32,
        (y - rows.len() as f32 * 0.5).round() as i32,
        rows,
    );
}

/// A plain arm from a shoulder at (`x`, `h`), for pets whose sides are not where the head ends.
#[allow(clippy::too_many_arguments)]
fn limb_arm(
    c: &mut Canvas,
    r: &Rig,
    side: f32,
    arm: Arm,
    hand: Option<(f32, f32)>,
    (x, h): (f32, f32),
    size: f32,
    t: Tones,
) {
    let from = on(r, side * (x - 1.0), h);
    match (arm, hand) {
        (Arm::Rest, _) => c.limb(from, on(r, side * (x + 1.8), h - 4.6), size, size * 1.05, t),
        (Arm::Out, _) => {
            let q = on(r, side * (x + 4.6).min(18.6), h - 0.4);
            c.limb(from, q, size, size * 1.05, t);
        }
        (Arm::Hip, _) => {
            let elbow = on(r, side * (x + 4.0).min(18.6), h - 2.0);
            c.limb(from, elbow, size * 0.9, size * 0.9, t);
            c.limb(
                elbow,
                on(r, side * (x - 0.4), h - 5.4),
                size * 0.9,
                size * 0.9,
                t,
            );
        }
        (Arm::Mouth | Arm::Hold, Some(q)) => c.blob(q.0, q.1, size * 1.2, size * 1.1, 2.0, 0.0, t),
        (Arm::Tap(_), Some(q)) => {
            c.limb(from, q, size, size * 1.2, t);
            c.blob(q.0, q.1, size * 1.9, size * 1.8, 2.0, 0.0, t);
            c.blob(
                q.0,
                q.1 + 0.8,
                size * 0.85,
                size * 0.7,
                2.0,
                0.0,
                Tones::flat(BLUSH),
            );
        }
        (_, Some(q)) => c.limb(from, q, size, size * 1.05, t),
        _ => {}
    }
}

/// The rim of a clay pot: one flat colour.
const LIP: Tones = Tones::flat(ACCENT);
const LEAF: Tones = Tones(ACCENT, ACCENT_SHADE, ACCENT);

// Abrazo: a plump cactus with its arms always open, one higher than the other.

fn abrazo() -> Pet {
    /// How far the hug is closed, 0..1.
    fn hug(r: &Rig) -> f32 {
        r.pose.fill.max(0.0)
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        let (x, y) = on(r, 0.0, 0.6);
        c.blob(
            x,
            y,
            r.w(11.0),
            14.4 * r.pose.stretch,
            2.7,
            0.0,
            Tones::BODY,
        );
        // Ribs above and below the face, never across it.
        let mut ribs = Canvas::new();
        for x in [-5.4f32, 0.0, 5.4] {
            let top = if x == 0.0 { 13.6 } else { 12.0 };
            ribs.limb(on(r, x, top), on(r, x, 7.4), 0.5, 0.5, Tones::flat(SHADE));
        }
        c.inside(&ribs);
        if hug(r) < 0.2 {
            for (x, h) in [
                (-2.6f32, 9.4f32),
                (2.6, 9.4),
                (-8.0, 5.0),
                (8.0, 5.0),
                (0.0, -8.6),
            ] {
                dab(c, on(r, x, h), &["B B", " B "]);
            }
        }
        let mut pot = Canvas::new();
        let floor = r.at(0.0, 0.0);
        turned(
            &mut pot,
            r,
            floor,
            (0.0, 7.4),
            Tones(ACCENT, ACCENT_SHADE, ACCENT),
            |h| 7.8 + h * 0.36,
        );
        let mut rim = Canvas::new();
        turned(&mut rim, r, floor, (7.0, 11.0), LIP, |_| 12.4);
        pot.over(&rim, Edge::Line(ACCENT_SHADE));
        c.over(&pot, Edge::Line(LINE));
        flower(c, r);
    }
    fn flower(c: &mut Canvas, r: &Rig) {
        let mut f = Canvas::new();
        let (x, y) = on(r, 5.6 + r.pose.sway * 0.4, 14.0);
        let open = if napping(r) { 0.62 } else { 1.0 };
        for i in 0..5 {
            let a = PI * (0.4 * i as f32 - 0.5) + 0.25;
            f.blob(
                x + cos(a) * 2.9 * open,
                y + sin(a) * 2.7 * open,
                2.1,
                2.1,
                2.0,
                0.0,
                Tones::flat(EXTRA),
            );
        }
        f.blob(x, y, 1.4, 1.4, 2.0, 0.0, Tones::flat(GOLD));
        c.over(&f, Edge::Line(LINE));
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        // The left one sits lower.
        let b = if side < 0.0 { -5.0 } else { -1.6 };
        let p = |x: f32, h: f32| on(r, side * x, h);
        let t = Tones::BODY;
        let bent = |c: &mut Canvas, elbow: (f32, f32), hand: (f32, f32)| {
            c.limb(p(8.0, b), elbow, 3.1, 3.1, t);
            c.limb(elbow, hand, 3.1, 3.25, t);
        };
        match (arm, hand) {
            _ if napping(r) => bent(c, p(15.0, b + 0.6), p(16.0, b - 5.0)),
            (Arm::Rest, _) => bent(c, p(15.4, b), p(16.4, b + 6.6 + r.pose.sway * 0.7)),
            (Arm::Up, _) => bent(c, p(15.6, b + 1.0), p(16.6, b + 12.0)),
            (Arm::Wave(s), _) => bent(c, p(15.4, b + 0.6), p(16.0 + s * 3.0, b + 10.0)),
            (Arm::Out, _) => bent(c, p(13.0, b), p(17.8, b + 1.6)),
            (Arm::Point, _) => bent(c, p(13.0, b), p(19.0, b + 3.0)),
            (Arm::Hip, _) => bent(c, p(16.0, b + 1.4), p(12.6, b - 5.0)),
            (Arm::Hold, _) if hug(r) > 0.0 => {
                let k = hug(r);
                // Down first and then in, never across the eyes.
                let (down, close) = ((k * 2.0).min(1.0), (k * 2.0 - 1.0).max(0.0));
                let q = p(
                    17.4 - close * 15.6,
                    b + 6.6 - down * (14.6 + b) - close * 2.0,
                );
                let elbow = p(15.6 - close * 1.8, b - down * (8.0 + b));
                c.limb(p(8.6, -7.4), elbow, 2.4, 2.5, t);
                c.limb(elbow, q, 2.5, 2.7, t);
            }
            (_, Some(q)) => {
                c.limb(p(10.6, -6.6), q, 2.2, 2.6, t);
                if matches!(arm, Arm::Tap(_)) {
                    c.blob(q.0, q.1, 3.6, 3.4, 2.0, 0.0, t);
                    c.blob(q.0, q.1 + 0.6, 1.7, 1.4, 2.0, 0.0, Tones::flat(BLUSH));
                }
            }
            _ => {}
        }
    }
    fn heart(c: &mut Canvas, r: &Rig) {
        if r.pose.fill > 1.0 {
            let rise = (r.pose.fill - 1.0) * 10.0;
            let (x, y) = on(r, -4.0, 15.0 + rise);
            dab(c, (x, y), &["rr rr", "rwrrr", "rrrrr", " rrr ", "  r  "]);
        }
    }
    pet(
        "abrazo",
        Colors {
            line: 0x134425,
            base: 0x72b86c,
            shade: 0x3f9a5a,
            light: 0xa4ca7e,
            belly: 0xdcf3b8,
            belly_shade: 0xaedca2,
            accent: 0xd9744a,
            accent_shade: 0xb14c41,
            extra: 0xf58ab8,
        },
        Own {
            body: Critter {
                foot: (0.0, 0.0),
                arm_shape: Some(arms),
                head_shape: Some(shape),
                front: Some(heart),
                snack: Snack::Drop,
                job: Job::Letters,
                ..whole(part(12.0, 14.5, 2.7, 21.6), (5.2, -0.4), -4.4)
            },
            adapt: |p| {
                nap(p, 3.0);
                hop(p);
            },
            air: None,
        },
        // Spines down, arms closed very slowly, and one small heart.
        Clip::new("carefulhug", false, 9, 190, |i, _| Pose {
            fill: [0.0, 0.25, 0.5, 0.75, 1.0, 1.0, 1.1, 1.3, 0.0][i],
            arms: if i == 0 || i == 8 {
                (Arm::Rest, Arm::Rest)
            } else {
                (Arm::Hold, Arm::Hold)
            },
            stretch: [1.0, 1.03, 1.03, 1.0, 0.97, 0.95, 0.95, 0.97, 1.0][i],
            eyes: if i < 3 { Eyes::Open } else { Eyes::Happy },
            mouth: if i < 3 { Mouth::Small } else { Mouth::Smile },
            lean: [0.0, 0.0, 0.0, 0.0, 1.0, -1.0, 1.0, -1.0, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(5, 420), (8, 400)]),
    )
}

// Guisante: a round clay pot whose hair is made of strings of green pearls.

/// A string of pearls through some points.
fn pearls(c: &mut Canvas, pts: &[(f32, f32)]) {
    let mut s = Canvas::new();
    let long = |a: (f32, f32), b: (f32, f32)| {
        let (x, y) = (b.0 - a.0, b.1 - a.1);
        pow(x * x + y * y, 0.5).max(0.01)
    };
    let total: f32 = pts.windows(2).map(|p| long(p[0], p[1])).sum();
    let along = |k: f32| {
        let mut left = k * total;
        for p in pts.windows(2) {
            let d = long(p[0], p[1]);
            if left <= d {
                let u = left / d;
                return (
                    p[0].0 + (p[1].0 - p[0].0) * u,
                    p[0].1 + (p[1].1 - p[0].1) * u,
                );
            }
            left -= d;
        }
        pts[pts.len() - 1]
    };
    let n = (total / 4.6).round().max(1.0) as usize;
    for i in 0..=n * 5 {
        let (x, y) = along(i as f32 / (n * 5) as f32);
        s.set(x as i32, y as i32, ACCENT_SHADE);
    }
    for i in 0..=n {
        dab(
            &mut s,
            along(i as f32 / n as f32),
            &[" aa ", "awaa", "aaaA", " AA "],
        );
    }
    c.over(&s, Edge::Line(ACCENT_SHADE));
}

fn guisante() -> Pet {
    fn shape(c: &mut Canvas, r: &Rig) {
        let (x, y) = on(r, 0.0, 9.6);
        c.blob(x, y, r.w(12.6), 6.2, 2.3, 0.0, Tones::flat(ACCENT_SHADE));
        let mut pot = Canvas::new();
        let mid = r.on_head(0.0, 0.0, 0.0);
        turned(&mut pot, r, mid, (-13.2, 6.0), Tones::BODY, |h| {
            let v = ((2.0 - h) / 15.2).max(0.0);
            13.4 * pow(1.0 - pow(v, 3.0), 0.5)
        });
        let mut rim = Canvas::new();
        turned(&mut rim, r, mid, (4.6, 8.6), Tones::flat(LIGHT), |_| 14.4);
        pot.over(&rim, Edge::Line(SHADE));
        // Loose strings hang behind the pot; the ones that hold something go in front of it.
        for (side, arm) in [(-1.0, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if !napping(r) {
                locks(c, r, side, arm, None);
            }
        }
        c.over(&pot, Edge::Line(LINE));
        for s in [-1.0f32, 1.0] {
            let w = r.pose.sway * 0.8;
            let turn = r.pose.turn * 1.6;
            let p = |x: f32, h: f32| on(r, s * x + turn + w * (9.0 - h) * 0.06, h);
            pearls(
                c,
                &[p(6.2, 14.6), p(10.8, 11.6), p(13.4, 6.0), p(13.4, -3.6)],
            );
            pearls(c, &[p(2.0, 15.6), p(5.4, 12.0), p(8.2, 5.8)]);
        }
        if napping(r) {
            // Tucked in with its own hair.
            for s in [-1.0f32, 1.0] {
                let (p, q) = (|x: f32, h: f32| on(r, s * x, h), r.at(s * 2.6, 2.6));
                pearls(
                    c,
                    &[
                        p(9.6, 13.4),
                        p(16.4, 8.6),
                        p(16.6, -6.0),
                        (p(12.0, 0.0).0, q.1),
                        q,
                    ],
                );
            }
        }
    }
    fn locks(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let w = r.pose.sway;
        let p = |x: f32, h: f32| on(r, side * x, h);
        let floor = r.at(0.0, 2.4).1;
        let mut end = p(17.6, -12.0);
        end = (end.0 + w * 1.6, end.1.min(floor));
        match (arm, hand) {
            (Arm::Rest | Arm::Hip, None) => {
                pearls(
                    c,
                    &[
                        p(9.6, 13.4),
                        p(15.8, 9.6),
                        (p(17.8, 0.0).0 + w * 0.6, p(0.0, 0.0).1),
                        end,
                    ],
                );
            }
            (Arm::Mouth | Arm::Hold, Some(q)) => {
                pearls(c, &[p(16.0, 6.0), p(16.4, -5.0), q]);
            }
            (Arm::Tap(_), Some(q)) => pearls(c, &[p(10.0, 12.6), p(15.6, 8.0), q]),
            (Arm::Up, None) => pearls(c, &[p(9.6, 13.0), p(15.0, 12.6), p(19.0, 18.0)]),
            (Arm::Wave(s), None) => {
                pearls(c, &[p(9.6, 13.0), p(15.0, 12.0), p(18.4 + s * 2.0, 17.6)])
            }
            (Arm::Point, None) => pearls(c, &[p(9.6, 13.0), p(15.6, 9.0), p(21.0, 10.0)]),
            (Arm::Out, None) => pearls(c, &[p(9.6, 13.0), p(15.4, 8.0), p(18.8, 1.0)]),
            _ => {}
        }
    }
    /// The string it counts on, held between both hands: three pearls turn to gold.
    fn count(c: &mut Canvas, r: &Rig) {
        let done = r.pose.fill;
        if done <= 0.0 {
            return;
        }
        let mut s = Canvas::new();
        let (x, y) = r.at(0.0, 5.6);
        s.limb((x - 13.0, y), (x + 13.0, y), 0.5, 0.5, Tones::flat(EXTRA));
        for i in 0..4 {
            // Each one slides from the right end to the left end when its turn comes.
            let k = (done - 1.0 - i as f32).clamp(0.0, 1.0);
            let px = x + 11.0 - (3 - i) as f32 * 4.0 - k * 10.0;
            let art: &[&str] = if k >= 1.0 {
                &[" yy ", "ywyy", "yyyd", " dd "]
            } else {
                &[" aa ", "awaa", "aaaA", " AA "]
            };
            dab(&mut s, (px, y), art);
        }
        c.over(&s, Edge::Line(LINE));
    }
    pet(
        "guisante",
        Colors {
            line: 0x552b2f,
            base: 0xf3a6a0,
            shade: 0xd07b88,
            light: 0xffc6b6,
            belly: 0xffe9e2,
            belly_shade: 0xf3c6c2,
            accent: 0x74b35a,
            accent_shade: 0x2d9150,
            extra: 0x4f8f4a,
        },
        Own {
            body: Critter {
                foot: (3.4, 1.9),
                foot_x: 5.4,
                arm_shape: Some(locks),
                arm_tones: LEAF,
                head_shape: Some(shape),
                front: Some(count),
                snack: Snack::Drop,
                job: Job::Abacus,
                ..whole(part(13.6, 13.4, 2.7, 15.4), (5.8, -0.6), -4.6)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 5.0);
                p.sit |= p.fill == NAP;
            },
            air: None,
        },
        // Counts on a string, pearl by pearl, and shakes its mane at the total.
        Clip::new("beadcount", false, 10, 150, |i, t| Pose {
            fill: [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 0.0, 0.0, 0.0][i],
            arms: if i < 7 {
                (Arm::Hold, Arm::Hold)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            look: ([1, 0, -1, 0, -1, 0, -1, 0, 0, 0][i], i32::from(i < 7)),
            eyes: if i < 7 { Eyes::Open } else { Eyes::Happy },
            mouth: if i < 7 { Mouth::Small } else { Mouth::Laugh },
            sway: if i < 7 { 0.0 } else { [2.4, -2.4, 2.4][i - 7] },
            lean: if i < 7 { 0.0 } else { [2.0, -2.0, 2.0][i - 7] },
            fx: if i >= 7 {
                Fx::Sparkle((t * 10.0) as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        }),
    )
}

// Pinito: a bonsai with three clouds of leaves; its wide tray is its face.

fn pinito() -> Pet {
    fn cloud(c: &mut Canvas, (x, y): (f32, f32), w: f32, h: f32) {
        let mut m = Canvas::new();
        for (dx, dy, k) in [
            (-0.52f32, 0.1f32, 0.55f32),
            (0.52, 0.1, 0.55),
            (0.0, -0.18, 0.7),
        ] {
            m.blob(
                x + dx * w,
                y + dy * h,
                w * k * 0.9,
                h * (k + 0.2),
                2.1,
                0.0,
                LEAF,
            );
        }
        m.blob(x, y + h * 0.3, w, h * 0.6, 2.6, 0.0, LEAF);
        // Light on top, shade below, both along the whole pad.
        let src = m.clone();
        for j in 0..CELL as i32 {
            for i in 0..CELL as i32 {
                if src.get(i, j) == 0 {
                    continue;
                }
                let above = src.get(i, j - 1) == 0 || src.get(i, j - 2) == 0;
                let below = src.get(i, j + 1) == 0;
                let tone = if below {
                    ACCENT_SHADE
                } else if above && (i as f32) < x + w * 0.45 {
                    DARK
                } else {
                    ACCENT
                };
                m.set(i, j, tone);
            }
        }
        c.over(&m, Edge::Line(LINE));
    }
    fn tree(c: &mut Canvas, r: &Rig) {
        let droop = if napping(r) { 1.6 } else { 0.0 };
        let s = r.pose.sway * 0.7;
        let wood = Tones::flat(EXTRA);
        c.curve(
            &[
                on(r, 3.0, 5.0),
                on(r, 0.0, 10.0),
                on(r, -3.0, 14.0),
                on(r, 1.6 + s * 0.4, 19.0 - droop * 1.6),
                on(r, s - droop * 1.6, 24.0 - droop * 3.0),
            ],
            2.6,
            1.5,
            wood,
        );
        let left = on(r, -10.4 + s * 0.6, 14.6 - droop * 2.0);
        let right = on(r, 10.6 + s * 0.8, 18.0 - droop * 2.0);
        c.limb(on(r, -2.0, 12.4), left, 1.2, 1.0, wood);
        c.limb(on(r, 0.6, 17.0), right, 1.2, 1.0, wood);
        cloud(c, left, 6.4, 3.4);
        cloud(c, right, 7.0, 3.6);
        cloud(
            c,
            on(r, -0.6 + s - droop * 1.6, 25.4 - droop * 3.0),
            9.0,
            4.6,
        );
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        tree(c, r);
        let mut moss = Canvas::new();
        let (x, y) = on(r, -5.0, 7.0);
        moss.blob(x, y, 7.0, 2.6, 2.0, 0.0, LEAF);
        let (x, y) = on(r, 9.6, 7.4);
        moss.blob(x, y, 2.8, 2.4, 2.4, 0.0, Tones(BELLY_SHADE, SHADE, BELLY));
        c.over(&moss, Edge::Line(LINE));
        let mut tray = Canvas::new();
        let (x, y) = on(r, 0.0, -1.0);
        tray.blob(x, y, r.w(15.6), 7.4 * r.pose.stretch, 4.6, 0.0, Tones::BODY);
        let mut front = Canvas::new();
        let panel = r.on_head(0.0, 0.0, 0.6);
        turned(&mut front, r, panel, (-6.4, 4.4), Tones::flat(BELLY), |h| {
            12.0 - ((h + 1.0).abs() - 4.0).max(0.0)
        });
        tray.inside(&front);
        let mut rim = Canvas::new();
        let top = r.on_head(0.0, 0.0, 0.0);
        turned(&mut rim, r, top, (4.2, 7.2), Tones::flat(LIGHT), |_| 16.8);
        tray.over(&rim, Edge::Line(SHADE));
        c.over(&tray, Edge::Line(LINE));
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let hand = if arm == Arm::Hold {
            Some(r.at(side * 6.4, 4.0))
        } else {
            hand
        };
        limb_arm(c, r, side, arm, hand, (16.0, 1.6), 1.8, Tones::BODY);
    }
    /// Tiny scissors in its hand and the needles that have to go.
    fn snip(c: &mut Canvas, r: &Rig) {
        let f = r.pose.fill;
        if f <= 0.0 {
            return;
        }
        let f = f as i32;
        // A needle grows, is cut, and falls.
        let (x, y) = on(r, 19.0, 17.6);
        match f {
            4 | 9 => dab(c, (x, y + 9.0), &["ddd"]),
            5 | 10 => dab(c, (x + 1.0, r.at(0.0, 1.5).1), &["ddd"]),
            6 => {}
            _ => dab(c, (x, y), &["  d", " dd", "dd "]),
        }
        let open = [
            "w   w", "ww ww", " www ", "  w  ", " r r ", "rr rr", "rr rr",
        ];
        let shut = [
            "  w  ", "  w  ", "  w  ", "  w  ", " r r ", "rr rr", "rr rr",
        ];
        match f {
            2 => dab(c, (x + 1.0, y + 7.0), &open),
            3 | 7 | 8 => dab(c, (x + 1.0, y + 4.6), &open),
            4 | 9 => dab(c, (x + 1.0, y + 4.6), &shut),
            _ => {}
        }
    }
    let mut p = pet(
        "pinito",
        Colors {
            line: 0x17364c,
            base: 0x6aa5c4,
            shade: 0x4a7da9,
            light: 0x85bed1,
            belly: 0xdff1f8,
            belly_shade: 0xb4d8ec,
            accent: 0x4a9a52,
            accent_shade: 0x03754c,
            extra: 0x8c5f41,
        },
        Own {
            body: Critter {
                foot: (3.4, 1.8),
                foot_x: 8.0,
                arm_shape: Some(arms),
                head_shape: Some(shape),
                front: Some(snip),
                snack: Snack::Drop,
                job: Job::Laptop,
                ..whole(part(16.0, 11.0, 4.0, 10.2), (6.2, 0.0), -3.6)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 9.0);
                p.sit |= p.fill == NAP;
                desk(p, 2.0);
            },
            air: None,
        },
        // Snips one needle, leans back to check, and snips another just in case.
        Clip::new("snipsnip", false, 10, 170, |i, _| Pose {
            fill: i as f32 + 1.0,
            arms: (
                Arm::Rest,
                if matches!(i, 0 | 4 | 5) {
                    Arm::Rest
                } else {
                    Arm::Up
                },
            ),
            look: ([1, 1, 1, 1, 0, 0, 1, 1, 1, 0][i], -1),
            lean: [0.0, 0.0, 0.0, 0.0, -3.0, -3.0, 0.0, 0.0, 0.0, 0.0][i],
            eyes: match i {
                4 | 5 => Eyes::Half,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if i == 9 { Mouth::Laugh } else { Mouth::Small },
            ..Pose::default()
        }),
    );
    // Nothing else here is brown-black, so that slot is the light on the leaves.
    p.palette[DARK as usize - 1] = 0x8ccb6c;
    p
}

// Hueso: an avocado stone taking root in a glass of water, held up by toothpicks.

fn hueso() -> Pet {
    const RIM: f32 = 14.0;
    fn glass(h: f32) -> f32 {
        11.0 + h * 0.17
    }
    fn stone(c: &mut Canvas, r: &Rig) {
        turned(
            c,
            r,
            r.on_head(0.0, 0.0, 0.0),
            (-12.0, 12.0),
            Tones::BODY,
            |h| {
                let v = h / 12.0;
                11.8 * pow((1.0 - v * v).max(0.0), 0.5) * (1.0 - v * 0.1)
            },
        );
        // The crack it sprouts from.
        let mut crack = Canvas::new();
        crack.poly(
            &[on(r, -2.2, 13.0), on(r, 2.2, 13.0), on(r, 0.0, 5.6)],
            BELLY,
        );
        c.inside(&crack);
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        let floor = r.at(0.0, 0.0);
        let (deep, new) = (r.pose.fill.clamp(0.0, 1.0), r.pose.fill > 1.0);
        let top = on(r, 0.0, 11.0);
        let tip = on(r, r.pose.sway * 1.2, 15.4);
        let green = Tones::flat(EXTRA);
        c.limb(top, tip, 1.1, 0.9, green);
        let flap = if napping(r) {
            1.4
        } else {
            -r.pose.ears.max(0.0)
        };
        for s in [-1.0f32, 1.0] {
            c.blob(
                tip.0 + s * 3.6,
                tip.1 - 0.6 + flap,
                3.6,
                1.7,
                2.0,
                s * (-0.35 + flap * 0.2),
                green,
            );
        }
        if new {
            c.blob(tip.0, tip.1 - 2.6, 1.7, 3.0, 2.0, 0.0, green);
        }
        // The glass, its water, and the roots in it.
        let mut g = Canvas::new();
        turned(&mut g, r, floor, (0.0, RIM), Tones::flat(WHITE), glass);
        let mut water = Canvas::new();
        let slosh = r.pose.lean * 0.6 + r.pose.sway * 0.5;
        for x in 0..CELL as i32 {
            let u = (x as f32 + 0.5 - floor.0) / 12.0;
            let level = floor.1 - (10.8 + u * slosh) * r.pose.stretch;
            for y in level.round() as i32..CELL as i32 {
                water.set(
                    x,
                    y,
                    if y == level.round() as i32 {
                        SKY
                    } else {
                        ACCENT
                    },
                );
            }
        }
        g.inside(&water);
        let mut base = Canvas::new();
        turned(
            &mut base,
            r,
            floor,
            (0.0, 1.4),
            Tones::flat(ACCENT_SHADE),
            glass,
        );
        g.inside(&base);
        c.over(&g, Edge::Line(LINE));

        let mut s = Canvas::new();
        stone(&mut s, r);
        c.over(&s, Edge::Line(SHADE));
        // Under water the stone looks darker and the glass runs in front of it.
        let mut front = Canvas::new();
        turned(&mut front, r, floor, (0.0, 10.2), Tones::flat(LINE), glass);
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                if s.get(x, y) != 0 && front.get(x, y) != 0 {
                    c.set(x, y, SHADE);
                }
            }
        }
        for (i, x) in [-4.6f32, 0.2, 5.0].into_iter().enumerate() {
            let w = wave(i as f32 * 0.3 + deep * 1.5) * 0.9 + r.pose.sway * 0.7;
            let long = if i == 1 { 5.6 - deep * 4.2 } else { 5.0 };
            let mut root = Canvas::new();
            root.curve(
                &[
                    r.at(x * 0.7, 10.4),
                    r.at(x + w, (10.4 + long) * 0.5),
                    r.at(x * 1.2 - w, long),
                ],
                1.0,
                0.6,
                Tones::flat(BELLY),
            );
            c.over(&root, Edge::Melt);
        }
        let shine = [r.at(-9.4, 8.6), r.at(-9.0, 4.0)];
        c.limb(shine[0], shine[1], 0.7, 0.7, Tones::flat(WHITE));
        let (a, b) = (
            r.at(-glass(RIM) + 0.6, RIM - 0.6),
            r.at(glass(RIM) - 0.6, RIM - 0.6),
        );
        c.limb(a, b, 0.5, 0.5, Tones::flat(ACCENT_SHADE));
    }
    fn picks(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let t = Tones(BELLY, BELLY_SHADE, BELLY);
        let from = on(r, side * 9.0, -3.4);
        match (arm, hand) {
            (Arm::Mouth, Some(q)) => c.limb((q.0 + side * 3.0, q.1 + 1.0), q, 1.3, 1.1, t),
            (Arm::Rest | Arm::Hold | Arm::Hip, _) | (_, None) => {
                let (x, y) = r.at(side * 20.4, RIM + 2.0);
                c.limb(from, (x, y), 1.1, 0.5, t);
            }
            (_, Some(q)) => c.limb(from, q, 1.3, 1.0, t),
        }
    }
    pet(
        "hueso",
        Colors {
            line: 0x512b15,
            base: 0xcf9362,
            shade: 0xb36742,
            light: 0xdbb17e,
            belly: 0xf8dcb4,
            belly_shade: 0xe7bc96,
            accent: 0x9fdbe6,
            accent_shade: 0x75b3cb,
            extra: 0x6fb552,
        },
        Own {
            body: Critter {
                foot: (0.0, 0.0),
                arm_shape: Some(picks),
                head_shape: Some(shape),
                snack: Snack::Drop,
                job: Job::Notes,
                ..whole(part(12.0, 12.0, 2.0, 21.4), (5.6, 1.0), -2.8)
            },
            adapt: |p| {
                nap(p, 2.0);
                hop(p);
            },
            air: None,
        },
        // One root stretches down to the glass, and a brand new leaf pops open.
        Clip::new("rootreach", false, 9, 160, |i, _| Pose {
            fill: [0.0, 0.25, 0.5, 0.75, 1.0, 1.0, 1.1, 1.1, 1.1][i],
            stretch: [1.0, 1.02, 1.04, 1.05, 1.06, 0.95, 1.05, 1.0, 1.0][i],
            look: (0, i32::from(i < 5)),
            eyes: match i {
                0 => Eyes::Open,
                1..=3 => Eyes::Half,
                4 | 5 => Eyes::Closed,
                6 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0..=4 => Mouth::Small,
                5 => Mouth::Flat,
                6 => Mouth::Oh,
                _ => Mouth::Laugh,
            },
            ears: if i == 6 { 1.0 } else { 0.0 },
            fx: if i >= 6 {
                Fx::Sparkle(i as u8)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(4, 300), (8, 420)]),
    )
}

// Boleto: a stout porcini with a cap like a bread bun and a train ticket tucked in it.

fn boleto() -> Pet {
    const CREAM: Tones = Tones::BELLY;
    fn ticket(c: &mut Canvas, at: (f32, f32), holed: bool, near: bool) {
        let mut t = Canvas::new();
        match (holed, near) {
            (false, _) => dab(
                &mut t,
                at,
                &[
                    "ggggggggggg",
                    "gdddggggggg",
                    "ggggggggggg",
                    "gddddgggggg",
                    "ggggggggggg",
                ],
            ),
            (true, false) => dab(
                &mut t,
                at,
                &[
                    "ggggggggggg",
                    "gdddggg##gg",
                    "ggggggg##gg",
                    "gddddgggggg",
                    "ggggggggggg",
                ],
            ),
            // Held out towards you, a little bigger.
            (true, true) => dab(
                &mut t,
                at,
                &[
                    "gggggggggggggg",
                    "ggdddddggg##gg",
                    "gggggggggg##gg",
                    "ggddddddgggggg",
                    "gggggggggggggg",
                    "ggdddddggggggg",
                    "gggggggggggggg",
                ],
            ),
        }
        c.over(&t, Edge::Line(LINE));
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        let mid = r.on_head(0.0, 0.0, 0.0);
        turned(c, r, mid, (-17.4, 6.0), CREAM, |h| {
            let v = (h + 17.4) / 23.4;
            let foot = ((0.3 - v) / 0.3).max(0.0);
            (13.8 - v * 2.6) * pow(1.0 - pow(foot, 2.6), 0.5)
        });
        arms_behind(c, r, BELLY_SHADE, arms);
        let mut cap = Canvas::new();
        let at = on(r, 0.0, 3.0);
        dome(&mut cap, r, at, 17.6, 14.4, 4.4, 2.4, Tones::BODY);
        let mut rim = Canvas::new();
        turned(&mut rim, r, at, (-4.4, -2.4), Tones::flat(LIGHT), |_| 20.0);
        cap.inside(&rim);
        if !(2.0..9.0).contains(&r.pose.fill) {
            let mut t = Canvas::new();
            dab(
                &mut t,
                on(r, 9.0, 4.4),
                &[
                    " gggggg", " gg##gg", " gg##gg", " gggggg", "ggdddg ", "gggggg ", "gdddgg ",
                    "gggggg ",
                ],
            );
            t.outline(LINE);
            // Its lower end is behind the rim.
            for y in on(r, 0.0, 0.8).1 as i32..CELL as i32 {
                for x in 0..CELL as i32 {
                    t.set(x, y, NONE);
                }
            }
            cap.inside(&t);
        }
        c.over(&cap, Edge::Line(LINE));
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if let Some([elbow, hand]) = cap_arm(r, side, arm, 17.2, 0.0) {
            c.limb(on(r, side * 11.0, -8.0), elbow, 1.9, 1.9, CREAM);
            c.limb(elbow, hand, 1.9, 2.0, CREAM);
        } else {
            limb_arm(c, r, side, arm, hand, (13.0, -8.0), 2.1, CREAM);
        }
    }
    fn punch(c: &mut Canvas, r: &Rig) {
        let f = r.pose.fill as i32;
        if (2..9).contains(&f) {
            let near = f >= 7;
            let at = if near {
                r.at(0.0, 4.6)
            } else {
                r.at(-2.0, 5.0)
            };
            ticket(c, at, f >= 4, near);
        }
        let tool: &[&str] = if f == 4 {
            &["       ", "wwwrrrr", "wwwrrrr", "       "]
        } else {
            &["www  rr", "  wrrr ", "  wrrr ", "www  rr"]
        };
        if (3..6).contains(&f) {
            dab(c, r.at(if f == 4 { 7.4 } else { 9.4 }, 6.0), tool);
            let (x, y) = r.at(14.6, 5.6);
            c.blob(x, y, 2.4, 2.3, 2.0, 0.0, CREAM);
        }
        if f == 5 || f == 6 {
            dab(c, r.at(6.4, if f == 5 { 1.6 } else { 0.8 }), &["gg", "gg"]);
        }
    }
    pet(
        "boleto",
        Colors {
            line: 0x3b1403,
            base: 0xbd7a4e,
            shade: 0xa04e32,
            light: 0xd9a876,
            belly: 0xfbe9cc,
            belly_shade: 0xe8caad,
            accent: 0x7fae4f,
            accent_shade: 0x3f8d45,
            extra: 0xe9c66b,
        },
        Own {
            body: Critter {
                foot: (3.8, 1.9),
                foot_x: 6.0,
                foot_tones: LEAF,
                arm_shape: Some(|c, r, side, arm, hand| {
                    if in_front(arm) {
                        arms(c, r, side, arm, hand);
                    }
                }),
                arm_tones: CREAM,
                head_shape: Some(shape),
                front: Some(punch),
                snack: Snack::Cheese,
                job: Job::Letters,
                ..whole(part(16.0, 17.0, 2.4, 19.0), (5.8, -6.4), -10.4)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 7.0);
                desk(p, 3.0);
                p.sit |= p.fill == NAP;
            },
            air: None,
        },
        // Takes out a ticket, punches it, lets the paper dot fall and hands it over with a bow.
        Clip::new("ticketpunch", false, 10, 150, |i, _| Pose {
            fill: i as f32 + 1.0,
            arms: match i {
                0 => (Arm::Rest, Arm::Up),
                2..=4 => (Arm::Hold, Arm::Hip),
                9 => (Arm::Rest, Arm::Rest),
                _ => (Arm::Hold, Arm::Hold),
            },
            head: (
                0.0,
                [0.0, -3.0, -3.0, -2.0, -3.0, -3.0, -3.0, -2.0, -2.0, 0.0][i],
            ),
            look: (
                [1, 0, 1, 1, 1, 0, 0, 0, 0, 0][i],
                [-1, 1, 1, 1, 1, 1, 0, 0, 0, 0][i],
            ),
            eyes: match i {
                3 => Eyes::Closed,
                6 | 7 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: if i >= 5 { Mouth::Smile } else { Mouth::Small },
            stretch: [1.0, 1.0, 1.0, 0.97, 1.0, 1.0, 0.97, 0.95, 1.0, 1.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 2.0, 3.0, 0.0, 0.0][i],
            fx: if i == 3 { Fx::TapLines(0) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(3, 200), (7, 420), (9, 300)]),
    )
}

// Quinteto: five enoki tied with a ribbon that sing together, each at its own height.

fn quinteto() -> Pet {
    /// Where the two outer singers go: this pet has no arms, so they do the waving.
    fn outer(r: &Rig, side: f32) -> (f32, f32) {
        let arm = if side < 0.0 {
            r.pose.arms.0
        } else {
            r.pose.arms.1
        };
        let high = if side < 0.0 { 0.0 } else { 3.0 };
        let (x, h) = match arm {
            _ if napping(r) => (16.4, -5.0 + high * 0.4),
            Arm::Rest => (17.0, -1.0 + high),
            Arm::Up => (17.6, 9.0 + high * 0.5),
            Arm::Wave(s) => (17.6 + s * 1.4, 7.0 - s.abs() * 1.4),
            Arm::Out | Arm::Point => (17.0, 4.0),
            Arm::Hip => (16.8, -4.6 + high * 0.4),
            Arm::Tap(k) => (15.6, -2.0 - k * 6.0),
            Arm::Mouth | Arm::Hold => (12.4, -11.6),
        };
        // Never out of the frame, however squashed.
        on(r, side * x.min(17.0 / r.w(1.0)), h)
    }
    /// The little round cap every singer wears, with its shine.
    fn hat(c: &mut Canvas, r: &Rig, at: (f32, f32), w: f32, h: f32) {
        let mut m = Canvas::new();
        dome(&mut m, r, at, w, h, 1.0, 2.2, Tones::flat(EXTRA));
        let mut shine = Canvas::new();
        shine.blob(
            at.0 - w * 0.4,
            at.1 - h * 0.66,
            w * 0.3,
            h * 0.17,
            2.0,
            0.0,
            Tones::flat(WHITE),
        );
        m.inside(&shine);
        c.over(&m, Edge::Line(SHADE));
    }
    fn singer(c: &mut Canvas, r: &Rig, at: (f32, f32), root: f32, turn: usize) {
        let mut s = Canvas::new();
        let foot = r.at(root, 7.0);
        let knee = ((foot.0 + at.0 * 2.0) / 3.0, (foot.1 * 2.0 + at.1) / 3.0);
        s.curve(&[foot, knee, at], 1.8, 1.6, Tones::flat(BELLY));
        let mut cap = Canvas::new();
        dome(
            &mut cap,
            r,
            at,
            4.9,
            4.0,
            5.0,
            2.3,
            Tones(LIGHT, BASE, LIGHT),
        );
        s.over(&cap, Edge::Line(SHADE));
        hat(&mut s, r, (at.0, at.1 - 2.4 * r.pose.stretch), 5.8, 4.2);
        let f = r.pose.fill;
        let sings = if f > 0.0 {
            f as usize == turn || f >= 6.0
        } else {
            matches!(r.pose.mouth, Mouth::Oh | Mouth::Laugh)
        };
        let shut = matches!(r.pose.eyes, Eyes::Closed | Eyes::Happy | Eyes::Half);
        let (x, y) = (at.0 + r.pose.turn * 1.2, at.1);
        dab(
            &mut s,
            (x, y),
            match (shut, sings) {
                (false, false) => &["", "", "", "", " #    # ", " #    # ", "p  ##  p", "", ""],
                (false, true) => &[
                    "", "", "", "", " #    # ", " #    # ", "p  rr  p", "   rr   ", "",
                ],
                (true, false) => &["", "", "", "", "        ", "##    ##", "p  ##  p", "", ""],
                (true, true) => &[
                    "", "", "", "", " #    # ", "# #  # #", "p  rr  p", "   rr   ", "",
                ],
            },
        );
        c.over(&s, Edge::Line(LINE));
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let low = if napping(r) { 1.0 } else { 0.0 };
        // They sway one after another, not all at once.
        singer(
            c,
            r,
            on(r, -9.6 - s * 0.8 - low * 2.0, 14.0 - low * 5.0),
            -2.0,
            2,
        );
        singer(
            c,
            r,
            on(r, 9.6 + s * 0.4 + low * 2.0, 15.6 - low * 5.0),
            2.0,
            4,
        );
        let front = |a: Arm| matches!(a, Arm::Tap(_) | Arm::Mouth | Arm::Hold);
        for (side, arm, n) in [(-1.0f32, r.pose.arms.0, 1), (1.0, r.pose.arms.1, 5)] {
            if !front(arm) {
                let (x, y) = outer(r, side);
                singer(c, r, (x, y + s * side * 0.7), side * 4.0, n);
            }
        }
        let floor = r.at(0.0, 0.0);
        let mut bunch = Canvas::new();
        turned(&mut bunch, r, floor, (1.0, 14.0), Tones::BELLY, |h| {
            6.4 + (h - 7.0).abs() * 0.24
        });
        for x in [-3.4f32, 0.0, 3.4] {
            let mut line = Canvas::new();
            line.limb(
                r.at(x, 1.0),
                r.at(x, 14.0),
                0.5,
                0.5,
                Tones::flat(BELLY_SHADE),
            );
            bunch.inside(&line);
        }
        let mut ribbon = Canvas::new();
        turned(&mut ribbon, r, floor, (5.6, 9.2), Tones::ACCENT, |_| 7.4);
        bunch.over(&ribbon, Edge::Melt);
        c.over(&bunch, Edge::Line(LINE));
        let mut lead = Canvas::new();
        dome(
            &mut lead,
            r,
            on(r, 0.0, -2.0),
            11.0,
            8.0,
            7.6,
            2.3,
            Tones(LIGHT, BASE, LIGHT),
        );
        hat(&mut lead, r, on(r, 0.0, 2.4), 13.0, 7.4);
        c.over(&lead, Edge::Line(LINE));
    }
    fn front(c: &mut Canvas, r: &Rig) {
        let mut bow = Canvas::new();
        let (x, y) = r.at(8.4, 7.4);
        dab(&mut bow, (x, y), &["aa  aa", "aaAAaa", "aaAAaa", "aa  aa"]);
        c.over(&bow, Edge::Line(LINE));
        for (side, arm, n) in [(-1.0f32, r.pose.arms.0, 1), (1.0, r.pose.arms.1, 5)] {
            if matches!(arm, Arm::Tap(_) | Arm::Mouth | Arm::Hold) {
                singer(c, r, outer(r, side), side * 5.0, n);
            }
        }
        // The chord: three notes that rise together.
        if r.pose.fill >= 6.0 {
            let up = (r.pose.fill - 6.0) * 2.0;
            for (x, h) in [(-19.0, 9.0), (0.4, 14.0), (20.0, 11.0)] {
                dab(c, on(r, x, h + up), &[" aa", " a ", "aa ", "aa "]);
            }
        }
    }
    pet(
        "quinteto",
        Colors {
            line: 0x46361f,
            base: 0xf7e6bd,
            shade: 0xdabb91,
            light: 0xfffae8,
            belly: 0xfffdf2,
            belly_shade: 0xebe0c3,
            accent: 0xc2559a,
            accent_shade: 0x8e3789,
            extra: 0xe8927c,
        },
        Own {
            body: Critter {
                foot: (3.0, 1.7),
                foot_x: 3.8,
                foot_tones: Tones::BELLY,
                arm: 0.0,
                head_shape: Some(shape),
                front: Some(front),
                snack: Snack::Drop,
                job: Job::Book,
                ..whole(part(17.0, 17.0, 2.0, 20.0), (5.6, -2.0), -5.8)
            },
            adapt: |p| {
                nap(p, 2.0);
                peek(p, 4.0);
                desk(p, 1.0);
                p.sit |= p.fill == NAP;
            },
            air: None,
        },
        // One voice after another from left to right, then the whole chord.
        Clip::new("harmony", false, 9, 170, |i, _| Pose {
            fill: [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0][i],
            eyes: if i >= 5 { Eyes::Happy } else { Eyes::Open },
            mouth: match i {
                2 => Mouth::Oh,
                5..=8 => Mouth::Laugh,
                _ => Mouth::Small,
            },
            stretch: [1.0, 1.0, 1.0, 1.0, 1.0, 0.95, 1.03, 1.03, 1.0][i],
            sway: [-1.0, -0.5, 0.0, 0.5, 1.0, 0.0, 0.6, -0.6, 0.0][i],
            ..Pose::default()
        })
        .hold(&[(8, 420)]),
    )
}

// Micena: a slim mushroom under a tall bell that glows like a street lamp.

fn micena() -> Pet {
    const PALE: Tones = Tones::BELLY;
    const RIM: f32 = -2.0;
    /// How bright the bell is, 0..1.
    fn glow(p: &Pose) -> f32 {
        match p.fill as i32 {
            1 | 3 => 1.0,
            4..=9 => 0.6,
            _ => 0.0,
        }
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        let mid = r.on_head(0.0, 0.0, 0.0);
        turned(c, r, mid, (-18.6, 2.0), PALE, |h| {
            let foot = ((-14.0 - h) / 4.6).max(0.0);
            (8.8 - (h + 18.6) * 0.04) * pow(1.0 - pow(foot, 2.4), 0.5)
        });
        arms_behind(c, r, BELLY_SHADE, arms);
        // Light from inside the bell falls on the forehead.
        let mut lit = Canvas::new();
        turned(
            &mut lit,
            r,
            mid,
            (RIM - 2.6, 2.0),
            Tones::flat(ACCENT),
            |_| 12.0,
        );
        c.inside(&lit);
        let g = glow(r.pose);
        let mut bell = Canvas::new();
        let body = if g >= 1.0 {
            Tones(LIGHT, BASE, WHITE)
        } else {
            Tones::BODY
        };
        // The tip bends forward a little and swings.
        let bend = 2.4 + r.pose.sway * 0.9 + if napping(r) { 2.0 } else { 0.0 };
        for i in 0..44 {
            let k = i as f32 / 43.0;
            let w = 11.4 * pow(1.0 - pow(k, 2.0), 0.64) + 3.4 * pow(1.0 - k, 4.0) + 1.5;
            let (x, y) = on(r, bend * k * k * k, RIM + 1.6 + k * 18.4);
            let mut row = Canvas::new();
            row.limb(
                (x - r.w(w) + 0.6, y),
                (x + r.w(w) - 0.6, y),
                0.6,
                0.6,
                Tones::flat(BASE),
            );
            bell.over(&row, Edge::Melt);
        }
        model(&mut bell, body);
        let mut ribs = Canvas::new();
        for s in [-1.0f32, 0.0, 1.0] {
            let tip = on(r, bend * 0.6 + s * 1.6, RIM + 16.0);
            ribs.curve(
                &[
                    tip,
                    on(r, s * 6.4 + bend * 0.2, RIM + 10.0),
                    on(r, s * 9.0, RIM),
                ],
                0.5,
                0.6,
                Tones::flat(if g > 0.0 { WHITE } else { LIGHT }),
            );
        }
        bell.inside(&ribs);
        let mut hem = Canvas::new();
        for i in 0..6 {
            let (x, y) = on(r, -13.0 + i as f32 * 5.2, RIM + 0.4);
            hem.blob(x, y, r.w(2.7), 2.7, 2.0, 0.0, Tones::flat(ACCENT));
        }
        bell.over(&hem, Edge::Melt);
        c.over(&bell, Edge::Line(LINE));
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        if let Some([elbow, hand]) = cap_arm(r, side, arm, 15.8, RIM) {
            c.limb(on(r, side * 7.6, -9.6), elbow, 1.4, 1.4, PALE);
            c.limb(elbow, hand, 1.4, 1.6, PALE);
        } else {
            limb_arm(c, r, side, arm, hand, (8.4, -9.6), 1.5, PALE);
        }
    }
    /// Light has no outline: a pool on the floor and, in its clip, five sparks round the tip.
    fn light(c: &mut Canvas, p: &Pose) {
        let spark = |c: &mut Canvas, x: f32, y: f32, front: bool| {
            let (x, y) = (x.round() as i32, y.round() as i32);
            for (j, row) in [" aa ", "awwa", "awwa", " aa "].iter().enumerate() {
                for (i, ch) in row.chars().enumerate() {
                    let (px, py) = (x + i as i32, y + j as i32);
                    if ch != ' ' && (front || c.get(px, py) == 0) {
                        c.set(px, py, if ch == 'w' { WHITE } else { ACCENT });
                    }
                }
            }
        };
        let f = p.fill as i32;
        if p.dy > -2.0 && p.cut == CELL as i32 {
            // A pool of light on the floor.
            for (y, half) in [(42, 12.0), (43, 15.0), (44, 13.0)] {
                for x in 0..CELL as i32 {
                    let d = (x as f32 + 0.5 - 24.0 - p.dx).abs();
                    if d <= half && c.get(x, y) == 0 {
                        c.set(x, y, ACCENT);
                    }
                }
            }
        }
        if f >= 4 {
            for i in 0..5 {
                let turn = (i as f32 / 5.0 + f as f32 * 0.06) * 2.0 * PI;
                let k = ((f - 3) as f32 / 3.0).min(1.0);
                let deep = sin(turn);
                spark(
                    c,
                    22.0 + p.dx + cos(turn) * (18.0 - k * 2.0),
                    26.0 - k * 16.0 + deep * 4.0 * k,
                    deep > 0.0 && k >= 1.0,
                );
            }
        }
    }
    pet(
        "micena",
        Colors {
            line: 0x263760,
            base: 0x6fa8f0,
            shade: 0x5f7bd3,
            light: 0x9ad6ff,
            belly: 0xeaf6ff,
            belly_shade: 0xc5daf5,
            accent: 0x7ff0d8,
            accent_shade: 0x25cac6,
            extra: 0xb58cf0,
        },
        Own {
            body: Critter {
                foot: (2.8, 1.7),
                foot_x: 4.0,
                foot_tones: PALE,
                arm_shape: Some(|c, r, side, arm, hand| {
                    if in_front(arm) {
                        arms(c, r, side, arm, hand);
                    }
                }),
                arm_tones: PALE,
                head_shape: Some(shape),
                snack: Snack::Drop,
                job: Job::Book,
                ..whole(part(14.0, 17.0, 2.0, 20.0), (4.4, -8.2), -12.0)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 8.0);
                desk(p, 2.0);
                p.sit |= p.fill == NAP;
            },
            air: Some(light),
        },
        // The bell pulses twice, and five sparks float out and circle round its tip.
        Clip::new("sporelight", false, 10, 170, |i, _| Pose {
            fill: i as f32,
            stretch: [1.0, 1.03, 0.97, 1.03, 0.97, 1.0, 1.0, 1.0, 1.0, 1.0][i],
            eyes: match i {
                0 => Eyes::Open,
                1..=3 => Eyes::Closed,
                4..=6 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            look: (0, if (4..7).contains(&i) { -1 } else { 0 }),
            mouth: if i > 6 { Mouth::Smile } else { Mouth::Small },
            sway: wave(i as f32 / 10.0) * 0.6,
            ..Pose::default()
        }),
    )
}

// Umebo: a rice ball that wears its seaweed as an apron with a pocket.

fn umebo() -> Pet {
    fn shape(c: &mut Canvas, r: &Rig) {
        let (l, s, t) = (on(r, -9.2, -7.2), on(r, 9.2, -7.2), on(r, 0.0, 7.6));
        let k = r.pose.stretch;
        for (x, y) in [l, s, t] {
            c.blob(x, y, r.w(7.2), 7.2 * k, 2.1, 0.0, Tones::BODY);
        }
        // Slightly swollen sides, so it is soft and not a road sign.
        let hull = [
            on(r, -15.2, -11.0),
            on(r, -14.6, -2.0),
            on(r, -10.8, 4.6),
            on(r, -6.6, 10.6),
            on(r, 6.6, 10.6),
            on(r, 10.8, 4.6),
            on(r, 14.6, -2.0),
            on(r, 15.2, -11.0),
            on(r, 8.0, -14.2),
            on(r, -8.0, -14.2),
        ];
        c.poly(&hull, BASE);
        model(c, Tones::BODY);
        let mut plum = Canvas::new();
        let (x, y) = on(r, 4.4, 9.6);
        plum.blob(x, y, 3.0, 2.9, 2.0, 0.0, Tones::ACCENT);
        plum.set(x as i32 - 1, y as i32 - 1, WHITE);
        c.over(&plum, Edge::Line(SHADE));
        for (x, h) in [
            (-5.6, 8.4),
            (-11.6, 0.0),
            (12.2, -1.0),
            (-12.8, -8.8),
            (12.2, -9.6),
        ] {
            dab(c, on(r, x, h), &["ss"]);
        }
        let mut nori = Canvas::new();
        let floor = r.on_head(0.0, 0.0, 0.0);
        for s in [-1.0f32, 1.0] {
            nori.limb(
                on(r, s * 7.0, -5.9),
                on(r, s * 16.4, -4.0),
                0.55,
                0.55,
                Tones::flat(EXTRA),
            );
        }
        turned(
            &mut nori,
            r,
            floor,
            (-15.0, -5.4),
            Tones::flat(EXTRA),
            |_| 7.6,
        );
        dab(
            &mut nori,
            on(r, 1.0, -9.8),
            &[
                " y y  ", " y y  ", " y y  ", "wwwwww", "w    w", "w    w", " wwww ",
            ],
        );
        c.inside(&nori);
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        limb_arm(c, r, side, arm, hand, (14.4, -2.6), 2.0, Tones::BODY);
    }
    /// The grain that jumps off and has to be found again.
    fn grain(c: &mut Canvas, r: &Rig) {
        let at = match r.pose.fill as i32 {
            3 => r.at(4.0, 36.0),
            4 => r.at(14.0, 33.0),
            5 => r.at(20.0, 15.0),
            6..=8 => r.at(20.0, 1.4),
            9 => on(r, 14.4, 11.0),
            _ => return,
        };
        dab(c, at, &["www ", "wwww", " www"]);
    }
    pet(
        "umebo",
        Colors {
            line: 0x413827,
            base: 0xf4f0e4,
            shade: 0xd4c1a6,
            light: 0xfffdf6,
            belly: 0xffc4cd,
            belly_shade: 0xe4a6be,
            accent: 0xd9365f,
            accent_shade: 0xa6005c,
            extra: 0x3f7a58,
        },
        Own {
            body: Critter {
                foot: (3.4, 1.9),
                foot_x: 5.6,
                arm_shape: Some(arms),
                head_shape: Some(shape),
                front: Some(grain),
                snack: Snack::Fish,
                job: Job::Seedling,
                ..whole(part(15.4, 14.0, 2.0, 16.4), (6.2, 1.4), -2.2)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 5.0);
                if p.fill == NAP {
                    p.sit = true;
                    p.stretch *= 0.92;
                    p.lean = 4.0;
                }
            },
            air: None,
        },
        // Pats its sides into shape, loses a grain, looks for it and puts it back.
        Clip::new("ricepat", false, 10, 160, |i, _| Pose {
            fill: i as f32 + 1.0,
            stretch: [1.05, 0.95, 1.06, 1.0, 1.0, 1.0, 1.0, 0.92, 1.03, 1.0][i],
            arms: match i {
                0 | 2 => (Arm::Hip, Arm::Hip),
                1 => (Arm::Out, Arm::Out),
                7 => (Arm::Rest, Arm::Out),
                8 => (Arm::Rest, Arm::Up),
                9 => (Arm::Hip, Arm::Hip),
                _ => (Arm::Rest, Arm::Rest),
            },
            turn: [0.0, 0.0, 0.0, 0.4, 0.6, -0.8, 0.8, 0.8, 0.3, 0.0][i],
            look: (
                [0, 0, 0, 1, 1, -1, 1, 1, 1, 0][i],
                [0, 0, -1, -1, 0, 1, 1, 1, -1, 0][i],
            ),
            lean: [0.0, 0.0, 0.0, 0.0, 1.0, -2.0, 2.0, 4.0, 0.0, 0.0][i],
            eyes: match i {
                0..=2 | 9 => Eyes::Happy,
                3 | 4 => Eyes::Wide,
                5 => Eyes::Worried,
                _ => Eyes::Open,
            },
            mouth: match i {
                3 | 4 | 6 => Mouth::Oh,
                5 => Mouth::Frown,
                9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(9, 420)]),
    )
}

// Vaho: a jade dumpling whose crest of pleats lets the steam out.

fn vaho() -> Pet {
    const DOUGH: Tones = Tones(BASE, SHADE, LIGHT);
    fn shape(c: &mut Canvas, r: &Rig) {
        let f = r.pose.fill.max(0.0) as i32;
        turned(
            c,
            r,
            r.on_head(0.0, 0.0, 0.0),
            (-12.6, 8.0),
            Tones::BELLY,
            |h| {
                let v = (h + 12.6) / 20.6;
                let low = ((0.2 - v) / 0.2).max(0.0);
                (17.6 - low * low * 3.0) * pow(1.0 - pow(v, 2.4), 0.5)
            },
        );
        let arc = |k: f32, out: f32| {
            let a = PI * (0.93 - k * 0.86);
            on(r, cos(a) * (16.0 + out), -8.4 + sin(a) * (16.4 + out))
        };
        // The green of the cabbage fades into the pale dough.
        let mut band = Canvas::new();
        let pts: Vec<_> = (0..9).map(|i| arc(i as f32 / 8.0, 0.0)).collect();
        band.curve(&pts, 5.0, 5.0, Tones::flat(BASE));
        c.inside(&band);
        arms_behind(c, r, SHADE, corners);
        let opened = match f {
            4 => 2,
            5 => 4,
            6..=8 => 7,
            _ => 0,
        };
        let green = Tones::flat(ACCENT);
        let mut crest = Canvas::new();
        for i in 0..7 {
            let k = i as f32 / 6.0;
            let (x, y) = arc(k, if i < opened { 1.8 } else { -0.4 });
            let size = 3.9 - (k - 0.5).abs() * 2.0;
            crest.blob(x, y, size, size, 2.0, 0.0, green);
        }
        for i in 0..7 {
            let k = i as f32 / 6.0;
            if i > 0 {
                // A fold between two pleats, slanting into the dough.
                let (a, b) = (arc(k - 1.0 / 12.0, 3.4), arc(k - 1.0 / 7.0, -5.6));
                let mut fold = Canvas::new();
                fold.limb(a, b, 0.6, 0.5, Tones::flat(ACCENT_SHADE));
                crest.inside(&fold);
                for (at, _) in fold.pixels().iter().enumerate().filter(|(_, &p)| p != 0) {
                    let (x, y) = ((at % CELL) as i32, (at / CELL) as i32);
                    if c.get(x, y) == BASE {
                        c.set(x, y, SHADE);
                    }
                }
            }
            let (x, y) = arc(k, if i < opened { 3.0 } else { 1.0 });
            let mut top = Canvas::new();
            top.blob(x - 0.6, y, 1.3, 0.8, 2.0, 0.0, Tones::flat(LIGHT));
            crest.inside(&top);
            if i < opened {
                // An open pleat shows the hot inside.
                let (x, y) = arc(k, -0.6);
                crest.blob(x, y, 1.7, 1.3, 2.0, 0.0, Tones::flat(EXTRA));
            }
        }
        c.over(&crest, Edge::Line(SHADE));
        // Cheeks that fill up with steam.
        if (2..7).contains(&f) {
            for s in [-1.0f32, 1.0] {
                let mut k = Canvas::new();
                let (x, y) = r.on_head(s * 11.0, -6.0, 0.6);
                let big = 2.6 + (f as f32 - 2.0).min(2.0) * 0.8;
                k.blob(x, y, big, big * 0.9, 2.0, 0.0, Tones::flat(BLUSH));
                c.inside(&k);
            }
        }
    }
    /// The two corners curl up like tiny hands.
    fn corners(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let p = |x: f32, h: f32| on(r, side * x, h);
        let mut curl = |mid: (f32, f32), end: (f32, f32)| {
            c.curve(&[p(12.0, -8.4), mid, end], 3.4, 1.8, Tones::flat(BASE));
            c.blob(end.0 - 0.6, end.1, 1.0, 1.2, 2.0, 0.0, Tones::flat(LIGHT));
        };
        match (arm, hand) {
            (_, Some(q)) => {
                limb_arm(c, r, side, arm, hand, (14.0, -7.0), 2.2, DOUGH);
                c.blob(q.0, q.1, 1.0, 1.0, 2.0, 0.0, Tones::flat(LIGHT));
            }
            (Arm::Up, _) => curl(p(18.4, -5.6), p(19.4, 3.4)),
            (Arm::Wave(s), _) => curl(p(18.8, -5.6), p(19.6 + s * 1.8, 3.0)),
            (Arm::Out, _) => curl(p(16.6, -7.6), p(19.4, -6.4)),
            (Arm::Point, _) => curl(p(17.4, -7.0), p(21.6, -2.6)),
            (Arm::Hip, _) => curl(p(18.4, -8.0), p(18.0, -12.4)),
            _ => curl(p(17.8, -8.0), p(19.6, -2.6 + r.pose.sway * 0.6)),
        }
    }
    /// Steam has no outline: a wisp now and then, and one long jet in its clip.
    fn steam(c: &mut Canvas, p: &Pose) {
        let f = p.fill.max(0.0) as i32;
        let top = 20.0 + p.dy + p.head.1 + (1.0 - p.stretch) * 22.0;
        let puff = |c: &mut Canvas, x: f32, y: f32, size: f32| {
            let mut m = Canvas::new();
            m.blob(
                24.0 + p.dx + x,
                y,
                size,
                size * 0.8,
                2.0,
                0.0,
                Tones::flat(WHITE),
            );
            for y in 0..CELL as i32 {
                for x in 0..CELL as i32 {
                    if m.get(x, y) != 0 && c.get(x, y) == 0 {
                        c.set(x, y, WHITE);
                    }
                }
            }
        };
        match f {
            5 | 6 => {
                for i in 0..f - 3 {
                    puff(c, -9.0 + i as f32 * 7.0, top - 2.0 - i as f32, 1.6);
                }
            }
            7 | 8 => {
                // Narrow at the pleats, wide at the top.
                for i in 0..6 {
                    let k = i as f32;
                    let side = if (i + f) % 2 == 0 { 1.0 } else { -1.0 };
                    puff(c, side * k * 0.8, top - k * 2.7, 1.6 + k * 0.75);
                }
            }
            9 => puff(c, 1.0, top - 9.0, 2.0),
            0 if p.sway > 0.4 && p.cut == CELL as i32 && p.fill == 0.0 => {
                let y = (top - 9.0 - p.sway * 2.0).round() as i32;
                for (j, dx) in [1, 0, 0, 1, 2, 2, 1].into_iter().enumerate() {
                    let x = (23.0 + p.dx) as i32 + dx;
                    for x in [x, x + 1] {
                        if c.get(x, y + j as i32) == 0 {
                            c.set(x, y + j as i32, WHITE);
                        }
                    }
                }
            }
            _ => {}
        }
    }
    pet(
        "vaho",
        Colors {
            line: 0x2c4023,
            base: 0xcfe6b0,
            shade: 0x98c48f,
            light: 0xf3fbc9,
            belly: 0xfffdf0,
            belly_shade: 0xe0e4c4,
            accent: 0x5fa85a,
            accent_shade: 0x2f8650,
            extra: 0xe0574f,
        },
        Own {
            body: Critter {
                foot: (3.4, 1.8),
                foot_x: 6.0,
                arm_shape: Some(|c, r, side, arm, hand| {
                    if in_front(arm) {
                        corners(c, r, side, arm, hand);
                    }
                }),
                head_shape: Some(shape),
                snack: Snack::Cookie,
                job: Job::Book,
                ..whole(part(17.0, 13.0, 2.0, 14.8), (6.4, -2.6), -6.4)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 7.0);
                desk(p, 2.0);
                p.sit |= p.fill == NAP;
            },
            air: Some(steam),
        },
        // Holds its breath, the pleats open one by one, and out goes a long jet of steam.
        Clip::new("steamsigh", false, 10, 150, |i, _| Pose {
            fill: i as f32 + 1.0,
            stretch: [1.0, 1.03, 1.06, 1.06, 1.08, 1.08, 0.92, 0.86, 0.9, 1.0][i],
            lean: [0.0, 0.0, 0.0, 1.0, -1.0, 1.0, 0.0, 0.0, 0.0, 0.0][i],
            eyes: match i {
                0 => Eyes::Open,
                1 | 2 => Eyes::Worried,
                3..=5 => Eyes::Cross,
                6 | 7 => Eyes::Closed,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0..=5 => Mouth::Flat,
                6 | 7 => Mouth::Oh,
                _ => Mouth::Smile,
            },
            arms: if (3..6).contains(&i) {
                (Arm::Hip, Arm::Hip)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            ..Pose::default()
        })
        .hold(&[(7, 260), (9, 420)]),
    )
}

// Tapioco: a cup of bubble tea whose pearls rise and settle with its mood.

fn tapioco() -> Pet {
    const PEARL: [&str; 4] = [" aa ", "awaa", "aaaA", " AA "];
    /// How many pearls are up under the lid, out of excitement.
    fn thrill(p: &Pose) -> usize {
        if p.fill == NAP {
            0
        } else if p.hang || p.dy < -2.5 || p.mouth == Mouth::Laugh {
            3
        } else if p.eyes == Eyes::Happy || p.ears > 0.5 {
            2
        } else {
            0
        }
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        let mid = r.on_head(0.0, 0.0, 0.0);
        let straw = (on(r, 3.0, 10.0), on(r, 7.0 + r.pose.sway * 0.5, 22.4));
        c.limb(straw.0, straw.1, 1.9, 1.9, Tones(EXTRA, EXTRA, BLUSH));
        // A pearl on its way up the straw.
        let f = r.pose.fill;
        if (1.0..4.0).contains(&f) {
            let k = (f - 1.0) / 2.0;
            let at = (
                straw.0 .0 + (straw.1 .0 - straw.0 .0) * (0.35 + k * 0.6),
                straw.0 .1 + (straw.1 .1 - straw.0 .1) * (0.35 + k * 0.6),
            );
            c.blob(at.0, at.1, 2.8, 2.6, 2.0, 0.0, Tones::flat(EXTRA));
            dab(c, at, &PEARL);
        }
        let mut lid = Canvas::new();
        dome(
            &mut lid,
            r,
            on(r, 0.0, 9.0),
            12.6,
            7.2,
            1.0,
            2.3,
            Tones::BELLY,
        );
        let mut shine = Canvas::new();
        shine.curve(
            &[on(r, -8.6, 11.0), on(r, -7.0, 13.4), on(r, -4.0, 14.6)],
            0.8,
            0.8,
            Tones::flat(WHITE),
        );
        lid.inside(&shine);
        c.over(&lid, Edge::Line(LINE));

        let mut cup = Canvas::new();
        turned(&mut cup, r, mid, (-15.6, 8.0), Tones::BODY, |h| {
            let low = ((-13.4 - h) / 2.2).max(0.0);
            10.6 + (h + 15.6) * 0.135 - low * low * 1.6
        });
        let mut milk = Canvas::new();
        for x in 0..CELL as i32 {
            let level =
                mid.1 - (4.0 + wave(x as f32 * 0.09 + r.pose.sway * 0.12) * 0.9) * r.pose.stretch;
            for y in 0..level.round() as i32 {
                milk.set(x, y, BELLY);
            }
        }
        cup.inside(&milk);
        // They settle at the bottom or float under the lid, never across the face.
        let up = thrill(r.pose);
        let mut pearls = Canvas::new();
        for i in 0..7 {
            let bob = if i % 2 == 0 {
                r.pose.sway
            } else {
                -r.pose.sway
            } * 0.8;
            let at = if i < up {
                ([-9.6, 9.6, 0.0][i], 5.6 + bob * 0.4)
            } else if i < 3 {
                ([-5.4, 5.4, 0.0][i], -9.2 + bob)
            } else {
                (-8.1 + (i as f32 - 3.0) * 5.4, -13.0 + bob.max(0.0))
            };
            dab(&mut pearls, on(r, at.0, at.1), &PEARL);
        }
        cup.inside(&pearls);
        c.over(&cup, Edge::Line(LINE));
        let mut rim = Canvas::new();
        turned(
            &mut rim,
            r,
            mid,
            (7.0, 9.8),
            Tones(BELLY, BELLY_SHADE, WHITE),
            |_| 14.6,
        );
        c.over(&rim, Edge::Line(LINE));
        arms_behind(c, r, SHADE, arms);
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let p = |x: f32, h: f32| on(r, side * x, h);
        let hand = hand.or(match arm {
            Arm::Up => Some(p(18.0, 6.0)),
            Arm::Wave(s) => Some(p(18.0 + s * 2.0, 5.4 - s.abs())),
            Arm::Out => Some(p(18.4, -4.0)),
            Arm::Point => Some(p(20.0, -1.6)),
            _ => None,
        });
        limb_arm(c, r, side, arm, hand, (12.4, -4.6), 1.8, Tones::BODY);
    }
    fn pearl(c: &mut Canvas, r: &Rig) {
        let at = match r.pose.fill as i32 {
            4 => on(r, 11.0, 24.0),
            5 => on(r, 16.0, 17.0),
            6 => on(r, 14.0, 6.0),
            7 => r.on_head(1.4, -3.6, 1.0),
            _ => return,
        };
        dab(c, at, &PEARL);
    }
    pet(
        "tapioco",
        Colors {
            line: 0x513021,
            base: 0xe2ae8c,
            shade: 0xc4836b,
            light: 0xf1cba6,
            belly: 0xfbe9d5,
            belly_shade: 0xe6cab8,
            accent: 0x5a3b3a,
            accent_shade: 0x3b1a21,
            extra: 0xf06f8f,
        },
        Own {
            body: Critter {
                foot: (3.0, 1.8),
                foot_x: 5.0,
                arm_shape: Some(|c, r, side, arm, hand| {
                    if in_front(arm) {
                        arms(c, r, side, arm, hand);
                    }
                }),
                head_shape: Some(shape),
                front: Some(pearl),
                snack: Snack::Seed,
                job: Job::Notes,
                ..whole(part(14.0, 14.0, 2.0, 17.0), (5.6, 0.4), -3.4)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 3.0);
                p.sit |= p.fill == NAP;
            },
            air: None,
        },
        // A pearl climbs the straw, pops out, spins in the air and lands in its mouth.
        Clip::new("pearlslurp", false, 10, 130, |i, _| Pose {
            fill: i as f32 + 1.0,
            stretch: [0.96, 0.94, 0.92, 0.98, 0.94, 0.94, 0.96, 0.92, 1.0, 1.0][i],
            look: (
                [1, 1, 1, 1, 1, 1, 0, 0, 0, 0][i],
                [0, -1, -1, -1, -1, 0, 1, 0, 0, 0][i],
            ),
            eyes: match i {
                0..=2 => Eyes::Open,
                3..=6 => Eyes::Wide,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0..=2 => Mouth::Small,
                3..=6 => Mouth::Oh,
                7 | 8 => Mouth::Chew,
                _ => Mouth::Laugh,
            },
            head: (0.0, if i == 8 { 1.0 } else { 0.0 }),
            ..Pose::default()
        })
        .hold(&[(9, 420)]),
    )
}

// Temblique: a caramel flan that goes on wobbling long after everything else has stopped.

fn temblique() -> Pet {
    fn shape(c: &mut Canvas, r: &Rig) {
        let mut plate = Canvas::new();
        let (x, y) = r.at(0.0, 3.6);
        plate.blob(x, y, 19.6, 2.6, 2.4, 0.0, Tones::flat(EXTRA));
        let mut shine = Canvas::new();
        shine.blob(x, y - 1.4, 18.0, 1.0, 2.0, 0.0, Tones::flat(WHITE));
        plate.inside(&shine);
        let mut puddle = Canvas::new();
        puddle.blob(x + 1.0, y - 0.6, 14.6, 1.6, 2.0, 0.0, Tones::flat(ACCENT));
        plate.over(&puddle, Edge::Melt);
        *c = plate;

        let mid = r.on_head(0.0, 0.0, 0.0);
        let side = |h: f32| {
            let v = (h + 11.4) / 22.8;
            let round = ((v - 0.86) / 0.14).max(0.0);
            15.2 - v * 3.0 - round * round * 3.0
        };
        let mut body = Canvas::new();
        turned(&mut body, r, mid, (-11.4, 11.4), Tones::BODY, side);
        arms_behind(&mut body, r, SHADE, arms);
        let mut top = Canvas::new();
        turned(&mut top, r, mid, (6.2, 11.4), Tones::flat(ACCENT), side);
        for (x, h, w) in [
            (-11.4f32, -0.6f32, 1.9f32),
            (-2.8, 4.4, 1.9),
            (2.4, 2.6, 1.7),
            (11.2, 3.8, 1.9),
        ] {
            top.limb(on(r, x, 8.0), on(r, x, h), w, w, Tones::flat(ACCENT));
        }
        let mut gloss = Canvas::new();
        gloss.limb(
            on(r, -7.6, 9.4),
            on(r, -3.4, 9.8),
            0.7,
            0.7,
            Tones::flat(WHITE),
        );
        top.inside(&gloss);
        for y in 0..CELL as i32 {
            for x in 0..CELL as i32 {
                if body.get(x, y) == 0 {
                    top.set(x, y, NONE);
                }
            }
        }
        body.over(&top, Edge::Line(SHADE));
        c.over(&body, Edge::Line(LINE));
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let p = |x: f32, h: f32| on(r, side * x, h);
        let hand = hand.or(match arm {
            Arm::Up => Some(p(18.6, 6.0)),
            Arm::Wave(s) => Some(p(18.4 + s * 2.0, 5.4 - s.abs())),
            Arm::Out => Some(p(19.4, -2.0)),
            Arm::Point => Some(p(21.0, 0.0)),
            _ => None,
        });
        limb_arm(c, r, side, arm, hand, (13.4, -2.8), 2.0, Tones::BODY);
    }
    pet(
        "temblique",
        Colors {
            line: 0x4c3400,
            base: 0xfbd45f,
            shade: 0xe2a53d,
            light: 0xfff1bd,
            belly: 0xfff3bd,
            belly_shade: 0xead598,
            accent: 0xa3501f,
            accent_shade: 0x851e06,
            extra: 0x8cc7e0,
        },
        Own {
            body: Critter {
                foot: (3.4, 1.7),
                foot_x: 7.0,
                arm_shape: Some(|c, r, side, arm, hand| {
                    if in_front(arm) {
                        arms(c, r, side, arm, hand);
                    }
                }),
                head_shape: Some(shape),
                snack: Snack::Cookie,
                job: Job::Paint,
                ..whole(part(15.0, 13.0, 2.0, 16.6), (6.0, -0.8), -4.6)
            },
            adapt: |p| {
                nap(p, 1.0);
                peek(p, 5.0);
                desk(p, 1.0);
                p.sit |= p.fill == NAP;
                if p.fill == NAP {
                    p.stretch *= 0.92;
                }
                // Jelly: the top always arrives late.
                p.lean += p.sway * 2.4;
            },
            air: None,
        },
        // One tiny tap, and the wobble grows until it nearly falls over. Plop.
        Clip::new("jiggle", false, 10, 100, |i, _| Pose {
            lean: [0.0, 2.0, -4.0, 6.0, -8.0, 10.0, -12.0, 0.0, 3.0, 0.0][i],
            stretch: [1.0, 1.0, 1.0, 1.02, 1.02, 1.04, 1.04, 0.8, 1.06, 1.0][i],
            arms: match i {
                0 => (Arm::Hip, Arm::Rest),
                4..=6 => (Arm::Out, Arm::Out),
                _ => (Arm::Rest, Arm::Rest),
            },
            eyes: match i {
                0 | 1 => Eyes::Open,
                2..=6 => Eyes::Wide,
                7 => Eyes::Closed,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0 | 1 => Mouth::Smile,
                2..=6 => Mouth::Oh,
                7 => Mouth::Flat,
                _ => Mouth::Laugh,
            },
            fx: if i == 7 { Fx::Dust(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(0, 260), (6, 200), (7, 240), (9, 420)]),
    )
}

// Cruji: a croissant that walks on its two tips and sheds golden flakes.

fn cruji() -> Pet {
    /// Whether it sits on its belly, because its tips are busy being hands.
    fn seated(p: &Pose) -> bool {
        let leg = |a: Arm| matches!(a, Arm::Rest | Arm::Hip);
        p.fill != 0.0 || p.sit || !(leg(p.arms.0) && leg(p.arms.1))
    }
    fn tip(c: &mut Canvas, r: &Rig, side: f32, arm: Arm) {
        let p = |x: f32, h: f32| on(r, side * x, h);
        let step = r.pose.step * side;
        let low = seated(r.pose);
        let (mid, end) = match arm {
            _ if napping(r) => (r.at(side * 14.6, 5.6), r.at(side * 7.0, 3.4)),
            Arm::Up => (p(15.4, 1.2), p(17.0, 9.4)),
            Arm::Wave(s) => (p(16.0, 0.6), p(16.6 + s * 2.0, 8.6 - s.abs())),
            Arm::Out => (p(14.8, -5.0), p(17.8, -4.0)),
            Arm::Point => (p(15.6, -3.4), p(19.6, 0.8)),
            Arm::Tap(k) => (p(15.4, -5.4), p(16.6, -2.4 - k * 6.0)),
            Arm::Mouth => (p(13.6, -8.6), p(8.0, -8.0)),
            Arm::Hold => (r.at(side * 14.4, 6.6), r.at(side * 9.0, 4.4)),
            _ if r.pose.hang => (p(15.6, -10.0), p(13.6 + step, -16.6)),
            _ if low => (r.at(side * 15.0, 7.0), r.at(side * 18.0, 3.6)),
            _ => {
                let lift = step.max(0.0) * 2.4 - r.pose.dy.min(0.0) * 0.4;
                (
                    p(16.0 + step * 0.6, -9.4),
                    r.at(side * 14.2 + step * 2.4, 4.0 + lift),
                )
            }
        };
        let big = if matches!(arm, Arm::Tap(_)) { 1.4 } else { 1.0 };
        layer(c, end, (3.6 * big, 3.7 * big), 0.0);
        let thick = if in_front(arm) { 4.9 } else { 5.9 };
        layer(c, mid, (thick, thick * 1.06 * r.pose.stretch), 0.0);
    }
    /// One layer of pastry over the last one: a light edge, a dark crease and the bulge itself.
    fn layer(c: &mut Canvas, (x, y): (f32, f32), (w, h): (f32, f32), rot: f32) {
        let mut edge = Canvas::new();
        edge.blob(x, y, w + 1.9, h + 1.9, 2.2, rot, Tones::flat(LIGHT));
        c.inside(&edge);
        let mut k = Canvas::new();
        k.blob(x, y, w, h, 2.2, rot, Tones::BODY);
        c.over(&k, Edge::Line(ACCENT));
    }
    fn shape(c: &mut Canvas, r: &Rig) {
        if r.pose.fill > 0.0 {
            return dough(c, r);
        }
        let tall = r.pose.stretch;
        for (side, arm) in [(-1.0, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if !in_front(arm) && !napping(r) {
                tip(c, r, side, arm);
            }
        }
        for s in [-1.0f32, 1.0] {
            layer(c, on(r, s * 10.4, -2.6), (r.w(7.2), 9.4 * tall), s * 0.3);
        }
        layer(c, on(r, 0.0, 0.0), (r.w(10.4), 11.2 * tall), 0.0);
    }
    /// Unrolled: a long triangle of dough standing on a roll that gets thinner.
    fn dough(c: &mut Canvas, r: &Rig) {
        let open = r.pose.fill.min(1.0);
        let rolled = open < 0.3;
        let top = 14.0 + open * 26.0;
        let mut t = Canvas::new();
        let floor = r.at(0.0, 0.0);
        turned(
            &mut t,
            r,
            floor,
            (1.0, top),
            Tones(BELLY, BELLY_SHADE, WHITE),
            |h| 1.8 + 17.0 * (1.0 - h / top),
        );
        if !rolled {
            c.over(&t, Edge::Melt);
        }
        let mut roll = Canvas::new();
        let thick = if rolled { 8.4 } else { 5.4 - open * 2.6 };
        let (x, y) = r.at(0.0, thick + 0.4);
        roll.blob(x, y, 19.6 - open * 0.6, thick, 2.6, 0.0, Tones::BODY);
        let mut lines = Canvas::new();
        for s in [-13.0f32, -9.0, 9.0, 13.0] {
            lines.limb(
                (x + s, y - 8.0),
                (x + s * 1.2, y + 8.0),
                0.5,
                0.5,
                Tones::flat(ACCENT),
            );
        }
        roll.inside(&lines);
        c.over(&roll, Edge::Line(ACCENT));
    }
    fn front(c: &mut Canvas, r: &Rig) {
        for (side, arm) in [(-1.0, r.pose.arms.0), (1.0, r.pose.arms.1)] {
            if (in_front(arm) || napping(r)) && r.pose.fill <= 0.0 {
                tip(c, r, side, arm);
            }
        }
    }
    /// Golden flakes: they fall while it moves and stay behind on the floor.
    fn flakes(c: &mut Canvas, p: &Pose) {
        let mut flake = |x: f32, y: f32| {
            for i in 0..2 {
                let (x, y) = (x.round() as i32 + i, y.round() as i32);
                if c.get(x, y) == 0 {
                    c.set(x, y, GOLD);
                }
            }
        };
        if p.cut < CELL as i32 {
            return;
        }
        if p.step != 0.0 || p.turn > 0.7 {
            // The walk's frame number, read from where the feet and the swing are.
            let n = match (p.step > 0.01, p.step < -0.01, p.sway > 0.0) {
                (false, false, true) => 0,
                (true, _, true) => 1,
                (true, _, false) => 2,
                (false, false, false) => 3,
                (_, true, false) => 4,
                (_, true, true) => 5,
            };
            for i in 0..3 {
                let age = (n + i * 2) % 6;
                let x = 14.0 - age as f32 * 2.2 + i as f32;
                flake(x, [30.0, 37.0, 43.0, 43.0, 43.0, 43.0][age as usize]);
            }
        } else if p.dy < -1.0 || p.lean.abs() > 1.4 {
            for (x, y) in [(-17.0, 38.0), (12.0, 41.0), (18.0, 36.0)] {
                flake(24.0 + x, y + p.dy);
            }
        }
    }
    pet(
        "cruji",
        Colors {
            line: 0x532b06,
            base: 0xe39f45,
            shade: 0xbf6d2a,
            light: 0xf6cf83,
            belly: 0xffe6b5,
            belly_shade: 0xefc594,
            accent: 0x9a5226,
            accent_shade: 0x7c240b,
            extra: 0xf3efe0,
        },
        Own {
            body: Critter {
                foot: (0.0, 0.0),
                arm: 0.0,
                head_shape: Some(shape),
                front: Some(front),
                snack: Snack::Cookie,
                job: Job::Blocks,
                ..whole(part(18.0, 12.0, 2.0, 21.0), (5.0, 0.2), -3.4)
            },
            adapt: |p| {
                nap(p, 9.0);
                if p.fill > 0.0 {
                    p.head.1 += if p.fill < 0.3 { 12.0 } else { 6.0 };
                } else if p.fill == 0.0 && seated(p) {
                    p.head.1 += if p.hang { 4.0 } else { 7.0 };
                }
            },
            air: Some(flakes),
        },
        // Unrolls into a long triangle of dough, has a good stretch and rolls up again.
        Clip::new("unroll", false, 10, 140, |i, _| Pose {
            fill: [0.0, 0.1, 0.55, 0.8, 1.0, 1.0, 0.6, 0.1, 0.0, 0.0][i],
            stretch: [0.9, 1.0, 1.0, 1.0, 1.0, 1.02, 1.0, 1.0, 1.12, 1.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, 3.0, -3.0, 0.0, 0.0, 0.0, 0.0][i],
            eyes: match i {
                0 | 1 | 7 => Eyes::Closed,
                4 | 5 => Eyes::Happy,
                8 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                4 | 5 => Mouth::Oh,
                9 => Mouth::Laugh,
                _ => Mouth::Small,
            },
            fx: if i == 9 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(0, 240), (5, 300), (9, 420)]),
    )
}
