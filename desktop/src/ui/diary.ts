// The diary: how the week is going, what got done today and what takes you away.
import {
  daysInARow,
  entriesForDetour,
  OTHER_APP_KEY,
  OTHER_LEGACY_KEY,
  OTHER_SITE_KEY,
  presetTreats,
  teachPreset,
  todayList,
  weekOf,
  workedOnDay,
  type DiaryDay,
} from '../../../crates/popout-wasm/core.ts';
import { achievementsNow } from '../../../pets/achievements.ts';
import { isManual } from '../shared/platform.ts';
import type { Task } from '../shared/types.ts';
import { achievementsOf } from './achievements.ts';
import { app, aroundFeats, drawWith, lang, minutes, running, tr } from './app-state.ts';
import { askFirst, button, h, icon, iconButton, show } from './dom.ts';
import { form } from './home.ts';
import { forgetDiary, profileChanged, today } from './session.ts';

let weeksAgo = 0;

/** The day weeks start on where the person lives: 0 is Sunday. */
function firstDay(): number {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
}

/** Noon, so a change of the clock never moves it to another day. */
const asDate = (day: string) => new Date(`${day}T12:00:00`);

/** How many blocks fit in the jar of a day, and how many minutes each may stand for. */
const JAR = 22;
const BLOCK_MINUTES = [6, 10, 15, 20, 30, 60, 90];

function weekChart(days: DiaryDay[]): HTMLElement {
  const most = Math.max(...days.map((d) => d.minutes));
  const block = BLOCK_MINUTES.find((m) => most / m <= JAR) ?? BLOCK_MINUTES[BLOCK_MINUTES.length - 1];
  const short = new Intl.DateTimeFormat(lang(), { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(lang(), { weekday: 'long' });
  const told = days
    .filter((d) => d.when !== 'future')
    .map((d) => `${long.format(asDate(d.date))}: ${minutes(d.minutes)}`)
    .join(', ');
  return h(
    'figure',
    {},
    h(
      'div.week',
      { role: 'img', 'aria-label': told },
      days.map((d) =>
        h(
          d.when === 'today' ? 'div.today' : 'div',
          {},
          h('i', { style: `--m:${d.minutes ? Math.max(1, Math.min(JAR, Math.round(d.minutes / block))) : 0}` }),
          h('b', {}, d.when === 'future' ? '' : String(d.minutes)),
          short.format(asDate(d.date)),
        ),
      ),
    ),
    h('figcaption.small.muted', {}, tr('blockIs', { min: minutes(block) })),
  );
}

function doneToday(): HTMLElement {
  const spent = (t: Task) => Math.round(workedOnDay(t, today()) / 60_000);
  const tasks = todayList(app.state.tasks ?? [], today()).filter((t) => spent(t) > 0 || t.status === 'done');
  return h(
    'section',
    {},
    h('h2', {}, tr('today')),
    tasks.length
      ? h(
          'ul.log',
          {},
          tasks.map((t) =>
            h(
              'li',
              {},
              icon(t.status === 'done' ? 'check' : 'clock'),
              h('span.grow.cut', { title: t.text, dir: 'auto' }, t.text),
              spent(t) > 0 && h('span.muted', {}, minutes(spent(t))),
            ),
          ),
        )
      : h('p.muted', {}, tr('diaryToday')),
  );
}

/** Saved detours have fixed names for the "other" ones; here they are said in words. */
function detourName(name: string): string {
  if (name === OTHER_SITE_KEY) return tr('detourOtherSite');
  if (name === OTHER_APP_KEY) return tr('detourOtherApp');
  if (name === OTHER_LEGACY_KEY) return tr('detourOtherLegacy');
  return name;
}

/** The profile these buttons teach: the running session's, or the one picked to start. */
function teaching() {
  const { presets } = app.state.settings;
  const id = running()?.presetId ?? (form.presetId || app.state.lastPresetId);
  return presets.find((p) => p.id === id) ?? presets[0];
}

function detours(list: Array<{ name: string; count: number }>): HTMLElement {
  const preset = teaching();
  let taught = false;
  const rows = list.map(({ name, count }) => {
    const entries = entriesForDetour(name);
    const now = entries && presetTreats(preset, entries);
    const label = detourName(name);
    const teach = (as: 'allow' | 'block') =>
      h(
        'button.chip.tiny',
        {
          'aria-pressed': now === as,
          'aria-label': tr(as === 'allow' ? 'teachGood' : 'teachBad', { name: label, preset: preset.name }),
          'data-k': `${as}:${name}`,
          onclick: () => {
            if (!entries || now === as) return;
            const { settings } = app.state;
            settings.presets = settings.presets.map((p) => (p.id === preset.id ? teachPreset(p, entries, as) : p));
            void profileChanged();
          },
        },
        tr(as === 'allow' ? 'listGood' : 'listBad'),
      );
    if (entries) taught = true;
    return h(
      'li',
      {},
      h('span.grow', {}, h('b', {}, label), ' ', h('span.small.muted', {}, tr(count === 1 ? 'timeOnce' : 'times', { n: count }))),
      entries && h('span.row.chips', {}, teach('allow'), teach('block')),
    );
  });
  return h(
    'section',
    {},
    h('h2', {}, tr('detours')),
    rows.length ? h('ul.log', {}, rows) : h('p.muted', {}, tr(isManual() ? 'manualTimer' : 'detoursNone')),
    taught && h('p.small.muted', {}, tr('detoursHint', { preset: preset.name })),
  );
}

function drawDiary(): void {
  const now = Date.now();
  const { history } = app.state;
  const week = weekOf(history, now, weeksAgo, firstDay());
  const from = new Intl.DateTimeFormat(lang(), { day: 'numeric', month: 'long' }).format(asDate(week.days[0].date));
  const row = daysInARow(history, now);
  const go = (by: number) => () => {
    weeksAgo += by;
    drawDiary();
  };
  const time = minutes(week.minutes);
  show(
    'page',
    h(
      'div.row',
      {},
      h('h1.grow', {}, weeksAgo ? tr('weekFrom', { date: from, time }) : tr('weekNow', { time })),
      iconButton('back', tr('weekBefore'), go(1), 'tiny', { disabled: !week.older, 'data-k': 'week-' }),
      iconButton('next', tr('weekAfter'), go(-1), 'tiny', { disabled: weeksAgo === 0, 'data-k': 'week+' }),
    ),
    weeksAgo === 0 && row >= 2 && h('p.in-a-row', {}, icon('flame'), tr('inARow', { n: row })),
    weekChart(week.days),
    h('div.two.wide', {}, weeksAgo === 0 && doneToday(), detours(week.detours)),
    achievementsOf(achievementsNow(app.state.feats, aroundFeats(now)), { tr, minutes }),
    h(
      'div.line',
      {},
      icon('lock', true),
      h('span.grow', {}, h('b', {}, tr('diaryHere')), h('span.small.muted', {}, tr('diaryHereHint'))),
      button(
        'tiny',
        [icon('trash'), tr('diaryForget')],
        () =>
          askFirst(
            { title: tr('diaryForgetTitle'), text: tr('diaryForgetText'), yes: tr('diaryForget'), no: tr('keepIt') },
            () => {
              weeksAgo = 0;
              void forgetDiary();
            },
          ),
        { 'data-k': 'forget' },
      ),
    ),
  );
}

drawWith('diary', drawDiary);
