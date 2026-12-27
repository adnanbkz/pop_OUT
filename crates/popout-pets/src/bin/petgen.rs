//! Turns the pets' code into the images and data the apps ship, and into sheets to look at.
//!
//! petgen build <catalog.json> <out dir>    writes every pet, pets.json and faces.png,
//!                                          and the grown pets in a folder next to it, "evolved"
//! petgen check <catalog.json> <out dir>    fails if those files are not what the code draws today
//! petgen sheet <file.png> <pet> [scale]    every clip of one pet
//! petgen strip <file.png> <pet> <clip,clip> [scale]
//! petgen lineup <file.png> [scale] [pet,pet]    pets standing side by side
//! petgen forms <file.png> <catalog.json> [clip,frame] [pet,pet]    how pets grow, form by form
//! petgen app-icon <dir>                    the icon files of the desktop apps
//! petgen places <dir>                      where the pets live
//! petgen atlas <file.png> <pet>            the transparent image the apps use, without a catalogue

use popout_pets::canvas::{Canvas, CELL};
use popout_pets::{app_icon, atlas, catalog, evolve, icon, pets, place, Palette, Pet};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{BufReader, BufWriter};
use std::path::{Path, PathBuf};

type Res<T> = Result<T, Box<dyn std::error::Error>>;

/// Files by name.
type Files = Vec<(String, Vec<u8>)>;

/// The face of each photographed pet, by id.
type Faces = BTreeMap<String, Vec<u8>>;

struct Picture {
    w: usize,
    h: usize,
    rgb: Vec<u8>,
}

impl Picture {
    fn new(w: usize, h: usize, bg: u32) -> Self {
        let mut rgb = Vec::with_capacity(w * h * 3);
        for _ in 0..w * h {
            rgb.extend([(bg >> 16) as u8, (bg >> 8) as u8, bg as u8]);
        }
        Picture { w, h, rgb }
    }

    fn draw(&mut self, c: &Canvas, pal: &Palette, x0: usize, y0: usize, scale: usize) {
        for (i, &p) in c.pixels().iter().enumerate().filter(|(_, &p)| p != 0) {
            let col = pal[p as usize - 1];
            let (px, py) = (x0 + (i % CELL) * scale, y0 + (i / CELL) * scale);
            for y in py..(py + scale).min(self.h) {
                for x in px..(px + scale).min(self.w) {
                    let k = (y * self.w + x) * 3;
                    self.rgb[k..k + 3].copy_from_slice(&[
                        (col >> 16) as u8,
                        (col >> 8) as u8,
                        col as u8,
                    ]);
                }
            }
        }
    }

    fn save(&self, path: &str) -> Res<()> {
        let mut e = png::Encoder::new(
            BufWriter::new(File::create(path)?),
            self.w as u32,
            self.h as u32,
        );
        e.set_color(png::ColorType::Rgb);
        e.set_depth(png::BitDepth::Eight);
        e.write_header()?.write_image_data(&self.rgb)?;
        Ok(())
    }
}

const MOSS: u32 = 0xb9c4a7;

fn find(id: &str) -> Res<Pet> {
    pets::all()
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("no pet called {id}").into())
}

/// Where the pets live: one picture per colour theme.
fn places() -> Res<Vec<(String, Vec<u8>)>> {
    place::all()
        .iter()
        .map(|p| Ok((format!("place-{}.png", p.id), p.png()?)))
        .collect()
}

/// The pets that are photographs, by id: what pets/photos says of each, and its face.
/// `catalog` is pets/recipes/catalog.json, so they are in the folder next to its own.
fn photos(
    catalog_path: &str,
    entries: &[catalog::Entry],
) -> Res<(BTreeMap<String, catalog::Photo>, Faces)> {
    let dir = Path::new(catalog_path).with_file_name("../photos");
    let (mut about, mut faces) = (BTreeMap::new(), BTreeMap::new());
    for id in entries.iter().filter(|e| e.photo).map(|e| &e.id) {
        let json = fs::read_to_string(dir.join(format!("{id}.json")))?;
        about.insert(id.clone(), serde_json::from_str(&json)?);
        let file = BufReader::new(File::open(dir.join(format!("{id}-face.png")))?);
        let mut reader = png::Decoder::new(file).read_info()?;
        let mut face = vec![0; reader.output_buffer_size().ok_or("too big")?];
        let info = reader.next_frame(&mut face)?;
        if (info.width as usize, info.height as usize) != (CELL, CELL)
            || face.len() != CELL * CELL * 4
        {
            return Err(
                format!("{id}-face.png has to be {CELL} x {CELL}, with transparency").into(),
            );
        }
        faces.insert(id.clone(), face);
    }
    Ok((about, faces))
}

