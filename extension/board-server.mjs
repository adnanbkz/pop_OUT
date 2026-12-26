// Which server the leaderboard and the accounts of this build talk to. It is src/shared/board-server.ts, unless a test
// gives another one, as JSON: POPOUT_BOARD='{"url":"http://127.0.0.1:54321","key":"...","accounts":true}'
import { readFileSync } from 'node:fs';

export function boardServer(given = process.env.POPOUT_BOARD) {
  if (given) return JSON.parse(given);
  const [, url, key, accounts] = readFileSync('src/shared/board-server.ts', 'utf8').match(/SERVER = \{ url: '(.*)', key: '(.*)', accounts: (true|false) \}/);
  return { url, key, accounts: accounts === 'true' };
}

/** What Firefox has to ask the person about before anything is sent. The words are Mozilla's. */
export function firefoxAsks({ url, accounts }) {
  if (!url) return [];
  // The nickname or the e-mail, and the minutes. With accounts, also the code that opens them.
  return ['personallyIdentifyingInfo', ...(accounts ? ['authenticationInfo'] : []), 'technicalAndInteraction'];
}

/** The esbuild plugin that puts the test's server in place of ours. */
export const otherServer = (given) =>
  given
    ? [{
        name: 'other-server',
        setup: (build) => build.onLoad({ filter: /[\\/]board-server\.ts$/ }, () => ({ contents: `export const SERVER = ${given};` })),
      }]
    : [];
