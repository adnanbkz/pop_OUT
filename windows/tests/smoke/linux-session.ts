// The whole thing, as on the first day: write a task, start, close, open again, work, go off to
// something else, hear the pet, and go back. On X11, with the installed package.
import { randomUUID } from 'node:crypto';
import {
  barIn, bringToFront, bubble, click, inFront, mainWindow, measure, openApp, openPopOut, petWindow, quitPopOut, sessionOf, startDesktop,
  stateOf, takePicture, untilStatus,
} from './linux.ts';
import {
  check, checkForgotten, checkOffline, checkPrivate, newHome, onlyOnATestComputer, putJson, run, savedState, smoke, step, until,
} from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();

await smoke('linux-session', 150, async () => {
  await step('A desktop', () => startDesktop(home));
  let popOut = await openFirstTime();

  await step('Closing it does not lose the session', async () => {
    await quitPopOut(popOut);
    check('the session waits on disk', sessionOf(home)?.task === TASK);
  });
  const first = sessionOf(home);
  // The person has chosen the shortest wait in Settings, and that the calculator is not work.
  const state = stateOf(home);
  const { settings } = savedState('xcalc') as { settings: object };
  putJson(home, 'state.json', { ...state, settings: { ...state.settings, ...settings } });

  // What a window is called can be private. This name must never be written down.
  const secret = `Diary-${randomUUID()}`;
  let work = { id: '' };
  await step('Opened again, it goes on where it was', async () => {
    popOut = await openPopOut(home);
    const terminal = await openApp('xterm', ['-geometry', '80x20+20+20', '-T', secret, '-e', 'sleep', '600'], secret, home.env);
    work = terminal;
    await untilStatus(home, 'focus');
    const now = sessionOf(home);
    check('it is the same session', now.startedAt === first.startedAt && now.task === TASK);
    await until('the pet is on screen', petWindow);
    takePicture('working');
  });

  await step('What it costs while somebody works', () => measure(popOut.pid, 20));
  await step('It is not connected to anything', () => checkOffline(popOut.pid));

  await step('Off to something else', async () => {
    const calculator = await openApp('xcalc', ['-geometry', '+60+80'], 'Calculator', home.env);
    await untilStatus(home, 'distracted');
    const pet = await until('the pet says something', bubble, 15);
    await until('"Take me back" is drawn', () => barIn(pet, 'brand', 250));
    check('it did not take the keyboard away', inFront() === calculator.id);
    await until('the nudge is counted', () => sessionOf(home)?.totalNudges >= 1);
    takePicture('nudge');
  });

  await step('"Take me back"', async () => {
    const pet = bubble();
    const button = pet && barIn(pet, 'brand', 250);
    if (!button) throw new Error('The button is gone');
    await click(button.x, button.y);
    await until('the work window is in front again', () => inFront() === work.id);
    await untilStatus(home, 'focus');
    await until('the pet has said what it had to say', () => !bubble(), 15);
    takePicture('back');
  });

  await step('The end', async () => {
    await quitPopOut(popOut);
    const { focusedMs } = sessionOf(home);
    check(`the time worked was counted (${Math.round(focusedMs / 1000)} s)`, focusedMs > 18_000 && focusedMs < 150_000);
    checkPrivate(home, ['state.json', 'session.json']);
    checkForgotten(secret, home);
  });
}, () => takePicture('failed'));

async function openFirstTime() {
  let popOut!: Awaited<ReturnType<typeof openPopOut>>;
  await step('The first time: a task, and start', async () => {
    popOut = await openPopOut(home);
    const field = await until('the page is drawn', () => {
      const win = mainWindow();
      return win && barIn(win, 'well', 600);
    });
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
    if (win) bringToFront(win);
  });
  return popOut;
}
