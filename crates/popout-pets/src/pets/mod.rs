//! The pets. Each file holds a small family.

mod classics;
mod main_pet;
pub mod parts;

use crate::Pet;

/// Every pet, in the order the apps show them.
pub fn all() -> Vec<Pet> {
    let mut all = vec![main_pet::mofle()];
    all.extend(classics::pets());
    all
}
