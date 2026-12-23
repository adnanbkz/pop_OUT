//! The app's own icon: Mofle, the first pet.
//!
//! An icon is seen at a few exact sizes, so each one is made of whole squares: the smallest are
//! drawn by hand, the others are the pet's real drawing two, four or eight times as big. Resizing
//! one picture for all of them would blur every edge.

use crate::canvas::CELL;
use crate::{Palette, Pet};

/// An RGBA picture.
pub struct Image {
    pub side: usize,
    pub rgba: Vec<u8>,
}

/// Left half of the face (the right one is its mirror); the numbers are palette slots.
#[rustfmt::skip]
const FACE_16: [&str; 16] = [
    "........",
    ".....bb.",
    "......bb",
    "..11...b",
    ".1aa1113",
    ".1222223",
    ".1222222",
    "12222222",
    "12221222",
    "12221222",
    "12551555",
    "15555155",
    "1a555511",
    ".1555555",
    "..166555",
    "...11111",
];

#[rustfmt::skip]
const FACE_24: [&str; 24] = [
    "............",
    "............",
    ".........bb.",
    "........1bb1",
    "...111...1bb",
    "..12221...1b",
    ".122a2111113",
    ".12aa2222223",
    ".12222222223",
    ".12222222222",
    "122222222222",
    "122222912222",
    "122222112222",
    "122225112555",
    "125555d15555",
    "155555555551",
    "1aa555551551",
    "1aa555555115",
    ".15555555555",
    ".16655555555",
    "..1666555555",
    "...111111111",
    "............",
    "............",
];

/// The tile behind the pet where the system wants a full square (macOS, phones).
const SKY: u32 = 0x9ddcea;
const MEADOW: u32 = 0xb7df9a;
const EDGE: u32 = 0x5b2333;
/// The row where the meadow starts, behind the pet's feet.
const HORIZON: usize = 39;

/// The head as it is in the pet's picture: these rows and columns of the 48 x 48 drawing.
const HEAD_TOP: usize = 5;
const HEAD_BOTTOM: usize = 31;
const HEAD_LEFT: usize = 8;

fn slot(c: u8) -> u8 {
    match c {
        b'.' => 0,
        b'0'..=b'9' => c - b'0',
        _ => c - b'a' + 10,
    }
}

fn mirrored(half: &[&str]) -> Vec<u8> {
    half.iter()
        .flat_map(|row| {
            let left: Vec<u8> = row.bytes().map(slot).collect();
            let right: Vec<u8> = left.iter().rev().copied().collect();
            left.into_iter().chain(right)
        })
        .collect()
}

/// The head alone in a square of 32, closed with a line under the chin.
fn head(pet: &Pet) -> Vec<u8> {
    let frame = pet.frame(&Default::default());
    let mut out = vec![0u8; 32 * 32];
    for y in HEAD_TOP..=HEAD_BOTTOM + 1 {
        for x in 0..32 {
            let from = |row: usize| frame.pixels()[row * CELL + HEAD_LEFT + x];
            let v = if y <= HEAD_BOTTOM {
                from(y)
            } else {
                // One line under everything the last row has, except its own two ends.
                let inside = |c: usize| {
                    let cell = HEAD_BOTTOM * CELL + HEAD_LEFT + c;
                    frame.pixels()[cell] > 1
                };
                u8::from(inside(x))
            };
            out[(y - HEAD_TOP + 2) * 32 + x] = v;
        }
    }
    out
}

/// Each square of `grid` becomes `scale` x `scale` pixels, in the middle of a picture of `side`.
fn enlarge(grid: &[u8], cells: usize, pal: &Palette, side: usize) -> Image {
    let scale = side / cells;
    let pad = (side - cells * scale) / 2;
    let mut rgba = vec![0u8; side * side * 4];
    for (i, &p) in grid.iter().enumerate().filter(|(_, &p)| p != 0) {
        paint(
            &mut rgba,
            side,
            (pad + i % cells * scale, pad + i / cells * scale),
            scale,
            pal[p as usize - 1],
        );
    }
    Image { side, rgba }
}

