// The same timeline and mix drive both layouts. Keep each export separate.
export const uhd = process.argv.includes('--4k');
export const wide = uhd || process.argv.includes('--wide');
export const motion = wide || process.argv.includes('--motion');
export const story = motion || process.argv.includes('--story');
export const reel = !wide && (story || process.argv.includes('--reel'));
export const width = uhd ? 3840 : reel ? 1080 : 1920;
export const height = uhd ? 2160 : reel ? 1920 : 1080;
export const output = wide
  ? 'out/pop_OUT-Pip-First-' + (uhd ? '4K' : '1080p')
  : motion
    ? 'out/pop_OUT-Pip-First'
    : story
      ? 'out/pop_OUT-Concentrate'
      : reel
        ? 'out/pop_OUT-Reel'
        : 'out/pop_OUT';
