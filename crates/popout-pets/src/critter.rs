//! The common body: a big head, a small round body, two arms, two feet. Most pets are one of these
//! with their own proportions, ears, tail and markings.
//!
//! Pets that are all one piece (a ghost, a kettle, a cloud) set `single`, and any part can be
//! replaced with its own drawing: `head_shape`, `body_shape`, `arm_shape`, `behind`, `marks`, `front`.

use crate::canvas::{ink::*, Canvas, Edge, Spot, Tones, CELL, GROUND, MID};
use crate::fx::{self, put, Job, Snack};
use crate::math;
use crate::pose::{Arm, Eyes, Mouth, Pose, Prop};
use crate::Model;

/// A rounded part: half-width, half-height, boxiness and how high its centre sits above the ground.
#[derive(Clone, Copy, Debug)]
pub struct Part {
    pub rx: f32,
    pub ry: f32,
    pub n: f32,
    pub h: f32,
}

pub const fn part(rx: f32, ry: f32, n: f32, h: f32) -> Part {
    Part { rx, ry, n, h }
}

#[derive(Clone, Copy, Debug)]
pub enum Ears {
    None,
    /// Radius, distance from the centre, height above the head's centre.
    Round(f32, f32, f32),
    /// Half-width at the base, length, distance from the centre.
    Pointy(f32, f32, f32),
    /// Half-width, length, distance from the centre: a bunny's.
    Long(f32, f32, f32),
    /// Half-width, length: they hang from the top of the head.
    Floppy(f32, f32),
}

#[derive(Clone, Copy, Debug)]
pub enum Tail {
    None,
    /// A little ball this big.
    Puff(f32),
    /// Length and thickness, curling up at the side.
    Curl(f32, f32),
    /// Length and thickness, with a tip in the belly colour.
    Bushy(f32, f32),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Nose {
    None,
    Dot,
    Button,
    Triangle,
    Wide,
    /// A small beak in gold; it is the mouth too.
    Beak,
}

/// What a face is made of. Heights are measured from the head's centre, up is positive.
#[derive(Clone, Copy, Debug)]
pub struct Face {
    pub eye: (i32, i32),
    /// Distance of each eye from the centre, and height on the head.
    pub eye_at: (f32, f32),
    pub mouth_h: f32,
    pub nose: Nose,
    pub blush: bool,
    /// Half-width, half-height, height on the face.
    pub muzzle: Option<(f32, f32, f32)>,
    /// Colour of the eyes and mouth: dark, unless the face itself is dark.
    pub ink: u8,
    /// Coloured eyes with a dark pupil; 0 for plain dark ones.
    pub iris: u8,
}

pub const FACE: Face = Face {
    eye: (4, 5),
    eye_at: (6.0, 0.5),
    mouth_h: -4.0,
    nose: Nose::Button,
    blush: true,
    muzzle: None,
    ink: LINE,
    iris: 0,
};

/// Where a pose puts things. Heights are measured up from the ground, `x` from the pet's middle.
pub struct Rig<'a> {
    pub pose: &'a Pose,
    pub body: Part,
    pub head: Part,
    wide: f32,
}

impl Rig<'_> {
    /// A point on the body.
    pub fn at(&self, x: f32, h: f32) -> (f32, f32) {
        let p = self.pose;
        (
            MID + p.dx + x * self.wide + p.lean * h / 30.0,
            GROUND + p.dy - h * p.stretch,
        )
    }

    /// A point on the head, which also nods and turns. `depth` is how far it sticks out of the
    /// face: 0 moves with the skull, 1 with the eyes, more for noses.
    pub fn on_head(&self, x: f32, h: f32, depth: f32) -> (f32, f32) {
        let (a, b) = self.at(x, self.head.h);
        (
            a + self.pose.head.0 + self.pose.turn * 3.0 * depth,
            b + self.pose.head.1 - h,
        )
    }

    /// Widens a half-width the way a squash does.
    pub fn w(&self, r: f32) -> f32 {
        r * self.wide
    }
}