/// The pictures that pets/photos makes. Nobody draws them here, but they have to be in their folder.
fn photo_files(catalog_path: &str, form: usize) -> Res<Vec<String>> {
    let entries = catalog::read(&fs::read_to_string(catalog_path)?)?;
    let ids = entries.into_iter().filter(|e| e.photo).map(|e| e.id);
    Ok(ids
        .flat_map(|id| match form {
            0 => vec![format!("{id}.webp")],
            _ => (2..=evolve::FORMS)
                .map(|f| format!("{id}-{f}.webp"))
                .collect(),
        })
        .collect())
}

/// Every file the apps ship, by name.
fn outputs(catalog_path: &str) -> Res<Files> {
    let entries = catalog::read(&fs::read_to_string(catalog_path)?)?;
    let all = pets::all();
    // Each pet is independent, so they are drawn on all cores.
    let atlases: Vec<_> = std::thread::scope(|s| {
        let jobs: Vec<_> = all
            .iter()
            .map(|p| s.spawn(|| atlas::Atlas::of(p)))
            .collect();
        jobs.into_iter()
            .map(|j| j.join().expect("a pet could not be drawn"))
            .collect()
    });
    let (photos, mut faces) = photos(catalog_path, &entries)?;
    faces.extend(all.iter().map(|p| (p.id.to_string(), atlas::face(p))));
    let shelf = catalog::shelf(&all, &photos);
    let faces: Vec<_> = shelf.iter().filter_map(|id| faces.remove(*id)).collect();
    let mut files = vec![(
        "pets.json".to_string(),
        catalog::index(&entries, &all, &atlases, &photos)?.into_bytes(),
    )];
    files.push(("faces.png".to_string(), atlas::faces(&faces)?));
    files.push(("icons.png".to_string(), icon::png()?));
    files.extend(places()?);
    for (pet, a) in all.iter().zip(&atlases) {
        files.push((format!("{}.png", pet.id), a.png()?));
    }
    Ok(files)
}

/// The other forms of every pet, by name: "mofle-2.png" and "mofle-3.png".
fn grown(catalog_path: &str) -> Res<Files> {
    let entries = catalog::read(&fs::read_to_string(catalog_path)?)?;
    let all = pets::all();
    let mut jobs = Vec::new();
    for pet in &all {
        let growth = growth_of(&entries, pet)?;
        jobs.extend((1..evolve::FORMS).map(|form| (pet, growth, form)));
    }
    let drawn: Vec<_> = std::thread::scope(|s| {
        let threads: Vec<_> = jobs
            .iter()
            .map(|&(pet, growth, form)| s.spawn(move || atlas::Atlas::grown(pet, growth, form)))
            .collect();
        threads
            .into_iter()
            .map(|j| j.join().expect("a pet could not be drawn"))
            .collect()
    });
    jobs.iter()
        .zip(&drawn)
        .map(|((pet, _, form), a)| Ok((format!("{}-{}.png", pet.id, form + 1), a.png()?)))
        .collect()
}

fn growth_of(entries: &[catalog::Entry], pet: &Pet) -> Res<evolve::Growth> {
    entries
        .iter()
        .find(|e| e.id == pet.id)
        .and_then(catalog::Entry::growth)
        .ok_or_else(|| format!("nobody says what {} grows", pet.id).into())
}

/// Each folder and what goes in it. The grown pets have their own, next to the first: an app that
/// does not show them yet does not have to carry them.
fn folders(catalog_path: &str, dir: &Path) -> Res<Vec<(PathBuf, Files)>> {
    Ok(vec![
        (dir.to_path_buf(), outputs(catalog_path)?),
        (dir.with_file_name("evolved"), grown(catalog_path)?),
    ])
}

