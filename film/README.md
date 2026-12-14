# pop_OUT launch film

## The lost skill · widescreen

The horizontal exports use the same timeline, captures and soundtrack as the Pip-first Reel. Each shot is composed for 16:9. The demo puts the timer under the headline and keeps the browser on the right. The pet carousel has two neighbors on each side.

After the dependency, session and score steps below, run these commands from `film/`.

```sh
npm run wide
npm run verify:wide
npm run 4k
npm run verify:4k
npm run 4k -- 4.54 8.44 17.68 28.88
```

The two 30 fps files are `out/pop_OUT-Pip-First-1080p.mp4` (1920 × 1080) and `out/pop_OUT-Pip-First-4K.mp4` (3840 × 2160). The renderer draws the artwork directly at each output size. The last command exports stills, including `out/pop_OUT-Pip-First-4K-4.54.png` for the cover.

## The lost skill · vertical walkthrough

The current 30-second Reel is `out/pop_OUT-Pip-First.mp4` at 1080 × 1920 and 30 fps. From 5 to 9 seconds the pet cards slide past and the viewer picks Pip. [motion.mjs](motion.mjs) illustrates the picker in Settings with the extension's sprites and its “Use” and “In use” labels. The 3D Pip in `pip.webp` comes from `demo/assets/pip.webp` at commit `2d2686e`.

The session setup takes three seconds. The task is typed at 9.18 seconds. The pointer selects Study at 10, highlights the 25-minute goal at 10.5 and clicks Start at 11.5. “You drift.” starts at 14.5 seconds, “Pip pops out.” at 17 and “Back in Docs.” at 19.5. The film compresses the reminder delay. At 23 seconds the clock fast-forwards to the goal. The music is unchanged and the keyboard, clicks and transitions in `out/pet-first.wav` follow the new timeline.

Run these commands from `film/` with Node 24, MATLAB, FFmpeg and ffprobe. The extension's Playwright package supplies the matching Chromium build.

```sh
(cd ../extension && npm ci && npm run build && npx playwright install chromium)
npm ci
npm run session
matlab -batch "score(true,true)"
npm run motion
npm run verify:motion
npm run motion -- 4.42 8.4 9.7 10.2 10.7 11.5 17.6 24.4
```

[session.mjs](session.mjs) opens the built browser extension in a temporary profile with local stand-ins for two websites. It captures the actual form and both pet overlays. It checks the 30-second reminder delay, verifies that no time accrues on YouTube and clicks the real button to restore the essay tab. The capture takes about 40 seconds. No accounts or external pages are used.

[story.mjs](story.mjs) illustrates the tabs, document, cat video and enlarged timer for phone screens. It uses the project icon catalog and extension sprites. [score.m](score.m) keeps the 120 BPM rhythm and replaces the original bell runs with keyboard and mouse sounds. The last command exports stills, including `out/motion-8.4.png` for a pet cover.

For the previous motion edit, run the same steps at commit `af2a2d1` with `score(true)`. For the original walkthrough, use `score(true)` from MATLAB after capture, followed by `npm run story` and `npm run verify:story`. That edit still writes `out/pop_OUT-Concentrate.mp4`.

## Original launch edits

These earlier edits use the demo and image assets from commit `2d2686e`. Use that revision for the following rebuild steps. The beta changed the demo and the artwork paths.

A 30-second, 1920 × 1080 film at 30 fps. At 120 BPM each beat is exactly 15 frames. The renderer writes `out/pop_OUT.mp4` with stereo AAC audio.

## Rebuild locally

Use Node 24, Chrome, MATLAB, and FFmpeg with libx264 and ffprobe. Run these commands from this directory. The first two lines install the locked dependencies and build the Windows browser preview.

```sh
(cd ../windows && npm ci && npm run build)
npm ci
npm run capture
matlab -batch "score()"
npm run render
npm run verify
```

You can also run `score()` from the MATLAB desktop with this directory selected. After capture, use `npm run render -- 1.2 5.9 13.5 29` to see individual PNG frames in `out/` without encoding the movie.

## Vertical Reel

The 1080 × 1920 edit uses the same captures, 30-second timeline and score. After generating those assets, run these commands from `film/`.

```sh
npm run reel
npm run verify:reel
npm run reel -- 6
```

The video is `out/pop_OUT-Reel.mp4`. The last command exports a cover frame at `out/reel-6.png`. Both files are separate from the landscape export.

[format.mjs](format.mjs) selects the canvas dimensions and output name. The portrait layout in [film.mjs](film.mjs) stacks the two timer states vertically, reframes the desktop controls, and arranges the four taps in a two-by-two grid. The music cues stay on the same frames.

## Editing the film

- [capture.mjs](capture.mjs) opens the built Windows preview and the interactive demo from local files in an offline Chrome context. It advances the demo clock to show a session already in progress, pauses on a distraction, and resumes on return. A second pass isolates Pip’s entrance. This is a staged demonstration. The nudge delay is compressed for the edit.
- [film.mjs](film.mjs) sets the timing in seconds, animates the shots, and reads the actual pet sheets and logo from `site/assets/` and the rendered Pip from `demo/assets/`. The close-up clock, icon tiles and fingers are motion graphics. The end card points to the source repository.
- [type.mjs](type.mjs) uses local Inter Tight and IBM Plex Mono outlines from Fontsource. The distance from each pixel to the letter edge determines the bevel. Changing the way that bevel reflects light gives each opening letter its own finish.
- [score.m](score.m) synthesizes the music and effects at 48 kHz. The tap notes start at 17, 17.5, 18 and 18.5 seconds. The score uses a fixed random seed for percussion.
- [render.mjs](render.mjs) blends six moments within a frame for motion blur and sends raw pixels directly to FFmpeg. [verify.mjs](verify.mjs) checks the streams and decodes the entire movie.

Generated captures, the mix and the film stay in the ignored `out/` folder. No production app depends on this toolchain.
