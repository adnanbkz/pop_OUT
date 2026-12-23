// The AppImage on its own: it brings its libraries, so what works for the package may not work for it.
// Run with POP_OUT=/path/to/pop_OUT.AppImage; it is unpacked to run, because a test computer has no FUSE.
import { basename } from 'node:path';
import { barIn, mainWindow, openApp, openPopOut, POP_OUT, quitPopOut, sessionOf, startDesktop, takePicture, untilStatus } from './linux.ts';
import { check, checkOffline, newHome, onlyOnATestComputer, putJson, savedSession, savedState, smoke, step, until } from './tools.ts';

onlyOnATestComputer();

const home = newHome();
home.env.APPIMAGE_EXTRACT_AND_RUN = '1';

await smoke('linux-appimage', 90, async () => {
  check(`it is an AppImage (${basename(POP_OUT)})`, POP_OUT.endsWith('.AppImage'));
  await step('It opens', async () => {
    putJson(home, 'state.json', savedState('xcalc'));
    putJson(home, 'session.json', savedSession('Write the report', 'xcalc'));
    await startDesktop(home);
    const popOut = await openPopOut(home, 40);
    await until('the page is drawn', () => {
      const win = mainWindow();
      return win && barIn(win, 'card', 600);
    });
    await openApp('xterm', ['-geometry', '80x20+20+20', '-T', 'Work', '-e', 'sleep', '600'], 'Work', home.env);
    await untilStatus(home, 'focus');
    takePicture('working');
    await checkOffline(popOut.pid);
    await quitPopOut(popOut);
    check('the session waits on disk', sessionOf(home)?.task === 'Write the report');
  });
}, () => takePicture('failed'));
