// Today: the pet at home, the list of the day, and the one thing to do now (start, keep going or
// say how it went).
import {
  addTask,
  liveFocusedMs,
  MAX_TASK_TEXT,
  recapOf,
  removeTask,
  setTaskDone,
  todayList,
} from '../../../crates/popout-wasm/core.ts';
import { PetPlayer } from '../../../pets/player.ts';
import { earnedIn } from '../../../pets/purse.ts';
import { pickLine, type SharedPool, type VoicePool } from '../shared/brain.ts';
import type { Key } from '../shared/i18n.ts';
import { fmtClock } from '../shared/petsync.ts';
import { can, isManual } from '../shared/platform.ts';
import { playChime } from '../shared/sound.ts';
import { reasonToSpeak } from '../shared/speech.ts';
import type { AmbientSound, Session, Task } from '../shared/types.ts';
import { app, currentPet, draw, drawWith, isPressed, lang, minutes, persist, persistForgetting, purse, resolvedTheme, running, say, tr } from './app-state.ts';
import { clipFor, watchPlayer } from './bubbles.ts';
import { button, chips, fitDigits, h, icon, iconButton, openDialog, swap, typedNumber } from './dom.ts';
import { coins } from './drawing.ts';
import { openSection } from './play.ts';
import {
  allowForSession,
  answerFinish,
  endSession,
  leave,
  newId,
  playAmbient,
  startSession,
  statusWords,
  takeBreak,
  today,
  togglePause,
} from './session.ts';
import { shieldBusy } from './shield.ts';

/** What the form holds while the user has not started yet. */
export const form = { task: '', presetId: '', goalMin: 25 };
/** The user pressed "I'm stopping" and has not said yes yet. */
let stopping = false;

// ---------- The pet and its bubble ----------

const petEl = h('div.pet', { role: 'img' });
const player = watchPlayer(new PetPlayer(petEl));
petEl.onclick = () => petReacts();

/** The words in the bubble and what they were chosen for, so they don't change on every redraw. */
let speech = { why: '', text: '', lang: '' };

function speakAtHome(why: string, choose: () => string): string {
  if (speech.why !== why || speech.lang !== lang()) speech = { why, text: choose(), lang: lang() };
  return speech.text;
}

/** One caress: hearts, a word and back to what it was doing. */
export function petReacts(): void {
  const pet = currentPet();
  player.play(pet, 'pat', { back: true });
  playChime('back', app.state.settings.soundEnabled);
  const text = pickLine(lang(), pet.voice, 'pat', { task: app.session?.task ?? '' });
  if (!text) return;
  speech.text = text;
  const words = document.querySelector('#say');
  if (words) words.textContent = text;
}

function scene(why: string, words: string, clip: { live?: string; once?: string }, ...onTheWall: HTMLElement[]): HTMLElement {
  const pet = currentPet();
  petEl.setAttribute('aria-label', pet.name);
  const isNew = speech.why !== why;
  const text = speakAtHome(why, () => words);
  if (clip.live) player.live(pet, clip.live);
  if (clip.once && isNew) player.play(pet, clip.once, { back: Boolean(clip.live) });
  return h(
    'section.place.home-place',
    { style: `background-image:url(art/place-${resolvedTheme()}.png)` },
    onTheWall,
    h('div.home-pet', {}, h('p.bubble', { role: 'status', hidden: !text }, h('span', { id: 'say' }, text), h('i')), petEl),
  );
}

const line = (pool: SharedPool | VoicePool, vars: object = {}) => pickLine(lang(), currentPet().voice, pool, vars);

// ---------- The list of the day ----------

const list = () => todayList(app.state.tasks ?? [], today());

async function change(tasks: Task[], forgetting = false): Promise<void> {
  app.state.tasks = tasks;
  // A task taken off the list must not stay behind in the backup copy.
  await (forgetting ? persistForgetting() : persist());
  drawHome();
}

