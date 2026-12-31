//! Things with a face: old gadgets, robots, a piggy bank and some weather.

use crate::canvas::{ink::*, Canvas, Edge, Tones, WearSpot, GROUND};
use crate::critter::{part, Critter, Ears, Face, Nose, Part, Rig, FACE};
use crate::fx::{Job, Snack};
use crate::math::{cos, sin, wave, TAU};
use crate::pose::{Arm, Clip, Eyes, Fx, Mouth, Pose, Prop};
use crate::{Colors, Model, Pet};

const NO_BODY: Part = part(0.0, 0.0, 2.0, 0.0);

pub fn pets() -> Vec<Pet> {
    vec![
        catodo(),
        resto(),
        recibo(),
        barrido(),
        guardo(),
        rebobi(),
        gotele(),
        cuco(),
        calderi(),
        mizzle(),
        cuarto(),
        bolido(),
        remolino(),
    ]
}

/// A one-piece pet that may change a pose to suit its body, and draws small loose things
/// (rain, sparks) after the outline so they stay light.
struct Thing {
    body: Critter,
    bend: fn(&mut Pose),
    air: fn(&mut Canvas, &Pose),
}

impl Model for Thing {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut p = *pose;
        (self.bend)(&mut p);
        let mut c = self.body.draw(&p);
        (self.air)(&mut c, &p);
        c
    }
}

fn pet(id: &'static str, colors: Colors, model: Thing, signature: Clip) -> Pet {
    Pet {
        id,
        palette: colors.palette(),
        model: Box::new(model),
        signature,
        extra: vec![],
    }
}

/// What all of them start from: one piece, no ears, no belly.
fn thing() -> Critter {
    Critter {
        single: true,
        body: NO_BODY,
        ears: Ears::None,
        belly: None,
        face: Face {
            nose: Nose::None,
            ..FACE
        },
        ..Critter::default()
    }
}

/// Signature clips count their frames in `fill`, which the shared clips leave at zero.
fn act(p: &Pose) -> usize {
    (p.fill * 10.0).round().max(0.0) as usize
}

fn at_act(i: usize) -> f32 {
    i as f32 / 10.0
}

/// Which frame of its loop a pose is, 0..6, read from whatever moves in it.
fn beat(p: &Pose) -> usize {
    match (p.fx, p.prop) {
        (Fx::Zzz(f) | Fx::Dust(f) | Fx::Hearts(f) | Fx::Steam(f), _)
        | (Fx::Question(f) | Fx::Confetti(f) | Fx::Notes(f), _)
        | (_, Prop::Job(f)) => return f as usize % 6,
        _ if p.fill > 0.0 => return act(p) % 6,
        _ => {}
    }
    let (y, x) = if p.hang {
        (p.lean * 0.5, p.sway)
    } else if p.look.0 == 1 {
        (p.step, p.sway)
    } else {
        (p.sway, (p.stretch - 0.975) * 40.0)
    };
    let near = |k: usize| {
        let a = k as f32 / 6.0 * TAU;
        cos(a) * x + sin(a) * y
    };
    (1..6).fold(
        0,
        |best, k| if near(k) > near(best) + 0.01 { k } else { best },
    )
}

/// Faces on a flat plate turn only this far, or an eye would leave the plate.
fn turn_less(p: &mut Pose, most: f32) {
    p.turn = p.turn.clamp(-most, most);
}

/// A peek shows short pets a bit more, so that their eyes clear the edge.
fn peek_more(p: &mut Pose, k: f32) {
    if p.cut < 48 {
        p.dy *= k;
    }
}

/// A point on the pet that follows its squash and stretch.
fn on(r: &Rig, x: f32, h: f32, depth: f32) -> (f32, f32) {
    r.on_head(x, h * r.pose.stretch, depth)
}

/// The same, to the nearest pixel, for stamps.
fn px(r: &Rig, x: f32, h: f32, depth: f32) -> (i32, i32) {
    let (x, y) = on(r, x, h, depth);
    (x.round() as i32, y.round() as i32)
}

/// A small picture made of characters, with every colour of the palette.
fn art(c: &mut Canvas, x: i32, y: i32, rows: &[&str]) {
    const KEY: &[(char, u8)] = &[
        ('#', LINE),
        ('o', BASE),
        ('s', SHADE),
        ('l', LIGHT),
        ('B', BELLY),
        ('c', BELLY_SHADE),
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
    c.stamp(x, y, rows, KEY);
}

/// Where the sole of a foot is, `x` away from the middle: walking, hanging or standing.
fn sole(r: &Rig, side: f32, x: f32) -> (f32, f32) {
    let p = r.pose;
    let swing = p.step * side;
    let planted = match p.dy {
        _ if p.hang || p.step == 0.0 => 0.0,
        dy if dy >= -1.0 => 1.0,
        _ => 0.5,
    };
    let dy = if p.dy > 5.0 {
        p.dy
    } else {
        p.dy.min(0.0) * (1.0 - planted)
    };
    (
        r.at(side * x, 0.0).0 + swing * 1.8 + p.turn,
        GROUND + dy - swing.max(0.0) * 2.6 + if p.hang { 2.4 } else { 0.0 },
    )
}

/// Short legs from the body down to the common feet, so they never come loose.
fn legs(c: &mut Canvas, r: &Rig, x: f32, w: f32, t: Tones) {
    if r.pose.sit || r.pose.curl {
        return;
    }
    for side in [-1.0f32, 1.0] {
        let (fx, fy) = sole(r, side, x);
        let hip = on(r, side * x, 2.0 - r.head.ry, 0.0);
        c.limb(hip, (fx, fy - 1.6), w, w, t);
    }
}

/// A plain arm from any shoulder, for pets that are not as wide as the common body thinks.
fn limb_arm(
    c: &mut Canvas,
    side: f32,
    arm: Arm,
    from: (f32, f32),
    hand: Option<(f32, f32)>,
    w: f32,
    t: Tones,
) {
    let hand = hand.map(|q| (q.0.clamp(3.5, 44.5), q.1));
    match (arm, hand) {
        (Arm::Mouth, Some(q)) => c.blob(q.0, q.1, w * 1.4, w * 1.3, 2.0, 0.0, t),
        // Holding something in front: only the forearm shows, never across the face.
        (Arm::Hold, Some(q)) => c.limb((q.0 + side * 4.4, q.1 - 1.4), q, w * 1.1, w * 1.2, t),
        (Arm::Tap(_), Some(q)) => {
            c.limb(from, q, w, w * 1.2, t);
            c.blob(q.0, q.1, w * 1.9, w * 1.8, 2.0, 0.0, t);
            let mut pad = Canvas::new();
            pad.blob(
                q.0,
                q.1 + 0.6,
                w * 0.9,
                w * 0.8,
                2.0,
                0.0,
                Tones::flat(BLUSH),
            );
            c.inside(&pad);
        }
        (_, Some(q)) => c.limb(from, q, w, w * 1.15, t),
        (_, None) => {
            let elbow = (from.0 + side * 5.0, from.1 + 2.4);
            c.limb(from, elbow, w, w, t);
            c.limb(elbow, (from.0 + side * 0.8, from.1 + 5.6), w, w, t);
        }
    }
}

/// Arms for boxy pets: they start at the edge of the body and stay in sight when resting.
fn box_arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
    let (rx, h) = (r.head.rx, r.head.h - r.head.ry * 0.35);
    let hand = match arm {
        Arm::Rest => Some(r.at(side * (rx + 2.2), h - 4.6)),
        // Hands go over the top of the box, or they would be lost against its side.
        Arm::Up => Some(r.at(side * (rx + 3.0), r.head.h + (r.head.ry + 3.0).min(13.0))),
        Arm::Wave(s) => Some(r.at(
            side * (rx + 2.0 + s * 2.0),
            r.head.h + (r.head.ry + 2.0).min(12.0) - s.abs() * 1.5,
        )),
        _ => hand,
    };
    limb_arm(
        c,
        side,
        arm,
        r.at(side * (rx - 1.4), h),
        hand,
        1.7,
        Tones::BODY,
    );
}

/// A shiny knob, 4x4 pixels, that keeps its shape wherever it lands.
fn ball(c: &mut Canvas, at: (f32, f32)) {
    let (x, y) = (at.0.round() as i32 - 2, at.1.round() as i32 - 2);
    art(c, x, y, &[" aa ", "awaa", "aaaA", " AA "]);
}

// Catodo: a television from the fifties. The rig's middle is the screen; the case goes on to its right.

const CASE: f32 = 3.0;

