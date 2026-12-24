// The diary as the popup and Settings show it: a jar of blocks per day, and what got done today.
import { h, icon, iconButton } from '../../../windows/src/ui/dom.ts';
import { daysInARow, firstDayOfWeek, weekOf, type DiaryDay } from '../shared/diary';
import { dayKey } from '../shared/stats';
import { todayList, workedOnDay, type Task } from '../shared/today';
import { app, lang, minutes, tr } from './app';

let weeksAgo = 0;

/** Noon, so a change of the clock never moves it to another day. */
const asDate = (day: string) => new Date(`${day}T12:00:00`);

/** How many blocks fit in the jar of a day, and how many minutes each may stand for. */
const JAR = 22;
const BLOCK_MINUTES = [6, 10, 15, 20, 30, 60, 90];

function chart(days: DiaryDay[]): HTMLElement {
  const most = Math.max(...days.map((d) => d.minutes));
  const block = BLOCK_MINUTES.find((m) => most / m <= JAR) ?? BLOCK_MINUTES[BLOCK_MINUTES.length - 1];
  const short = new Intl.DateTimeFormat(lang(), { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(lang(), { weekday: 'long' });
  const blocks = (d: DiaryDay) => (d.minutes ? Math.max(1, Math.min(JAR, Math.round(d.minutes / block))) : 0);
  // Screen readers get the whole week as one sentence instead of seven pictures.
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
          h('i', { style: `--m:${blocks(d)}` }),
          h('b', {}, d.when === 'future' ? '' : String(d.minutes)),
          short.format(asDate(d.date)),
        ),
      ),
    ),
    h('figcaption.small.muted', {}, tr('blockIs', { min: minutes(block) })),
  );
}

function doneToday(): HTMLElement {
  const today = dayKey(Date.now());
  const spent = (task: Task) => Math.round(workedOnDay(task, today) / 60_000);
  const tasks = todayList(app.tasks, today, dayKey).filter((task) => spent(task) > 0 || task.status === 'done');
  return h(
    'section',
    {},
    h('h2', {}, tr('today')),
    tasks.length
      ? h(
          'ul.log',
          {},
          tasks.map((task) =>
            h(
              'li',
              {},
              icon(task.status === 'done' ? 'check' : 'clock'),
              h('span.grow.cut', { title: task.text, dir: 'auto' }, task.text),
              spent(task) > 0 && h('span.muted', {}, minutes(spent(task))),
            ),
          ),
        )
      : h('p.muted', {}, tr('diaryToday')),
  );
}

/** The whole of it but the title of the page. `draw` draws the page again. */
export function week(draw: () => void): Array<HTMLElement | false> {
  const now = Date.now();
  const data = weekOf(app.totals, now, weeksAgo, firstDayOfWeek());
  const from = new Intl.DateTimeFormat(lang(), { day: 'numeric', month: 'long' }).format(asDate(data.days[0].date));
  const row = daysInARow(app.totals, now);
  const go = (by: number) => () => {
    weeksAgo += by;
    draw();
  };
  const time = minutes(data.minutes);
  return [
    h(
      'div.row',
      {},
      h('h1.grow', {}, weeksAgo ? tr('weekFrom', { date: from, time }) : tr('weekNow', { time })),
      iconButton('back', tr('weekBefore'), go(1), 'tiny', { disabled: !data.older, 'data-k': 'week-' }),
      iconButton('next', tr('weekAfter'), go(-1), 'tiny', { disabled: weeksAgo === 0, 'data-k': 'week+' }),
    ),
    weeksAgo === 0 && row >= 2 && h('p.in-a-row', {}, icon('flame'), tr('inARow', { n: row })),
    chart(data.days),
    data.nudges > 0 && h('p.small.muted', {}, tr('reminders', { n: data.nudges, m: data.comebacks })),
    weeksAgo === 0 && doneToday(),
  ];
}

/** After deleting the diary there is no earlier week to look at. */
export function backToThisWeek(): void {
  weeksAgo = 0;
}