function taskRow(t: Task): HTMLElement {
  const done = t.status === 'done';
  const tasks = app.state.tasks ?? [];
  return h(
    'li',
    {},
    h(
      'button.tick',
      {
        role: 'checkbox',
        'aria-checked': done,
        'aria-label': tr('taskDone', { task: t.text }),
        'data-k': `tick:${t.id}`,
        onclick: () => {
          if (!done) player.play(currentPet(), 'cheer', { back: true });
          void change(setTaskDone(tasks, t.id, !done, Date.now()));
        },
      },
      done ? icon('check') : h('i.todo'),
    ),
    h(
      'button.what',
      {
        disabled: done,
        title: t.text,
        'data-k': `task:${t.id}`,
        onclick: () => {
          form.task = t.text;
          if (app.state.settings.presets.some((p) => p.id === t.presetId)) form.presetId = t.presetId as string;
          if (t.goalMin) form.goalMin = t.goalMin;
          drawHome(true);
          document.querySelector<HTMLElement>('[data-k="start"]')?.focus();
        },
      },
      h('span', { dir: 'auto' }, t.text),
    ),
    h('button.drop', { 'aria-label': tr('taskRemove', { task: t.text }), 'data-k': `drop:${t.id}`, onclick: () => void change(removeTask(tasks, t.id), true) }, icon('close')),
  );
}

function wallList(): HTMLElement {
  const tasks = list();
  return h(
    'section.note',
    { 'aria-label': tr('todayList') },
    h('h2', {}, tr('today')),
    tasks.length
      ? h('ul', { 'data-scroll': 'today' }, tasks.map(taskRow))
      : h('p.small.muted', {}, tr('todayEmpty')),
  );
}

async function keepForLater(): Promise<void> {
  const text = form.task.trim();
  if (!text) return;
  const added = addTask(app.state.tasks ?? [], { id: newId(), text }, today());
  if (!added) {
    say({ key: 'todayFull' });
    return;
  }
  form.task = '';
  await change(added.tasks);
  document.querySelector<HTMLElement>('[data-k="task"]')?.focus();
}

// ---------- Before starting ----------

function minutesDial(): HTMLElement {
  const set = (value: number) => {
    form.goalMin = Math.max(1, Math.min(600, Math.round(value) || 25));
    input.value = String(form.goalMin);
    fitDigits(input);
  };
  const step = (by: number) => set(by > 0 ? Math.floor(form.goalMin / 5) * 5 + 5 : Math.ceil(form.goalMin / 5) * 5 - 5);
  const input = h('input.num.big', {
    value: String(form.goalMin),
    inputMode: 'numeric',
    maxLength: 3,
    'aria-label': tr('minutesLabel'),
    'data-k': 'minutes',
    oninput: () => fitDigits(input),
    onchange: () => set(typedNumber(input.value)),
    onfocus: () => input.select(),
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1);
    },
  });
  fitDigits(input);
  return h(
    'div.dial',
    { role: 'group', 'aria-label': tr('minutesLabel') },
    iconButton('minus', tr('fewerMinutes'), () => step(-1), '', { 'data-k': 'min-' }),
    h('span.dial-face', {}, input, h('span', {}, tr('min'))),
    iconButton('plus', tr('moreMinutes'), () => step(1), '', { 'data-k': 'min+' }),
  );
}

function setup(): HTMLElement[] {
  const { settings } = app.state;
  if (!settings.presets.some((p) => p.id === form.presetId)) form.presetId = settings.presets[0].id;
  const input = h('input', {
    value: form.task,
    placeholder: tr('taskPlaceholder'),
    maxLength: MAX_TASK_TEXT,
    autocomplete: 'off',
    'data-k': 'task',
    oninput: () => {
      form.task = input.value;
    },
  });
  const start = (e: Event) => {
    e.preventDefault();
    if (!form.task.trim()) {
      input.focus();
      return;
    }
    const next = { task: form.task.trim(), presetId: form.presetId, goalMin: form.goalMin };
    form.task = '';
    void startSession(next);
  };
  return [
    scene('hello', line('hello'), { live: 'idle', once: 'wave' }, wallList()),
    h(
      'form.panel',
      { onsubmit: start },
      h(
        'div.row',
        {},
        h('label.field.big.grow', {}, icon('pencil', true), h('span.sr', {}, tr('taskPlaceholder')), input),
        iconButton('plus', tr('keepForLater'), () => void keepForLater(), 'tall', { 'data-k': 'later' }),
      ),
      h(
        'div.panel-row',
        {},
        minutesDial(),
        chips(
          tr('profile'),
          settings.presets.map((p) => ({ value: p.id, label: p.name })),
          form.presetId,
          (id) => {
            form.presetId = id;
            drawHome(true);
          },
        ),
        h('button.btn.main.big', { type: 'submit', disabled: shieldBusy(), 'data-k': 'start' }, icon('play', true), tr('start')),
      ),
      isManual() && h('p.small.muted', {}, tr('manualTimer')),
    ),
  ];
}

