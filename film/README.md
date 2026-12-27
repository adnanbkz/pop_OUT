# pop_OUT pixel art launch film

A 30-second spot with a 120 BPM instrumental, keyboard taps, clicks and transitions. The landscape and portrait versions share a timeline. The Reel moves the browser below the headline and gives the active control a close-up.

## Rebuild locally

Use Node 24, Chrome, FFmpeg with libx264, ffprobe and MATLAB. From the repository root, build the desktop preview and take the pictures.

```sh
cd desktop
npm ci
npm run build
cd ../film
npm ci
npm run capture
```

With the MATLAB current folder set to `film`, run `score` to recreate `out/pip-growth.wav`. If that mix is already there, skip this step. From a terminal in `film`, run the following.

```sh
npm run render
npm run 4k
npm run reel
npm run 4k -- --cover
npm run reel -- --cover
npm run verify
```

Each MP4 in `out/` has 900 frames of H.264 and a 48 kHz stereo AAC track. The verifier checks the streams and decodes each movie from start to finish. For stills, pass seconds after the command, e.g. `npm run reel -- 7.79 16.8 26.6`.

## What is on screen

- Chrome opens the desktop preview offline. Playwright supplies every requested preview file from the local build. Its temporary profile uses **Just tell me** so the pet offers **Take me back**. The app normally starts with the shield enabled.
- The room, controls and reminder come from that preview. The film draws the carousel, the example browser tabs, the countdown, the landscape and the transitions. The pets use the animation timings in `pets/atlas/pets.json`. The captions use the app's Jersey fonts.
- The two-second carousel leaves four seconds (23–27 s) for Pip to evolve. The film compresses the reminder delay, the 25 minutes and the days of practice. Both growth milestones come from `pets/growth.ts` and require consecutive days plus time with that pet.
- All output stays in the ignored `out/` directory. The film adds no dependency to the shipped apps.