fn catodo() -> Pet {
    fn screen(r: &Rig, grow: f32, t: Tones) -> Canvas {
        let mut m = Canvas::new();
        let (x, y) = on(r, 0.0, 0.0, 0.4);
        m.blob(
            x,
            y,
            r.w(10.6 + grow),
            (r.head.ry - 3.4 + grow) * r.pose.stretch,
            3.4,
            0.0,
            t,
        );
        m
    }
    fn case(c: &mut Canvas, r: &Rig) {
        let (x, y) = on(r, CASE, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * r.pose.stretch,
            4.5,
            0.0,
            Tones::BODY,
        );
        c.over(&screen(r, 1.2, Tones::flat(SHADE)), Edge::Melt);
        let glass = if r.pose.curl {
            Tones::flat(BELLY_SHADE)
        } else {
            Tones(BELLY, BELLY_SHADE, WHITE)
        };
        c.over(&screen(r, 0.0, glass), Edge::Melt);
        let (x, y) = px(r, CASE + 12.6, 0.0, 0.0);
        for (dy, rows) in [
            (-7, &[" aa ", "awaa", "aaaA", " AA "][..]),
            (-2, &[" aa ", "awaa", "aaaA", " AA "][..]),
            (4, &["####", "", "####"][..]),
        ] {
            art(c, x - 2, y + dy, rows);
        }
    }
    fn stand(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        // Antennae: up when curious, wide open when sad, flat when asleep.
        let mood = if p.curl { -4.0 } else { p.ears };
        let top = r.head.ry - 0.5;
        for s in [-1.0f32, 1.0] {
            let tip = on(
                r,
                CASE + s * (8.4 - mood * 1.2) + p.sway * 0.8,
                top + 9.0 + mood * 1.4,
                -0.2,
            );
            c.limb(
                on(r, CASE + s, top, 0.0),
                tip,
                0.8,
                0.8,
                Tones::flat(ACCENT_SHADE),
            );
            ball(c, tip);
        }
        let (x, y) = on(r, CASE, top, 0.0);
        c.blob(x, y, 3.6, 2.4, 2.0, 0.0, Tones::flat(SHADE));
        if p.curl {
            return;
        }
        for (x, out, up, t) in [(6.0, 1.4, 1.6, SHADE), (11.0, 3.4, 0.0, ACCENT_SHADE)] {
            for s in [-1.0f32, 1.0] {
                let (fx, fy) = sole(r, s, x + out);
                let hip = on(r, CASE + s * x, 1.5 - r.head.ry, 0.0);
                c.limb(hip, (fx + CASE, fy - 1.0 - up), 1.7, 1.0, Tones::flat(t));
            }
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(CASE + side * (r.head.rx - 1.6), r.head.h - 3.0);
        if let (Arm::Up, Fx::Question(_)) = (arm, r.pose.fx) {
            // Tunes its own antennae to think better.
            let elbow = on(r, CASE + side * 18.4, r.head.ry - 1.0, 0.0);
            let knob = on(r, CASE + side * 9.6, r.head.ry + 7.4, 0.0);
            c.limb(from, elbow, 1.6, 1.6, Tones::BODY);
            return c.limb(elbow, knob, 1.6, 1.8, Tones::BODY);
        }
        let hand = match arm {
            Arm::Mouth | Arm::Hold => hand,
            _ if act(r.pose) == 8 && side > 0.0 => {
                Some(r.at(CASE + r.head.rx + 1.0, r.head.h + 3.0))
            }
            _ => hand.map(|q| (q.0 + CASE, q.1)),
        };
        let slap = act(r.pose) == 8 && side > 0.0;
        limb_arm(
            c,
            side,
            if slap { Arm::Tap(0.0) } else { arm },
            from,
            hand,
            1.7,
            Tones::BODY,
        );
    }
    fn channels(c: &mut Canvas, r: &Rig) {
        let now = act(r.pose);
        if !(1..=8).contains(&now) {
            return;
        }
        let mut s = screen(r, 0.0, Tones::flat(SKY));
        let (x, y) = px(r, 0.0, 0.0, 0.4);
        let mut show = Canvas::new();
        match now {
            2 | 3 => {
                let k = if now == 2 { -8 } else { 1 };
                art(
                    &mut show,
                    x - 11,
                    y + 5,
                    &[
                        "  g     g        g  ",
                        " gg    ggg  g   gg  ",
                        "gggggggggggggggggggggg",
                        "gggggggggggggggggggggg",
                    ],
                );
                art(
                    &mut show,
                    x + k - 1,
                    y - 4,
                    &[
                        "    yyy   ",
                        "y  yyyyy  ",
                        "yyyyyywyy ",
                        "yyyyyy#yyy",
                        "yyyyyyyyy ",
                        "y  yyyyy  ",
                        "    aya   ",
                    ],
                );
                art(&mut show, x + 7 - k / 2, y - 5, &[" w", "w "]);
            }
            5 | 6 => {
                let low = if now == 5 { 0 } else { 3 };
                art(&mut show, x - 11, y - 10, &["pppppppppppppppppppppp"; 14]);
                art(
                    &mut show,
                    x - 5,
                    y - 5 + low,
                    &[
                        "   yyyy   ",
                        " yyyyyyyy ",
                        " yywyyyyy ",
                        "yyyyyyyyyy",
                        "yyyyyyyyyy",
                        "yyyyyyyyyy",
                        "yyyyyyyyyy",
                    ],
                );
                art(
                    &mut show,
                    x - 11,
                    y + 3,
                    &[
                        "rrrrrrrrrrrrrrrrrrrrrr",
                        "rrrrryyyyyyyyyyrrrrrr ",
                        "rrrrrrrrrrrrrrrrrrrrrr",
                        "rrrrrrryyyyyyrrrrrrrrr",
                        "rrrrrrrrrrrrrrrrrrrrrr",
                        "rrrrrrrrrrrrrrrrrrrrrr",
                    ],
                );
            }
            _ => {
                for j in 0..48i32 {
                    for i in 0..48i32 {
                        let (a, b) = (i / 2, j / 2 + now as i32);
                        let n = (a * a * 3 + b * b * 5 + a * b * 2 + a + b * 3) % 5;
                        let snow = [WHITE, BELLY_SHADE, LINE, BELLY, BELLY_SHADE];
                        show.set(i, j, snow[n as usize]);
                    }
                }
            }
        }
        s.inside(&show);
        c.over(&s, Edge::Melt);
        if now == 8 {
            let (x, y) = px(r, CASE + r.head.rx + 1.0, 10.4, 0.0);
            art(c, x - 1, y - 3, &["y  y", "y  y", "    ", "y  y"]);
        }
    }
    pet(
        "catodo",
        Colors {
            line: 0x441411,
            base: 0xe8653f,
            shade: 0xbd3b3f,
            light: 0xf38b51,
            belly: 0xdff2e6,
            belly_shade: 0xbddabc,
            accent: 0xf6d36b,
            accent_shade: 0xe3a22b,
            extra: 0x6fae7a,
        },
        Thing {
            body: Critter {
                head: part(17.0, 11.6, 4.5, 17.4),
                face: Face {
                    eye_at: (5.0, 1.0),
                    mouth_h: -3.2,
                    ..thing().face
                },
                foot: (0.0, 0.0),
                head_shape: Some(case),
                behind: Some(stand),
                arm_shape: Some(arms),
                front: Some(channels),
                snack: Snack::Battery,
                job: Job::Paint,
                ..thing()
            },
            bend: |p| {
                p.dx -= CASE;
                p.dy += if p.sit { 4.0 } else { 0.0 };
                peek_more(p, 0.7);
                turn_less(p, 0.6);
                if matches!(p.fx, Fx::Question(1..)) {
                    p.arms = (Arm::Up, Arm::Up);
                }
            },
            air: |_, _| {},
        },
        // Zaps through the channels, slaps itself on the side, and its face comes back.
        Clip::new("channelzap", false, 10, 150, |i, _| Pose {
            fill: at_act(i),
            arms: (Arm::Rest, [Arm::Rest, Arm::Up][usize::from(i == 7)]),
            dx: if i == 8 { -2.0 } else { 0.0 },
            lean: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, -3.0, 0.0][i],
            stretch: [1.0, 1.02, 1.0, 1.0, 1.02, 1.0, 1.0, 1.02, 0.94, 1.0][i],
            sway: [0.0, 1.0, 0.0, 0.0, -1.0, 0.0, 0.0, 1.0, -2.0, 0.0][i],
            ears: [0.0, 0.5, 0.0, 0.0, 0.5, 0.0, 0.0, 0.5, -1.0, 0.8][i],
            eyes: if i == 9 { Eyes::Happy } else { Eyes::Open },
            mouth: if i == 9 { Mouth::Laugh } else { Mouth::Small },
            ..Pose::default()
        })
        .hold(&[(0, 300), (2, 220), (3, 220), (5, 220), (6, 220), (9, 500)]),
    )
}

// Resto: a pocket calculator that wears its cover as a cape.

fn resto() -> Pet {
    /// Seven-segment digits, 3x5 pixels.
    fn glyph(ch: char) -> [&'static str; 5] {
        match ch {
            '0' => ["###", "# #", "# #", "# #", "###"],
            '1' => [" # ", "## ", " # ", " # ", "###"],
            '2' => ["###", "  #", "###", "#  ", "###"],
            '3' => ["###", "  #", "###", "  #", "###"],
            '4' => ["# #", "# #", "###", "  #", "  #"],
            '+' => ["   ", " # ", "###", " # ", "   "],
            '=' => ["   ", "###", "   ", "###", "   "],
            '?' => ["## ", "  #", " # ", "   ", " # "],
            _ => [" # ", " # ", " # ", "   ", " # "],
        }
    }
    fn display(r: &Rig, grow: f32, t: Tones) -> Canvas {
        let mut m = Canvas::new();
        let (x, y) = on(r, 0.0, 3.4, 0.3);
        m.blob(
            x,
            y,
            r.w(9.2 + grow),
            (8.2 + grow) * r.pose.stretch,
            5.0,
            0.0,
            t,
        );
        m
    }
    fn slab(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = on(r, 0.0, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * p.stretch,
            6.0,
            0.0,
            Tones::BODY,
        );
        let (x, y) = px(r, 0.0, r.head.ry, 0.0);
        art(
            c,
            x - 8,
            y + 1,
            &["################", "#bbb#bbb#bbb#bb#", "################"],
        );
        c.over(&display(r, 0.9, Tones::flat(SHADE)), Edge::Melt);
        c.over(
            &display(r, 0.0, Tones(BELLY, BELLY_SHADE, BELLY)),
            Edge::Melt,
        );
        let sum = match (p.eyes, p.mouth) {
            _ if p.curl => "0",
            // Big eyes and brows need the room, so only one sign fits between them.
            (Eyes::Cross | Eyes::Dizzy | Eyes::Worried, _) => "!",
            _ if p.eyes == Eyes::Wide || p.look.1 < 0 => "?",
            (Eyes::Happy | Eyes::Star, _) | (_, Mouth::Laugh) => "=4",
            _ => "2+2",
        };
        let n = sum.len() as i32;
        let (x, y) = r.on_head(0.0, 10.8f32.min(11.4 * p.stretch), 0.3);
        let (x, y) = (x.round() as i32, y.round() as i32);
        for (i, ch) in sum.chars().enumerate() {
            art(c, x - n * 2 + i as i32 * 4 - 1 + n % 2, y, &glyph(ch));
        }
        // While it counts down it presses its own keys, one by one.
        let pressed = [None, Some((0, 1)), Some((1, 1)), Some((2, 1)), Some((0, 1))];
        for row in 0..if p.curl { 2 } else { 3 } {
            let (x, y) = px(r, 0.0, -7.0 - row as f32 * 3.0, 0.2);
            for col in 0..3 {
                let hit = pressed.get(act(p)).is_some_and(|&k| k == Some((row, col)));
                let rows = match (row, col) {
                    _ if hit => ["yyyy", "yyyy"],
                    (2, 2) => ["yyyy", "dddd"],
                    (_, 2) => ["aaaa", "AAAA"],
                    _ => ["wwww", "cccc"],
                };
                art(c, x - 8 + col * 6, y, &rows);
            }
        }
    }
    fn cape(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let top = r.head.ry;
        let mut m = Canvas::new();
        let (low, wide) = if r.pose.curl {
            (0.4, 17.0)
        } else {
            (3.6, 18.4)
        };
        let side = |x: f32| {
            [
                on(r, x * 11.0, top - 5.0, 0.0),
                on(r, x * 14.4 + s * 0.3, top - 13.0, 0.0),
                on(r, x * 16.4 + s * 0.6, top - 21.0, 0.0),
                on(r, x * wide + s, low - r.head.h, 0.0),
            ]
        };
        let mut edge = side(-1.0).to_vec();
        edge.extend(side(1.0).iter().rev());
        m.poly(&edge, ACCENT_SHADE);
        legs(c, r, 5.0, 1.8, Tones::BODY);
        c.under(&m);
    }
    fn big_digits(c: &mut Canvas, r: &Rig) {
        let now = act(r.pose);
        if now == 0 {
            return;
        }
        let mut d = display(r, 0.0, Tones(BELLY, BELLY_SHADE, BELLY));
        let ring = |d: &mut Canvas, h: f32, rx: f32, ry: f32, rot: f32| {
            let (x, y) = on(r, 0.0, h, 0.3);
            d.blob(x, y, rx, ry, 2.6, rot, Tones::flat(LINE));
            d.blob(x, y, rx - 1.8, ry - 1.8, 2.4, rot, Tones::flat(BELLY));
        };
        match now {
            1..=3 => {
                let (x, y) = px(r, 0.0, 3.2, 0.3);
                for (j, row) in glyph(['3', '2', '1'][now - 1]).iter().enumerate() {
                    let wide: String = row.chars().flat_map(|k| [k, k]).collect();
                    art(&mut d, x - 3, y - 5 + j as i32 * 2, &[&wide, &wide]);
                }
            }
            4 => ring(&mut d, 3.2, 3.6, 5.4, 0.0),
            5 => ring(&mut d, 2.0, 3.6, 5.4, 0.8),
            _ => {
                // The zero lies down and becomes the mouth.
                let (x, y) = px(r, 0.0, 4.4, 0.3);
                let eyes = if now == 6 {
                    [
                        "         ",
                        " ##   ## ",
                        "#w#   #w#",
                        "###   ###",
                        " ##   ## ",
                    ]
                } else {
                    ["", "", " ##   ## ", "#  # #  #", ""]
                };
                art(&mut d, x - 5, y - 4, &eyes);
                if now == 6 {
                    ring(&mut d, -0.6, 5.0, 3.2, 0.0);
                } else {
                    art(
                        &mut d,
                        x - 5,
                        y + 2,
                        &[
                            "##########",
                            "#rrrrrrrr#",
                            "#rrrrrrrr#",
                            " #rppppr# ",
                            "  ######  ",
                        ],
                    );
                }
            }
        }
        c.over(&d, Edge::Melt);
    }
    pet(
        "resto",
        Colors {
            line: 0x3b1839,
            base: 0xd468b4,
            shade: 0x9e4aa2,
            light: 0xed85b5,
            belly: 0xdff0b0,
            belly_shade: 0xd3d084,
            accent: 0x56d0c0,
            accent_shade: 0x06a8ac,
            extra: 0x7cc46a,
        },
        Thing {
            body: Critter {
                head: part(12.0, 15.6, 5.0, 19.4),
                face: Face {
                    eye_at: (5.0, 2.4),
                    mouth_h: -2.0,
                    ..thing().face
                },
                arm_shape: Some(box_arms),
                foot: (3.0, 1.8),
                foot_x: 5.0,
                head_shape: Some(slab),
                behind: Some(cape),
                front: Some(big_digits),
                snack: Snack::Battery,
                job: Job::Abacus,
                ..thing()
            },
            bend: |p| turn_less(p, 0.3),
            air: |_, _| {},
        },
        // Counts down on its own keys, and the zero rolls over into a smile.
        Clip::new("countdown", false, 10, 220, |i, _| Pose {
            fill: at_act(i),
            arms: match i {
                1 | 3 => (Arm::Rest, Arm::Hold),
                2 | 4 => (Arm::Hold, Arm::Rest),
                8 | 9 => (Arm::Up, Arm::Up),
                _ => (Arm::Rest, Arm::Rest),
            },
            stretch: [1.0, 0.98, 0.98, 0.98, 0.98, 1.0, 0.96, 1.05, 1.03, 1.0][i],
            lean: [0.0, 0.0, 0.0, 0.0, 0.0, 1.5, 0.0, 0.0, -1.0, 1.0][i],
            sway: [0.0, 0.3, -0.3, 0.3, -0.3, 0.8, 0.0, 1.0, -1.0, 1.0][i],
            ..Pose::default()
        })
        .hold(&[(5, 120), (6, 160), (9, 500)]),
    )
}