pub type Paint = fn(&mut Canvas, &Rig);
/// Draws one arm, wing or fin: which side (-1 left, 1 right), what it does and where its end goes.
pub type ArmPaint = fn(&mut Canvas, &Rig, f32, Arm, Option<(f32, f32)>);

pub struct Critter {
    pub head: Part,
    pub body: Part,
    pub ears: Ears,
    pub ear_inner: u8,
    pub tail: Tail,
    /// Half-width, half-height, height on the body.
    pub belly: Option<(f32, f32, f32)>,
    pub face: Face,
    /// The head is the whole pet: no separate body.
    pub single: bool,
    /// Pixels above the ground for pets that float; they bob up and down on their own.
    pub float: f32,
    /// Thickness; 0 for pets without arms.
    pub arm: f32,
    pub arm_tones: Tones,
    pub paw: u8,
    /// Half-width and half-height; 0 for pets without feet.
    pub foot: (f32, f32),
    pub foot_x: f32,
    pub foot_tones: Tones,
    pub snack: Snack,
    /// What it does while you work.
    pub job: Job,
    /// Own drawings in place of the plain oval head and body, or of the arms.
    pub head_shape: Option<Paint>,
    pub body_shape: Option<Paint>,
    pub arm_shape: Option<ArmPaint>,
    /// Extra drawing behind the body, on the head before the face, and on top of everything.
    pub behind: Option<Paint>,
    pub marks: Option<Paint>,
    pub front: Option<Paint>,
}

impl Default for Critter {
    fn default() -> Self {
        Critter {
            head: part(13.5, 10.8, 2.15, 20.8),
            body: part(9.5, 7.5, 2.2, 9.4),
            ears: Ears::Round(3.6, 9.0, 8.5),
            ear_inner: BLUSH,
            tail: Tail::None,
            belly: Some((6.0, 5.2, 8.6)),
            face: FACE,
            single: false,
            float: 0.0,
            arm: 2.0,
            arm_tones: Tones::BODY,
            paw: BASE,
            foot: (3.6, 2.0),
            foot_x: 4.8,
            foot_tones: Tones::BODY,
            snack: Snack::Cookie,
            job: Job::Notes,
            head_shape: None,
            body_shape: None,
            arm_shape: None,
            behind: None,
            marks: None,
            front: None,
        }
    }
}

impl Critter {
    fn draw_tail(&self, c: &mut Canvas, r: &Rig) {
        let s = r.pose.sway;
        let b = self.body.rx;
        let mut t = Canvas::new();
        match self.tail {
            Tail::None => return,
            Tail::Puff(size) => {
                let (x, y) = r.at(-b - size * 0.2, self.body.h - 2.0);
                t.blob(x + s * 0.6, y, size, size, 2.0, 0.0, Tones::BELLY);
            }
            Tail::Curl(len, w) => {
                let pts = [
                    r.at(-b * 0.6, 4.0),
                    r.at(-b - len * 0.35, 3.0),
                    r.at(-b - len * 0.55 + s, 3.0 + len * 0.5),
                    r.at(-b - len * 0.3 + s * 2.5, 3.0 + len),
                ];
                t.curve(&pts, w, w * 0.8, Tones::BODY);
            }
            Tail::Bushy(len, w) => {
                let tip = r.at(-b - len * 0.45 + s * 2.0, 4.0 + len);
                let mid = r.at(-b - len * 0.5 + s, 4.0 + len * 0.5);
                t.curve(&[r.at(-b * 0.5, 4.0), mid, tip], w * 0.6, w, Tones::BODY);
                let mut end = Canvas::new();
                end.blob(
                    tip.0,
                    tip.1 - w * 0.4,
                    w * 0.95,
                    w * 0.8,
                    2.0,
                    0.0,
                    Tones::BELLY,
                );
                t.inside(&end);
            }
        }
        c.under(&t);
    }

