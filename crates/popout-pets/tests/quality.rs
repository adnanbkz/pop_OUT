//! What every pet must meet, whoever draws it.
//! `PETS=pip,miso cargo test` checks only those while you work on them.

use popout_pets::canvas::{ink, Canvas, CELL};
use popout_pets::evolve::{self, Growth};
use popout_pets::pose::{Clip, REQUIRED};
use popout_pets::{catalog, pets, Pet};
use std::collections::{BTreeMap, BTreeSet};

fn cast() -> Vec<Pet> {
    let want = std::env::var("PETS").unwrap_or_default();
    pets::all()
        .into_iter()
        .filter(|p| want.is_empty() || want.split(',').any(|w| w == p.id))
        .collect()
}

fn clip<'a>(clips: &'a [Clip], id: &str) -> &'a Clip {
    clips.iter().find(|c| c.id == id).unwrap()
}

fn solid(c: &Canvas) -> Vec<bool> {
    c.pixels().iter().map(|&p| p != 0).collect()
}

fn channel(c: u32) -> f64 {
    let v = f64::from(c & 0xff) / 255.0;
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

fn contrast(a: u32, b: u32) -> f64 {
    let lum = |c: u32| 0.2126 * channel(c >> 16) + 0.7152 * channel(c >> 8) + 0.0722 * channel(c);
    let (x, y) = (lum(a).max(lum(b)), lum(a).min(lum(b)));
    (x + 0.05) / (y + 0.05)
}

/// Runs a check on every pet and reports all the failures at once.
/// Checks every pet, several at a time: there are many and each has some 200 frames.
fn every(what: &str, check: impl Fn(&Pet, &[Clip]) -> Vec<String> + Sync) {
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get().div_ceil(2));
    let bad: Vec<String> = std::thread::scope(|s| {
        let check = &check;
        let work: Vec<_> = (0..threads)
            .map(|t| {
                s.spawn(move || {
                    let mine = cast().into_iter().skip(t).step_by(threads);
                    mine.flat_map(|pet| {
                        let errors = check(&pet, &pet.clips());
                        errors.into_iter().map(move |e| format!("{}: {e}", pet.id))
                    })
                    .collect::<Vec<_>>()
                })
            })
            .collect();
        work.into_iter().flat_map(|w| w.join().unwrap()).collect()
    });
    assert!(bad.is_empty(), "{what}\n  {}", bad.join("\n  "));
}

#[test]
fn ids_and_clips_are_complete_and_unique() {
    let all = pets::all();
    let ids: BTreeSet<_> = all.iter().map(|p| p.id).collect();
    assert_eq!(ids.len(), all.len(), "two pets share an id");
    let signatures: BTreeSet<_> = all.iter().map(|p| p.signature.id).collect();
    assert_eq!(
        signatures.len(),
        all.len(),
        "two pets share a signature clip"
    );
    every("clips", |pet, clips| {
        let names: BTreeSet<_> = clips.iter().map(|c| c.id).collect();
        let mut e = vec![];
        if names.len() != clips.len() {
            e.push("two clips share a name".into());
        }
        if !REQUIRED.iter().all(|r| names.contains(r)) {
            e.push("a shared clip is missing".into());
        }
        let n = pet.signature.frames.len();
        if !(4..=10).contains(&n) {
            e.push(format!("signature has {n} frames, it needs 4 to 10"));
        }
        for c in clips {
            // Below 60 ms nobody sees the frame; it only costs battery.
            if c.frames.iter().any(|f| !(60..=600).contains(&f.1)) {
                e.push(format!("{}: a frame lasts under 60 or over 600 ms", c.id));
            }
        }
        e
    });
}