fn paint(rgba: &mut [u8], side: usize, (x0, y0): (usize, usize), scale: usize, c: u32) {
    for y in y0..y0 + scale {
        for x in x0..x0 + scale {
            let k = (y * side + x) * 4;
            rgba[k..k + 4].copy_from_slice(&[(c >> 16) as u8, (c >> 8) as u8, c as u8, 255]);
        }
    }
}

/// Only the head, on nothing: for a taskbar, a tray or a browser tab.
pub fn free(pet: &Pet, side: usize) -> Image {
    match side {
        0..=20 => enlarge(&mirrored(&FACE_16), 16, &pet.palette, side),
        21..=31 | 48 => enlarge(&mirrored(&FACE_24), 24, &pet.palette, side),
        _ => enlarge(&head(pet), 32, &pet.palette, side),
    }
}

/// How far the corner of the tile is cut in each of its first rows.
const CORNER: [usize; 8] = [8, 6, 4, 3, 2, 2, 1, 1];

/// Side of the tile, in squares: the 48 of the pet and a little air.
const TILE: usize = 52;

/// The whole pet on a meadow. With `cut` the corners are round and there is an empty border, as in
/// Apple's own icons; without it the picture goes to the very edge, for phones, which cut it.
pub fn tile(pet: &Pet, side: usize, cut: bool) -> Image {
    let scale = if cut { side / 64 } else { side / TILE };
    let pad = (side - TILE * scale) / 2;
    let corner = |row: usize| {
        let near = row.min(TILE - 1 - row);
        CORNER.get(near).copied().unwrap_or(0)
    };
    let inside = |x: isize, y: isize| {
        let (Ok(x), Ok(y)) = (usize::try_from(x), usize::try_from(y)) else {
            return false;
        };
        y < TILE && x >= corner(y) && x < TILE - corner(y)
    };
    let frame = pet.frame(&Default::default());
    let left = (TILE - CELL) / 2;
    let color = |x: usize, y: usize| {
        let on_pet = (left..left + CELL).contains(&x) && y < CELL;
        match on_pet.then(|| frame.pixels()[y * CELL + x - left]) {
            Some(p) if p != 0 => pet.palette[p as usize - 1],
            _ if y >= HORIZON => MEADOW,
            _ => SKY,
        }
    };
    let mut rgba = vec![0u8; side * side * 4];
    if !cut {
        // The few pixels left over around the squares.
        for y in 0..side {
            let row = (y.saturating_sub(pad) / scale).min(TILE - 1);
            for x in 0..side {
                paint(&mut rgba, side, (x, y), 1, color(0, row));
            }
        }
    }
    for y in 0..TILE {
        for x in 0..TILE {
            let (px, py) = (x as isize, y as isize);
            if cut && !inside(px, py) {
                continue;
            }
            let rim = cut
                && [(1, 0), (-1, 0), (0, 1), (0, -1)]
                    .iter()
                    .any(|(dx, dy)| !inside(px + dx, py + dy));
            let c = if rim { EDGE } else { color(x, y) };
            let at = (x * scale + pad, y * scale + pad);
            paint(&mut rgba, side, at, scale, c);
        }
    }
    Image { side, rgba }
}

impl Image {
    pub fn png(&self) -> Result<Vec<u8>, png::EncodingError> {
        let mut out = Vec::new();
        let mut e = png::Encoder::new(&mut out, self.side as u32, self.side as u32);
        e.set_color(png::ColorType::Rgba);
        e.set_depth(png::BitDepth::Eight);
        e.set_compression(png::Compression::High);
        e.write_header()?.write_image_data(&self.rgba)?;
        Ok(out)
    }