    fn draw_ears(&self, c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        for side in [-1.0f32, 1.0] {
            let mut e = Canvas::new();
            let mut inner = Canvas::new();
            let tilt = side * (0.18 - p.ears * 0.16) + p.sway * 0.04;
            match self.ears {
                Ears::None => return,
                Ears::Round(rad, x, h) => {
                    let (ex, ey) = r.on_head(side * x, h + p.ears * 0.9, -0.3);
                    e.blob(ex, ey, rad, rad, 2.0, 0.0, Tones::BODY);
                    inner.blob(
                        ex,
                        ey + 0.6,
                        rad * 0.5,
                        rad * 0.55,
                        2.0,
                        0.0,
                        Tones::flat(self.ear_inner),
                    );
                }
                Ears::Pointy(w, len, x) => {
                    let h = self.head.ry * 0.62;
                    let base = |k: f32| r.on_head(side * x + k * w, h, -0.2);
                    let spread = side * (1.5 - p.ears * 1.5);
                    let tip = r.on_head(
                        side * (x + 0.8) + spread,
                        h + len - (1.0 - p.ears).max(0.0) * 0.8,
                        -0.3,
                    );
                    e.poly(&[base(-1.0), tip, base(1.0)], BASE);
                    let mid = |a: (f32, f32), k: f32| {
                        (a.0 + (tip.0 - a.0) * k, a.1 + (tip.1 - a.1) * k + 0.6)
                    };
                    inner.poly(
                        &[
                            mid(base(-0.45), 0.1),
                            mid(base(0.0), 0.68),
                            mid(base(0.5), 0.1),
                        ],
                        self.ear_inner,
                    );
                }
                Ears::Long(w, len, x) => {
                    let (ex, ey) = r.on_head(
                        side * x,
                        self.head.ry * 0.7 + len * 0.5 + p.ears * 0.6,
                        -0.2,
                    );
                    let rot = tilt * 1.6;
                    e.blob(
                        ex + math::sin(rot) * len * 0.4,
                        ey,
                        w,
                        len * 0.62,
                        2.3,
                        rot,
                        Tones::BODY,
                    );
                    inner.blob(
                        ex + math::sin(rot) * len * 0.4,
                        ey + 0.8,
                        w * 0.45,
                        len * 0.42,
                        2.0,
                        rot,
                        Tones::flat(self.ear_inner),
                    );
                }
                Ears::Floppy(w, len) => {
                    let top = r.on_head(side * (self.head.rx - 2.0), self.head.ry * 0.62, -0.2);
                    let swing = side * (1.0 + p.ears.max(0.0) * 3.0) + p.sway;
                    e.limb(
                        top,
                        (top.0 + swing, top.1 + len - p.ears.max(0.0) * 3.0),
                        w * 0.7,
                        w,
                        Tones(ACCENT, ACCENT_SHADE, ACCENT),
                    );
                }
            }
            e.inside(&inner);
            if matches!(self.ears, Ears::Floppy(..)) {
                c.over(&e, Edge::Line(SHADE));
            } else {
                c.under(&e);
            }
        }
    }

    fn draw_feet(&self, c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        let (fw, fh) = self.foot;
        if fw <= 0.0 || fh <= 0.0 {
            return;
        }
        for side in [-1.0f32, 1.0] {
            let mut f = Canvas::new();
            let swing = p.step * side;
            if p.sit || p.curl {
                // Soles towards you.
                let (x, y) = r.at(side * (self.foot_x + 2.2), fh);
                f.blob(
                    x,
                    y.min(GROUND - fh),
                    fh + 1.2,
                    fh + 0.8,
                    2.0,
                    0.0,
                    self.foot_tones,
                );
                let mut pad = Canvas::new();
                pad.blob(
                    x,
                    y.min(GROUND - fh) + 0.3,
                    fh * 0.6,
                    fh * 0.55,
                    2.0,
                    0.0,
                    Tones::flat(BLUSH),
                );
                f.inside(&pad);
                c.over(&f, Edge::Line(SHADE));
                continue;
            }
            let lift = swing.max(0.0) * 2.6;
            let drop = if p.hang { -2.6 } else { 0.0 };
            let (x, _) = r.at(side * self.foot_x, 0.0);
            let y = GROUND + p.dy.min(0.0) * (1.0 - walk_plant(p)) - fh - lift - drop;
            f.blob(
                x + swing * 1.8 + p.turn,
                y,
                if p.hang { fw * 0.75 } else { fw },
                if p.hang { fh * 1.3 } else { fh },
                2.2,
                0.0,
                self.foot_tones,
            );
            c.under(&f);
        }
    }

