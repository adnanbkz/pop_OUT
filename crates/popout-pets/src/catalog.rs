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

/// The pets people see first, in this order. After them, the rest as `pets::all` has them.
pub const FIRST: [&str; 4] = ["pip", "sack", "kimby", "candy"];

/// Every pet in the order of the shelf, by its place in `pets`.
pub fn shelf(pets: &[Pet]) -> Vec<usize> {
    let first = |i: &usize| {
        let place = FIRST.iter().position(|id| *id == pets[*i].id);
        place.unwrap_or(FIRST.len())
    };
    let mut order: Vec<usize> = (0..pets.len()).collect();
    order.sort_by_key(first);
    order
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
pub fn index(entries: &[Entry], pets: &[Pet], atlases: &[Atlas]) -> Result<String, String> {
    if let Some(e) = entries.iter().find(|e| pets.iter().all(|p| p.id != e.id)) {
        return Err(format!("{} is in the catalogue but nobody draws it", e.id));
    }
    let first = atlases.first().ok_or("no pets")?;
    let shared: BTreeMap<_, _> = REQUIRED.iter().map(|id| (*id, &first.clips[id])).collect();
    let mut list = Vec::with_capacity(pets.len());
    for at in shelf(pets) {
        let (pet, atlas) = (&pets[at], &atlases[at]);
        let id = pet.id;
        let e = entries
            .iter()
            .find(|e| e.id == id)
            .ok_or(format!("{id} is not in the catalogue"))?;
        for (clip, times) in &shared {
            if atlas.clips.get(clip) != Some(times) {
                return Err(format!("{id}: its {clip} clip is not the shared one"));
            }
        }
        let own = atlas.clips.iter().filter(|(k, _)| !shared.contains_key(*k));
        list.push(PetInfo {
            id,
            name: &e.name,
            kind: &e.kind,
            voice: &e.voice,
            species: &e.species,
            bio: &e.bio,
            signature: pet.signature.id,
            color: format!("#{:06x}", pet.palette[1]),
            clips: own.map(|(k, c)| (*k, c)).collect(),
        });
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