// ---------- During a session ----------

let clockText: HTMLElement | null = null;
let meter: HTMLElement | null = null;
let where: HTMLElement | null = null;

const WORDS: Partial<Record<Session['status'], Key>> = {
  distracted: 'homeAstray',
  paused: 'homePaused',
  idle: 'homeAway',
};

function during(session: Session): HTMLElement[] {
  const paused = session.status === 'paused';
  const key = WORDS[session.status];
  clockText = h('strong.num.big');
  meter = h('div.meter', { role: 'progressbar', 'aria-label': tr('progress'), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i'));
  where = h('span.where');
  const clock = h(
    'div.clock',
    { role: 'timer', 'aria-label': tr('timeLeft') },
    clockText,
    h('span', {}, paused ? tr('status_paused') : tr('leftOf', { min: session.goalMin })),
  );
  const why = reasonToSpeak(session.status, speech.why);
  const words = key ? tr(key) : line(session.focusedMs < 60_000 ? 'start' : 'working', { ...session, minutes: session.goalMin });
  return [
    scene(why, words, { live: session.status === 'neutral' ? 'work' : clipFor(session) }, clock),
    h(
      'section.panel',
      {},
      h('div.row', {}, h('h1.grow', { title: session.task, dir: 'auto' }, h('span.cut2', {}, session.task)), where),
      meter,
      stopping ? askToStop() : controls(paused),
    ),
  ];
}

function controls(paused: boolean): HTMLElement {
  return h(
    'div.row.wrap',
    {},
    button(paused ? 'main' : '', [icon(paused ? 'play' : 'pause'), tr(paused ? 'resume' : 'pause')], () => togglePause(!paused), { 'data-k': 'pause' }),
    !paused && button('', [icon('cup'), tr('break5')], () => takeBreak(), { 'data-k': 'break' }),
    iconButton(app.state.settings.ambientSound === 'off' ? 'quiet' : 'sound', tr('ambient'), ambientDialog, '', { 'data-k': 'ambient' }),
    h(
      'div.row.last',
      {},
      button('plain', tr('stop'), () => ask(true), { 'data-k': 'stop', disabled: shieldBusy() }),
      button('good', [icon('check'), tr('finished')], () => void endSession('finished'), { 'data-k': 'finished', disabled: shieldBusy() }),
    ),
  );
}

function ask(on: boolean): void {
  stopping = on;
  drawHome(true);
  document.querySelector<HTMLElement>(on ? '[data-k="keep"]' : '[data-k="stop"]')?.focus();
}

/** Why, if they feel like saying it. It only chooses the pet's answer: it is not kept anywhere. */
function askToStop(): HTMLElement {
  const stop = (reply: Key) => () => {
    stopping = false;
    void endSession('stopped', reply);
  };
  return h(
    'div.col',
    { role: 'group', 'aria-label': tr('stopAsk') },
    h('p', {}, h('b', {}, tr('stopAsk')), ' ', h('span.muted', {}, tr('stopAskHint'))),
    h(
      'div.row.wrap',
      {},
      button('good', tr('stopKeep'), () => ask(false), { 'data-k': 'keep' }),
      h('span.grow'),
      button('', tr('stopTired'), stop('replyTired')),
      button('', tr('stopBusy'), stop('replyBusy')),
      button('', tr('stopTooBig'), stop('replyTooBig')),
      button('', tr('stopJust'), stop('replyJust')),
    ),
  );
}

function ambientDialog(): void {
  const { settings } = app.state;
  const options: Array<{ value: AmbientSound; label: string }> = [
    { value: 'off', label: tr('ambientOff') },
    { value: 'rain', label: tr('ambientRain') },
    { value: 'brown', label: tr('ambientBrown') },
    { value: 'drone', label: tr('ambientDrone') },
  ];
  const box = h('div');
  const show = () =>
    swap(
      box,
      chips(tr('ambient'), options, settings.ambientSound, (kind) => {
        settings.ambientSound = kind;
        playAmbient();
        void persist();
        show();
        drawHome(true);
      }),
    );
  show();
  openDialog(tr('ambient'), tr('close'), box);
}

/** Once a second while the window is on screen: only the numbers change. */
export function tick(): void {
  const session = running();
  // One of the things it draws is a button.
  if (!session || isPressed()) return;
  const now = Date.now();
  const { settings } = app.state;
  const live = liveFocusedMs(session, now, settings.idleMinutes);
  const goal = session.goalMin * 60_000;
  const left = fmtClock(Math.max(0, goal - live));
  const mini = document.querySelector('#miniTime');
  if (mini) mini.textContent = left;
  if (!clockText || !meter || !where || app.view !== 'home') return;
  clockText.textContent = left;
  const done = Math.min(1, live / goal);
  meter.style.setProperty('--done', done.toFixed(3));
  meter.setAttribute('aria-valuenow', String(Math.round(done * 100)));
  drawWhere(where, session);
}

function drawWhere(el: HTMLElement, session: Session): void {
  const target = session.currentTarget;
  const key = `${session.status}|${target}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.classList.toggle('good', session.status === 'focus');
  if (session.status === 'focus' && !isManual()) el.replaceChildren(icon('check'), h('span.cut', {}, tr('whereWork', { target })));
  else if (session.status === 'distracted') {
    el.replaceChildren(
      icon('warn'),
      h('span.cut', {}, tr('whereAstray', { target })),
      button('tiny', tr('itIsWork'), () => allowForSession(target), { 'data-k': 'allow' }),
    );
  } else el.replaceChildren(h('span', {}, tr(statusWords(session))));
}

// ---------- After a session ----------

function story(session: Session): HTMLElement | null {
  const recap = recapOf(session.timeline);
  if (!recap) return null;
  const total = recap.parts.reduce((sum, part) => sum + part.ms, 0);
  return h(
    'div.story',
    { role: 'img', 'aria-label': tr('storyLabel', { on: recap.focusPct, off: recap.driftPct, away: recap.awayPct }) },
    recap.parts.map((part) => h(part.kind === 'focus' ? 'i' : `i.${part.kind === 'drift' ? 'off' : 'away'}`, { style: `flex:${Math.max(1, Math.round((part.ms / total) * 100))}` })),
  );
}

function howItWent(session: Session): string {
  const visits = Object.values(session.distractions).reduce((a, b) => a + b, 0);
  return visits ? tr('wentAway', { n: visits, min: minutes(Math.round(session.distractedMs / 60_000)) }) : tr('neverAway');
}

/** The coins of the session, and the way to where they are spent. */
function earned(n: number): HTMLElement | null {
  const spend = () => {
    openSection('food');
    app.view = 'play';
    draw();
  };
  return n > 0 ? h('div.row', {}, h('p.earned', {}, coins(n, tr('playEarned', { n }), true)), button('tiny', tr('navPlay'), spend, { 'data-k': 'spend' })) : null;
}

function finished(session: Session): HTMLElement[] {
  return [
    scene('done', line('done', session), { live: 'idle', once: 'celebrate' }),
    h(
      'section.panel',
      {},
      h('div', {}, h('h1', {}, tr('finishAsk', { task: session.task })), !isManual() && h('p.muted', {}, howItWent(session))),
      // Without seeing the apps nobody can say how it went.
      !isManual() && story(session),
      earned(earnedIn(purse(), session.startedAt)),
      h(
        'div.row.wrap',
        {},
        button('good big grow', [icon('check', true), tr('finishYes')], () => void answerFinish('yes'), { 'data-k': 'yes' }),
        button('big grow', tr('finishAlmost'), () => void answerFinish('almost'), { 'data-k': 'almost', disabled: shieldBusy() }),
        button('big grow', tr('finishLater'), () => void answerFinish('later'), { 'data-k': 'notyet' }),
      ),
    ),
  ];
}

function ended(): HTMLElement[] {
  const end = app.ending as NonNullable<typeof app.ending>;
  const min = Math.floor(end.focusedMs / 60_000);
  const done = end.kind === 'finished';
  const words = done ? line('finished', end) : end.reply ? tr(end.reply) : line('stopped', { ...end, focusedMin: min });
  const again = (goalMin: number) => () => void startSession({ task: end.task, presetId: end.presetId, goalMin }, true);
  return [
    scene(`end:${end.kind}`, words, { live: 'idle', once: done ? 'celebrate' : 'bye' }),
    h(
      'section.panel',
      {},
      h(
        'div',
        {},
        h('h1', {}, done ? tr('endDone', { task: end.task }) : tr('endStopped')),
        // Not saved yet: only how long it was. The strip above says the rest.
        h('p.muted', {}, min < 1 ? tr('endTooShort') : app.unsaved.length ? minutes(min) : tr('endSaved', { min: minutes(min) })),
      ),
      earned(end.coins),
      h(
        'div.row.wrap',
        {},
        button('main big', tr('endOk'), leave, { 'data-k': 'ok' }),
        !done && button('big', tr('endShort'), again(10), { 'data-k': 'short', disabled: shieldBusy() }),
      ),
    ),
  ];
}

// ---------- Drawing ----------

let lastDrawn = '';

/** Builds the page again only when it has something else to show; the clock is `tick`'s. */
export function drawHome(force = false): void {
  const { session, ending, state, compact } = app;
  const { settings } = state;
  if (app.view !== 'home' || compact) return;
  const view = document.getElementById('view') as HTMLElement;
  if (!running()) stopping = false;
  const key = JSON.stringify([
    settings.lang,
    resolvedTheme(),
    settings.petId,
    app.looks,
    settings.presets.map((p) => p.id + p.name),
    settings.ambientSound,
    can().sees,
    shieldBusy(),
    stopping,
    ending,
    session && [session.startedAt, session.done, session.done || session.status, session.goalMin],
    session ? null : [state.tasks, today()],
  ]);
  // Another view may have been here since the last time.
  if (force || key !== lastDrawn || view.className !== 'home') {
    lastDrawn = key;
    clockText = meter = where = null;
    const parts = session ? (session.done ? finished(session) : during(session)) : ending ? ended() : setup();
    view.className = 'home';
    swap(view, parts);
  }
  tick();
}

drawWith('home', drawHome);

/** The small window that stays in front. */
export function drawCompact(view: HTMLElement, big: () => void): void {
  const session = running();
  const paused = session?.status === 'paused';
  const over = app.session?.done ? app.session : null;
  player.live(currentPet(), clipFor(session));
  view.className = 'mini';
  swap(
    view,
    petEl,
    h(
      'div.grow',
      { 'data-tauri-drag-region': '' },
      h('strong.num', { id: 'miniTime', 'data-tauri-drag-region': '' }, session ? '' : fmtClock(over ? 0 : form.goalMin * 60_000)),
      over
        ? h('p.small.cut', { role: 'status', 'data-tauri-drag-region': '' }, tr('finishAsk', { task: over.task }))
        : h('p.small.cut', { 'data-tauri-drag-region': '', dir: 'auto' }, session?.task ?? tr('compactReady')),
    ),
    session && iconButton(paused ? 'play' : 'pause', tr(paused ? 'resume' : 'pause'), () => togglePause(!paused), 'tiny', { 'data-k': 'pause' }),
    iconButton('large', tr('expand'), big, 'tiny', { 'data-k': 'big' }),
  );
  tick();
}