    /// Where a pose sends the hand on this side; `None` when the arm is not a plain limb.
    fn reach(&self, r: &Rig, side: f32, arm: Arm) -> Option<(f32, f32)> {
        let (from, bx) = self.shoulder(r);
        let beside = self.head.rx + 3.0;
        Some(match arm {
            Arm::Rest => r.at(side * (bx + 0.2), from - 5.0),
            Arm::Out => r.at(side * (bx + 5.5), from + 1.0),
            Arm::Up => r.at(side * beside, self.head.h + 7.5),
            Arm::Wave(s) => r.at(
                side * (beside + 0.6 + s * 1.8),
                self.head.h + 6.0 - s.abs() * 1.5,
            ),
            Arm::Point => r.at(side * (beside + 2.6), self.head.h - 3.0),
            // Only the paws show; the arms are under the chin.
            Arm::Mouth => r.on_head(side * 4.4, self.face.mouth_h - 3.4, 0.8),
            Arm::Hold if self.single => r.at(side * 5.6, 5.5),
            Arm::Hold => r.at(side * 4.6, from - 5.0),
            Arm::Tap(h) => r.at(side * (bx + 1.5), self.head.h - 5.0 - h * 4.0),
            Arm::Hip => return None,
        })
    }

    /// Height of the shoulders and half the body's width there.
    fn shoulder(&self, r: &Rig) -> (f32, f32) {
        if self.single {
            (r.head.h - self.head.ry * 0.4, self.head.rx - 0.5)
        } else {
            (self.body.h + self.body.ry * 0.45, self.body.rx)
        }
    }

    fn draw_arms(&self, c: &mut Canvas, r: &Rig, in_front: bool) {
        let p = r.pose;
        if self.arm <= 0.0 && self.arm_shape.is_none() {
            return;
        }
        let (shoulder, bx) = self.shoulder(r);
        for (side, arm) in [(-1.0f32, p.arms.0), (1.0, p.arms.1)] {
            // Most arms go behind the head, or they would cover the face.
            let front =
                matches!(arm, Arm::Mouth | Arm::Tap(_)) || (self.single && arm == Arm::Hold);
            if front != in_front {
                continue;
            }
            let hand = self.reach(r, side, arm);
            let mut a = Canvas::new();
            if let Some(f) = self.arm_shape {
                f(&mut a, r, side, arm, hand);
                c.over(&a, Edge::Line(self.arm_tones.1));
                continue;
            }
            let from = r.at(side * (bx - 1.6), shoulder);
            let t = self.arm_tones;
            match (arm, hand) {
                (Arm::Mouth, Some(q)) => {
                    a.blob(q.0, q.1, self.arm * 1.15, self.arm * 1.05, 2.0, 0.0, t)
                }
                (Arm::Tap(_), Some(q)) => {
                    a.limb(from, q, self.arm, self.arm * 1.2, t);
                    a.blob(q.0, q.1, self.arm * 1.9, self.arm * 1.8, 2.0, 0.0, t);
                    let mut pad = Canvas::new();
                    pad.blob(
                        q.0,
                        q.1 + 0.8,
                        self.arm * 0.85,
                        self.arm * 0.7,
                        2.0,
                        0.0,
                        Tones::flat(BLUSH),
                    );
                    a.inside(&pad);
                }
                (_, Some(q)) => a.limb(from, q, self.arm, self.arm * 1.05, t),
                (_, None) => {
                    let elbow = r.at(side * (bx + 3.6), shoulder - 2.2);
                    a.limb(from, elbow, self.arm * 0.9, self.arm * 0.85, t);
                    a.limb(
                        elbow,
                        r.at(side * (bx - 0.8), shoulder - 5.6),
                        self.arm * 0.85,
                        self.arm * 0.9,
                        t,
                    );
                }
            }
            if let (Some(q), true, false) = (hand, self.paw != BASE, matches!(arm, Arm::Tap(_))) {
                let mut tip = Canvas::new();
                tip.blob(
                    q.0,
                    q.1,
                    self.arm * 1.05,
                    self.arm * 1.05,
                    2.0,
                    0.0,
                    Tones::flat(self.paw),
                );
                a.inside(&tip);
            }
            c.over(&a, Edge::Line(t.1));
        }
    }
}

