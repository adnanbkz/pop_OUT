// The AppImage on its own: it brings its libraries, so what works for the package may not work for it.
// Run with POP_OUT=/path/to/pop_OUT.AppImage; it is unpacked to run, because a test computer has no FUSE.
import { basename } from 'node:path';
import {
  barIn, lookAround, mainWindow, openApp, openPopOut, petWindow, POP_OUT, quitPopOut, sessionOf, startDesktop, takePicture, untilStatus,
  type Running,
} from './linux.ts';
import { check, checkOffline, newHome, onlyOnATestComputer, putJson, savedSession, savedState, smoke, step, until } from './tools.ts';

onlyOnATestComputer();

const home = newHome();
home.env.APPIMAGE_EXTRACT_AND_RUN = '1';

await smoke('linux-appimage', 210, async () => {
  await startDesktop(home);
  let popOut: Running | undefined;
  await step('It opens', async () => {
    check(`it is an AppImage (${basename(POP_OUT)})`, POP_OUT.endsWith('.AppImage'));
    putJson(home, 'state.json', savedState('xcalc'));
    putJson(home, 'session.json', savedSession('Write the report', 'xcalc'));
    // Long, because it unpacks itself first.
    popOut = await openPopOut(home, 60);
  }, 'vital');
  await step('Its pages are drawn', async () => {
    await until('the one of the window', () => {
      const win = mainWindow();
      return win && barIn(win, 'card', 600);
    }, 20);
    await until('the pet is on screen', petWindow);
  });
  await step('Work', async () => {
    await openApp('xterm', ['-geometry', '80x20+20+20', '-T', 'Work', '-e', 'sleep', '600'], 'Work', home.env);
    await untilStatus(home, 'focus');
    takePicture('working');
  });
  await step('It is not connected to anything', () => checkOffline((popOut as Running).pid));
  await step('The end', async () => {
    await quitPopOut(popOut);
    check('the session waits on disk', sessionOf(home)?.task === 'Write the report');
  });
}, () => lookAround(home));
