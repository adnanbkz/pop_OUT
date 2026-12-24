// With the pet hidden, the desktop's own notifications say it. The test listens to the session's
// message bus, where they pass by, and looks at the picture of dunst showing one. With the settings of
// somebody who only wants to be told: the notification of Instant Shield stays until it is read.
import {
  bubble, calculator, hearNotifications, lastWordsStay, lookAround, openApp, openPopOut, petWindow, sessionOf, startDesktop,
  takePicture, untilStatus, wasAsked, windowNamed, type Running,
} from './linux.ts';
import {
  allPages, check, familyOf, hasEnded, newHome, onlyOnATestComputer, putJson, savedSession, savedState, signal, sleep, smoke, step, until,
} from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();

await smoke('linux-notification', 240, async () => {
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
  // The way it closes in linux-session.ts is the usual one. This is the other: nobody is left to say it but the desktop.
  await step('Its pages crash too many times: it closes, and says why', async () => {
    const { child, pid } = popOut as Running;
    const pages = () => allPages().filter((one) => familyOf(pid).includes(one));
    for (let time = 1; time <= 4; time += 1) {
      const old = pages();
      check(`its two windows are drawn, before crash ${time} (${old.join(', ')})`, old.length === 2);
      for (const one of old) signal(one, 'SIGKILL');
      if (time < 4) await until('new ones draw them', () => pages().length === 2 && !pages().some((one) => old.includes(one)), 15);
    }
    await until('pop_OUT closes', () => hasEnded(child), 15);
    await until('it said why, and that stays', () => lastWordsStay());
    check('the session is saved', sessionOf(home)?.task === TASK);
    await sleep(1);
    takePicture('gave-up');
  });
}, () => lookAround(home));
