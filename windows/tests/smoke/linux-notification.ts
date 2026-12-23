// With the pet hidden, the desktop's own notifications say it. The test listens to the session's
// message bus, where they pass by, and looks at the picture of dunst showing one.
import {
  bubble, hearNotifications, openApp, openPopOut, petWindow, quitPopOut, sessionOf, startDesktop, takePicture, untilStatus, wasAsked,
} from './linux.ts';
import { check, newHome, onlyOnATestComputer, putJson, savedSession, savedState, sleep, smoke, step, until } from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();

await smoke('linux-notification', 90, async () => {
  await step('A session in progress, with the pet hidden', async () => {
    putJson(home, 'state.json', savedState('xcalc', { desktopPetEnabled: false }));
    putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
    await startDesktop(home);
    await hearNotifications(home.env);
  });
  const popOut = await openPopOut(home);
  await step('Off to something else', async () => {
    await openApp('xterm', ['-geometry', '80x20+20+20', '-T', 'Work', '-e', 'sleep', '600'], 'Work', home.env);
    await untilStatus(home, 'focus');
    check('the pet is not on screen', !petWindow());
    await openApp('xcalc', ['-geometry', '+60+80'], 'Calculator', home.env);
    await until('the desktop is asked to show a notification', () => wasAsked('Notify'), 20);
    await sleep(1);
    takePicture('notification');
    check('and the pet has not come out as well', !bubble());
    await until('the nudge is counted', () => sessionOf(home)?.totalNudges >= 1);
  });
  await step('Back at work', async () => {
    await openApp('xterm', ['-geometry', '80x20+20+20', '-T', 'Work again', '-e', 'sleep', '600'], 'Work again', home.env);
    await untilStatus(home, 'focus');
    await until('the notification is taken away', () => wasAsked('CloseNotification'));
    takePicture('taken-away');
  });
  await step('The end', () => quitPopOut(popOut));
}, () => takePicture('failed'));