fn build(catalog_path: &str, dir: &Path) -> Res<()> {
    for (dir, files) in folders(catalog_path, dir)? {
        fs::create_dir_all(&dir)?;
        let mut total = 0;
        for (name, bytes) in &files {
            total += bytes.len();
            // Untouched files keep their date, so the apps do not rebuild for nothing.
            if fs::read(dir.join(name)).ok().as_ref() != Some(bytes) {
                fs::write(dir.join(name), bytes)?;
            }
        }
        println!(
            "{} files, {} KB in {}",
            files.len(),
            total / 1024,
            dir.display()
        );
    }
    Ok(())
}

fn check(catalog_path: &str, dir: &Path) -> Res<()> {
    let mut wrong: Vec<String> = Vec::new();
    let mut count = 0;
    for (form, (dir, files)) in folders(catalog_path, dir)?.into_iter().enumerate() {
        let photos = photo_files(catalog_path, form)?;
        count += files.len() + photos.len();
        let missing = photos.iter().filter(|f| !dir.join(f).is_file());
        wrong.extend(missing.map(|f| format!("{f} (see pets/photos)")));
        for (name, bytes) in &files {
            // Git may have changed the line ends of the text file.
            let disk = fs::read(dir.join(name)).unwrap_or_default();
            let same = if name.ends_with(".json") {
                disk.iter().filter(|b| **b != b'\r').eq(bytes.iter())
            } else {
                &disk == bytes
            };
            if !same {
                wrong.push(name.clone());
            }
        }
        for f in fs::read_dir(&dir).into_iter().flatten() {
            let name = f?.file_name().to_string_lossy().into_owned();
            if !files.iter().any(|(n, _)| *n == name) && !photos.contains(&name) {
                wrong.push(format!("{name} (belongs to no pet)"));
            }
        }
    }
    if wrong.is_empty() {
        println!("{count} files are up to date");
        Ok(())
    } else {
        Err(format!(
            "run petgen build again, these are out of date: {}",
            wrong.join(", ")
        )
        .into())
    }
}

