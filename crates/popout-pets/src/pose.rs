//! What a pet is doing in one frame, and the clips (animations) built from those poses.
//!
//! A clip only moves the pose. Each pet decides what a pose looks like on its own body, so one
//! list of clips animates a hamster, a jellyfish and a kettle.

use crate::math::{cos, sin, wave, PI, TAU};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Eyes {
    Open,
    /// Lids half down: sleepy, or not impressed.
    Half,
    Closed,
    /// Two little arches.
    Happy,
    Wide,
    /// Open, with a frown.
    Cross,
    /// Open, with raised inner brows.
    Worried,
    Star,
    Heart,
    Dizzy,
    Wink,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mouth {
    Smile,
    Flat,
    Small,
    /// Open, talking or surprised.
    Oh,
    /// Big laugh.
    Laugh,
    Frown,
    /// Full cheeks, mid-bite.
    Chew,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Arm {
    Rest,
    /// Straight up.
    Up,
    /// Out to the side.
    Out,
    /// Bent, paw at the mouth.
    Mouth,
    /// Paw on the hip.
    Hip,
    /// Pointing sideways and up.
    Point,
    /// Both paws in front, for holding something.
    Hold,
    /// Hand flat towards you, at this height (-1 high, 1 low).
    Tap(f32),
    /// Raised and swinging: -1..1.
    Wave(f32),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Prop {
    None,
    /// The pet's favourite food, with this many bites taken.
    Food(u8),
    /// The pet's own little job (see `fx::Job`); the number moves it.
    Job(u8),
}

/// Small drawings around the pet, with their own frame number.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Fx {
    None,
    Hearts(u8),
    Zzz(u8),
    Question(u8),
    Bang(u8),
    Sweat(u8),
    Steam(u8),
    Confetti(u8),
    Sparkle(u8),
    Notes(u8),
    Dust(u8),
    TapLines(u8),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pose {
    /// Moves the whole pet, in pixels. Negative `dy` is up.
    pub dx: f32,
    pub dy: f32,
    /// Squash and stretch: 1 is normal, 0.9 is 10 % shorter (and a bit wider).
    pub stretch: f32,
    /// Leans the top sideways, in pixels at head height.
    pub lean: f32,
    /// Extra head movement on top of the body's.
    pub head: (f32, f32),
    /// Turns the face: -1 left, 0 front, 1 right.
    pub turn: f32,
    pub look: (i32, i32),
    pub eyes: Eyes,
    pub mouth: Mouth,
    pub arms: (Arm, Arm),
    /// Walking: which foot is forward, -1..1. Zero stands still.
    pub step: f32,
    pub sit: bool,
    /// Lying down to sleep.
    pub curl: bool,
    /// Feet off the ground, legs hanging.
    pub hang: bool,
    /// Tail, ears, wings, antennae: a slow swing, -1..1.
    pub sway: f32,
    /// Ears down (-1) to pricked up (1).
    pub ears: f32,
    pub prop: Prop,
    pub fx: Fx,
    /// Everything below this row is hidden (peeking over an edge). 48 shows it all.
    pub cut: i32,
    /// 0..1, how full of finished minutes the pet is. Only some pets show it.
    pub fill: f32,
}

impl Default for Pose {
    fn default() -> Self {
        Pose {
            dx: 0.0,
            dy: 0.0,
            stretch: 1.0,
            lean: 0.0,
            head: (0.0, 0.0),
            turn: 0.0,
            look: (0, 0),
            eyes: Eyes::Open,
            mouth: Mouth::Smile,
            arms: (Arm::Rest, Arm::Rest),
            step: 0.0,
            sit: false,
            curl: false,
            hang: false,
            sway: 0.0,
            ears: 0.0,
            prop: Prop::None,
            fx: Fx::None,
            cut: 48,
            fill: 0.0,
        }
    }
}

/// One animation: which poses, how long each one stays, and whether it repeats.
pub struct Clip {
    pub id: &'static str,
    pub looped: bool,
    pub frames: Vec<(Pose, u16)>,
}

impl Clip {
    pub fn new(
        id: &'static str,
        looped: bool,
        n: usize,
        ms: u16,
        f: impl Fn(usize, f32) -> Pose,
    ) -> Clip {
        Clip {
            id,
            looped,
            frames: (0..n).map(|i| (f(i, i as f32 / n as f32), ms)).collect(),
        }
    }

    /// Changes how long some frames stay, for held poses.
    pub fn hold(mut self, times: &[(usize, u16)]) -> Clip {
        for &(i, ms) in times {
            if let Some(f) = self.frames.get_mut(i) {
                f.1 = ms;
            }
        }
        self
    }
}

/// Clips every pet must have. The apps rely on these names.
pub const REQUIRED: [&str; 22] = [
    "idle",
    "blink",
    "look",
    "walk",
    "run",
    "sit",
    "sleep",
    "eat",
    "stretch",
    "work",
    "peek",
    "point",
    "tap",
    "upset",
    "cheer",
    "wave",
    "celebrate",
    "pat",
    "drag",
    "land",
    "bye",
    "curious",
];

fn p() -> Pose {
    Pose::default()
}

/// The shared clips. A pet adds its own signature clip after these.
pub fn common() -> Vec<Clip> {
    let breath = |t: f32| wave(t);
    vec![
        Clip::new("idle", true, 6, 170, |i, t| Pose {
            stretch: [1.0, 1.0, 0.97, 0.95, 0.95, 0.97][i],
            head: (0.0, [0.0, 0.0, 0.0, 1.0, 1.0, 0.0][i]),
            sway: breath(t),
            ..p()
        }),
        Clip::new("blink", false, 3, 60, |i, _| Pose {
            eyes: [Eyes::Half, Eyes::Closed, Eyes::Half][i],
            ..p()
        }),
        Clip::new("look", false, 6, 260, |i, _| Pose {
            turn: [0.0, -0.7, -0.7, 0.0, 0.7, 0.7][i],
            look: ([0, -1, -1, 0, 1, 1][i], 0),
            ears: [0.0, 0.6, 0.6, 0.0, 0.6, 0.6][i],
            sway: [0.0, 0.5, 1.0, 0.0, -0.5, -1.0][i],
            ..p()
        }),
        // Walks and runs face right; the apps mirror them to go left.
        Clip::new("walk", true, 6, 110, |i, t| Pose {
            turn: 0.8,
            look: (1, 0),
            step: wave(t),
            dy: [0.0, -1.0, -1.0, 0.0, -1.0, -1.0][i],
            lean: cos(t * TAU) * 0.8,
            sway: cos(t * TAU),
            ..p()
        }),
        Clip::new("run", true, 6, 65, |i, t| Pose {
            turn: 1.0,
            look: (1, 0),
            step: wave(t) * 1.5,
            dy: [0.0, -2.0, -3.0, 0.0, -2.0, -3.0][i],
            stretch: [0.92, 1.0, 1.04, 0.92, 1.0, 1.04][i],
            lean: 2.5,
            ears: -0.8,
            sway: cos(t * TAU),
            mouth: Mouth::Laugh,
            fx: Fx::Dust(i as u8),
            ..p()
        }),
        Clip::new("sit", true, 4, 260, |i, t| Pose {
            sit: true,
            stretch: [1.0, 1.0, 0.97, 0.97][i],
            sway: breath(t),
            ..p()
        }),
        Clip::new("sleep", true, 6, 360, |i, _| Pose {
            curl: true,
            eyes: Eyes::Closed,
            mouth: [
                Mouth::Small,
                Mouth::Small,
                Mouth::Oh,
                Mouth::Oh,
                Mouth::Small,
                Mouth::Small,
            ][i],
            stretch: [1.0, 1.02, 1.05, 1.05, 1.02, 1.0][i],
            ears: -0.6,
            fx: Fx::Zzz(i as u8),
            ..p()
        }),
        Clip::new("eat", false, 8, 170, |i, _| Pose {
            sit: true,
            arms: (Arm::Mouth, Arm::Mouth),
            prop: Prop::Food([0, 0, 1, 1, 2, 2, 3, 3][i]),
            mouth: [
                Mouth::Oh,
                Mouth::Chew,
                Mouth::Oh,
                Mouth::Chew,
                Mouth::Oh,
                Mouth::Chew,
                Mouth::Chew,
                Mouth::Smile,
            ][i],
            eyes: if i >= 6 { Eyes::Happy } else { Eyes::Open },
            look: (0, 1),
            head: (0.0, (i % 2) as f32),
            fx: if i == 7 { Fx::Sparkle(1) } else { Fx::None },
            ..p()
        }),
        Clip::new("stretch", false, 6, 180, |i, _| Pose {
            stretch: [0.94, 0.9, 1.08, 1.13, 1.13, 1.0][i],
            arms: if (2..5).contains(&i) {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: if (1..5).contains(&i) {
                Eyes::Closed
            } else {
                Eyes::Open
            },
            mouth: if (2..5).contains(&i) {
                Mouth::Oh
            } else {
                Mouth::Smile
            },
            ears: [0.0, -0.5, 0.5, 1.0, 1.0, 0.0][i],
            ..p()
        })
        .hold(&[(4, 420)]),
        Clip::new("work", true, 6, 190, |i, _| Pose {
            sit: true,
            arms: (Arm::Hold, Arm::Hold),
            prop: Prop::Job(i as u8),
            look: ([-1, 0, 1, -1, 0, 0][i], 1),
            head: (0.0, [1.0, 1.0, 1.0, 1.0, 0.0, 0.0][i]),
            mouth: Mouth::Small,
            ears: 0.3,
            ..p()
        }),
        Clip::new("peek", false, 6, 150, |i, _| Pose {
            dy: [30.0, 24.0, 17.0, 14.0, 15.0, 14.0][i],
            cut: 44,
            eyes: if i < 3 { Eyes::Wide } else { Eyes::Open },
            look: ([0, 0, -1, 1, 0, 0][i], 0),
            ears: 0.8,
            ..p()
        })
        .hold(&[(2, 300), (3, 300), (5, 500)]),
        Clip::new("point", true, 4, 220, |i, _| Pose {
            turn: 0.8,
            look: (1, 0),
            arms: (Arm::Hip, Arm::Point),
            lean: [0.0, 1.0, 1.0, 0.0][i],
            mouth: [Mouth::Oh, Mouth::Oh, Mouth::Small, Mouth::Small][i],
            ears: 0.6,
            ..p()
        }),
        Clip::new("tap", true, 6, 120, |i, _| Pose {
            arms: (Arm::Hip, Arm::Tap([0.2, -0.6, 0.2, -0.6, 0.2, 0.2][i])),
            lean: [1.0, 0.0, 1.0, 0.0, 1.0, 0.0][i],
            eyes: Eyes::Worried,
            mouth: Mouth::Small,
            fx: if i % 2 == 0 && i < 5 {
                Fx::TapLines(i as u8 / 2)
            } else {
                Fx::None
            },
            ..p()
        })
        .hold(&[(5, 420)]),
        Clip::new("upset", true, 6, 150, |i, _| Pose {
            arms: (Arm::Hip, Arm::Hip),
            eyes: Eyes::Cross,
            mouth: Mouth::Frown,
            step: [0.0, 0.0, 0.7, 0.0, 0.7, 0.0][i],
            stretch: [1.0, 1.02, 1.02, 1.02, 1.02, 1.0][i],
            ears: -0.7,
            fx: Fx::Steam(i as u8),
            ..p()
        }),
        Clip::new("cheer", true, 6, 120, |i, t| Pose {
            arms: (Arm::Up, Arm::Up),
            dy: -[0.0, 3.0, 4.0, 0.0, 3.0, 4.0][i],
            stretch: [0.92, 1.05, 1.02, 0.92, 1.05, 1.02][i],
            lean: wave(t) * 1.5,
            eyes: Eyes::Happy,
            mouth: Mouth::Laugh,
            ears: [-0.4, 0.8, 0.4, -0.4, 0.8, 0.4][i],
            sway: wave(t * 2.0),
            ..p()
        }),
        Clip::new("wave", true, 6, 130, |_, t| Pose {
            arms: (Arm::Rest, Arm::Wave(wave(t))),
            head: (wave(t).round() * 0.5, 0.0),
            mouth: Mouth::Laugh,
            sway: wave(t),
            ears: 0.4,
            ..p()
        }),
        Clip::new("celebrate", false, 10, 110, |i, t| Pose {
            // A small hop: the frame is only 48 px tall and the pet needs its ears.
            dy: -[0.0, 0.0, 2.0, 4.0, 4.0, 2.0, 0.0, 0.0, 1.0, 0.0][i],
            stretch: [0.9, 0.84, 1.04, 1.0, 0.98, 1.0, 0.84, 0.92, 1.02, 1.0][i],
            arms: if (2..9).contains(&i) {
                (Arm::Up, Arm::Up)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: if (2..6).contains(&i) {
                Eyes::Star
            } else {
                Eyes::Happy
            },
            mouth: Mouth::Laugh,
            hang: (2..6).contains(&i),
            ears: [0.0, -0.6, -1.0, 0.0, 1.0, 1.0, -0.8, 0.0, 0.3, 0.0][i],
            sway: wave(t * 2.0),
            fx: if i >= 2 {
                Fx::Confetti(i as u8 - 2)
            } else {
                Fx::None
            },
            ..p()
        })
        .hold(&[(9, 400)]),
        Clip::new("pat", true, 6, 140, |i, _| Pose {
            stretch: [1.0, 0.95, 0.91, 0.91, 0.95, 1.0][i],
            head: (
                [0.0, -1.0, -1.0, 1.0, 1.0, 0.0][i],
                [0.0, 0.0, 1.0, 1.0, 0.0, 0.0][i],
            ),
            eyes: Eyes::Happy,
            ears: -0.6,
            fx: Fx::Hearts(i as u8),
            ..p()
        }),
        Clip::new("drag", true, 4, 140, |_, t| Pose {
            hang: true,
            dy: -3.0,
            stretch: 1.06,
            lean: wave(t) * 2.0,
            step: cos(t * TAU),
            arms: (Arm::Up, Arm::Up),
            eyes: Eyes::Wide,
            mouth: Mouth::Oh,
            sway: cos(t * TAU),
            ears: 0.7,
            ..p()
        }),
        Clip::new("land", false, 5, 90, |i, _| Pose {
            dy: [-5.0, 0.0, 0.0, -1.0, 0.0][i],
            stretch: [1.1, 0.78, 0.86, 1.05, 1.0][i],
            hang: i == 0,
            arms: if i < 3 {
                (Arm::Out, Arm::Out)
            } else {
                (Arm::Rest, Arm::Rest)
            },
            eyes: [
                Eyes::Wide,
                Eyes::Closed,
                Eyes::Dizzy,
                Eyes::Open,
                Eyes::Open,
            ][i],
            mouth: [
                Mouth::Oh,
                Mouth::Flat,
                Mouth::Flat,
                Mouth::Smile,
                Mouth::Smile,
            ][i],
            fx: if (1..4).contains(&i) {
                Fx::Dust(i as u8 - 1)
            } else {
                Fx::None
            },
            ..p()
        })
        .hold(&[(2, 260)]),
        Clip::new("bye", false, 8, 140, |i, t| Pose {
            arms: (Arm::Rest, Arm::Wave(wave(t * 2.0))),
            eyes: if i < 6 { Eyes::Happy } else { Eyes::Closed },
            head: (0.0, if i >= 6 { 1.0 } else { 0.0 }),
            stretch: if i >= 6 { 0.95 } else { 1.0 },
            sway: wave(t * 2.0),
            fx: if (2..7).contains(&i) {
                Fx::Notes(i as u8 - 2)
            } else {
                Fx::None
            },
            ..p()
        }),
        Clip::new("curious", false, 6, 200, |i, t| Pose {
            head: ([0.0, 1.0, 2.0, 2.0, 1.0, 0.0][i], 0.0),
            lean: [0.0, 1.0, 2.0, 2.0, 1.0, 0.0][i],
            look: ([0, 1, 1, 1, 0, 0][i], -1),
            eyes: if (1..5).contains(&i) {
                Eyes::Wide
            } else {
                Eyes::Open
            },
            mouth: Mouth::Small,
            ears: sin(t * PI),
            fx: Fx::Question(i as u8),
            ..p()
        })
        .hold(&[(3, 420)]),
    ]
}
