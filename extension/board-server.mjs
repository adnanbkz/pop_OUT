// Which server the leaderboard of this build talks to. It is src/shared/board-server.ts, unless a test
// gives another one, as JSON: POPOUT_BOARD='{"url":"http://127.0.0.1:54321","key":"..."}'
import { readFileSync } from 'node:fs';

export function boardServer(given = process.env.POPOUT_BOARD) {
  if (given) return JSON.parse(given);
  const [, url, key] = readFileSync('src/shared/board-server.ts', 'utf8').match(/SERVER = \{ url: '(.*)', key: '(.*)' \}/);
  return { url, key };
}

/** The esbuild plugin that puts the test's server in place of ours. */
export const otherServer = (given) =>
  given
    ? [{
        name: 'other-server',
        setup: (build) => build.onLoad({ filter: /[\\/]board-server\.ts$/ }, () => ({ contents: `export const SERVER = ${given};` })),
      }]
    : [];
