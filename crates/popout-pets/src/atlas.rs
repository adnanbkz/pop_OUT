//! Turns a pet into the one image the apps ship: a row per clip, a 48x48 cell per frame.

use crate::canvas::{Canvas, CELL};
use crate::evolve::{self, Growth};
use crate::pose::{Clip, Pose};
use crate::{Palette, Pet};
use std::collections::BTreeMap;

/// Frames per row. Every image has the same width, so the apps need no per-pet sizes.
pub const COLUMNS: usize = 10;

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ClipInfo {
    pub row: usize,
    /// How long each frame stays, in milliseconds.
    pub ms: Vec<u16>,
    #[serde(rename = "loop")]
    pub looped: bool,
}

/// Pets per row in `faces`.
pub const FACES: usize = 12;

pub struct Atlas {
    pub width: usize,
    pub height: usize,
    /// One palette number per pixel.
    pub pixels: Vec<u8>,
    pub palette: Palette,
    pub clips: BTreeMap<&'static str, ClipInfo>,
}

pub fn clip_info(row: usize, clip: &Clip) -> ClipInfo {
    ClipInfo {
        row,
        ms: clip.frames.iter().map(|f| f.1).collect(),
        looped: clip.looped,
    }
}

fn paste(pixels: &mut [u8], width: usize, c: &Canvas, x0: usize, y0: usize) {
    for (y, row) in c.pixels().chunks(CELL).enumerate() {
        let at = (y0 + y) * width + x0;
        pixels[at..at + CELL].copy_from_slice(row);
    }
}

impl Atlas {
    pub fn of(pet: &Pet) -> Atlas {
        Atlas::drawn(pet, |pose| pet.frame(pose))
    }

    /// The same clips in the same places, with the pet in another form (see `evolve`).
    pub fn grown(pet: &Pet, growth: Growth, form: usize) -> Atlas {
        Atlas::drawn(pet, |pose| evolve::frame(pet, growth, form, pose))
    }

    fn drawn(pet: &Pet, frame: impl Fn(&Pose) -> Canvas) -> Atlas {
        let clips = pet.clips();
        let (width, height) = (COLUMNS * CELL, clips.len() * CELL);
        let mut pixels = vec![0; width * height];
        let mut info = BTreeMap::new();
        for (row, clip) in clips.iter().enumerate() {
            assert!(
                clip.frames.len() <= COLUMNS,
                "{} {}: more than {COLUMNS} frames",
                pet.id,
                clip.id
            );
            for (col, (pose, _)) in clip.frames.iter().enumerate() {
                paste(&mut pixels, width, &frame(pose), col * CELL, row * CELL);
            }
            info.insert(clip.id, clip_info(row, clip));
        }
        Atlas {
            width,
            height,
            pixels,
            palette: pet.palette,
            clips: info,
        }
    }

    pub fn png(&self) -> Result<Vec<u8>, png::EncodingError> {
        indexed_png(self.width, self.height, &self.pixels, &self.palette)
    }
}

/// The face of a drawn pet: standing still, in full colour, four bytes per pixel.
pub fn face(pet: &Pet) -> Vec<u8> {
    let c = pet.frame(&Default::default());
    let mut rgba = vec![0u8; CELL * CELL * 4];
    for (k, &p) in c.pixels().iter().enumerate().filter(|(_, &p)| p != 0) {
        let col = pet.palette[p as usize - 1];
        rgba[k * 4..k * 4 + 4].copy_from_slice(&[
            (col >> 16) as u8,
            (col >> 8) as u8,
            col as u8,
            255,
        ]);
    }
    rgba
}

/// Every face in one small image, so the shelf shows them all at once.
pub fn faces(each: &[Vec<u8>]) -> Result<Vec<u8>, png::EncodingError> {
    let (w, h) = (FACES * CELL, each.len().div_ceil(FACES) * CELL);
    let mut rgba = vec![0u8; w * h * 4];
    for (i, face) in each.iter().enumerate() {
        let (x0, y0) = ((i % FACES) * CELL, (i / FACES) * CELL);
        for (y, row) in face.chunks(CELL * 4).enumerate() {
            let at = ((y0 + y) * w + x0) * 4;
            rgba[at..at + row.len()].copy_from_slice(row);
        }
    }
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, w as u32, h as u32);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    e.set_compression(png::Compression::High);
    e.write_header()?.write_image_data(&rgba)?;
    Ok(out)
}

/// A 16-colour PNG with a transparent slot 0: four bits per pixel, about 15 KB per pet.
pub fn indexed_png(
    width: usize,
    height: usize,
    pixels: &[u8],
    palette: &Palette,
) -> Result<Vec<u8>, png::EncodingError> {
    let mut rgb = vec![0u8; 3];
    for c in palette {
        rgb.extend([(c >> 16) as u8, (c >> 8) as u8, *c as u8]);
    }
    let packed: Vec<u8> = pixels
        .chunks(2)
        .map(|p| (p[0] << 4) | p.get(1).copied().unwrap_or(0))
        .collect();
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, width as u32, height as u32);
    e.set_color(png::ColorType::Indexed);
    e.set_depth(png::BitDepth::Four);
    e.set_palette(rgb);
    e.set_trns(vec![0u8]);
    e.set_compression(png::Compression::High);
    e.set_filter(png::Filter::NoFilter);
    e.write_header()?.write_image_data(&packed)?;
    Ok(out)
}
