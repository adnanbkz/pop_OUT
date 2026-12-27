//! Names, descriptions and personality: everything about a pet that is not its drawing.

use crate::atlas::{Atlas, ClipInfo, COLUMNS};
use crate::canvas::CELL;
use crate::evolve::Growth;
use crate::pose::REQUIRED;
use crate::Pet;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// A text in the five languages of the apps.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Text {
    pub en: String,
    pub es: String,
    pub fr: String,
    pub zh: String,
    pub ar: String,
}

#[derive(Deserialize, Clone, Debug)]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub species: Text,
    /// animal, sea, bug, dino, mythic, plant, food, object, weather or robot.
    pub kind: String,
    /// What it grows as it evolves, when it is not what its kind grows (see `evolve::Growth::of`).
    #[serde(default)]
    pub grows: Option<String>,
    /// Made of photographs, not drawn here: see `Photo`.
    #[serde(default)]
    pub photo: bool,
    /// How it talks: sunny, calm, nerdy, dramatic, sleepy or coach.
    pub voice: String,
    pub bio: Text,
    /// Notes for whoever draws it, and why it is nobody else's character.
    pub silhouette: String,
    #[serde(rename = "trait")]
    pub trait_: String,
    pub originality: String,
}

impl Entry {
    /// What this pet grows as it evolves.
    pub fn growth(&self) -> Option<Growth> {
        Growth::of(self.grows.as_ref().unwrap_or(&self.kind))
    }
}

/// What pets/photos says about a pet that is a photograph. Its pictures are made there, not here.
#[derive(Deserialize, Clone, Debug)]
pub struct Photo {
    pub signature: String,
    pub color: String,
    pub clips: BTreeMap<String, ClipInfo>,
}

/// The pets people see first, in this order. After them, the rest as `pets::all` has them.
pub const FIRST: [&str; 4] = ["pip", "sack", "kimby", "candy"];

/// Every pet in the order of the shelf.
pub fn shelf<'a>(drawn: &[Pet], photos: &'a BTreeMap<String, Photo>) -> Vec<&'a str> {
    let ids: Vec<&'a str> = drawn
        .iter()
        .map(|p| p.id)
        .chain(photos.keys().map(String::as_str))
        .collect();
    let first = |id: &str| FIRST.iter().position(|f| *f == id).unwrap_or(FIRST.len());
    let mut sorted = ids;
    sorted.sort_by_key(|id| first(id));
    sorted
}

fn is_drawn(photo: &bool) -> bool {
    !*photo
}

#[derive(Serialize)]
struct PetInfo<'a> {
    id: &'a str,
    name: &'a str,
    kind: &'a str,
    voice: &'a str,
    species: &'a Text,
    bio: &'a Text,
    /// The clip only this pet has.
    signature: &'a str,
    /// Its main colour, for shelves and cards.
    color: String,
    #[serde(skip_serializing_if = "is_drawn")]
    photo: bool,
    clips: BTreeMap<&'a str, &'a ClipInfo>,
}

#[derive(Serialize)]
struct Index<'a> {
    format: u8,
    cell: usize,
    columns: usize,
    /// How many pets per row in faces.png, in the same order as `pets`.
    faces: usize,
    /// The clips every pet has, once.
    clips: BTreeMap<&'a str, &'a ClipInfo>,
    pets: Vec<PetInfo<'a>>,
}

pub fn read(json: &str) -> Result<Vec<Entry>, serde_json::Error> {
    serde_json::from_str(json)
}

/// The one data file the apps read. Fails when a pet is drawn but not described, or the reverse.
pub fn index(
    entries: &[Entry],
    pets: &[Pet],
    atlases: &[Atlas],
    photos: &BTreeMap<String, Photo>,
) -> Result<String, String> {
    let ids = shelf(pets, photos);
    if let Some(e) = entries.iter().find(|e| !ids.contains(&e.id.as_str())) {
        return Err(format!("{} is in the catalogue but nobody draws it", e.id));
    }
    let first = atlases.first().ok_or("no pets")?;
    let shared: BTreeMap<_, _> = REQUIRED.iter().map(|id| (*id, &first.clips[id])).collect();
    let mut list = Vec::with_capacity(ids.len());
    for id in ids {
        let e = entries
            .iter()
            .find(|e| e.id == id)
            .ok_or(format!("{id} is not in the catalogue"))?;
        let info = |signature, color, clips| PetInfo {
            id,
            name: &e.name,
            kind: &e.kind,
            voice: &e.voice,
            species: &e.species,
            bio: &e.bio,
            signature,
            color,
            photo: e.photo,
            clips,
        };
        if let Some(photo) = photos.get(id) {
            // Its rows are its own, so it has to say where every movement is.
            for clip in REQUIRED.iter().copied().chain([photo.signature.as_str()]) {
                if !photo.clips.contains_key(clip) {
                    return Err(format!("{id}: no photos for {clip}"));
                }
            }
            let clips = photo.clips.iter().map(|(k, c)| (k.as_str(), c)).collect();
            list.push(info(&photo.signature, photo.color.clone(), clips));
            continue;
        }
        let at = pets.iter().position(|p| p.id == id).ok_or("no such pet")?;
        let (pet, atlas) = (&pets[at], &atlases[at]);
        for (clip, times) in &shared {
            if atlas.clips.get(clip) != Some(times) {
                return Err(format!("{id}: its {clip} clip is not the shared one"));
            }
        }
        let own = atlas.clips.iter().filter(|(k, _)| !shared.contains_key(*k));
        let color = format!("#{:06x}", pet.palette[1]);
        list.push(info(
            pet.signature.id,
            color,
            own.map(|(k, c)| (*k, c)).collect(),
        ));
    }
    let index = Index {
        format: 2,
        cell: CELL,
        columns: COLUMNS,
        faces: crate::atlas::FACES,
        clips: shared,
        pets: list,
    };
    serde_json::to_string(&index)
        .map(|s| s + "\n")
        .map_err(|e| e.to_string())
}
