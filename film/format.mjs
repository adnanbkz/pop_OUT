// The same timeline and mix drive both layouts. Keep each export separate.
export const motion = process.argv.includes('--motion');
export const story = motion || process.argv.includes('--story');
export const reel = story || process.argv.includes('--reel');
export const width = reel ? 1080 : 1920;
export const height = reel ? 1920 : 1080;
export const output = motion
  ? 'out/pop_OUT-Concentrate-Motion'
  : story
    ? 'out/pop_OUT-Concentrate'
    : reel
      ? 'out/pop_OUT-Reel'
      : 'out/pop_OUT';
