# pop_OUT launch film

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

## Editing the film

- [capture.mjs](capture.mjs) opens the built Windows preview and the interactive demo from local files in an offline Chrome context. It advances the demo clock to show a session already in progress, pauses on a distraction, and resumes on return. A second pass isolates Pip’s entrance. This is a staged demonstration. The nudge delay is compressed for the edit.
- [film.mjs](film.mjs) sets the timing in seconds, animates the shots, and reads the actual pet sheets and logo from `site/assets/` and the rendered Pip from `demo/assets/`. The close-up clock, icon tiles and fingers are motion graphics. The end card points to the source repository.
- [type.mjs](type.mjs) uses local Inter Tight and IBM Plex Mono outlines from Fontsource. The distance from each pixel to the letter edge determines the bevel. Changing the way that bevel reflects light gives each opening letter its own finish.
- [score.m](score.m) synthesizes the music and effects at 48 kHz. The tap notes start at 17, 17.5, 18 and 18.5 seconds. The score uses a fixed random seed for percussion.
- [render.mjs](render.mjs) blends six moments within a frame for motion blur and sends raw pixels directly to FFmpeg. [verify.mjs](verify.mjs) checks the streams and decodes the entire movie.

Generated captures, the mix and the film stay in the ignored `out/` folder. No production app depends on this toolchain.
