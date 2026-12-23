// The whole thing, as on the first day: write a task, start, close, open again, work, go off to
// something else, hear the pet, and go back. On X11, with the installed package.
import { randomUUID } from 'node:crypto';
import {
  barIn, bringToFront, bubble, bubbleAtRest, click, inFront, lookAround, mainWindow, measure, openApp, openPopOut, petWindow, quitPopOut, sessionOf,
  startDesktop, stateOf, takePicture, untilStatus, type Running,
} from './linux.ts';
import {
  check, checkForgotten, checkOffline, checkPrivate, newHome, onlyOnATestComputer, putJson, run, savedSession, savedState, smoke, step, until,
} from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();

await smoke('linux-session', 300, async () => {
  await startDesktop(home);
  let popOut: Running | undefined;
  await step('The first time: a task, and start', async () => {
    popOut = await openPopOut(home);
    await writeATask();
  });

  await step('Closing it does not lose the session', async () => {
    await quitPopOut(popOut);
    check('the session waits on disk', sessionOf(home)?.task === TASK);
  });
  // If the first day went wrong, the second one can still be tried.
  if (sessionOf(home)?.task !== TASK) putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
  const first = sessionOf(home);
  // The person has chosen the shortest wait in Settings, and that the calculator is not work.
  const state = stateOf(home);
  const { settings, ...rest } = savedState('xcalc') as { settings: object };
  putJson(home, 'state.json', { ...rest, ...state, settings: { ...state?.settings, ...settings } });

  // What a window is called can be private. This name must never be written down.
  const secret = `Diary-${randomUUID()}`;
  let work = { id: '' };
  await step('Opened again, it shows its window', async () => {
    popOut = await openPopOut(home);
  }, 'vital');
  await step('It goes on where it was', async () => {
    work = await openApp('xterm', ['-geometry', '80x20+20+20', '-T', secret, '-e', 'sleep', '600'], secret, home.env);
    await untilStatus(home, 'focus');
    const now = sessionOf(home);
    check('it is the same session', now.startedAt === first.startedAt && now.task === TASK);
  });
  await step('The pet is on the desktop', async () => {
    await until('it is on screen', petWindow);
    takePicture('working');
  });

  const { pid } = popOut as Running;
  await step('What it costs while somebody works', () => measure(pid, 20));
  await step('It is not connected to anything', () => checkOffline(pid));

  await step('Off to something else', async () => {
    const calculator = await openApp('xcalc', ['-geometry', '+60+80'], 'Calculator', home.env);
    await untilStatus(home, 'distracted');
    await until('the pet says something', bubble, 15);
    const pet = await bubbleAtRest();
    await until('"Take me back" is drawn', () => barIn(pet, 'brand', 250));
    check('it did not take the keyboard away', inFront() === calculator.id);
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
  takePicture('started');
  const win = mainWindow();
  if (win) await bringToFront(win);
}
