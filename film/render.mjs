import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';

import { width as w, height as h, output, reel, story, motion, wide, uhd } from './format.mjs';
const { frame } = await import(story ? './story.mjs' : './film.mjs');
const fps = 30;
const canvas = createCanvas(w, h),
  c = canvas.getContext('2d');
const sample = createCanvas(w, h),
  sc = sample.getContext('2d');
// All wide coordinates are in 1920 × 1080 units. Rasterize shapes at delivery resolution.
const args = process.argv
  .slice(2)
  .filter(
    (arg) =>
      arg !== '--reel' && arg !== '--story' && arg !== '--motion' && arg !== '--wide' && arg !== '--4k',
  );
if (uhd) (args.length ? c : sc).scale(2, 2);
if (args.length) {
  for (const stamp of args) {
    frame(c, +stamp);
    writeFileSync(
      (wide
        ? output + '-'
        : motion
          ? 'out/motion-'
          : story
            ? 'out/story-'
            : reel
              ? 'out/reel-'
              : 'out/') +
        stamp +
        '.png',
      canvas.toBuffer('image/png'),
    );
  }
} else {
  const encoder = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      w + 'x' + h,
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      '-i',
      motion ? 'out/pet-first.wav' : story ? 'out/concentrate.wav' : 'out/score.wav',
      '-filter:a',
      'volume=-2.7dB',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '15',
      '-vf',
      'scale=out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-movflags',
      '+faststart',
      output + '.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = once(encoder, 'exit');
  for (let i = 0; i < fps * 30; i++) {
    // Six temporal samples over a 180 degree shutter, held inside hard cuts.
    const n = i % 15 === 0 ? 1 : 6;
    for (let j = 0; j < n; j++) {
      frame(sc, (i + ((j + 0.5) / n - 0.5) * 0.5) / fps);
      c.globalAlpha = 1 / (j + 1);
      c.drawImage(sample, 0, 0);
    }
    const pixels = c.getImageData(0, 0, w, h).data;
    if (!encoder.stdin.write(pixels)) await once(encoder.stdin, 'drain');
    if (i % 30 === 0) console.log(i / fps + 's', new Date().toISOString());
  }
  encoder.stdin.end();
  if ((await done)[0] !== 0) throw new Error('Encoding failed');
}
