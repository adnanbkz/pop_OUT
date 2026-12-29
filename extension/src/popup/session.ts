// During a session, and after it: the clock, the way out, and "Did you finish it?".
import { button, h, icon } from '../../../desktop/src/ui/dom.ts';
import { coins } from '../../../desktop/src/ui/drawing.ts';
import { earnedIn } from '../../../pets/purse.ts';
import { creditableMs, FOREVER } from '../shared/engine';
import { presetLabel, type Key } from '../shared/i18n';
import { clock, statusReason } from '../shared/reason';
import type { Session } from '../shared/types';
import { app, lang, minutes, openSettings, send, tr } from '../ui/app';
import { line, scene } from './scene';
import { focusOn, popup, type Ending } from './state';

/** The minutes the background will count, up to now (so never the time the computer slept). */
const liveMs = (s: Session) => Math.min(s.goalMin * 60_000, s.focusedMs + creditableMs(s, Date.now()));

// ---------- During ----------

const WORDS: Partial<Record<Session['status'], Key>> = { distracted: 'homeAstray', paused: 'homePaused', idle: 'homeAway' };

/** What the pet does meanwhile. */
function clipFor(s: Session): string {
  if (s.status === 'distracted') return s.streakNudges > 0 && app.settings.tone !== 'soft' ? 'upset' : 'look';
  return { focus: 'work', paused: 'sit', idle: 'sleep', neutral: 'idle' }[s.status];
}

let clockText: HTMLElement | null = null;
let meter: HTMLElement | null = null;
let where: HTMLElement | null = null;

