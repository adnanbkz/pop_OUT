// Before a session: the list of the day, and the one thing to do now.
import { fitDigits, h, icon, iconButton, typedNumber } from '../../../desktop/src/ui/dom.ts';
import { drawing } from '../../../desktop/src/ui/drawing.ts';
import { COIN } from '../../../pets/wardrobe.ts';
import { presetLabel } from '../shared/i18n';
import { dayKey } from '../shared/stats';
import { setNote } from '../shared/storage';
import { MAX_TASK_TEXT, todayList, type Task } from '../shared/today';
import { app, lang, openSettings, send, tr } from '../ui/app';
import { cheer, line, scene } from './scene';
import { focusOn, popup } from './state';

function taskRow(task: Task): HTMLElement {
  const done = task.status === 'done';
  const { form } = popup;
  return h(
    'li',
    {},
    h(
      'button.tick',
      {
        role: 'checkbox',
        'aria-checked': done,
        'aria-label': tr('taskDone', { task: task.text }),
        'data-k': `tick:${task.id}`,
        onclick: () => {
          if (!done) cheer();
          void send({ type: 'task-done', id: task.id, done: !done });
        },
      },
      done ? icon('check') : h('i.todo'),
    ),
    h(
      'button.what',
      {
        disabled: done,
        title: task.text,
        'data-k': `task:${task.id}`,
        onclick: () => {
          form.task = task.text;
          if (app.settings.presets.some((p) => p.id === task.presetId)) form.presetId = task.presetId as string;
          if (task.goalMin) form.goalMin = task.goalMin;
          popup.draw();
          focusOn('start');
        },
      },
      h('span', { dir: 'auto' }, task.text),
    ),
    h(
      'button.drop',
      { 'aria-label': tr('taskRemove', { task: task.text }), 'data-k': `drop:${task.id}`, onclick: () => void send({ type: 'task-remove', id: task.id }) },
      icon('close'),
    ),
  );
}

/** The coins, on the wall: the way to the food, the clothes and the games. */
function purse(): HTMLElement {
  const n = app.purse.coins;
  const label = `${tr('navPlay')}. ${tr('playCoins', { n })}`;
  const open = () => void openSettings('play').then(() => window.close());
  return h('button.coins', { 'aria-label': label, title: label, 'data-k': 'coins', onclick: open }, drawing(COIN), h('b.num', {}, String(n)));
}

function wallList(): HTMLElement {
  const tasks = todayList(app.tasks, dayKey(Date.now()), dayKey);
  return h(
    'section.note',
    { 'aria-label': tr('todayList') },
    h('h2', {}, tr('today')),
    tasks.length ? h('ul', { 'data-scroll': 'today' }, tasks.map(taskRow)) : h('p.small.muted', {}, tr('todayEmpty')),
  );
}

async function keepForLater(): Promise<void> {
  const { form } = popup;
  const text = form.task.trim();
  if (!text) return focusOn('task');
  const kept = await send({ type: 'task-add', text });
  if (kept) form.task = '';
  if (kept) popup.notices.delete('start');
  else popup.notices.set('start', { key: 'todayFull', warn: true });
  popup.draw();
  focusOn('task');
}

function minutesDial(): HTMLElement {
  const { form } = popup;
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
    iconButton('minus', tr('fewerMinutes'), () => step(-1), 'tiny', { 'data-k': 'min-' }),
    h('span.dial-face', {}, input, h('span', {}, tr('min'))),
    iconButton('plus', tr('moreMinutes'), () => step(1), 'tiny', { 'data-k': 'min+' }),
  );
}

async function begin(): Promise<void> {
  const { form } = popup;
  // Must be the first call in the click handler (no await before it), or Firefox won't show its
  // prompt. If access is already granted it just returns true.
  const granted = await chrome.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
  if (granted) popup.notices.delete('access');
  await setNote('lastPreset', form.presetId);
  await setNote('lastGoal', form.goalMin);
  const started = await send({ type: 'start', presetId: form.presetId, task: form.task.trim(), goalMin: form.goalMin });
  if (started) form.task = '';
  if (started) popup.notices.delete('start');
  else popup.notices.set('start', { key: 'startFailed', warn: true });
  popup.draw();
}

export function setup(): HTMLElement[] {
  const { form } = popup;
  const { presets } = app.settings;
  // The last one may have been deleted in Settings: pick the first instead of an empty field.
  if (!presets.some((p) => p.id === form.presetId)) form.presetId = presets[0].id;
  const task = h('input', {
    value: form.task,
    placeholder: tr('taskPlaceholder'),
    maxLength: MAX_TASK_TEXT,
    autocomplete: 'off',
    dir: 'auto',
    'data-k': 'task',
    oninput: () => {
      form.task = task.value;
    },
  });
  const profile = h(
    'select',
    { 'data-k': 'profile', onchange: () => (form.presetId = profile.value) },
    presets.map((p) => h('option', { value: p.id, selected: p.id === form.presetId }, presetLabel(p, lang()))),
  );
  return [
    scene('hello', () => line('hello'), { once: 'wave' }, purse(), wallList()),
    h(
      'form.panel',
      {
        onsubmit: (e: Event) => {
          e.preventDefault();
          if (form.task.trim()) void begin();
          else task.focus();
        },
      },
      h(
        'div.row',
        {},
        h('label.field.big.grow', {}, h('span.sr', {}, tr('taskPlaceholder')), task),
        iconButton('plus', tr('keepForLater'), () => void keepForLater(), 'tall', { 'data-k': 'later' }),
      ),
      h('div.start-row', {}, minutesDial(), h('label.field', {}, h('span.sr', {}, tr('profile')), profile)),
      h('button.btn.main.big', { type: 'submit', 'data-k': 'start' }, icon('play', true), tr('start')),
    ),
  ];
}

