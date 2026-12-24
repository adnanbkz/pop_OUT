// Somebody who had pop_OUT for Linux 0.3 installs this one over it. Both keep their files in the same
// folder: the language, the profiles, the times and the session in progress have to come along.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lookAround, openPopOut, quitPopOut, sessionOf, startDesktop, stateOf, takePicture, untilDrawn, type Running } from './linux.ts';
import { check, checkPrivate, newHome, onlyOnATestComputer, putJson, smoke, step, until } from './tools.ts';

onlyOnATestComputer();

const home = newHome();
const MIN = 60_000;
const day = new Date().toLocaleDateString('sv'); // 2026-07-01, the way 0.3 wrote it

await smoke('linux-upgrade', 150, async () => {
  await startDesktop(home);
  let popOut: Running | undefined;
  await step('This version opens the files 0.3 left', async () => {
    putJson(home, 'settings.json', {
      language: 'fr', minutes: 50, grace: 30, repeat: 120, away: 10,
      presets: [{ id: 'thesis', name: 'Ma thèse', apps: { x11: ['xterm'], wayland: ['foot'] } }],
      lastPresetId: 'thesis',
    });
    putJson(home, 'session.json', { task: 'Chapitre 2', durationMs: 50 * MIN, remainingMs: 30 * MIN, allowed: ['xterm'], drifts: 1, longestMs: 12 * MIN });
    putJson(home, 'today.json', { day, ms: 45 * MIN });
    popOut = await openPopOut(home);
  }, 'vital');
  await step('The settings came along', async () => {
    const { settings } = await until('they are in the new file', () => stateOf(home));
    await untilDrawn();
    takePicture('brought-over');
    check('the language', settings.lang === 'fr');
    check('the time before the pet speaks', settings.graceSeconds === 30);
    check('the profile', settings.presets.some((preset: { name: string }) => preset.name === 'Ma thèse'));
    await until('the old files are gone', () => !['settings.json', 'today.json'].some((name) => existsSync(join(home.data, name))));
  });
  await step('So did the session in progress', async () => {
    const session = await until('the session goes on', () => sessionOf(home)?.presetId && sessionOf(home));
    check('it is the same task', session.task === 'Chapitre 2' && session.goalMin === 50);
    check('with the 20 minutes it had', Math.round(session.focusedMs / MIN) === 20);
  });
  await step('The end', async () => {
    await quitPopOut(popOut);
    checkPrivate(home, ['state.json', 'session.json']);
  });
}, () => lookAround(home));