export function during(session: Session): HTMLElement[] {
  const paused = session.status === 'paused';
  const words = WORDS[session.status];
  clockText = h('strong.num.big');
  meter = h('div.meter', { role: 'progressbar', 'aria-label': tr('progress'), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i'));
  where = h('span');
  const drawn = [
    scene(
      session.status,
      () => (words ? tr(words) : line(session.focusedMs < 60_000 ? 'start' : 'working', { ...session, minutes: session.goalMin })),
      { live: clipFor(session) },
      h(
        'div.clock',
        { role: 'timer', 'aria-label': tr('timeLeft') },
        clockText,
        h('span.small', {}, paused ? tr('status_paused') : tr('leftOf', { min: session.goalMin })),
      ),
    ),
    h(
      'section.panel',
      {},
      h('h1', { title: session.task, dir: 'auto' }, h('span.cut2', {}, session.task)),
      // Only the question while it is asked: with everything else it would not fit in the window.
      ...(popup.stopping
        ? [askToStop(session)]
        : [
            session.status !== 'distracted' && meter, // it isn't moving, and the room goes to the way back
            h(session.status === 'focus' ? 'p.where.good' : 'p.where', {}, icon(ICON[session.status]), where),
            session.status === 'distracted' && allowRow(session.currentHost),
            controls(session, paused),
          ]),
    ),
  ];
  tick();
  return drawn.filter((el) => el instanceof HTMLElement);
}

const ICON = { focus: 'check', distracted: 'warn', paused: 'pause', idle: 'moon', neutral: 'clock' } as const;

/** Off the task on a site that does belong to it: one click says so, now or for good. */
function allowRow(host: string): HTMLElement | false {
  const preset = app.settings.presets.find((p) => p.id === app.session?.presetId);
  return (
    !!host &&
    h(
      'div.why',
      {},
      button('tiny', tr('itIsWork'), () => void send({ type: 'allow-host', host }), { 'data-k': 'allow' }),
      preset &&
        button('tiny', tr('alwaysAllowIn', { preset: presetLabel(preset, lang()) }), () => void send({ type: 'allow-host', host, toPreset: true }), {
          'data-k': 'always',
        }),
    )
  );
}

function controls(session: Session, paused: boolean): HTMLElement {
  return h(
    'div.why',
    {},
    paused
      ? button('main', [icon('play'), tr('resume')], () => void send({ type: 'resume' }), { 'data-k': 'pause' })
      : button('', [icon('pause'), tr('pause')], () => void send({ type: 'pause', minutes: null }), { 'data-k': 'pause' }),
    button('', [icon('cup'), tr('break5')], () => void send({ type: 'pause', minutes: 5 }), { 'data-k': 'break', disabled: paused }),
    button('good', [icon('check'), tr('finished')], () => void end({ kind: 'finished' }, session), { 'data-k': 'finished' }),
    button('plain', tr('stop'), () => ask(true), { 'data-k': 'stop' }),
  );
}

function ask(on: boolean): void {
  popup.stopping = on;
  popup.draw();
  focusOn(on ? 'keep' : 'stop');
}

async function end(how: Pick<Ending, 'kind' | 'reply'>, { task, presetId }: Session): Promise<void> {
  const now = app.session;
  if (!now) return;
  const ending: Ending = { ...how, task, presetId, focusedMs: liveMs(now), startedAt: now.startedAt };
  popup.stopping = false;
  popup.ending = ending;
  if (!(await send({ type: how.kind === 'finished' ? 'finish' : 'stop' }))) popup.ending = null;
  popup.draw();
  focusOn('ok');
}

/** Why, if they feel like saying it. It only chooses the pet's answer: it is not sent or kept anywhere. */
function askToStop(session: Session): HTMLElement {
  const stop = (reply: Key) => () => void end({ kind: 'stopped', reply }, session);
  return h(
    'div.col',
    { role: 'group', 'aria-label': tr('stopAsk') },
    h('p', {}, h('b', {}, tr('stopAsk')), ' ', h('span.muted', {}, tr('stopAskHint'))),
    button('good', tr('stopKeep'), () => ask(false), { 'data-k': 'keep' }),
    h(
      'div.why',
      {},
      button('tiny', tr('stopTired'), stop('replyTired')),
      button('tiny', tr('stopBusy'), stop('replyBusy')),
      button('tiny', tr('stopTooBig'), stop('replyTooBig')),
      button('tiny', tr('stopJust'), stop('replyJust')),
    ),
  );
}

/** Only the numbers: called once a second while they move. */
export function tick(): void {
  const { session } = app;
  if (!session || session.done || !clockText || !meter || !where) return;
  const goal = session.goalMin * 60_000;
  const live = liveMs(session);
  const done = live / goal;
  clockText.textContent = clock(goal - live);
  meter.style.setProperty('--done', done.toFixed(3));
  meter.setAttribute('aria-valuenow', String(Math.round(done * 100)));
  const why = statusReason(session, app.settings, popup.tabUrl, Date.now());
  if (where.textContent !== why) where.textContent = why;
}

/** Does anything on screen change every second? The clock, or the end of a break. */
export function counting(): boolean {
  const s = app.session;
  if (!s || s.done || popup.view !== 'today') return false;
  return s.status === 'focus' || (s.status === 'paused' && s.pausedUntil !== null && s.pausedUntil < FOREVER);
}

// ---------- After ----------

function saved(focusedMs: number): string {
  const min = Math.floor(focusedMs / 60_000);
  return min >= 1 ? tr('endSaved', { min: minutes(min) }) : tr('endTooShort');
}

/** The coins of the session, and the way to where they are spent. */
function earned(startedAt: number): HTMLElement | false {
  const n = earnedIn(app.purse, startedAt);
  const spend = () => void openSettings('play').then(() => window.close());
  return n > 0 && h('div.row', {}, h('p.earned', {}, coins(n, tr('playEarned', { n }), true)), button('tiny', tr('navPlay'), spend, { 'data-k': 'spend' }));
}

/** The time is up: did you finish it? */
export function finished(session: Session): HTMLElement[] {
  const answer = (what: 'yes' | 'almost' | 'later') => async () => {
    if (what === 'yes') popup.ending = { ...session, kind: 'finished' };
    if (!(await send({ type: 'answer-finish', answer: what }))) {
      popup.ending = null;
      popup.notices.set('start', { key: 'startFailed', warn: true });
    }
    popup.draw();
    focusOn(what === 'yes' ? 'ok' : 'task');
  };
  return [
    scene('done', () => line('done', session), { once: 'celebrate' }),
    h(
      'section.panel',
      {},
      h('h1', { dir: 'auto' }, tr('finishAsk', { task: session.task })),
      h(
        'p.muted',
        {},
        session.totalNudges ? tr('reminders', { n: session.totalNudges, m: session.comebacks ?? 0 }) : tr('noReminders'),
      ),
      earned(session.startedAt),
      button('good big', [icon('check', true), tr('finishYes')], () => void answer('yes')(), { 'data-k': 'yes' }),
      h(
        'div.why',
        {},
        button('', tr('finishAlmost'), () => void answer('almost')(), { 'data-k': 'almost' }),
        button('', tr('finishLater'), () => void answer('later')(), { 'data-k': 'notyet' }),
      ),
    ),
  ];
}

/** What is left to say after a session: thanks, or see you later. */
export function ended(end: Ending): HTMLElement[] {
  const done = end.kind === 'finished';
  const leave = () => {
    popup.ending = null;
    popup.draw();
    focusOn('task');
  };
  const again = async () => {
    popup.ending = null;
    if (!(await send({ type: 'start', presetId: end.presetId, task: end.task, goalMin: 10 }))) {
      popup.notices.set('start', { key: 'startFailed', warn: true });
    }
    popup.draw();
  };
  return [
    scene(
      `end:${end.kind}`,
      () => (done ? line(end.goalMin ? 'done' : 'finished', end) : end.reply ? tr(end.reply) : line('stopped', { ...end, focusedMin: Math.floor(end.focusedMs / 60_000) })),
      { once: done ? 'celebrate' : 'bye' },
    ),
    h(
      'section.panel',
      {},
      h('h1', { dir: 'auto' }, done ? tr('endDone', { task: end.task }) : tr('endStopped')),
      h('p.muted', {}, saved(end.focusedMs)),
      earned(end.startedAt),
      button('main big', tr('endOk'), leave, { 'data-k': 'ok' }),
      !done && button('', tr('endShort'), () => void again(), { 'data-k': 'short' }),
    ),
  ];
}