impl Face {
    /// Draws the face on a head already in `c`, following the rig's nods and turns.
    pub fn draw(&self, c: &mut Canvas, r: &Rig) {
        let p = r.pose;
        if let Some((w, h, y)) = self.muzzle {
            let mut m = Canvas::new();
            let (x, my) = r.on_head(0.0, y, 1.2);
            m.blob(x, my, w, h, 2.2, 0.0, Tones::BELLY);
            c.inside(&m);
        }
        let (gap, eh) = self.eye_at;
        for side in [-1.0f32, 1.0] {
            let (x, y) = r.on_head(side * gap, eh, 1.0);
            self.eye(c, p.eyes, side, x, y, p.look);
            if self.blush && !matches!(p.eyes, Eyes::Cross) {
                let (bx, by) = r.on_head(
                    side * (gap + self.eye.0 as f32 * 0.5 + 1.6),
                    eh - self.eye.1 as f32 * 0.5 - 1.2,
                    0.8,
                );
                let (bx, by) = (bx.round() as i32, by.round() as i32);
                for i in -1..1 {
                    if c.get(bx + i, by) != 0 {
                        c.set(bx + i, by, BLUSH);
                    }
                }
            }
        }
        let (mx, my) = r.on_head(0.0, self.mouth_h, 1.2);
        let (mx, my) = (mx.round() as i32, my.round() as i32);
        nose(c, self.nose, mx, my - 2);
        let split = !matches!(self.nose, Nose::None | Nose::Beak);
        if self.nose != Nose::Beak {
            mouth(c, p.mouth, mx, my, split, self.ink);
        } else if matches!(p.mouth, Mouth::Oh | Mouth::Laugh) {
            put(c, mx - 1, my + 1, &["rr"]);
        }
    }

    /// One eye, drawn around (`x`, `y`). `side` is -1 for the one on the left.
    pub fn eye(&self, c: &mut Canvas, kind: Eyes, side: f32, x: f32, y: f32, look: (i32, i32)) {
        let (mut w, mut h) = self.eye;
        let ink = self.ink;
        if kind == Eyes::Wide {
            h += 1;
            w += i32::from(w < 4);
        }
        // Mirrored around the middle, so both eyes are the same distance from the nose.
        let left = if side < 0.0 {
            (x + w as f32 * 0.5).round() as i32 - w
        } else {
            (x - w as f32 * 0.5).round() as i32
        };
        let top = (y - h as f32 * 0.5).round() as i32;
        let (cx, mid) = (left + w / 2, top + h / 2);
        let closed = |c: &mut Canvas, up: bool| {
            for i in 0..w {
                let end = i == 0 || i == w - 1;
                c.set(left + i, mid + i32::from(end == up), ink);
            }
        };
        match kind {
            Eyes::Closed => closed(c, false),
            Eyes::Happy => closed(c, true),
            Eyes::Wink if side < 0.0 => closed(c, true),
            Eyes::Star => put(c, cx - 2, mid - 2, &["  y  ", "yywyy", " yyy ", " y y "]),
            Eyes::Heart => put(c, cx - 2, mid - 2, &["rr rr", "rwrrr", " rrr ", "  r  "]),
            Eyes::Dizzy => put(c, cx - 1, mid - 1, &["# #", " # ", "# #"]),
            _ => {
                let (lx, ly) = (left + look.0, top + look.1);
                for j in 0..h {
                    for i in 0..w {
                        let corner = (i == 0 || i == w - 1) && (j == 0 || j == h - 1) && w > 2;
                        let lid = kind == Eyes::Half && j < h / 2;
                        if !corner && !lid {
                            let pupil = (1..w - 1).contains(&i) && (1..h - 1).contains(&j);
                            c.set(
                                lx + i,
                                ly + j,
                                if self.iris == 0 {
                                    ink
                                } else if pupil {
                                    LINE
                                } else {
                                    self.iris
                                },
                            );
                        }
                    }
                }
                if kind == Eyes::Half {
                    for i in 0..w {
                        c.set(lx + i, ly + h / 2, ink);
                    }
                } else if w > 2 {
                    c.set(lx + 1, ly + 1, WHITE);
                    if h > 4 && self.iris == 0 {
                        c.set(lx + 1, ly + 2, WHITE);
                        c.set(lx + w - 2, ly + h - 2, SKY);
                    }
                } else {
                    c.set(lx, ly, WHITE);
                }
                let s = side as i32;
                match kind {
                    // Brows: the inner end is low when cross, high when worried.
                    Eyes::Cross | Eyes::Worried => {
                        let inner = if kind == Eyes::Cross { 1 } else { -1 };
                        let from = cx - i32::from(w % 2 == 0 && s > 0);
                        for i in -1..=1 {
                            let toward_nose = -s * i;
                            c.set(from + i, top - 2 + i32::from(toward_nose == inner), ink);
                        }
                    }
                    _ => {}
                }
            }
        }
    }
}