#[test]
fn nothing_is_empty_or_cut_off_by_the_frame() {
    every("frames", |pet, clips| {
        let mut e = vec![];
        for c in clips {
            for (i, (pose, _)) in c.frames.iter().enumerate() {
                let d = pet.frame(pose);
                if d.pixels().iter().filter(|&&p| p != 0).count() < 12 {
                    e.push(format!("{} {i} is empty", c.id));
                }
                // Effects may leave the frame; the pet itself needs its outline on every side.
                let mut calm = *pose;
                calm.fx = popout_pets::pose::Fx::None;
                let d = pet.frame(&calm);
                let spill = d.spill();
                if spill != (false, false, false) {
                    e.push(format!(
                        "{} {i} is cut off (top, left, right): {spill:?}",
                        c.id
                    ));
                }
            }
        }
        e
    });
}

#[test]
fn pets_stand_on_the_ground_in_the_middle() {
    every("standing", |pet, clips| {
        let d = pet.frame(&clip(clips, "idle").frames[0].0);
        let on: Vec<(i32, i32)> = (0..(CELL * CELL) as i32)
            .map(|i| (i % CELL as i32, i / CELL as i32))
            .filter(|&(x, y)| d.get(x, y) != 0)
            .collect();
        let low = on.iter().map(|p| p.1).max().unwrap();
        let top = on.iter().map(|p| p.1).min().unwrap();
        let mean = on.iter().map(|p| p.0 as f32 + 0.5).sum::<f32>() / on.len() as f32;
        let mut e = vec![];
        if !(38..=44).contains(&low) {
            e.push(format!(
                "its lowest pixel is on row {low}; feet end on 44, floating pets above 38"
            ));
        }
        if top > 20 {
            e.push(format!(
                "only {} px tall, it would look tiny next to the others",
                low - top
            ));
        }
        if (mean - 24.0).abs() > 3.5 {
            e.push(format!("its weight is at x = {mean:.1}, the middle is 24"));
        }
        e
    });
}

#[test]
fn animations_really_move() {
    every("movement", |pet, clips| {
        let mut e = vec![];
        for c in clips {
            let frames: Vec<_> = c
                .frames
                .iter()
                .map(|f| pet.frame(&f.0).pixels().to_vec())
                .collect();
            let distinct: BTreeSet<_> = frames.iter().collect();
            if distinct.len() < 2 {
                e.push(format!("{} does not move", c.id));
            }
        }
        // The signature must not look like another clip.
        let own: BTreeSet<_> = pet
            .signature
            .frames
            .iter()
            .map(|f| pet.frame(&f.0).pixels().to_vec())
            .collect();
        if own.len() < 4 {
            e.push(format!(
                "signature {} has only {} different frames",
                pet.signature.id,
                own.len()
            ));
        }
        e
    });
}

#[test]
fn colours_read_well() {
    every("colours", |pet, _| {
        let p = &pet.palette;
        let of = |slot: u8| p[slot as usize - 1];
        let mut e = vec![];
        if contrast(of(ink::LINE), of(ink::BASE)) < 2.0 {
            e.push("the outline disappears on the body".into());
        }
        if contrast(of(ink::BASE), of(ink::SHADE)) < 1.15 {
            e.push("the shade is too close to the base".into());
        }
        if of(ink::LINE) == 0 {
            e.push("the outline is pure black; tint it".into());
        }
        // On dark and light windows alike there must be something to see.
        if contrast(of(ink::BASE), 0x1d1b22).max(contrast(of(ink::LIGHT), 0x1d1b22)) < 1.6 {
            e.push("invisible on a dark window".into());
        }
        e
    });
}

/// How much two outlines share: 1 is identical.
fn overlap(a: &[bool], b: &[bool]) -> f32 {
    let both = a.iter().zip(b).filter(|(x, y)| **x && **y).count();
    let any = a.iter().zip(b).filter(|(x, y)| **x || **y).count();
    both as f32 / any.max(1) as f32
}

