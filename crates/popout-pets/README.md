# The pets, drawn by code

Every pop_OUT pet is a short Rust description: proportions, ears, tail, markings and colours. The code
draws it at 48x48 pixels in every pose, so all pets share about 25 animations and nobody had to draw
17 000 frames by hand. There are no image files to license: everything here is ours, under MIT.

```
cargo run --bin petgen -- lineup out.png 4            every pet standing
cargo run --bin petgen -- sheet out.png mofle 2       every clip of one pet
cargo run --bin petgen -- strip out.png mofle eat,tap 4
cargo run --bin petgen -- forms out.png ../pets/recipes/catalog.json     every pet in its three forms
PETS=mofle cargo test                                 the quality rules for one pet
cargo run --bin petgen -- build ../pets/recipes/catalog.json ../pets/atlas
```

The apps ship what `build` writes in `pets/atlas`. The same run writes the
evolved forms in `pets/evolved`, next to it, and where each pet has its head and eyes, for the clothes, in `pets/wardrobe`. `petgen check` fails when any of those files is out of date.

## Evolving

Nobody draws an evolved pet: `src/evolve.rs` adds to the pet's own drawing, in every pose, with its own colours.
Form 2 has a small growth and a gold star; form 3 has a bigger growth and a crown. What grows depends on the
`kind` of the catalogue: a mane for animals and food, fins in the sea, wings for bugs, sails for mythic ones,
spikes for dinosaurs, petals for plants, rays for the rest. A pet can ask for another one with `grows`: Kimby, a rabbit, ends up as an angel. The rules of *when* are in `pets/growth.ts`.

Hats from the wardrobe still sit on the head in form 3, so a narrow hat (like the flower or party hat) can
leave the tips of the crown or halo peeking out beside it; lifting hats higher would clip them off tall pets.

## The first ones

The first four of the shelf are in `catalog::FIRST`. The first of all is Pip: who has not chosen a pet gets it, and it
is on the icon of every app (`src/app_icon.rs`). Sack and Candy are drawn from a real cat and a real dog.

## Drawing a new pet

1. Pick the file of its family in `src/pets/` and write a `Critter`. `classics.rs` has ten examples:
   a cat, a bird with wings, a boxy robot, a one-piece blob, a frog with its eyes on top.
2. A pet that is all one piece (ghost, kettle, cloud, fish) sets `single: true`: its `head` is the whole pet.
3. Replace any part with your own drawing: `head_shape`, `body_shape`, `arm_shape`, `behind`, `marks`, `front`.
   Use `Rig::at` (body) and `Rig::on_head` (head) for every coordinate, never fixed pixels, or the part
   will stay behind when the pet jumps. Heights go up; `depth` 1 moves with the eyes when the head turns.
4. Read the pose. `sway` (-1..1) moves tails and leaves, `ears` (-1 down, 1 up) shows mood, `curl` is asleep,
   `sit` is sitting, `step` is walking, `fill` (0..1) is how much of the session is done.
5. Give it one signature clip of 4 to 10 frames that no other pet could do.
6. Look at it. Small numbers matter: at 48 pixels, half a pixel is the difference between cute and odd.

## What makes them look right

- Silhouette first: recognisable in solid black.
- Big head, small body, eyes low and far apart, little mouth.
- Shades shift hue, they are not just darker. The outline is a dark tint of the body, never black.
- Two or three big shapes and one detail. If it needs explaining, remove it.
- No existing characters, brands or logos. Say why it is original in the catalogue.
