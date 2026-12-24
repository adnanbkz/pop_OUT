//! Names, descriptions and personality: everything about a pet that is not its drawing.

use crate::atlas::{Atlas, ClipInfo, COLUMNS};
use crate::canvas::CELL;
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
    /// How it talks: sunny, calm, nerdy, dramatic, sleepy or coach.
    pub voice: String,
    pub bio: Text,
    /// Notes for whoever draws it, and why it is nobody else's character.
    pub silhouette: String,
    #[serde(rename = "trait")]
    pub trait_: String,
    pub originality: String,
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
    if let Some(e) = entries.iter().find(|e| !pets.iter().any(|p| p.id == e.id)) {
        return Err(format!("{} is in the catalogue but nobody draws it", e.id));
    }
    let first = atlases.first().ok_or("no pets")?;
    let shared: BTreeMap<_, _> = REQUIRED.iter().map(|id| (*id, &first.clips[id])).collect();
    let mut list = Vec::with_capacity(pets.len());
    for (pet, atlas) in pets.iter().zip(atlases) {
        let e = entries
            .iter()
            .find(|e| e.id == pet.id)
            .ok_or(format!("{} is not in the catalogue", pet.id))?;
        for (id, clip) in &shared {
            if atlas.clips.get(id) != Some(clip) {
                return Err(format!("{}: its {id} clip is not the shared one", pet.id));
            }
        }
        list.push(PetInfo {
            id: pet.id,
            name: &e.name,
            kind: &e.kind,
            voice: &e.voice,
            species: &e.species,
            bio: &e.bio,
            signature: pet.signature.id,
            color: format!("#{:06x}", pet.palette[1]),
            clips: atlas
                .clips
                .iter()
                .filter(|(id, _)| !shared.contains_key(*id))
                .map(|(id, c)| (*id, c))
                .collect(),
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
