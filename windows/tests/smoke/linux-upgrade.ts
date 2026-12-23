// Somebody who had pop_OUT for Linux 0.3 installs this one over it. Both keep their files in the same
// folder: the language, the profiles, the times and the session in progress have to come along.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openPopOut, quitPopOut, sessionOf, startDesktop, stateOf, takePicture } from './linux.ts';
import { check, checkPrivate, newHome, onlyOnATestComputer, putJson, smoke, step, until } from './tools.ts';

onlyOnATestComputer();

const home = newHome();
const MIN = 60_000;
const day = new Date().toLocaleDateString('sv'); // 2026-07-01, the way 0.3 wrote it

await smoke('linux-upgrade', 60, async () => {
  await step('The files 0.3 left', () => {
    putJson(home, 'settings.json', {
      language: 'fr', minutes: 50, grace: 30, repeat: 120, away: 10,
      presets: [{ id: 'thesis', name: 'Ma thèse', apps: { x11: ['xterm'], wayland: ['foot'] } }],
      lastPresetId: 'thesis',
    });
    putJson(home, 'session.json', { task: 'Chapitre 2', durationMs: 50 * MIN, remainingMs: 30 * MIN, allowed: ['xterm'], drifts: 1, longestMs: 12 * MIN });
    putJson(home, 'today.json', { day, ms: 45 * MIN });
  });
  await step('This version opens them', async () => {
    await startDesktop(home);
    const popOut = await openPopOut(home);
    const state = await until('the settings are in the new file', () => stateOf(home));
    takePicture('brought-over');
    check('the language came along', state.settings.lang === 'fr');
    check('so did the time before the pet speaks', state.settings.graceSeconds === 30);
    check('and the profile', state.settings.presets.some((preset: { name: string }) => preset.name === 'Ma thèse'));
    check('the old files are gone', !['settings.json', 'today.json'].some((name) => existsSync(join(home.data, name))));
    const session = await until('the session goes on', () => sessionOf(home)?.presetId && sessionOf(home));
    check('it is the same task', session.task === 'Chapitre 2' && session.goalMin === 50);
    check('with the 20 minutes it had', Math.round(session.focusedMs / MIN) === 20);
    await quitPopOut(popOut);
    checkPrivate(home, ['state.json', 'session.json']);
  });
}, () => takePicture('failed'));
