// With the pet hidden, the desktop's own notifications say it. The test listens to the session's
// message bus, where they pass by, and looks at the picture of dunst showing one. With the settings of
// somebody who only wants to be told: the notification of Instant Shield stays until it is read.
import {
  bubble, calculator, hearNotifications, lookAround, openApp, openPopOut, petWindow, quitPopOut, sessionOf, startDesktop, takePicture,
  untilStatus, wasAsked, windowNamed, type Running,
} from './linux.ts';
import { check, newHome, onlyOnATestComputer, putJson, savedSession, savedState, sleep, smoke, step, until } from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();

await smoke('linux-notification', 180, async () => {
  await startDesktop(home);
  await step('The test can hear what is asked of the notifications', () => hearNotifications(home.env), 'vital');
  let popOut: Running | undefined;
  await step('A session in progress, with the pet hidden', async () => {
    putJson(home, 'state.json', savedState('xcalc', { desktopPetEnabled: false, blockMode: 'nudge' }));
    putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
    popOut = await openPopOut(home);
  }, 'vital');
  await step('Work', async () => {
    await openApp('xterm', ['-geometry', '80x20+20+20', '-T', 'Work', '-e', 'sleep', '600'], () => windowNamed('Work'), home.env);
    await untilStatus(home, 'focus');
    check('the pet is not on screen', !petWindow());
  });
  await step('Off to something else', async () => {
    await openApp('xcalc', ['-geometry', '+60+80'], calculator, home.env);
    await until('the desktop is asked to show a notification', () => wasAsked('Notify'), 20);
    await sleep(1);
    takePicture('notification');
    check('and the pet has not come out as well', !bubble());
    await until('the nudge is counted', () => sessionOf(home)?.totalNudges >= 1);
  });
  await step('Back at work', async () => {
    await openApp('xterm', ['-geometry', '80x20+20+20', '-T', 'Work again', '-e', 'sleep', '600'], () => windowNamed('Work again'), home.env);
    await untilStatus(home, 'focus');
    await until('the notification is taken away', () => wasAsked('CloseNotification'));
    takePicture('taken-away');
  });
  await step('The end', () => quitPopOut(popOut));
}, () => lookAround(home));