fn main() -> Res<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |i: usize| args.get(i).map(String::as_str);
    let usage =
        "usage: petgen build|check <catalog.json> <dir>, or sheet|strip|lineup <file.png> ...";
    let first = arg(1).ok_or(usage)?;
    match arg(0) {
        Some("build") => build(first, Path::new(arg(2).ok_or(usage)?)),
        Some("check") => check(first, Path::new(arg(2).ok_or(usage)?)),
        Some("sheet") => {
            let pet = find(arg(2).ok_or(usage)?)?;
            let scale: usize = arg(3).unwrap_or("2").parse()?;
            let clips = pet.clips();
            // Two columns of clips, so the sheet stays close to square.
            let rows = clips.len().div_ceil(2);
            let cell = CELL * scale;
            let wide = atlas::COLUMNS * cell;
            let mut pic = Picture::new(wide * 2 + 24, rows * cell, MOSS);
            for (i, clip) in clips.iter().enumerate() {
                let x0 = if i >= rows { wide + 24 } else { 0 };
                for (j, (pose, _)) in clip.frames.iter().enumerate() {
                    pic.draw(
                        &pet.frame(pose),
                        &pet.palette,
                        x0 + j * cell,
                        (i % rows) * cell,
                        scale,
                    );
                }
            }
            let names = |r: std::ops::Range<usize>| {
                clips[r].iter().map(|c| c.id).collect::<Vec<_>>().join(", ")
            };
            println!(
                "left, top to bottom: {}\nright: {}",
                names(0..rows),
                names(rows..clips.len())
            );
            pic.save(first)
        }
        Some("forms") => {
            // The three forms of each pet, side by side: petgen forms <file.png> <catalog.json> <clip,frame> [pet,pet]
            let entries = catalog::read(&fs::read_to_string(arg(2).ok_or(usage)?)?)?;
            let (clip, at) = arg(3).unwrap_or("idle,0").split_once(',').ok_or(usage)?;
            let at: usize = at.parse()?;
            let want = arg(4).unwrap_or("");
            let list: Vec<Pet> = pets::all()
                .into_iter()
                .filter(|p| want.is_empty() || want.split(',').any(|w| w == p.id))
                .collect();
            let scale = 2;
            let cell = CELL * scale;
            let per_row = 6;
            let wide = cell * evolve::FORMS + 12;
            let mut pic = Picture::new(wide * per_row, list.len().div_ceil(per_row) * cell, MOSS);
            for (i, pet) in list.iter().enumerate() {
                let growth = growth_of(&entries, pet)?;
                let clips = pet.clips();
                let name = if clip == "signature" {
                    pet.signature.id
                } else {
                    clip
                };
                let c = clips.iter().find(|c| c.id == name).ok_or(usage)?;
                let pose = &c.frames[at.min(c.frames.len() - 1)].0;
                for form in 0..evolve::FORMS {
                    let x = (i % per_row) * wide + form * cell;
                    pic.draw(
                        &evolve::frame(pet, growth, form, pose),
                        &pet.palette,
                        x,
                        (i / per_row) * cell,
                        scale,
                    );
                }
            }
            pic.save(first)
        }
        Some("app-icon") => {
            let mofle = find("mofle")?;
            let write = |name: &str, bytes: Vec<u8>| fs::write(Path::new(first).join(name), bytes);
            for (name, side) in [
                ("32x32.png", 32),
                ("64x64.png", 64),
                ("128x128.png", 128),
                ("128x128@2x.png", 256),
                ("icon.png", 512),
            ] {
                write(name, app_icon::free(&mofle, side).png()?)?;
            }
            write("tile.png", app_icon::tile(&mofle, 1024, false).png()?)?;
            // The tray picks the one that fits the screen, so it is never stretched.
            for side in [16, 20, 24, 32, 48] {
                let name = format!("tray-{side}.png");
                write(&name, app_icon::free(&mofle, side).png()?)?;
            }
            write("icon.ico", app_icon::ico(&mofle)?)?;
            Ok(write("icon.icns", app_icon::icns(&mofle)?)?)
        }
        Some("places") => {
            fs::write(Path::new(first).join("icons.png"), icon::png()?)?;
            for (name, bytes) in places()? {
                fs::write(Path::new(first).join(name), bytes)?;
            }
            Ok(())
        }
        Some("atlas") => {
            let pet = find(arg(2).ok_or(usage)?)?;
            for (row, clip) in pet.clips().iter().enumerate() {
                let ms: Vec<u32> = clip.frames.iter().map(|f| u32::from(f.1)).collect();
                println!("{row} {} {} {ms:?}", clip.id, clip.looped);
            }
            Ok(fs::write(first, atlas::Atlas::of(&pet).png()?)?)
        }
        Some("strip") => {
            let pet = find(arg(2).ok_or(usage)?)?;
            let want: Vec<&str> = arg(3).ok_or(usage)?.split(',').collect();
            let scale: usize = arg(4).unwrap_or("4").parse()?;
            let cell = CELL * scale;
            let clips: Vec<_> = pet
                .clips()
                .into_iter()
                .filter(|c| want.contains(&c.id))
                .collect();
            let cols = clips
                .iter()
                .map(|c| c.frames.len())
                .max()
                .ok_or("no clip with that name")?;
            let mut pic = Picture::new(cols * cell, clips.len() * cell, MOSS);
            for (i, clip) in clips.iter().enumerate() {
                for (j, (pose, _)) in clip.frames.iter().enumerate() {
                    pic.draw(&pet.frame(pose), &pet.palette, j * cell, i * cell, scale);
                }
            }
            pic.save(first)
        }
        Some("lineup") => {
            let scale: usize = arg(2).unwrap_or("3").parse()?;
            let want: Option<Vec<&str>> = arg(3).map(|s| s.split(',').collect());
            let all: Vec<Pet> = pets::all()
                .into_iter()
                .filter(|p| want.as_ref().is_none_or(|w| w.contains(&p.id)))
                .collect();
            if all.is_empty() {
                return Err("no pet with that name".into());
            }
            let cols = 10.min(all.len());
            let cell = CELL * scale;
            let mut pic = Picture::new(cols * cell, all.len().div_ceil(cols) * cell, MOSS);
            for (i, pet) in all.iter().enumerate() {
                pic.draw(
                    &pet.frame(&Default::default()),
                    &pet.palette,
                    (i % cols) * cell,
                    (i / cols) * cell,
                    scale,
                );
            }
            pic.save(first)
        }
        _ => Err(usage.into()),
    }
}
