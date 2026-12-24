// The whole thing, as on the first day: write a task, start, close, open again, work, go off to
// something else, hear the pet, and go back. Then another day, with Instant Shield, which is how pop_OUT
// comes: there the calculator is put away as soon as it opens. On X11, with the installed package.
import { randomUUID } from 'node:crypto';
import {
  barIn, bringToFront, bubble, bubbleAtRest, calculator, click, inFront, lookAround, mainWindow, measure, openApp, openPopOut, petAtHome, petWindow,
  quitPopOut, sessionOf, startDesktop, stateOf, takePicture, untilDrawn, untilStatus, windowNamed, type Running, type Win,
} from './linux.ts';
import {
  allPages, check, checkForgotten, checkOffline, checkPrivate, familyOf, LEFT_AT, newHome, onlyOnATestComputer, pagesDie, pagesDieAtBirth, putJson, run,
  savedSession, savedState, sleep, smoke, start, step, until,
} from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
/** The programs that draw the windows of this pop_OUT. */
const pagesOf = (pid: number) => () => allPages().filter((one) => familyOf(pid).includes(one));
const home = newHome();

await smoke('linux-session', 330, async () => {
  await startDesktop(home);
  let popOut: Running | undefined;
  await step('The first time: a task, and start', async () => {
    popOut = await openPopOut(home);
    await writeATask();
  });
  await step('The pet comes out', petAtHome);

  await step('Closing it does not lose the session', async () => {
    await quitPopOut(popOut);
    check('the session waits on disk', sessionOf(home)?.task === TASK);
  });
  // If the first day went wrong, the second one can still be tried.
  if (sessionOf(home)?.task !== TASK) putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
  const first = sessionOf(home);
  // The person has chosen in Settings that the pet only speaks, after the shortest wait, and that the
  // calculator is not work.
  const state = stateOf(home);
  const { settings, ...rest } = savedState('xcalc', { blockMode: 'nudge' }) as { settings: object };
  putJson(home, 'state.json', { ...rest, ...state, settings: { ...state?.settings, ...settings } });

  // What a window is called can be private. This name must never be written down.
  const secret = `Diary-${randomUUID()}`;
  let work: Win = { id: '', x: 0, y: 0, width: 0, height: 0 };
  await step('Opened again, it shows its window', async () => {
    popOut = await openPopOut(home);
  }, 'vital');
  await step('It goes on where it was', async () => {
    work = await openApp('xterm', ['-geometry', '80x20+20+20', '-T', secret, '-e', 'sleep', '600'], () => windowNamed(secret), home.env);
    await untilStatus(home, 'focus');
    const now = sessionOf(home);
    check('it is the same session', now.startedAt === first.startedAt && now.task === TASK);
  });
  await step('The pet is on the desktop', async () => {
    await petAtHome();
    await untilDrawn();
    takePicture('working');
  });

  const { pid } = popOut as Running;
  // Before the rest, which then says whether everything works as it did.
  await step('Its pages crash, and come back by themselves', async () => {
    await pagesDie(pagesOf(pid), home, async () => {
      await petAtHome();
      await untilDrawn();
    });
    takePicture('crashed');
  });
  await step('What it costs while somebody works', () => measure(pid, 20));
  await step('It is not connected to anything', () => checkOffline(pid));

  await step('Off to something else', async () => {
    const other = await openApp('xcalc', ['-geometry', '+60+80'], calculator, home.env);
    await untilStatus(home, 'distracted');
    await until('the pet says something', bubble, 15);
    const pet = await bubbleAtRest();
    await until('"Take me back" is drawn', () => barIn(pet, 'brand', 250));
    check('it did not take the keyboard away', inFront() === other.id);
    await until('the nudge is counted', () => sessionOf(home)?.totalNudges >= 1);
    takePicture('nudge');
  });

  await step('"Take me back"', async () => {
    const button = barIn(await bubbleAtRest(), 'brand', 250);
    if (!button) throw new Error('The button is gone');
    await click(button.x, button.y);
    await until('the work window is in front again', () => inFront() === work.id);
    await untilStatus(home, 'focus');
    await until('the pet has said what it had to say', () => !bubble(), 15);
    await petAtHome();
    takePicture('back');
  });

  await step('The end', async () => {
    await quitPopOut(popOut);
    const { focusedMs, startedAt, lastTick } = sessionOf(home);
    // Two seconds for clocks that round.
    const most = lastTick - startedAt + 2000;
    check(`the time worked was counted, and no more (${Math.round(focusedMs / 1000)} of ${Math.round(most / 1000)} s)`,
      focusedMs > 18_000 && focusedMs <= most);
  });

  await step('Its pages crash while it opens, and come back by themselves', async () => {
    putJson(home, 'state.json', savedState('xcalc', { blockMode: 'nudge', petPosition: LEFT_AT }));
    putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
    let died = 0;
    popOut = await openPopOut(home, 25, async (one) => void (died = await pagesDieAtBirth(pagesOf(one))));
    await until('the session goes on', () => sessionOf(home)?.lastTick > died, 20);
    await until('the pet is where it was left', () => [petWindow()].some((pet) => pet?.x === LEFT_AT.x && pet.y === LEFT_AT.y));
    await untilDrawn();
    takePicture('crashed-early');
    await quitPopOut(popOut);
  });

  const shield = await step('Another day, with Instant Shield', async () => {
    run('pkill', ['-x', 'xcalc'], { mayFail: true });
    putJson(home, 'state.json', savedState('xcalc'));
    putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
    popOut = await openPopOut(home);
    await bringToFront(work);
    await untilStatus(home, 'focus');
    await petAtHome();
  });
  if (shield) {
    await step('The calculator is put away, and the pet says so', async () => {
      // It may be gone before anybody sees it, so what is looked for is what is left.
      start('xcalc', 'xcalc', ['-geometry', '+60+80'], home.env);
      await until('it is counted', () => sessionOf(home)?.shieldBlocks >= 1);
      await until('the pet says something', bubble, 15);
      await bubbleAtRest();
      takePicture('put-away');
      check('the calculator is still open', run('pgrep', ['-x', 'xcalc'], { mayFail: true }));
      check('but not on the screen', !calculator());
      await until('the work window is in front', () => inFront() === work.id);
      await until('the pet has said what it had to say', () => !bubble(), 15);
      await petAtHome();
    });
    await step('The end of that day', () => quitPopOut(popOut));
  }
  await step('What it leaves behind', () => {
    checkPrivate(home, ['state.json', 'session.json']);
    checkForgotten(secret, home);
  });
}, () => lookAround(home));

async function writeATask(): Promise<void> {
  const field = await until('the page is drawn', () => {
    const win = mainWindow();
    return win && barIn(win, 'well', 600);
  }, 20);
  takePicture('first-time');
  await click(field.x, field.y);
  run('xdotool', ['type', '--delay', '30', TASK]);
  takePicture('task');
  run('xdotool', ['key', 'Return']);
  await until('the session is saved', () => sessionOf(home)?.task === TASK);
  await until('so are the settings', () => stateOf(home)?.version === 1);
  checkPrivate(home, ['state.json', 'session.json']);
  await sleep(1); // The page changes a moment after it is saved.
  takePicture('started');
  const win = mainWindow();
  if (win) await bringToFront(win);
}