    /// The old bitmap inside an .ico: rows from the bottom up, blue first, then an unused mask.
    fn bitmap(&self) -> Vec<u8> {
        let side = self.side as u32;
        let mut out = Vec::new();
        out.extend(40u32.to_le_bytes());
        out.extend(side.to_le_bytes());
        out.extend((side * 2).to_le_bytes());
        out.extend(1u16.to_le_bytes());
        out.extend(32u16.to_le_bytes());
        out.extend([0u8; 24]);
        for row in self.rgba.chunks(self.side * 4).rev() {
            out.extend(row.chunks(4).flat_map(|p| [p[2], p[1], p[0], p[3]]));
        }
        let mask_row = self.side.div_ceil(32) * 4;
        out.extend(vec![0u8; mask_row * self.side]);
        out
    }
}

/// The Windows icon file. Only the 256 px picture may be a PNG in it, and the first one is what
/// Tauri shows in the title bar.
pub fn ico(pet: &Pet) -> Result<Vec<u8>, png::EncodingError> {
    let mut parts = Vec::new();
    for side in [32, 16, 20, 24, 48, 64, 128, 256] {
        let image = free(pet, side);
        let bytes = if side == 256 {
            image.png()?
        } else {
            image.bitmap()
        };
        parts.push((side, bytes));
    }
    let mut out = vec![0, 0, 1, 0, parts.len() as u8, 0];
    let mut offset = 6 + 16 * parts.len();
    for (side, bytes) in &parts {
        // 256 is written as 0: the field has one byte.
        let s = (*side % 256) as u8;
        out.extend([s, s, 0, 0, 1, 0, 32, 0]);
        out.extend((bytes.len() as u32).to_le_bytes());
        out.extend((offset as u32).to_le_bytes());
        offset += bytes.len();
    }
    out.extend(parts.into_iter().flat_map(|(_, b)| b));
    Ok(out)
}

/// The macOS icon file: a tile, with the border Apple's own icons have.
pub fn icns(pet: &Pet) -> Result<Vec<u8>, png::EncodingError> {
    let mut body = Vec::new();
    for (kind, side) in [
        (b"icp4", 16),
        (b"icp5", 32),
        (b"ic11", 32),
        (b"ic12", 64),
        (b"ic07", 128),
        (b"ic13", 256),
        (b"ic08", 256),
        (b"ic14", 512),
        (b"ic09", 512),
        (b"ic10", 1024),
    ] {
        let image = if side < 64 {
            free(pet, side)
        } else {
            tile(pet, side, true)
        };
        let png = image.png()?;
        body.extend(kind);
        body.extend((png.len() as u32 + 8).to_be_bytes());
        body.extend(png);
    }
    let mut out = b"icns".to_vec();
    out.extend((body.len() as u32 + 8).to_be_bytes());
    out.extend(body);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mofle() -> Pet {
        let all = crate::pets::all();
        all.into_iter().find(|p| p.id == "mofle").unwrap()
    }

    #[test]
    fn hand_drawn_faces_are_square_and_use_real_colours() {
        for (face, side) in [(&FACE_16[..], 16), (&FACE_24[..], 24)] {
            assert_eq!(face.len(), side);
            assert!(face.iter().all(|row| row.len() == side / 2));
            assert!(mirrored(face).iter().all(|&p| p <= 15));
        }
    }

    #[test]
    fn every_size_is_made_of_whole_squares() {
        for (side, scale) in [(32, 1), (48, 2), (64, 2), (128, 4), (256, 8), (512, 16)] {
            let img = free(&mofle(), side);
            let at = |x: usize, y: usize| &img.rgba[(y * side + x) * 4..][..4];
            for y in 0..side {
                for x in 0..side {
                    let corner = (x - x % scale, y - y % scale);
                    assert_eq!(at(x, y), at(corner.0, corner.1), "{side}: {x},{y}");
                }
            }
        }
    }

    #[test]
    fn the_windows_file_says_where_each_picture_is() {
        let file = ico(&mofle()).unwrap();
        let word = |k: usize| u32::from_le_bytes(file[k..k + 4].try_into().unwrap()) as usize;
        let count = usize::from(file[4]);
        let mut next = 6 + 16 * count;
        for i in 0..count {
            let (size, offset) = (word(6 + 16 * i + 8), word(6 + 16 * i + 12));
            assert_eq!(offset, next);
            next += size;
        }
        assert_eq!(next, file.len());
    }
}