// Recibo: a till printer on two wheels whose paper is its quiff.

fn recibo() -> Pet {
    fn boxy(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = on(r, 0.0, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * p.stretch,
            4.0,
            0.0,
            Tones::BODY,
        );
        let (x, y) = on(r, 0.0, 1.0, 0.4);
        c.blob(
            x,
            y,
            r.w(11.6),
            7.0 * p.stretch,
            4.0,
            0.0,
            Tones::flat(SHADE),
        );
        c.blob(x, y, r.w(10.8), 6.2 * p.stretch, 4.0, 0.0, Tones::BELLY);
        let (x, y) = px(r, 0.0, -7.0, 0.2);
        art(c, x - 2, y - 1, &["aaaa", "AAAA"]);
    }
    /// A strip of paper with printed lines, `len` rows out of the slot.
    fn strip(c: &mut Canvas, r: &Rig, len: i32) {
        let (x, y) = px(r, -3.0, r.head.ry, 0.0);
        for k in 0..len {
            let row = match (len - k) % 3 {
                _ if k == len - 1 => "w w w w w",
                0 => "wsssssssw",
                _ => "wwwwwwwww",
            };
            art(c, x - 5, y - k, &[row]);
        }
    }
    fn quiff(c: &mut Canvas, r: &Rig) {
        let now = act(r.pose);
        if now >= 2 {
            return strip(c, r, [5, 8, 11, 14, 3, 3, 3, 3][now - 2]);
        }
        let (x, y) = px(r, -2.0, r.head.ry - now as f32 * 6.0, 0.0);
        let rows = [
            "     wwwwwwww    ",
            "   wwwwwwwwwwww  ",
            "  wwwwwwwwwwwwww ",
            " wwssssswwwwwwww ",
            " wwwwwwwwcccccwww",
            " wssssswcwwwwccww",
            " wwwwwwwcwccwwcww",
            " wssssswcwwcwwcww",
            " wwwwwwwwcccwwwww",
            "  wsssssw  ww ww ",
            "  wwwwwww        ",
            "  wsssssw        ",
            "  wwwwwww        ",
            "  wwwwwww        ",
        ];
        for (i, row) in rows.iter().enumerate() {
            let k = 13 - i as i32;
            let lean = (r.pose.sway * k as f32 * 0.12).round() as i32;
            art(c, x - 8 + lean, y - k, &[row]);
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let mut from = r.at(side * (r.head.rx - 1.0), r.head.h - 3.0);
        if act(r.pose) >= 7 {
            from = r.at(side * 7.0, r.head.h + r.head.ry - 1.0);
        }
        let q = match (arm, hand) {
            _ if act(r.pose) >= 7 => r.at(side * 7.0, r.head.h + r.head.ry + 3.0),
            (Arm::Rest, _) => r.at(side * (r.head.rx + 2.6), r.head.h - 5.4),
            (_, Some(q)) => q,
            (_, None) => r.at(side * (r.head.rx + 1.0), r.head.h - 6.0),
        };
        let q = (q.0.clamp(4.0, 44.0), q.1);
        if !matches!(arm, Arm::Mouth) {
            c.limb(from, q, 1.2, 1.2, Tones::flat(SHADE));
        }
        let up = matches!(
            arm,
            Arm::Up | Arm::Wave(_) | Arm::Tap(_) | Arm::Point | Arm::Mouth | Arm::Hold
        );
        let claw = ["a  a", "a  a", "aaaa", " aA "];
        let (x, y) = (q.0.round() as i32 - 2, q.1.round() as i32 - 2);
        for j in 0..4 {
            art(
                c,
                x,
                y + j,
                &[claw[if up { j as usize } else { 3 - j as usize }]],
            );
        }
    }
    fn wheels(c: &mut Canvas, r: &Rig) {
        let turn = beat(r.pose);
        for s in [-1.0f32, 1.0] {
            let mut w = Canvas::new();
            let (x, y) = r.at(s * 9.0, 3.8);
            w.blob(
                x,
                y.min(GROUND + r.pose.dy.max(0.0) - 3.8),
                3.9,
                3.9,
                2.0,
                0.0,
                Tones::flat(SHADE),
            );
            w.blob(x, y, 1.8, 1.8, 2.0, 0.0, Tones::flat(LIGHT));
            let a = turn as f32 / 6.0 * TAU;
            if r.pose.step != 0.0 || r.pose.turn >= 0.8 {
                w.set((x + cos(a) * 2.8) as i32, (y + sin(a) * 2.8) as i32, LINE);
            }
            c.over(&w, Edge::Line(LINE));
        }
        if act(r.pose) >= 7 {
            // The receipt, held up high.
            let (x, y) = px(r, 0.0, r.head.ry + 2.0, 0.0);
            let mut m = Canvas::new();
            let up = 1 - act(r.pose) as i32 % 2;
            art(
                &mut m,
                x - 7,
                y - 11 - up,
                &[
                    " w w w w w w w ",
                    "wwwwwwwwwwwwwww",
                    "wwwwwwwwwwwwggw",
                    "wwwwwwwwwwwgggw",
                    "wwggwwwwwwgggww",
                    "wwgggwwwwgggwww",
                    "wwwgggwwgggwwww",
                    "wwwwggggggwwwww",
                    "wwwwwggggwwwwww",
                    "wwwwwwggwwwwwww",
                    "wwwwwwwwwwwwwww",
                    "wwwwwwwwwwwwwww",
                ],
            );
            c.under(&m);
        }
    }
    pet(
        "recibo",
        Colors {
            line: 0x423728,
            base: 0xd9d0bb,
            shade: 0xb9a891,
            light: 0xeee9d7,
            belly: 0xfffef6,
            belly_shade: 0xebe1c7,
            accent: 0x3a78c9,
            accent_shade: 0x3a4da1,
            extra: 0x7ab66a,
        },
        Thing {
            body: Critter {
                head: part(14.4, 10.6, 4.0, 14.2),
                face: Face {
                    eye_at: (5.4, 2.0),
                    mouth_h: -2.0,
                    ..thing().face
                },
                arm_tones: Tones(SHADE, LINE, SHADE),
                foot: (0.0, 0.0),
                head_shape: Some(boxy),
                behind: Some(quiff),
                arm_shape: Some(arms),
                front: Some(wheels),
                snack: Snack::Battery,
                job: Job::Letters,
                ..thing()
            },
            bend: |p| {
                peek_more(p, 0.7);
                turn_less(p, 0.6);
            },
            air: |_, _| {},
        },
        // Prints a receipt line by line, tears it off and holds it up.
        Clip::new("printout", false, 10, 140, |i, _| Pose {
            fill: at_act(i),
            dx: [0.0, 0.0, 1.0, -1.0, 1.0, -1.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 0.92, 0.97, 0.97, 0.97, 0.97, 1.06, 1.0, 1.02, 1.0][i],
            arms: if i >= 6 {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            look: if (1..7).contains(&i) { (0, -1) } else { (0, 0) },
            eyes: if i >= 7 { Eyes::Happy } else { Eyes::Open },
            mouth: match i {
                0 => Mouth::Smile,
                1..=5 => Mouth::Small,
                6 => Mouth::Oh,
                _ => Mouth::Laugh,
            },
            ..Pose::default()
        })
        .hold(&[(0, 200), (6, 200), (9, 500)]),
    )
}

// Barrido: a robot vacuum that wears its two brushes as whiskers.

fn barrido() -> Pet {
    fn disc(c: &mut Canvas, r: &Rig) {
        let (rx, h) = (r.w(r.head.rx), r.head.ry - 3.4);
        let ((x, top), (_, low)) = (on(r, 0.0, h, 0.0), on(r, 0.0, -h, 0.0));
        let wall = |low: f32, t: Tones| {
            let mut m = Canvas::new();
            m.blob(x, low, rx, 3.4, 2.4, 0.0, t);
            m.poly(
                &[(x - rx, top), (x + rx, top), (x + rx, low), (x - rx, low)],
                t.0,
            );
            m
        };
        c.over(&wall(low, Tones::ACCENT), Edge::Melt);
        c.over(&wall(low - 3.4, Tones::BELLY), Edge::Melt);
        // The lid, seen a little from above.
        c.blob(x, top + 1.0, rx, 3.4, 2.4, 0.0, Tones::flat(SHADE));
        c.blob(x, top, rx, 3.4, 2.4, 0.0, Tones::flat(BASE));
        c.blob(
            x - 1.0,
            top - 0.6,
            rx - 3.0,
            2.0,
            2.0,
            0.0,
            Tones::flat(LIGHT),
        );
        tower(c, r);
        for s in [-1.0, 1.0] {
            let (x, y) = on(r, s * (r.head.rx - 1.4), -5.0, 0.0);
            art(
                c,
                x.round() as i32 - 2,
                y.round() as i32 - 2,
                &[" ss ", "solo", "sooo", " ss "],
            );
        }
    }
    fn tower(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        // It has no arms, so the tower does the talking.
        let (tilt, up) = match p.arms.1 {
            _ if p.curl => (0.0, -1.6),
            Arm::Up => (0.0, 3.0),
            Arm::Wave(s) => (s * 3.0, 2.0),
            Arm::Point => (4.0, 2.0),
            Arm::Tap(h) => (0.0, 1.0 - h * 3.0),
            Arm::Hip => (0.0, -0.6),
            _ => (0.0, p.ears),
        };
        let light = match p.eyes {
            Eyes::Closed if p.curl => "s",
            Eyes::Cross | Eyes::Dizzy => "r",
            Eyes::Wide | Eyes::Worried => "y",
            _ => "g",
        };
        let mut m = Canvas::new();
        let foot = on(r, 0.0, r.head.ry - 2.6, 0.0);
        let (x, y) = (foot.0 + tilt, foot.1 - 2.4 - up);
        if up > 0.5 {
            m.poly(
                &[
                    (x - 2.5, y),
                    (x + 2.5, y),
                    (foot.0 + 2.5, foot.1),
                    (foot.0 - 2.5, foot.1),
                ],
                SHADE,
            );
        }
        m.blob(x, y, 5.2, 3.0, 3.6, 0.0, Tones::BODY);
        let lamp = [[light, "w", light, light].concat(), light.repeat(4)];
        art(
            &mut m,
            x.round() as i32 - 2,
            y.round() as i32 - 1,
            &[&lamp[0], &lamp[1]],
        );
        c.over(&m, Edge::Line(SHADE));
    }
    /// Thin bristles at both sides, drawn without an outline: brushes that read as whiskers.
    fn brushes(c: &mut Canvas, p: &Pose) {
        let turn = beat(p) as f32 / 6.0;
        let low = if p.curl { 4.6 } else { 6.4 };
        for s in [-1.0f32, 1.0] {
            let x = 24.0 + p.dx + p.head.0 + s * 17.0 / p.stretch.max(0.4).sqrt();
            let y = GROUND + p.dy + p.head.1 - low;
            for k in 0..9 {
                let a = (k as f32 + turn) / 9.0 * TAU;
                for d in [2.0f32, 2.8, 3.6, 4.4, 5.2, 6.0] {
                    let (px, py) = ((x + cos(a) * d) as i32, (y + sin(a) * d * 0.9) as i32);
                    if c.get(px, py) == 0 && py < p.cut.min(45) && (1..47).contains(&px) {
                        c.set(px, py, SHADE);
                    }
                }
            }
        }
    }
    fn dirt(c: &mut Canvas, p: &Pose) {
        brushes(c, p);
        let bits: &[(i32, i32, &str)] = match act(p) {
            1 | 2 => &[(3, 42, "rr"), (6, 40, "yy"), (1, 38, "bb"), (8, 43, "gg")],
            3 => &[(2, 42, "rr"), (5, 40, "yy"), (1, 38, "bb")],
            6 => &[
                (16, 38, "yy"),
                (30, 38, "bb"),
                (19, 41, "bb"),
                (27, 41, "yy"),
            ],
            _ => &[],
        };
        for &(x, y, k) in bits {
            if c.get(x, y) == 0 || act(p) == 6 {
                art(c, x, y, &[k, k]);
            }
        }
        match act(p) {
            2 => art(c, 43, 18, &["  y", " y ", "   ", "yy "]),
            5 => art(c, 2, 18, &["y  ", " y ", "   ", " yy"]),
            8 => art(c, 33, 13, &["  ww  ", " wwww ", "wwcwww", " wwww "]),
            9 => art(
                c,
                35,
                8,
                &["  www  ", " wwwww ", "wwwwcww", "wwwccww", " wwwww "],
            ),
            _ => {}
        }
    }
    pet(
        "barrido",
        Colors {
            line: 0x272f3e,
            base: 0x8e9aa8,
            shade: 0x677494,
            light: 0xa4b2bc,
            belly: 0xeef2f5,
            belly_shade: 0xd5d3e9,
            accent: 0xff6f61,
            accent_shade: 0xd1475f,
            extra: 0x57c29a,
        },
        Thing {
            body: Critter {
                head: part(17.0, 10.6, 3.2, 11.0),
                face: Face {
                    eye: (4, 5),
                    eye_at: (6.6, 0.0),
                    mouth_h: -4.4,
                    ..thing().face
                },
                arm: 0.0,
                foot: (0.0, 0.0),
                head_shape: Some(disc),
                snack: Snack::Battery,
                job: Job::Blocks,
                ..thing()
            },
            bend: |p| peek_more(p, 0.4),
            air: dirt,
        },
        // Bumps into one side, then the other, eats some confetti and coughs out a tidy puff.
        Clip::new("cornerbump", false, 10, 130, |i, _| Pose {
            fill: at_act(i),
            dx: [0.0, 2.0, 4.0, 2.0, -2.0, -4.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 1.0, 0.9, 1.0, 1.0, 0.9, 1.0, 0.92, 1.08, 1.0][i],
            turn: [0.0, 0.8, 0.8, -0.4, -0.8, -0.8, 0.0, 0.0, 0.0, 0.0][i],
            look: ([0, 1, 0, -1, -1, 0, 0, 0, 0, 0][i], 0),
            eyes: match i {
                2 | 5 | 8 => Eyes::Closed,
                7 | 9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: [
                Mouth::Smile,
                Mouth::Smile,
                Mouth::Oh,
                Mouth::Small,
                Mouth::Smile,
                Mouth::Oh,
                Mouth::Oh,
                Mouth::Chew,
                Mouth::Oh,
                Mouth::Smile,
            ][i],
            ..Pose::default()
        })
        .hold(&[(2, 200), (5, 200), (7, 260), (9, 500)]),
    )
}

// Guardo: a floppy disk with its face on the label and a metal shutter for a fringe.

fn guardo() -> Pet {
    fn disk(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = on(r, 0.0, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * p.stretch,
            9.0,
            0.0,
            Tones::BODY,
        );
        // One corner is cut off.
        let (right, top) = (px(r, r.head.rx, 0.0, 0.0).0, px(r, 0.0, r.head.ry, 0.0).1);
        for j in 0..7 {
            for i in 0..7 - j {
                c.set(right - i, top + j, 0);
            }
        }
        let slide = match act(p) {
            0 if matches!(p.fx, Fx::Question(1..)) => 3,
            1 => 3,
            2..=4 => 6,
            _ => 0,
        };
        // The slot, only seen when the shutter is open.
        art(c, right - 13, top + 2, &["#####"; 6]);
        if act(p) == 4 {
            art(
                c,
                right - 13,
                top + 2,
                &["#yyy#", "yywyy", "ywwwy", "yywyy", "#yyy#"],
            );
        }
        let mut m = Canvas::new();
        art(
            &mut m,
            right - 21 - slide,
            top + 1,
            &[
                "wwwwwwwwwwwwwwA",
                "waaaaaaaaa###aA",
                "waaaaaaaaa###aA",
                "waaaaaaaaa###aA",
                "waaaaaaaaa###aA",
                "waaaaaaaaaaaaaA",
                "AAAAAAAAAAAAAAA",
            ],
        );
        c.over(&m, Edge::Line(SHADE));
        let mut m = Canvas::new();
        let (x, y) = on(r, 0.0, -4.4, 0.2);
        m.blob(
            x,
            y,
            r.w(10.8),
            (r.head.ry - 5.4) * p.stretch,
            7.0,
            0.0,
            Tones::BELLY,
        );
        c.over(&m, Edge::Line(SHADE));
        let (x, y) = px(r, 0.0, 1.8, 0.2);
        art(c, x - 8, y, &["ss sss ssss sss "]);
        if act(p) >= 6 {
            let (x, y) = px(r, 0.0, -10.4, 0.2);
            let ink = ["AA AAAA", "AA AAAA AA AAA  "][usize::from(act(p) > 6)];
            art(c, x - 8, y, &[ink]);
        }
        let (x, y) = px(r, -12.0, 2.4 - r.head.ry, 0.0);
        art(c, x - 1, y - 1, &["AA", "AA"]);
    }
    fn light(c: &mut Canvas, p: &Pose) {
        let x = 29 + p.dx as i32;
        match act(p) {
            2 => art(c, x - 1, 2, &[" y ", "ywy", " y "]),
            3 => art(c, x - 2, 6, &["  y  ", " ywy ", "ywwwy", " ywy ", "  y  "]),
            5 => art(c, x - 7, 6, &["y     y     y", " y         y "]),
            _ => {}
        }
    }
    pet(
        "guardo",
        Colors {
            line: 0x1c234c,
            base: 0x5b8def,
            shade: 0x5860c3,
            light: 0x62acf8,
            belly: 0xfff6e0,
            belly_shade: 0xdfdcc0,
            accent: 0xc9d3df,
            accent_shade: 0x9facc9,
            extra: 0x7fc46c,
        },
        Thing {
            body: Critter {
                head: part(14.6, 13.8, 9.0, 18.0),
                face: Face {
                    eye_at: (5.6, -2.8),
                    mouth_h: -7.0,
                    ..thing().face
                },
                arm_shape: Some(box_arms),
                foot: (3.0, 1.8),
                foot_x: 6.0,
                head_shape: Some(disk),
                behind: Some(|c, r| legs(c, r, 6.0, 1.7, Tones::BODY)),
                snack: Snack::Battery,
                job: Job::Notes,
                ..thing()
            },
            bend: |p| {
                peek_more(p, 0.8);
                turn_less(p, 0.5);
            },
            air: light,
        },
        // The shutter opens, a light goes in, it snaps shut, and there is a new line on the label.
        Clip::new("shutterclick", false, 9, 150, |i, _| Pose {
            fill: at_act(i),
            look: (
                [0, 1, 1, 1, 1, 0, 0, 0, 0][i],
                [0, -1, -1, -1, -1, 0, 1, 1, 0][i],
            ),
            stretch: [1.0, 1.0, 1.02, 1.02, 1.04, 0.92, 1.0, 1.0, 1.0][i],
            eyes: match i {
                3 | 4 => Eyes::Wide,
                5 => Eyes::Closed,
                8 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                2..=4 => Mouth::Oh,
                5 | 6 => Mouth::Small,
                8 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(4, 220), (5, 220), (8, 500)]),
    )
}

// Rebobi: a cassette whose two reels are its cheeks.

fn rebobi() -> Pet {
    fn cassette(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = on(r, 0.0, 1.6, 0.0);
        let ry = r.head.ry - 1.6;
        c.poly(
            &[
                on(r, -10.0, -6.0, 0.0),
                on(r, 10.0, -6.0, 0.0),
                on(r, 12.4, -r.head.ry, 0.0),
                on(r, -12.4, -r.head.ry, 0.0),
            ],
            SHADE,
        );
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            ry * p.stretch,
            7.0,
            0.0,
            Tones(BASE, BASE, LIGHT),
        );
        let mut m = Canvas::new();
        let (x, y) = on(r, 0.0, 2.8, 0.2);
        m.blob(x, y, r.w(15.2), 8.0 * p.stretch, 7.0, 0.0, Tones::BELLY);
        let mut band = Canvas::new();
        let (_, top) = px(r, 0.0, 9.8, 0.2);
        for x in 0..48 {
            art(&mut band, x, top, &["a", "a", "A"]);
        }
        m.inside(&band);
        c.over(&m, Edge::Line(SHADE));
        for s in [-1.0f32, 1.0] {
            let (x, y) = px(r, s * 12.0, -2.2, 0.8);
            let mut reel = Canvas::new();
            art(
                &mut reel,
                x - 4,
                y - 4,
                &[
                    "  www  ", " wwwww ", "wwgggww", "wwgggww", "wwgggww", " wwwww ", "  www  ",
                ],
            );
            for k in 0..4 {
                let a = (k as f32 + (beat(p) % 3) as f32 / 3.0) / 4.0 * TAU;
                let at = |v: i32, w: f32| v - 1 + (w * 2.1).round() as i32;
                reel.set(at(x, cos(a)), at(y, sin(a)), EXTRA);
            }
            c.over(&reel, Edge::Line(LINE));
        }
    }
    /// Loose tape, in loops like spaghetti: how many pixels of it are out.
    fn tape(c: &mut Canvas, p: &Pose) {
        let out = match act(p) {
            0 if p.eyes == Eyes::Cross => 14.0,
            0 if p.eyes == Eyes::Worried && p.fx == Fx::None && p.arms.0 == Arm::Rest => 24.0,
            0 | 8.. => return,
            n => 25.0 - n as f32 * 3.0,
        };
        for k in 0..400 {
            let t = k as f32 / 400.0;
            let a = t * out / 8.0 * TAU + p.sway * 0.3;
            let x = 24.0 + p.dx + 6.0 - t * out - sin(a) * 4.4;
            let y = 39.6 - cos(a) * 4.2;
            c.set(x as i32, y as i32, DARK);
        }
    }
    fn pencil(c: &mut Canvas, r: &Rig) {
        let n = act(r.pose);
        if !(1..=8).contains(&n) {
            return;
        }
        let a = n as f32 / 4.0 * TAU;
        let from = on(r, 11.8, -2.0, 0.8);
        let to = (from.0 + 5.4 + cos(a) * 2.4, from.1 - 9.0 + sin(a) * 2.4);
        let mut m = Canvas::new();
        m.limb(from, to, 1.2, 1.2, Tones::flat(GOLD));
        m.blob(to.0, to.1, 1.8, 1.8, 2.0, 0.0, Tones::flat(BLUSH));
        c.over(&m, Edge::Line(LINE));
    }
    pet(
        "rebobi",
        Colors {
            line: 0x18413e,
            base: 0xa3dccf,
            shade: 0x70b7b5,
            light: 0xc7f3e0,
            belly: 0xfff3d9,
            belly_shade: 0xded9b8,
            accent: 0xe0662f,
            accent_shade: 0xb73b31,
            extra: 0x5a4fa0,
        },
        Thing {
            body: Critter {
                head: part(17.4, 13.0, 6.0, 16.6),
                face: Face {
                    eye_at: (4.0, 2.8),
                    mouth_h: -2.2,
                    blush: false,
                    ..thing().face
                },
                arm_shape: Some(box_arms),
                foot: (3.2, 1.8),
                foot_x: 6.0,
                head_shape: Some(cassette),
                behind: Some(|c, r| legs(c, r, 6.0, 1.7, Tones::BODY)),
                front: Some(pencil),
                snack: Snack::Cookie,
                job: Job::Letters,
                ..thing()
            },
            bend: |p| {
                peek_more(p, 0.7);
                turn_less(p, 0.0);
            },
            air: tape,
        },
        // Winds its loose tape back in with a pencil, like spaghetti.
        Clip::new("penrewind", false, 10, 120, |i, t| Pose {
            fill: at_act(i),
            arms: (
                Arm::Rest,
                if (1..9).contains(&i) {
                    Arm::Point
                } else {
                    Arm::Rest
                },
            ),
            sway: wave(t * 3.0),
            lean: if (1..9).contains(&i) {
                wave(i as f32 / 4.0)
            } else {
                0.0
            },
            eyes: match i {
                0 => Eyes::Worried,
                8 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            look: if (1..8).contains(&i) { (-1, 1) } else { (0, 0) },
            mouth: match i {
                0 => Mouth::Small,
                8 => Mouth::Chew,
                9 => Mouth::Laugh,
                _ => Mouth::Oh,
            },
            ..Pose::default()
        })
        .hold(&[(0, 260), (8, 220), (9, 500)]),
    )
}

// Gotele: a round lamp full of slow wax. Its thoughts float up behind its face.

fn gotele() -> Pet {
    const METAL: Tones = Tones(EXTRA, EXTRA, BELLY_SHADE);
    fn glass(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (rx, ry) = (r.w(r.head.rx), r.head.ry * p.stretch);
        let (x, y) = on(r, 0.0, 0.0, 0.0);
        c.blob(x, y, rx, ry, 2.0, 0.0, Tones::BODY);
        c.blob(
            x - 0.4,
            y + 0.6,
            rx * 0.74,
            ry * 0.72,
            2.0,
            0.0,
            Tones::flat(if p.curl { BASE } else { LIGHT }),
        );
        // A tall curved shine.
        for (a, b) in [((-9.6, 2.0), (-8.4, 6.0)), ((-8.4, 6.0), (-6.0, 9.0))] {
            c.limb(
                on(r, a.0, a.1, 0.0),
                on(r, b.0, b.1, 0.0),
                0.8,
                0.8,
                Tones::flat(WHITE),
            );
        }
        wax(c, r);
        let mut m = Canvas::new();
        for (h, w, tall) in [(-r.head.ry, 8.6, 2.0), (r.head.ry, 6.8, 2.2)] {
            let (x, y) = on(r, 0.0, h, 0.0);
            m.blob(x, y, r.w(w), tall, 3.6, 0.0, METAL);
        }
        for h in [-r.head.ry, r.head.ry] {
            let (x, y) = px(r, -3.6, h, 0.0);
            art(&mut m, x - 1, y - 1, &["BBB"]);
        }
        c.over(&m, Edge::Line(LINE));
    }
    fn wax(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let mut m = Canvas::new();
        let wax = Tones(ACCENT, ACCENT_SHADE, ACCENT);
        let mut drop = |x: f32, h: f32, rx: f32, ry: f32| {
            let (x, y) = on(r, x, h, 0.1);
            m.blob(x, y, rx, ry, 2.0, 0.0, wax);
            if rx < 5.0 {
                m.set((x - 0.8) as i32, (y - ry * 0.5) as i32, BLUSH);
            }
        };
        let lift = if p.curl { 0.0 } else { p.sway * 0.4 };
        drop(0.0, -r.head.ry, r.head.rx, 5.0);
        if p.curl {
            drop(5.0, -7.0, 4.0, 2.4);
        } else {
            // (sideways, height) of the two dancing drops in each frame of the signature.
            const DANCE: [(f32, f32); 10] = [
                (0.0, 0.0),
                (8.4, -6.0),
                (10.2, -1.0),
                (9.0, 4.6),
                (4.4, 7.4),
                (0.0, 0.0),
                (0.0, 0.0),
                (4.4, 7.4),
                (10.2, 1.0),
                (8.4, -6.6),
            ];
            match act(p) {
                0 => {
                    let k = beat(p) as f32 / 6.0;
                    // A trail of thoughts: they grow as they rise.
                    drop(9.0, -5.4 + lift, 1.7, 1.7);
                    drop(10.8, 1.4 + wave(k + 0.2) * 0.8, 2.2, 2.4);
                    drop(6.0, 7.4 + wave(k + 0.5) * 0.8, 3.3, 3.0);
                }
                n @ (5 | 6) => {
                    let (x, y) = px(r, 0.0, 5.4, 0.1);
                    let heart: &[&str] = if n == 5 {
                        &[
                            " aa aa ", "aaaaaaa", "aaaaaaA", " aaaaA ", "  aaA  ", "   A   ",
                        ]
                    } else {
                        &[
                            " aaa aaa ",
                            "awwaaaaaa",
                            "awaaaaaaA",
                            "aaaaaaaaA",
                            " aaaaaaA ",
                            "  aaaaA  ",
                            "   aaA   ",
                            "    A    ",
                        ]
                    };
                    art(&mut m, x - if n == 5 { 3 } else { 4 }, y - 4, heart);
                }
                n => {
                    let (x, h) = DANCE[n.min(9)];
                    drop(-x, h, 2.4, 2.8);
                    drop(x, h, 2.4, 2.8);
                }
            }
        }
        c.inside(&m);
    }
    fn stand(c: &mut Canvas, r: &Rig) {
        let (x, y) = on(r, 0.0, r.head.ry + 4.8, 0.0);
        c.blob(x, y, 3.8, 3.4, 2.0, 0.0, Tones::flat(EXTRA));
        let mut hole = Canvas::new();
        hole.blob(x, y, 2.3, 2.0, 2.0, 0.0, Tones::flat(1));
        for j in 0..48 {
            for i in 0..48 {
                if hole.get(i, j) != 0 {
                    c.set(i, j, 0);
                }
            }
        }
        if r.pose.curl {
            return;
        }
        for s in [-1.0f32, 0.0, 1.0] {
            let hip = on(r, s * 6.0, -r.head.ry, 0.0);
            let (fx, fy) = if s == 0.0 {
                (hip.0, sole(r, 0.0, 0.0).1 - 0.6)
            } else {
                sole(r, s, 6.6)
            };
            c.limb(hip, (fx, fy - 1.5), 1.4, 1.5, Tones::flat(EXTRA));
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let low = r.head.h - r.head.ry;
        let hand = match arm {
            // Hands on hips would look like two more legs, so it holds its glass.
            Arm::Rest | Arm::Hip => Some(r.at(side * 11.8, low + 2.8)),
            Arm::Up => Some(r.at(side * 16.6, r.head.h + 1.0)),
            _ => hand,
        };
        let arm = if matches!(arm, Arm::Hold | Arm::Hip) {
            Arm::Out
        } else {
            arm
        };
        limb_arm(
            c,
            side,
            arm,
            r.at(side * 7.6, low),
            hand,
            1.4,
            Tones::flat(EXTRA),
        );
    }
    pet(
        "gotele",
        Colors {
            line: 0x572b1d,
            base: 0xffb48c,
            shade: 0xe1866f,
            light: 0xfed8b9,
            belly: 0xffeccf,
            belly_shade: 0xeccdb0,
            accent: 0xd92f78,
            accent_shade: 0xa20072,
            extra: 0x8a7fb0,
        },
        Thing {
            body: Critter {
                head: part(13.4, 12.8, 2.0, 19.6),
                face: Face {
                    eye_at: (5.4, -0.4),
                    mouth_h: -4.6,
                    ..thing().face
                },
                arm_shape: Some(arms),
                arm_tones: Tones(EXTRA, LINE, EXTRA),
                foot: (0.0, 0.0),
                head_shape: Some(glass),
                behind: Some(stand),
                snack: Snack::Drop,
                job: Job::Book,
                ..thing()
            },
            bend: |p| {
                turn_less(p, 0.3);
                p.dy += if p.sit { 2.0 } else { 0.0 } - if p.curl { 2.0 } else { 0.0 };
            },
            air: |_, _| {},
        },
        // Two drops of wax meet, are a heart for a moment, and sink back.
        Clip::new("waxheart", false, 10, 170, |i, _| Pose {
            fill: at_act(i),
            look: if (2..5).contains(&i) { (0, -1) } else { (0, 0) },
            eyes: match i {
                5..=7 => Eyes::Happy,
                _ => Eyes::Open,
            },
            stretch: if i == 6 { 1.03 } else { 1.0 },
            mouth: if (3..5).contains(&i) {
                Mouth::Small
            } else {
                Mouth::Smile
            },
            fx: if i == 6 { Fx::Sparkle(1) } else { Fx::None },
            ..Pose::default()
        })
        .hold(&[(5, 220), (6, 600)]),
    )
}

// Cuco: a cuckoo clock with its face on the dial and a bird behind the door on its forehead.

fn cuco() -> Pet {
    fn house(c: &mut Canvas, r: &Rig) {
        let w = r.head.rx - 3.0;
        c.poly(
            &[
                on(r, -w, -11.4, 0.0),
                on(r, -w, 6.0, 0.0),
                on(r, 0.0, 17.0, 0.0),
                on(r, w, 6.0, 0.0),
                on(r, w, -11.4, 0.0),
            ],
            BASE,
        );
        let mut dark = Canvas::new();
        dark.poly(
            &[
                on(r, w - 2.6, 12.0, 0.0),
                on(r, w + 1.0, 12.0, 0.0),
                on(r, w + 1.0, -12.0, 0.0),
                on(r, w - 2.6, -12.0, 0.0),
            ],
            SHADE,
        );
        dark.poly(
            &[
                on(r, -w, -9.4, 0.0),
                on(r, w, -9.4, 0.0),
                on(r, w, -12.0, 0.0),
                on(r, -w, -12.0, 0.0),
            ],
            SHADE,
        );
        c.inside(&dark);
        // The roof, with a scalloped edge.
        let mut roof = Canvas::new();
        for s in [-1.0f32, 1.0] {
            for k in 0..5 {
                let (x, y) = on(r, s * (2.0 + k as f32 * 3.4), 14.4 - k as f32 * 2.9, 0.0);
                roof.blob(x, y, 1.9, 1.9, 2.0, 0.0, Tones::flat(ACCENT_SHADE));
            }
        }
        roof.poly(
            &[
                on(r, 0.0, 20.0, 0.0),
                on(r, 17.4, 4.6, 0.0),
                on(r, 16.0, 2.4, 0.0),
                on(r, 0.0, 16.0, 0.0),
                on(r, -16.0, 2.4, 0.0),
                on(r, -17.4, 4.6, 0.0),
            ],
            ACCENT,
        );
        c.over(&roof, Edge::Line(LINE));
        let mut dial = Canvas::new();
        let (x, y) = on(r, 0.0, -2.4, 0.2);
        dial.blob(x, y, r.w(9.2), 8.8 * r.pose.stretch, 2.0, 0.0, Tones::BELLY);
        let mut ticks = Canvas::new();
        for (x, h) in [(-8.6, -2.4), (8.6, -2.4), (0.0, 5.6), (0.0, -10.4)] {
            let (x, y) = on(r, x, h, 0.2);
            ticks.blob(x, y, 1.2, 1.2, 2.0, 0.0, Tones::flat(EXTRA));
        }
        dial.inside(&ticks);
        c.over(&dial, Edge::Line(EXTRA));
        door(c, r);
    }
    fn door(c: &mut Canvas, r: &Rig) {
        let (x, y) = px(r, 0.0, 10.4, 0.0);
        let open = matches!(act(r.pose), 1..=7);
        let rows = if open {
            [" yyyy ", "y####y", "y####y", "y####y", "yyyyyy"]
        } else {
            [" yyyy ", "yBBBBy", "yBBB#y", "yBBBBy", "yyyyyy"]
        };
        art(c, x - 3, y - 2, &rows);
    }
    fn weights(c: &mut Canvas, r: &Rig) {
        if r.pose.curl {
            return;
        }
        let s = r.pose.sway;
        let top = on(r, 0.0, -11.0, 0.0);
        let leaf = (top.0 + s * 2.6, (top.1 + 5.6).min(GROUND - 2.4));
        c.limb(top, leaf, 0.7, 0.7, Tones::flat(EXTRA));
        c.blob(leaf.0, leaf.1, 1.9, 2.2, 2.0, 0.0, Tones::flat(GOLD));
        for side in [-1.0f32, 1.0] {
            let (fx, fy) = sole(r, side, 7.4);
            c.limb(
                on(r, side * 7.4, -11.0, 0.0),
                (fx, fy - 5.0),
                0.7,
                0.7,
                Tones::flat(EXTRA),
            );
            c.blob(fx, fy - 3.0, 2.8, 3.0, 2.2, 0.0, Tones(DARK, DARK, EXTRA));
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let low = r.head.h - 4.0;
        let hand = match arm {
            Arm::Rest => Some(r.at(side * 14.6, low - 5.0)),
            _ => hand,
        };
        limb_arm(c, side, arm, r.at(side * 11.0, low), hand, 1.6, Tones::BODY);
    }
    fn bird(c: &mut Canvas, r: &Rig) {
        let n = act(r.pose);
        if !(1..=7).contains(&n) {
            return;
        }
        // Where the bird is, from the door.
        let (dx, dh) = [
            (0.0, 0.0),
            (6.0, 2.0),
            (15.0, 5.0),
            (16.0, -5.0),
            (15.0, 3.0),
            (14.0, -2.0),
            (4.0, 0.5),
        ][n - 1];
        let from = on(r, 0.0, 10.4, 0.0);
        let to = (from.0 + dx, from.1 - dh);
        let mut m = Canvas::new();
        for k in 0..(dx as i32) {
            let t = k as f32 / dx;
            let sag = (t * (1.0 - t)) * (5.0 - dh) * 0.5;
            let (x, y) = ((from.0 + dx * t) as i32, (from.1 - dh * t + sag) as i32);
            // Coils: a tall one, a short one.
            for j in if k % 2 == 0 { -1..2 } else { 0..1 } {
                m.set(x, y + j, WHITE);
            }
        }
        let (x, y) = (to.0.round() as i32 - 3, to.1.round() as i32 - 3);
        let rows: &[&str] = match n {
            1 => &["", "", "  w w "],
            _ => &[
                "  bb   ", " bbbb  ", "bbb#byy", "bbbbbb ", " bwwb  ", "  bb   ",
            ],
        };
        art(&mut m, x, y, rows);
        c.over(&m, Edge::Line(LINE));
    }
    pet(
        "cuco",
        Colors {
            line: 0x244030,
            base: 0x9cc0a0,
            shade: 0x689e83,
            light: 0xbed5b4,
            belly: 0xfff3d6,
            belly_shade: 0xdedab6,
            accent: 0xa8473f,
            accent_shade: 0x851431,
            extra: 0xd9a441,
        },
        Thing {
            body: Critter {
                head: part(15.0, 14.0, 5.0, 20.0),
                face: Face {
                    eye_at: (4.4, -1.4),
                    mouth_h: -5.6,
                    ..thing().face
                },
                arm_shape: Some(arms),
                foot: (0.0, 0.0),
                head_shape: Some(house),
                behind: Some(weights),
                front: Some(bird),
                snack: Snack::Cheese,
                job: Job::Gear,
                ..thing()
            },
            bend: |p| {
                p.dy += if p.sit { 4.0 } else { 0.0 };
                turn_less(p, 0.6);
            },
            air: |_, _| {},
        },
        // The bird shoots out too far on its spring, bobs, and is pulled back in.
        Clip::new("cuckoopop", false, 9, 130, |i, _| Pose {
            fill: at_act(i),
            stretch: [1.0, 0.94, 1.04, 1.04, 0.97, 1.0, 1.0, 0.95, 1.0][i],
            lean: [0.0, 0.0, 0.0, 1.0, 2.0, 1.0, 1.0, 0.0, 0.0][i],
            look: (
                [0, 0, 1, 1, 1, 1, 1, 0, 0][i],
                [0, -1, -1, -1, 0, -1, -1, -1, 0][i],
            ),
            sway: [0.0, 0.0, 1.0, 1.0, -1.0, 1.0, -1.0, 0.0, 0.0][i],
            eyes: match i {
                1..=5 => Eyes::Wide,
                7 => Eyes::Closed,
                8 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                2..=5 => Mouth::Oh,
                8 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(0, 200), (3, 260), (4, 200), (8, 500)]),
    )
}

// Calderi: a piggy bank of glazed blue pottery with a coin always half way in.

fn calderi() -> Pet {
    fn pig(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (x, y) = on(r, 0.0, 0.0, 0.0);
        c.blob(
            x,
            y,
            r.w(r.head.rx),
            r.head.ry * p.stretch,
            2.3,
            0.0,
            Tones::BODY,
        );
        for (a, b) in [((-12.0, 3.0), (-10.4, 6.0)), ((-10.4, 6.0), (-7.0, 8.6))] {
            c.limb(
                on(r, a.0, a.1, 0.0),
                on(r, b.0, b.1, 0.0),
                1.0,
                1.0,
                Tones::flat(WHITE),
            );
        }
        let (x, y) = px(r, 0.0, r.head.ry - 1.6, 0.0);
        art(c, x - 5, y, &["##########"]);
        for s in [-1.0, 1.0] {
            let (x, y) = px(r, s * 11.4, -4.0, 0.6);
            art(c, x - 2, y - 2, &[" g ", "gyg", " g "]);
        }
        let mut m = Canvas::new();
        let (x, y) = on(r, 0.0, -2.6, 1.3);
        m.blob(x, y, 4.6, 3.4, 2.4, 0.0, Tones(BLUSH, EXTRA, BLUSH));
        art(
            &mut m,
            x.round() as i32 - 2,
            y.round() as i32 - 1,
            &["#  #", "#  #"],
        );
        c.over(&m, Edge::Line(SHADE));
    }
    fn coin(c: &mut Canvas, r: &Rig) {
        // Height over the slot and half-width, as it turns, in each frame of the signature.
        let (h, w) = match act(r.pose) {
            0 => (1.2 + r.pose.ears * 0.6, 4.0),
            1 => (4.0, 4.0),
            2 => (8.0, 2.2),
            3 => (9.0, 0.9),
            4 => (6.0, 2.4),
            5 => (0.6, 4.0),
            6..=8 => (-8.0, 1.0),
            _ => (1.2, 4.0),
        };
        let (x, y) = on(r, 0.0, r.head.ry + h, 0.0);
        c.blob(x, y, w, 4.0, 2.0, 0.0, Tones::ACCENT);
        if w > 3.0 {
            art(
                c,
                x.round() as i32 - 2,
                y.round() as i32 - 3,
                &[" ww", "wA", "w A", "  A"],
            );
        }
        let s = r.pose.sway;
        let tail = [
            on(r, 1.0 - r.head.rx, 0.0, 0.0),
            on(r, -r.head.rx - 3.4, -0.6, 0.0),
            on(r, -r.head.rx - 4.4, 2.4 + s, 0.0),
            on(r, -r.head.rx - 2.0, 3.4 + s, 0.0),
        ];
        c.curve(&tail, 0.9, 0.8, Tones::flat(BASE));
        if r.pose.curl {
            return;
        }
        for (x, up, t) in [
            (9.4, 0.0, Tones(BASE, SHADE, LIGHT)),
            (3.4, 1.6, Tones::flat(SHADE)),
        ] {
            for s in [-1.0f32, 1.0] {
                let (fx, fy) = sole(r, s, x);
                let mut leg = Canvas::new();
                leg.limb(on(r, s * x, -7.0, 0.0), (fx, fy - 2.0 - up), 2.4, 2.1, t);
                c.under(&leg);
            }
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        // On all fours when it has nothing to do with its hands.
        if arm != Arm::Rest {
            limb_arm(
                c,
                side,
                arm,
                r.at(side * 13.0, r.head.h - 3.0),
                hand,
                2.1,
                Tones::BODY,
            );
        }
    }
    pet(
        "calderi",
        Colors {
            line: 0x183c58,
            base: 0x7cc6f0,
            shade: 0x5e9bd6,
            light: 0x98e0fa,
            belly: 0xecf8ff,
            belly_shade: 0xc0dff2,
            accent: 0xf2c230,
            accent_shade: 0xd89305,
            extra: 0xf2728c,
        },
        Thing {
            body: Critter {
                head: part(15.6, 12.2, 2.3, 16.2),
                ears: Ears::Pointy(4.4, 8.6, 9.8),
                face: Face {
                    eye_at: (7.6, 1.8),
                    mouth_h: -7.4,
                    blush: false,
                    ..thing().face
                },
                arm_shape: Some(arms),
                foot: (0.0, 0.0),
                head_shape: Some(pig),
                behind: Some(coin),
                snack: Snack::Cookie,
                job: Job::Abacus,
                ..thing()
            },
            bend: |p| {
                p.dy += if p.sit { 3.0 } else { 0.0 };
                peek_more(p, 0.8);
            },
            air: |c, p| {
                if act(p) == 6 {
                    art(c, 30, 8, &["  y", " y ", "   ", "yy "]);
                    art(c, 15, 8, &["y  ", " y ", "   ", " yy"]);
                }
            },
        },
        // The coin hops, turns in the air and drops in with a clink.
        Clip::new("coindrop", false, 10, 90, |i, _| Pose {
            fill: at_act(i),
            dx: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1.0, 1.0, 0.0, 0.0][i],
            stretch: [1.0, 1.06, 1.03, 1.0, 1.0, 0.98, 0.88, 1.04, 0.98, 1.0][i],
            look: if (1..6).contains(&i) { (0, -1) } else { (0, 0) },
            sway: [0.0, 1.0, 0.0, 0.0, 0.0, 0.0, -1.0, 1.0, -1.0, 0.0][i],
            ears: [0.0, 0.5, 1.0, 1.0, 1.0, 0.5, -0.8, 0.4, -0.4, 0.0][i],
            eyes: match i {
                2..=5 => Eyes::Wide,
                6 => Eyes::Closed,
                7.. => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                2..=5 => Mouth::Oh,
                7.. => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(0, 200), (6, 200), (9, 500)]),
    )
}

// Mizzle: a rain cloud in yellow boots, happy under its own rain.

fn mizzle() -> Pet {
    fn cloud(c: &mut Canvas, r: &Rig) {
        let s = r.pose.stretch;
        let puff = |c: &mut Canvas, x: f32, h: f32, rx: f32, ry: f32, t: Tones| {
            let (x, y) = on(r, x, h, 0.0);
            c.blob(x, y, r.w(rx), ry * s, 2.1, 0.0, t);
        };
        let k = r.head.ry / 11.0;
        let top = Tones(BASE, BASE, LIGHT);
        puff(c, 10.2, 0.6 * k, 7.0, 7.2 * k, Tones(BASE, SHADE, LIGHT));
        puff(c, -10.2, 0.0, 7.0, 7.0 * k, top);
        puff(c, 0.4, 4.4 * k, 8.8, 9.0 * k, top);
        puff(
            c,
            0.0,
            -5.0 * k,
            17.0,
            6.2 * k,
            Tones(BELLY, BELLY_SHADE, BELLY),
        );
        puff(c, 0.0, -2.0 * k, 11.0, 5.4 * k, Tones::flat(BELLY));
    }
    fn boots(c: &mut Canvas, r: &Rig) {
        for s in [-1.0f32, 1.0] {
            let (fx, mut fy) = sole(r, s, 5.0);
            let mut leg = Canvas::new();
            if r.pose.curl {
                fy = GROUND;
            }
            if !r.pose.curl {
                leg.limb(
                    on(r, s * 5.0, -8.0, 0.0),
                    (fx, fy - 5.0),
                    1.0,
                    1.0,
                    Tones::flat(SHADE),
                );
            }
            let (x, y) = (fx.round() as i32 - 4, fy.round() as i32 - 6);
            let rows = [
                " aaaaaa ", " awaaaa ", " awaaaA ", "aaaaaaaA", "aaaaaaaA", "AAAAAAAA",
            ];
            for (j, row) in rows.iter().enumerate() {
                let flip: String = row.chars().rev().collect();
                // The shine stays on the left; only the toe points outwards.
                art(
                    &mut leg,
                    x,
                    y + j as i32,
                    &[if s > 0.0 || j < 3 { row } else { &flip }],
                );
            }
            c.over(&leg, Edge::Melt);
        }
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let from = r.at(side * 13.0, r.head.h - 4.0);
        let q = match (arm, hand) {
            (Arm::Rest, _) => r.at(side * 16.6, r.head.h - 6.6),
            (_, None) => r.at(side * 17.6, r.head.h - 4.0),
            (_, Some(q)) => (q.0.clamp(4.5, 43.5), q.1),
        };
        match arm {
            Arm::Mouth => {}
            Arm::Hold => c.limb((q.0 + side * 5.0, q.1 - 1.4), q, 2.0, 2.0, Tones::BODY),
            _ => c.limb(from, q, 2.0, 2.0, Tones::BODY),
        }
        c.blob(q.0, q.1, 2.9, 2.7, 2.0, 0.0, Tones::BODY);
    }
    fn weather(c: &mut Canvas, p: &Pose) {
        if p.cut < 48 {
            return;
        }
        let n = act(p);
        let x0 = 24 + p.dx as i32;
        let mut under = Canvas::new();
        if (1..=9).contains(&n) {
            let wide = [0.0, 6.0, 10.0, 14.0, 15.0, 15.0, 19.0, 18.0, 16.0, 16.0][n];
            under.blob(24.0, 44.6, wide, 2.2, 2.0, 0.0, Tones::flat(SKY));
            under.blob(
                24.0 - wide * 0.4,
                44.2,
                wide * 0.3,
                0.6,
                2.0,
                0.0,
                Tones::flat(WHITE),
            );
        }
        if n >= 7 {
            // A rainbow from floor to floor, in two halves.
            for y in 0..44 {
                for x in 0..48 {
                    let (dx, dy) = (x as f32 - 23.5, y as f32 - 44.0);
                    let inside = |k: f32| {
                        let (a, b) = (dx / (22.4 - k * 1.3), dy / (41.0 - k * 1.5));
                        a * a + b * b <= 1.0
                    };
                    let band = (0..5).filter(|&k| inside(k as f32)).count();
                    if (1..5).contains(&band) && (n > 7 || dx < 0.0) {
                        under.set(x, y, [HEART, GOLD, EXTRA, SKY][band - 1]);
                    }
                }
            }
        }
        if (6..=7).contains(&n) {
            let up = if n == 6 { 0 } else { -4 };
            for (x, y) in [(3, 38), (8, 33), (39, 33), (44, 38), (1, 42), (46, 42)] {
                art(&mut under, x, y + up, &["b", "b"]);
            }
        } else if !p.curl && n < 6 {
            let t = beat(p) as i32;
            let top = (GROUND + p.dy - 9.0) as i32;
            for (i, x) in [-15, -11, -1, 11, 14].iter().enumerate() {
                let y = top + (t * 2 + i as i32 * 5) % 11 - 1;
                if y < 42 {
                    art(&mut under, x0 + x, y, &["b", "b", "b"]);
                }
            }
        }
        c.under(&under);
    }
    pet(
        "mizzle",
        Colors {
            line: 0x323949,
            base: 0xb4c0d0,
            shade: 0x8c98bb,
            light: 0xcbd9e5,
            belly: 0xf2f6fb,
            belly_shade: 0xd9d6ee,
            accent: 0xffd02e,
            accent_shade: 0xe6a002,
            extra: 0x7fc6a4,
        },
        Thing {
            body: Critter {
                head: part(15.0, 11.0, 2.2, 20.6),
                face: Face {
                    eye_at: (5.6, -1.6),
                    mouth_h: -5.8,
                    ..thing().face
                },
                arm_shape: Some(arms),
                foot: (0.0, 0.0),
                head_shape: Some(cloud),
                behind: Some(boots),
                snack: Snack::Drop,
                job: Job::Seedling,
                ..thing()
            },
            bend: |p| {
                p.dy += if p.sit { 2.0 } else { 0.0 };
                // Asleep it lies on top of its boots.
                p.dy -= if p.curl { 3.4 } else { 0.0 };
            },
            air: weather,
        },
        // Rains a puddle, jumps into it with both boots, and out comes a rainbow.
        Clip::new("ownrain", false, 10, 140, |i, _| Pose {
            fill: at_act(i),
            dy: [0.0, 0.0, 0.0, 0.0, 0.0, -6.0, 0.0, 0.0, 0.0, 0.0][i],
            hang: i == 5,
            stretch: [1.0, 1.0, 1.0, 0.98, 0.86, 1.06, 0.84, 1.03, 1.0, 1.0][i],
            look: if (1..5).contains(&i) { (0, 1) } else { (0, 0) },
            arms: match i {
                4 => (Arm::Rest, Arm::Rest),
                5 | 7 | 8 => (Arm::Up, Arm::Up),
                6 => (Arm::Out, Arm::Out),
                _ => (Arm::Rest, Arm::Rest),
            },
            eyes: match i {
                2 | 3 => Eyes::Wide,
                5.. => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                2 | 3 => Mouth::Oh,
                5.. => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            ..Pose::default()
        })
        .hold(&[(3, 220), (4, 200), (8, 260), (9, 600)]),
    )
}

// Cuarto: a moon with one eye in the night and one in the light, fuller as you work.

fn cuarto() -> Pet {
    fn moon(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (cx, cy) = on(r, 0.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx), r.head.ry * p.stretch);
        c.blob(cx, cy, rx, ry, 2.0, 0.0, Tones::BODY);
        let mut craters = Canvas::new();
        for (x, h, size) in [
            (9.6, 8.4, 3.0),
            (-9.4, 6.4, 2.6),
            (8.0, -9.6, 2.2),
            (-3.0, 10.6, 1.6),
        ] {
            let (x, y) = on(r, x, h * r.head.ry / 14.0, 0.2);
            craters.blob(x, y, size, size * 0.9, 2.0, 0.0, Tones::flat(SHADE));
        }
        c.inside(&craters);
        // The night covers it from the left; `fill` pushes it away.
        let lit = 0.5 + p.fill * 0.5;
        let edge = 1.0 - 2.0 * lit;
        for y in 0..48 {
            for x in 0..48 {
                let (u, v) = ((x as f32 + 0.5 - cx) / rx, (y as f32 + 0.5 - cy) / ry);
                let far = edge * (1.0 - v * v).max(0.0).sqrt() - u;
                let now = c.get(x, y);
                if now == 0 || lit >= 1.0 || (far < 0.0 && lit > 0.0) {
                    continue;
                }
                let dither = far < 0.08 && (x + y) % 2 == 0 && lit > 0.0;
                if !dither {
                    c.set(x, y, if now == SHADE { ACCENT_SHADE } else { ACCENT });
                }
            }
        }
    }
    fn star(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let top = on(r, 9.0, -9.0, 0.0);
        let end = if r.pose.curl {
            (top.0 + 8.0, GROUND - 2.6)
        } else {
            (top.0 + 2.0 + s * 2.0, top.1 + 9.0 - s.abs() * 0.6)
        };
        c.limb(top, end, 0.5, 0.5, Tones::flat(ACCENT));
        let (x, y) = (end.0.round() as i32 - 3, end.1.round() as i32 - 2);
        art(c, x, y, &["  y  ", "yywyy", " yyy ", " y y "]);
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let night = side < 0.0 && r.pose.fill < 0.4;
        let t = if night {
            Tones::flat(ACCENT)
        } else {
            Tones::BODY
        };
        let hand = match arm {
            Arm::Rest => Some(r.at(side * 14.6, r.head.h - 7.4)),
            _ => hand,
        };
        limb_arm(
            c,
            side,
            arm,
            r.at(side * 12.0, r.head.h - 4.0),
            hand,
            1.8,
            t,
        );
    }
    fn glow(c: &mut Canvas, p: &Pose) {
        let k = match () {
            _ if p.fill < 0.99 || p.mouth != Mouth::Laugh => return,
            _ if p.sway > 0.0 => 0.0,
            _ => 1.0,
        };
        let (cx, cy) = (24.0 + p.dx, GROUND + p.dy - 20.0);
        for i in 0..12 {
            let a = (i as f32 + k * 0.5) / 12.0 * TAU;
            for d in [18.0 + k, 19.0 + k, 20.0] {
                let (x, y) = ((cx + cos(a) * d) as i32, (cy + sin(a) * d) as i32);
                if c.get(x, y) == 0 && (1..47).contains(&x) && (1..47).contains(&y) {
                    c.set(x, y, GOLD);
                }
            }
        }
    }
    let filled = |id: &'static str, fill: f32| {
        Clip::new(id, true, 6, 170, move |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            sway: wave(t),
            fill,
            ..Pose::default()
        })
    };
    let mut cuarto = pet(
        "cuarto",
        Colors {
            line: 0x463713,
            base: 0xf3e3a6,
            shade: 0xdab676,
            light: 0xfffae8,
            belly: 0xfffbe6,
            belly_shade: 0xe9dfb6,
            accent: 0x6a6fb0,
            accent_shade: 0x54468e,
            extra: 0xf2a48c,
        },
        Thing {
            body: Critter {
                head: part(14.2, 14.0, 2.0, 17.6),
                float: 3.0,
                face: Face {
                    eye_at: (5.8, -0.4),
                    mouth_h: -5.0,
                    ..thing().face
                },
                arm_shape: Some(arms),
                arm_tones: Tones(BASE, ACCENT_SHADE, BASE),
                foot: (0.0, 0.0),
                head_shape: Some(moon),
                behind: Some(star),
                snack: Snack::Cheese,
                job: Job::Book,
                ..thing()
            },
            bend: |_| {},
            air: glow,
        },
        // New, crescent, half, almost, full; then it glows and its star swings.
        Clip::new("phases", false, 10, 170, |i, _| Pose {
            fill: [-1.0, -0.7, -0.35, 0.0, 0.35, 0.65, 1.0, 1.0, 1.0, 1.0][i],
            sway: [0.0, 0.2, 0.4, 0.2, 0.0, -0.2, 0.4, -1.0, 1.0, 0.0][i],
            stretch: [0.96, 0.97, 0.98, 1.0, 1.0, 1.0, 1.04, 1.02, 1.02, 1.0][i],
            eyes: match i {
                0 => Eyes::Closed,
                1 | 2 => Eyes::Half,
                3..=5 => Eyes::Open,
                _ => Eyes::Happy,
            },
            mouth: match i {
                0..=2 => Mouth::Small,
                3..=5 => Mouth::Smile,
                _ => Mouth::Laugh,
            },
            ..Pose::default()
        })
        .hold(&[(0, 300), (6, 220), (9, 500)]),
    );
    cuarto.extra = vec![filled("idle_half", 0.62), filled("idle_full", 1.0)];
    cuarto
}

// Bolido: a small comet in a hurry, even when it stands still.

fn bolido() -> Pet {
    fn ice(c: &mut Canvas, r: &Rig) {
        let (x, y) = on(r, 0.0, 0.0, 0.0);
        let (rx, ry) = (r.w(r.head.rx), r.head.ry * r.pose.stretch);
        c.blob(x, y, rx, ry, 2.0, 0.0, Tones(BASE, BASE, BASE));
        // Bright where it cuts the air, darker towards the tail.
        let mut m = Canvas::new();
        m.blob(x, y, rx + 1.0, ry + 1.0, 2.0, 0.0, Tones::flat(BELLY));
        let mut keep = Canvas::new();
        keep.blob(
            x - 1.6,
            y - 0.6,
            rx + 0.2,
            ry + 0.2,
            2.0,
            0.0,
            Tones::flat(1),
        );
        for j in 0..48 {
            for i in 0..48 {
                if keep.get(i, j) != 0 {
                    m.set(i, j, 0);
                }
            }
        }
        for (x, h, w) in [(-7.4, 5.6, 2.2), (-8.4, -5.0, 1.6)] {
            let (x, y) = on(r, x, h, 0.2);
            m.blob(x, y, w, w * 0.9, 2.0, 0.0, Tones::flat(SHADE));
        }
        c.inside(&m);
    }
    /// How far the streaks lie down: they follow behind when it flies.
    fn fast(p: &Pose) -> f32 {
        match act(p) {
            2..=6 => 1.0,
            0 if p.step.abs() > 0.0 && p.turn >= 0.8 => 0.5,
            _ => 0.0,
        }
    }
    fn streaks(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let k = beat(p) as f32 / 6.0;
        let f = fast(p);
        let low = if p.curl { 0.6 } else { 1.0 - f * 0.55 };
        let mut m = Canvas::new();
        for (i, (x, h, root, w)) in [
            (-11.0, 22.0, 4.0, 4.6),
            (-23.0, 17.0, 0.0, 5.4),
            (-23.0, 4.6, -4.0, 4.4),
        ]
        .into_iter()
        .enumerate()
        {
            let blow = wave(k + i as f32 * 0.3);
            let from = on(r, -3.0, root, 0.0);
            let mid = on(r, x * 0.6 - 1.0, h * low * 0.5 + blow, 0.0);
            let tip = on(r, x + blow * 0.8, h * low - blow * 1.4, 0.0);
            let tip = (tip.0.max(4.0), tip.1);
            m.curve(&[from, mid, tip], w, 0.8, Tones::flat(ACCENT));
        }
        // Hot by the ice, golden at the tips.
        let (x0, y0) = on(r, 0.0, 0.0, 0.0);
        for y in 0..48 {
            for x in 0..48 {
                let (dx, dy) = (x as f32 + 0.5 - x0, y as f32 + 0.5 - y0);
                let d = (dx * dx + dy * dy).sqrt();
                if m.get(x, y) != 0 {
                    m.set(
                        x,
                        y,
                        if d < 14.4 {
                            ACCENT_SHADE
                        } else if d < 18.8 {
                            ACCENT
                        } else {
                            GOLD
                        },
                    );
                }
            }
        }
        c.under(&m);
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        limb_arm(
            c,
            side,
            arm,
            r.at(side * 10.0, r.head.h - 4.6),
            hand,
            1.7,
            Tones::BODY,
        );
    }
    fn sky(c: &mut Canvas, p: &Pose) {
        let n = act(p);
        // Out through one side and in through the other.
        let shift = [0, 0, 0, 22, 38, -27, -10, 0, 0, 0][n.min(9)];
        if shift != 0 {
            let src = c.clone();
            *c = Canvas::new();
            for y in 0..48 {
                for x in 1..47 {
                    c.set(x, y, src.get(x - shift, y));
                }
            }
            if (3..=5).contains(&n) {
                c.wear = WearSpot::Hidden;
            } else if let Some(s) = src.spot {
                c.wear = WearSpot::At(s.moved(shift as f32, 0.0));
            }
        }
        if (3..=5).contains(&n) {
            for (x, y, w) in [
                (4, 14, 9),
                (12, 21, 14),
                (2, 28, 11),
                (18, 34, 9),
                (28, 17, 7),
            ] {
                let x = if n == 5 { x + 14 } else { x };
                for i in 0..w - n as i32 {
                    if c.get(x + i, y) == 0 {
                        c.set(x + i, y, if i < 3 { GOLD } else { WHITE });
                    }
                }
            }
            return;
        }
        match n {
            7 => art(
                c,
                38,
                36,
                &[
                    "  ww    ", " wwww ww", "wwwcwwww", "wwwwwwcw", " wwwwwww", "  ww  w ",
                ],
            ),
            8 => art(
                c,
                40,
                33,
                &[
                    "  ww  ", " wwww ", " wwc w", "    ww", " ww ww", "wwww  ", " ww   ",
                ],
            ),
            _ => {}
        }
        if p.curl || p.cut < 48 {
            return;
        }
        let k = beat(p) as i32;
        for (x, y, late) in [(9, 9, 0), (4, 17, 2), (7, 27, 4)] {
            let t = (k + late) % 6;
            let (x, y) = (
                x - t / 2 + p.dx as i32 - 5,
                y - t / 2 + (p.dy as i32).min(0),
            );
            let size = if t < 3 { &["yy", "yy"][..] } else { &["y"][..] };
            if x > 0 && y > 0 && c.get(x, y) == 0 && c.get(x + 1, y + 1) == 0 {
                art(c, x, y, size);
            }
        }
    }
    pet(
        "bolido",
        Colors {
            line: 0x00414b,
            base: 0x7be0e8,
            shade: 0x44b8d3,
            light: 0xa5f8f2,
            belly: 0xecffff,
            belly_shade: 0xbce8eb,
            accent: 0xff9a4d,
            accent_shade: 0xda6e44,
            extra: 0x8fcf7a,
        },
        Thing {
            body: Critter {
                head: part(12.0, 11.6, 2.0, 14.4),
                float: 2.0,
                face: Face {
                    eye_at: (5.0, 0.4),
                    mouth_h: -3.8,
                    ..thing().face
                },
                arm_shape: Some(arms),
                foot: (2.6, 1.8),
                foot_x: 4.6,
                foot_tones: Tones(SHADE, SHADE, BASE),
                head_shape: Some(ice),
                behind: Some(streaks),
                snack: Snack::Berry,
                job: Job::Laptop,
                ..thing()
            },
            bend: |p| {
                p.dx += 6.0;
                peek_more(p, 0.75);
                if !p.sit && !p.curl {
                    p.lean += 1.6;
                    p.turn += if p.turn == 0.0 { 0.4 } else { 0.0 };
                    p.step += if p.step == 0.0 { 0.5 } else { 0.0 };
                }
            },
            air: sky,
        },
        // Shoots out of one side, comes in through the other and brakes on its heels.
        Clip::new("flyby", false, 10, 90, |i, _| Pose {
            fill: at_act(i),
            dx: [0.0, -2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0][i],
            stretch: [1.0, 0.88, 0.92, 0.88, 0.88, 0.88, 0.92, 1.04, 0.94, 1.0][i],
            lean: [0.0, -3.0, 4.0, 5.0, 5.0, 5.0, 4.0, -6.0, -2.0, 0.0][i],
            turn: [0.0, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 0.8, 0.4, 0.0][i],
            step: [0.0, 0.0, 1.0, 1.0, 1.0, 1.0, -1.0, 0.0, 0.0, 0.0][i],
            eyes: match i {
                1 => Eyes::Cross,
                7 => Eyes::Closed,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                1 => Mouth::Flat,
                7 => Mouth::Oh,
                2..=6 | 9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            arms: if (7..9).contains(&i) {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            fx: if (7..10).contains(&i) {
                Fx::Dust(i as u8 - 7)
            } else {
                Fx::None
            },
            ..Pose::default()
        })
        .hold(&[(1, 240), (7, 200), (9, 500)]),
    )
}

// Remolino: a little whirlwind that tidies up, with three autumn leaves going round it.

fn remolino() -> Pet {
    /// Turns of the wind, a third of a circle per loop; faster in its signature.
    fn wind(p: &Pose) -> f32 {
        match act(p) {
            0 => beat(p) as f32 / 18.0,
            n @ 1..=5 => n as f32 * 0.17,
            _ => 0.85,
        }
    }
    fn rings(c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let t = wind(p);
        let ring = |c: &mut Canvas, i: usize, h: f32, rx: f32, ry: f32| {
            let off = wave(t * 3.0 + i as f32 * 0.22) * i as f32 * 0.4;
            let (x, y) = on(r, off, h, 0.0);
            let mut m = Canvas::new();
            m.blob(
                x,
                y,
                r.w(rx),
                ry * p.stretch,
                2.3,
                0.0,
                Tones(BASE, SHADE, LIGHT),
            );
            // A gust of light runs round each ring.
            let mut gust = Canvas::new();
            let a = wave(t * 1.5 + i as f32 * 0.17) * rx * 0.6;
            gust.limb(
                (x + a - rx * 0.25, y),
                (x + a + rx * 0.25, y),
                0.6,
                0.6,
                Tones::flat(WHITE),
            );
            m.inside(&gust);
            c.over(&m, Edge::Line(ACCENT));
        };
        if p.curl {
            ring(c, 1, -6.4, 17.0, 3.4);
            ring(c, 0, 0.6, 15.0, 8.2);
        } else {
            ring(c, 4, -21.6, 2.9, 2.4);
            ring(c, 3, -17.2, 5.6, 2.8);
            ring(c, 2, -12.4, 8.8, 3.2);
            ring(c, 1, -7.0, 12.0, 3.8);
            ring(c, 0, 1.4, 15.6, 8.2);
        }
        let mut m = Canvas::new();
        let (x, y) = on(r, 0.0, 0.2, 0.6);
        m.blob(
            x,
            y,
            r.w(10.4),
            6.2 * p.stretch,
            2.6,
            0.0,
            Tones::flat(BELLY),
        );
        c.inside(&m);
    }
    /// The three leaves, on one tilted path; `near` ones pass in front.
    fn leaves(c: &mut Canvas, r: &Rig, near: bool) {
        let p = r.pose;
        for i in 0..3 {
            let a = (wind(p) + i as f32 / 3.0) * TAU;
            if (sin(a) > 0.0 || p.curl) != near {
                continue;
            }
            let (x, y) = if p.curl {
                // Settled on it while it sleeps.
                [
                    on(r, -8.0, 8.6, 0.0),
                    on(r, 11.6, 5.0, 0.0),
                    (r.at(-18.6, 0.0).0, GROUND - 2.0),
                ][i]
            } else {
                on(r, cos(a) * 18.6, -8.0 - sin(a) * 5.0 + cos(a) * 4.0, 0.0)
            };
            let mut m = Canvas::new();
            let flip = if p.curl { i } else { beat(p) / 3 + i };
            let rows = [
                ["  ggg", " gygg", "gyggg", "ygg  ", "d    "],
                ["ggg  ", "ggyg ", "gggyg", "  ggy", "    d"],
            ][flip % 2];
            art(&mut m, x.round() as i32 - 2, y.round() as i32 - 2, &rows);
            c.over(&m, Edge::Line(LINE));
        }
    }
    fn back(c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let top = r.head.ry - 2.6;
        c.curve(
            &[
                on(r, -2.0, top - 1.0, 0.0),
                on(r, -0.4 + s * 0.4, top + 3.6, 0.0),
                on(r, 4.0 + s, top + 5.0, 0.0),
                on(r, 6.4 + s, top + 2.4, 0.0),
            ],
            2.4,
            0.9,
            Tones(BASE, BASE, LIGHT),
        );
        let mut m = Canvas::new();
        leaves(&mut m, r, false);
        c.under(&m);
    }
    fn arms(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
        let hand = match arm {
            Arm::Rest => Some(r.at(side * 15.4, r.head.h - 10.0)),
            _ => hand,
        };
        if arm == Arm::Hold {
            return limb_arm(
                c,
                side,
                Arm::Out,
                r.at(side * 9.0, 14.0),
                hand,
                1.7,
                Tones::BODY,
            );
        }
        limb_arm(
            c,
            side,
            arm,
            r.at(side * 11.0, r.head.h - 5.0),
            hand,
            1.5,
            Tones::BODY,
        );
    }
    fn paper(c: &mut Canvas, r: &Rig) {
        leaves(c, r, true);
        let n = act(r.pose);
        let mut m = Canvas::new();
        match n {
            1..=5 => {
                for i in 0..4 {
                    let a = (i as f32 / 4.0 + n as f32 * 0.21) * TAU;
                    let k = (n as f32 / 3.0).min(1.0);
                    let x = 24.0 + cos(a) * 18.5;
                    let y = 42.0 - k * (8.0 + i as f32 * 7.0);
                    if n == 1 || sin(a) > -0.3 {
                        art(
                            &mut m,
                            x as i32 - 2,
                            y as i32 - 1,
                            &["wwww", "wssw", "wwww"],
                        );
                    }
                }
            }
            6 => {
                for (x, y) in [(38, 8), (41, 16), (37, 24), (41, 32)] {
                    art(&mut m, x, y, &["wwww", "wssw", "wwww"]);
                }
            }
            7 => art(
                &mut m,
                37,
                26,
                &[
                    "wwwwwww", "sssssss", "", "", "wwwwwww", "sssssss", "", "", "", "", "wwwwwww",
                    "sssssss", "wwwwwww", "sssssss", "wwwwwww", "sssssss", "wwwwwww",
                ],
            ),
            8 | 9 => art(
                &mut m,
                37,
                34,
                &[
                    "wwwwwww", "sssssss", "wwwwwww", "sssssss", "wwwwwww", "sssssss", "wwwwwww",
                    "sssssss", "wwwwwww",
                ],
            ),
            _ => {}
        }
        c.over(&m, Edge::Line(LINE));
    }
    pet(
        "remolino",
        Colors {
            line: 0x223f3e,
            base: 0xb9e0d8,
            shade: 0x8bbaba,
            light: 0xd9f7eb,
            belly: 0xf3fdfa,
            belly_shade: 0xc5e7e0,
            accent: 0x4f9fa0,
            accent_shade: 0x0a7a8a,
            extra: 0xe98a4a,
        },
        Thing {
            body: Critter {
                head: part(14.0, 11.0, 2.2, 25.0),
                face: Face {
                    eye_at: (5.4, 0.4),
                    mouth_h: -3.8,
                    ..thing().face
                },
                arm_shape: Some(arms),
                foot: (0.0, 0.0),
                head_shape: Some(rings),
                behind: Some(back),
                front: Some(paper),
                snack: Snack::Cookie,
                job: Job::Letters,
                ..thing()
            },
            bend: |_| {},
            air: |_, _| {},
        },
        // Whirls up scraps of paper, stops dead, and they land in one neat pile.
        Clip::new("tidyspin", false, 10, 110, |i, _| Pose {
            fill: at_act(i),
            dx: if i >= 6 { -5.0 } else { 0.0 },
            lean: [0.0, 1.0, -2.0, 2.0, -2.0, 2.0, 0.0, 0.0, 0.0, 0.0][i],
            stretch: [1.0, 0.94, 1.04, 1.06, 1.06, 1.06, 0.92, 1.0, 1.0, 1.0][i],
            sway: [0.0, 1.0, -1.0, 1.0, -1.0, 1.0, 0.0, 0.0, 0.0, 0.0][i],
            look: (
                [0, 0, 0, 0, 0, 0, 1, 1, 1, 0][i],
                [0, 1, 0, 0, 0, 0, -1, 1, 1, 0][i],
            ),
            eyes: match i {
                2..=5 => Eyes::Closed,
                6 => Eyes::Wide,
                9 => Eyes::Happy,
                _ => Eyes::Open,
            },
            mouth: match i {
                2..=5 => Mouth::Laugh,
                6 => Mouth::Small,
                9 => Mouth::Laugh,
                _ => Mouth::Smile,
            },
            arms: if i == 9 {
                (Arm::Hip, Arm::Hip)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            ..Pose::default()
        })
        .hold(&[(6, 280), (9, 500)]),
    )
}