#[test]
fn no_two_pets_are_the_same_with_other_colours() {
    let all = pets::all();
    let poses = ["idle", "walk", "sleep"];
    let shapes: BTreeMap<&str, Vec<Vec<bool>>> = all
        .iter()
        .map(|p| {
            let clips = p.clips();
            (
                p.id,
                poses
                    .iter()
                    .map(|c| solid(&p.frame(&clip(&clips, c).frames[0].0)))
                    .collect(),
            )
        })
        .collect();
    let mine: BTreeSet<_> = cast().iter().map(|p| p.id).collect();
    let mut bad = vec![];
    for (i, a) in all.iter().enumerate() {
        for b in &all[i + 1..] {
            if !mine.contains(a.id) && !mine.contains(b.id) {
                continue;
            }
            let same: f32 = shapes[a.id]
                .iter()
                .zip(&shapes[b.id])
                .map(|(x, y)| overlap(x, y))
                .sum::<f32>()
                / 3.0;
            if same > 0.93 {
                bad.push(format!(
                    "{} and {}: {:.0} % the same outline",
                    a.id,
                    b.id,
                    same * 100.0
                ));
            }
        }
    }
    assert!(bad.is_empty(), "too alike\n  {}", bad.join("\n  "));
}

#[test]
fn drawing_twice_gives_the_same_pixels() {
    every("repeatable", |pet, clips| {
        let pose = &clip(clips, "celebrate").frames[5].0;
        if pet.frame(pose).pixels() == pet.frame(pose).pixels() {
            vec![]
        } else {
            vec!["changes between two drawings".into()]
        }
    });
}

/// What the catalogue says each pet grows.
fn growths() -> BTreeMap<String, Growth> {
    let file = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../pets/recipes/catalog.json"
    );
    catalog::read(&std::fs::read_to_string(file).unwrap())
        .unwrap()
        .iter()
        .map(|e| (e.id.clone(), Growth::of(&e.kind).expect(&e.kind)))
        .collect()
}

#[test]
fn every_pet_evolves_and_is_still_itself() {
    let growths = growths();
    every("evolution", |pet, clips| {
        let growth = growths[pet.id];
        let mut e = vec![];
        for id in ["idle", "work", "celebrate"] {
            let pose = &clip(clips, id).frames[0].0;
            let forms: Vec<_> = (0..evolve::FORMS)
                .map(|form| evolve::frame(pet, growth, form, pose))
                .collect();
            if forms[0].pixels() != pet.frame(pose).pixels() {
                e.push(format!("{id}: its first form is not the pet"));
            }
            let changed = |a: &Canvas, b: &Canvas| {
                let both = a.pixels().iter().zip(b.pixels());
                both.filter(|(x, y)| x != y).count()
            };
            // At least the star, for those that already had wings or a frill, and never another pet.
            for (a, b) in [(0, 1), (1, 2), (0, 2)] {
                let n = changed(&forms[a], &forms[b]);
                if n < 25 {
                    e.push(format!(
                        "{id}: forms {} and {} look the same ({n} px)",
                        a + 1,
                        b + 1
                    ));
                }
            }
            for form in &forms[1..] {
                let own = forms[0].pixels().iter().zip(form.pixels());
                let hidden = own.filter(|(a, b)| **a != 0 && a != b).count();
                let all = forms[0].pixels().iter().filter(|p| **p != 0).count();
                if hidden * 8 > all {
                    e.push(format!("{id}: {hidden} of its {all} px are covered"));
                }
            }
        }
        e
    });
}

#[test]
fn nothing_grows_below_the_edge_it_peeks_over() {
    let growths = growths();
    every("peeking", |pet, clips| {
        let mut e = vec![];
        for (i, (pose, _)) in clip(clips, "peek").frames.iter().enumerate() {
            for form in 1..evolve::FORMS {
                let c = evolve::frame(pet, growths[pet.id], form, pose);
                let first = pet.frame(pose);
                let n = CELL as i32;
                // The same rows are empty in every form.
                let below = |c: &Canvas| {
                    (0..n)
                        .rev()
                        .take_while(|&y| (0..n).all(|x| c.get(x, y) == 0))
                        .count()
                };
                if below(&c) < below(&first).min(3) {
                    e.push(format!(
                        "form {} shows below the edge in frame {i}",
                        form + 1
                    ));
                }
            }
        }
        e
    });
}
