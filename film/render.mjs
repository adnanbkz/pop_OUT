import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';

import { width as w, height as h, output, uhd } from './format.mjs';
import { frame, cover } from './pixel.mjs';
const fps = 30,
  canvas = createCanvas(w, h),
  c = canvas.getContext('2d');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (uhd) c.scale(2, 2);
if (process.argv.includes('--cover')) {
  cover(c);
  writeFileSync(output + '-cover.png', canvas.toBuffer('image/png'));
} else if (args.length) {
  for (const stamp of args) {
    frame(c, +stamp);
    writeFileSync(output + '-' + stamp + '.png', canvas.toBuffer('image/png'));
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
      'out/pip-growth.wav',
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
    frame(c, i / fps);
    const pixels = c.getImageData(0, 0, w, h).data;
    if (!encoder.stdin.write(pixels)) await once(encoder.stdin, 'drain');
    if (i % 30 === 0) console.log(i / fps + 's', new Date().toISOString());
  }
  encoder.stdin.end();
  if ((await done)[0] !== 0) throw new Error('Encoding failed');
}
