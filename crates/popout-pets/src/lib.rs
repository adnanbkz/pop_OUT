//! Every pop_OUT pet, drawn and animated by code.
//!
//! `canvas` has the shapes, `pose` the animations, `critter` the common body, `pets` the pets
//! themselves. `bin/petgen.rs` turns them into the images the apps ship.

pub mod app_icon;
pub mod atlas;
pub mod canvas;
pub mod catalog;
pub mod critter;
pub mod evolve;
pub mod fx;
pub mod icon;
pub mod math;
pub mod pets;
pub mod place;
pub mod pose;

use canvas::Canvas;
use pose::{Clip, Fx, Pose};

/// A body that knows how to draw itself in any pose.
pub trait Model: Sync + Send {
    fn draw(&self, pose: &Pose) -> Canvas;
}

/// Colours for palette slots 1..=15, as 0xRRGGBB (slot 0 is transparent).
pub type Palette = [u32; 15];

pub struct Pet {
    pub id: &'static str,
    pub palette: Palette,
    pub model: Box<dyn Model>,
    /// The one animation only this pet has.
    pub signature: Clip,
    /// More clips of its own, if any.
    pub extra: Vec<Clip>,
}

impl Pet {
    /// One frame. A tall pet or a wide wave is nudged back inside, so nothing is ever cut off.
    pub fn frame(&self, pose: &Pose) -> Canvas {
        let mut p = Pose {
            fx: Fx::None,
            ..*pose
        };
        for _ in 0..10 {
            let (top, left, right) = self.model.draw(&p).spill();
            if !(top || left || right) {
                break;
            }
            p.dy += f32::from(u8::from(top));
            p.dx += f32::from(u8::from(left)) - f32::from(u8::from(right));
        }
        p.fx = pose.fx;
        self.model.draw(&p)
    }

    /// The shared clips, then the pet's own.
    pub fn clips(&self) -> Vec<Clip> {
        let copy = |c: &Clip| Clip {
            id: c.id,
            looped: c.looped,
            frames: c.frames.clone(),
        };
        let mut all = pose::common();
        all.push(copy(&self.signature));
        all.extend(self.extra.iter().map(copy));
        all
    }
}

/// The main colours of a pet; the rest of the palette is the same for everyone.
pub struct Colors {
    pub line: u32,
    pub base: u32,
    pub shade: u32,
    pub light: u32,
    pub belly: u32,
    pub belly_shade: u32,
    pub accent: u32,
    pub accent_shade: u32,
    pub extra: u32,
}

impl Colors {
    pub const fn palette(&self) -> Palette {
        [
            self.line,
            self.base,
            self.shade,
            self.light,
            self.belly,
            self.belly_shade,
            self.accent,
            self.accent_shade,
            0xfffdf5,
            0xf58f98,
            self.extra,
            0xe5484f,
            0x6fb7e8,
            0xf6c945,
            0x6b4a35,
        ]
    }
}