fn nose(c: &mut Canvas, kind: Nose, x: i32, y: i32) {
    match kind {
        Nose::None => {}
        Nose::Dot => put(c, x - 1, y, &["##"]),
        Nose::Button => put(c, x - 1, y, &["pp"]),
        Nose::Triangle => put(c, x - 2, y - 1, &["####", " ## "]),
        Nose::Wide => put(c, x - 3, y - 2, &[" #### ", "#w####", " #### "]),
        Nose::Beak => put(c, x - 2, y - 1, &["yyyy", "yyyy", " yy "]),
    }
}

/// `split` joins the mouth to a nose, like a cat's.
pub fn mouth(c: &mut Canvas, kind: Mouth, x: i32, y: i32, split: bool, ink: u8) {
    let put = |c: &mut Canvas, x: i32, y: i32, rows: &[&str]| {
        c.stamp(x, y, rows, &[('#', ink), ('r', HEART), ('p', BLUSH)])
    };
    match kind {
        Mouth::Smile if split => put(c, x - 3, y - 1, &["  ##  ", "# ## #", " #  # "]),
        Mouth::Smile => put(c, x - 2, y, &["#  #", " ## "]),
        Mouth::Flat => put(c, x - 2, y, &["####"]),
        Mouth::Small => put(c, x - 1, y, &["##"]),
        Mouth::Oh => put(c, x - 2, y - 1, &[" ## ", "#rr#", "#rr#", " ## "]),
        Mouth::Laugh => put(c, x - 3, y - 1, &["######", "#rrrr#", " #pp# ", "  ##  "]),
        Mouth::Frown => put(c, x - 2, y, &[" ## ", "#  #"]),
        Mouth::Chew => put(c, x - 2, y, &["# ##", " #  "]),
    }
}

/// While walking the body bobs but the standing foot stays on the ground.
fn walk_plant(p: &Pose) -> f32 {
    if p.hang || p.step == 0.0 {
        0.0
    } else if p.dy >= -1.0 {
        1.0
    } else {
        0.5
    }
}

