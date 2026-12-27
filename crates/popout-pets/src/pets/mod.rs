//! The pets. Each file holds a family.

mod birds;
mod classics;
mod furry;
mod garden;
mod home;
mod main_pet;
pub mod parts;
mod scaly;
mod sea;
mod small;
mod things;
mod wild;

use crate::Pet;

/// Every pet. The apps show them in the order of `pets/recipes/catalog.json`.
pub fn all() -> Vec<Pet> {
    let mut all = vec![main_pet::mofle()];
    for family in [
        home::pets,
        classics::pets,
        furry::pets,
        wild::pets,
        birds::pets,
        sea::pets,
        scaly::pets,
        small::pets,
        garden::pets,
        things::pets,
    ] {
        all.extend(family());
    }
    all
}
