import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

import { width, height, output } from './format.mjs';
const path = output + '.mp4';
const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path]));
const video = info.streams.find((s) => s.codec_type === 'video');
const audio = info.streams.find((s) => s.codec_type === 'audio');
assert.deepEqual(
  [video.codec_name, video.width, video.height, video.avg_frame_rate, Number(video.nb_frames)],
  ['h264', width, height, '30/1', 900],
);
assert.deepEqual([audio.codec_name, audio.channels, Number(audio.sample_rate)], ['aac', 2, 48000]);
for (const stream of [video, audio]) {
  assert.equal(Number(stream.start_time), 0);
  assert.equal(Number(stream.duration), 30);
}
execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', path, '-f', 'null', '-'], { stdio: 'inherit' });
console.log('Full decode passed. 900 frames at 30 fps. Both tracks run from 0 to 30 seconds.');
