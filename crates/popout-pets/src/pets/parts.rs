//! Pieces several pets share: wings, scarves, stripes.

use crate::canvas::{ink::*, Canvas, Edge, Tones};
use crate::critter::Rig;
use crate::math::sin;
use crate::pose::Arm;

/// A small oval mark on the head, `x` and `h` from its centre.
pub fn spot(c: &mut Canvas, r: &Rig, x: f32, h: f32, rx: f32, ry: f32, color: u8) {
    let mut m = Canvas::new();
    let (px, py) = r.on_head(x, h, 0.5);
    m.blob(px, py, rx, ry, 2.0, 0.0, Tones::flat(color));
    c.inside(&m);
}

/// A thick line between two points on the head, only where the head is.
pub fn stripe(c: &mut Canvas, r: &Rig, a: (f32, f32), b: (f32, f32), w: f32, color: u8) {
    let mut m = Canvas::new();
    m.limb(
        r.on_head(a.0, a.1, 0.3),
        r.on_head(b.0, b.1, 0.3),
        w,
        w * 0.6,
        Tones::flat(color),
    );
    c.inside(&m);
}

/// A bird's wing: folded at the side, spread to wave, cheer and point.
pub fn wing(c: &mut Canvas, r: &Rig, side: f32, arm: Arm, hand: Option<(f32, f32)>) {
    let single = r.body.rx <= 0.0;
    let (bx, h) = if single {
        (r.head.rx, r.head.h - r.head.ry * 0.2)
    } else {
        (r.body.rx, r.body.h + 2.0)
    };
    let from = r.at(side * (bx - 1.6), h);
    let folded = r.at(side * (bx + 0.6), h - 7.0 + r.pose.sway.abs());
    match (arm, hand) {
        (Arm::Rest | Arm::Hip, _) | (_, None) => c.limb(from, folded, 3.4, 2.0, Tones::BODY),
        // Holding or eating: only the wing tips come forward.
        (Arm::Hold | Arm::Mouth, Some(q)) => c.blob(q.0, q.1, 2.6, 2.2, 2.0, 0.0, Tones::BODY),
        (_, Some(q)) => c.limb(from, q, 3.2, 1.8, Tones::BODY),
    }
}

/// A scarf around the neck with one end hanging.
pub fn scarf(c: &mut Canvas, r: &Rig) {
    // Just under the chin: these heads are so big that they hide the neck.
    let h = (r.head.h - r.head.ry - r.pose.head.1).min(r.body.h + r.body.ry * 0.62);
    let mut m = Canvas::new();
    let (a, b) = (r.at(-r.body.rx * 0.72, h), r.at(r.body.rx * 0.72, h));
    m.limb(a, b, 2.2, 2.2, Tones::ACCENT);
    let knot = r.at(r.body.rx * 0.45, h - 0.5);
    m.limb(
        knot,
        (knot.0 + 1.0 + r.pose.sway, knot.1 + 6.0),
        1.8,
        2.3,
        Tones::ACCENT,
    );
    c.over(&m, Edge::Line(LINE));
}

/// Little hills along the edge of a floating or melting body, moving with `t`.
pub fn hem(x: f32, t: f32, waves: f32, size: f32) -> f32 {
    sin(x * waves + t) * size
}