impl Model for Critter {
    fn draw(&self, pose: &Pose) -> Canvas {
        let mut pose = *pose;
        let (mut head, mut body) = (self.head, self.body);
        if self.float > 0.0 && !pose.curl && !pose.sit {
            // Up and down with the tail's swing, so it never sits still in the air.
            pose.dy -= self.float + (pose.sway * 0.8).round();
        }
        if pose.sit {
            body.h -= 1.0;
            head.h -= if self.single {
                self.foot.1.min(1.0)
            } else {
                2.0
            };
        }
        if pose.curl && self.single {
            // Melts a little and rests on the ground.
            head.ry *= 0.88;
            head.rx *= 1.06;
            head.h = head.ry - 0.4;
        } else if pose.curl {
            // A loaf: the body spreads out and the head rests on the ground in front of it.
            body.rx += 4.5;
            body.ry *= 0.9;
            body.h = body.ry - 0.5;
            head.h = head.ry - 0.6;
            pose.head.0 += 3.0;
        }
        let r = Rig {
            pose: &pose,
            body,
            head,
            wide: 1.0 / pose.stretch.max(0.4).sqrt(),
        };
        let mut c = Canvas::new();

        if !self.single {
            let mut b = Canvas::new();
            if let (Some(f), false) = (self.body_shape, pose.curl) {
                f(&mut b, &r);
            } else {
                let (bx, by) = r.at(if pose.curl { -4.0 } else { 0.0 }, body.h);
                b.blob(
                    bx,
                    by,
                    r.w(body.rx),
                    body.ry * pose.stretch,
                    body.n,
                    0.0,
                    Tones::BODY,
                );
            }
            if let (Some((w, h, y)), false) = (self.belly, pose.curl) {
                let mut m = Canvas::new();
                let (x, y) = r.at(pose.turn * 1.5, y - if pose.sit { 1.0 } else { 0.0 });
                m.blob(x, y, r.w(w), h * pose.stretch, 2.0, 0.0, Tones::BELLY);
                b.inside(&m);
            }
            c.over(&b, Edge::Melt);
        }
        if !pose.curl {
            self.draw_feet(&mut c, &r);
        }
        self.draw_tail(&mut c, &r);
        if let Some(f) = self.behind {
            let mut m = Canvas::new();
            f(&mut m, &r);
            c.under(&m);
        }
        if !pose.curl {
            self.draw_arms(&mut c, &r, false);
        }

        let mut h = Canvas::new();
        let (hx, hy) = r.on_head(0.0, 0.0, 0.0);
        let tall = if self.single {
            pose.stretch
        } else {
            0.5 + pose.stretch * 0.5
        };
        if let Some(f) = self.head_shape {
            f(&mut h, &r);
        } else {
            h.blob(
                hx,
                hy,
                r.w(head.rx),
                head.ry * tall,
                head.n,
                0.0,
                Tones::BODY,
            );
        }
        if let (Some((w, bh, y)), true) = (self.belly, self.single) {
            let mut m = Canvas::new();
            let (x, y) = r.on_head(0.0, y - self.head.h, 0.4);
            m.blob(x, y, r.w(w), bh * tall, 2.0, 0.0, Tones::BELLY);
            h.inside(&m);
        }
        self.draw_ears(&mut h, &r);
        if let Some(f) = self.marks {
            f(&mut h, &r);
        }
        self.face.draw(&mut h, &r);
        c.over(&h, Edge::Line(SHADE));

        if !pose.curl {
            self.draw_arms(&mut c, &r, true);
        }
        let (mx, my) = r.on_head(0.0, self.face.mouth_h, 1.0);
        match pose.prop {
            Prop::None => {}
            Prop::Food(bites) => {
                self.snack
                    .draw(&mut c, mx.round() as i32 - 3, my.round() as i32 + 1, bites)
            }
            Prop::Job(f) => {
                let (nx, ny) = if self.single {
                    r.at(0.0, 5.0)
                } else {
                    r.at(0.0, body.h - 1.0)
                };
                self.job
                    .draw(&mut c, nx.round() as i32 - 5, ny.round() as i32 - 1, f);
            }
        }
        if let Some(f) = self.front {
            f(&mut c, &r);
        }
        if pose.cut < CELL as i32 {
            c.cut_below(pose.cut);
        }
        c.outline(LINE);
        fx::draw(
            &mut c,
            pose.fx,
            hx.round() as i32,
            (hy - head.ry).round() as i32,
            head.rx as i32,
        );
        let (ex, ey) = r.on_head(0.0, self.face.eye_at.1, 1.0);
        c.spot = Some(Spot {
            x: hx,
            y: hy,
            rx: head.rx,
            ry: head.ry,
            eyes: Some((ex, ey, self.face.eye_at.0)),
        });
        c
    }
}
