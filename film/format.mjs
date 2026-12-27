export const uhd = process.argv.includes('--4k');
export const reel = process.argv.includes('--reel');
export const width = reel ? 1080 : uhd ? 3840 : 1920;
export const height = reel ? 1920 : uhd ? 2160 : 1080;
export const output = 'out/pop_OUT-Pixel-Growth-' + (reel ? 'Reel' : uhd ? '4K' : '1080p');
