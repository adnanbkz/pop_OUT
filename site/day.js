// The list of the day: pick a task, the time goes by, and the pet asks if you finished.

const day = {
  /** A task is a text of the page (key) or something the visitor wrote (own). */
  tasks: [{ key: 'task' }, { key: 'taskTwo' }, { key: 'taskThree' }],
  now: null,
  minutes: 0,
  left: 0,
  asking: false,
  says: null,
};
/** The example week in minutes, from Monday. Today is Thursday. */
const WEEK = [50, 75, 25, 25, null, null, null];
const TODAY = 3;
const MONDAY = new Date(2024, 0, 1);

const buddy = new Companion($('dayPet'));
company.push(buddy);
let daySeen = false;
let dayTicking;

const taskText = (task) => task.own ?? tr(task.key);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function drawIcon(n) {
  const icon = el('span', 'i');
  icon.style.setProperty('--n', n);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function drawList() {
  const focused = $('dayList').contains(document.activeElement) ? document.activeElement.dataset.at : null;
  $('dayList').replaceChildren(...day.tasks.map((task, i) => {
    const row = el('li', task.done ? 'is-done' : '');
    const button = el('button', 'what');
    button.type = 'button';
    button.dataset.at = i;
    button.setAttribute('aria-pressed', String(Boolean(task.done)));
    button.append(task.done ? drawIcon(9) : el('span', 'todo'), el('span', '', taskText(task)));
    button.addEventListener('click', () => {
      task.done = !task.done;
      if (task.done) buddy.does('cheer');
      drawList();
      suggest();
    });
    row.append(button);
    return row;
  }));
  if (focused !== null) $('dayList').querySelector(`[data-at="${focused}"]`)?.focus();
}

/** The box offers the first thing that is still to do. */
function suggest() {
  const input = $('dayInput');
  if (input.value && input.value !== input.dataset.offered) return;
  const first = day.tasks.find((t) => !t.done);
  input.value = input.dataset.offered = first ? taskText(first) : '';
}

function drawWeek() {
  const name = new Intl.DateTimeFormat(currentLang, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(currentLang, { weekday: 'long' });
  const date = (i) => new Date(MONDAY.getFullYear(), 0, MONDAY.getDate() + i);
  $('dayWeek').replaceChildren(...WEEK.map((minutes, i) => {
    const column = el('div', i === TODAY ? 'today' : '');
    const jar = el('i');
    jar.style.setProperty('--m', Math.round((minutes ?? 0) / 10));
    column.append(jar, el('b', '', minutes === null ? '' : String(minutes)), name.format(date(i)));
    return column;
  }));
  const told = WEEK.map((minutes, i) => minutes !== null && `${long.format(date(i))} ${minutes}`).filter(Boolean).join(', ');
  $('dayWeek').setAttribute('aria-label', `${tr('labelWeek')}: ${told}`);
}

function talk(text) {
  day.says = text;
  $('dayBubble').hidden = !text;
  if (text) $('daySays').textContent = text();
}

/** Which part of the window is on: the list, the clock or the question. */
function drawDay() {
  $('dayNote').hidden = Boolean(day.now);
  $('dayClock').hidden = !day.now;
  $('dayForm').hidden = day.asking;
  $('dayAsk').hidden = !day.asking;
  for (const control of $('dayForm').elements) control.disabled = Boolean(day.now) && !day.asking;
  if (!day.now) return;
  $('dayTask').textContent = taskText(day.now);
  $('dayTimer').textContent = clockText(day.left * 60);
  $('dayClock').querySelector('.meter').style.setProperty('--done', 1 - day.left / day.minutes);
}

/** Here a minute takes a moment, and none goes by while nobody looks. */
function runDay() {
  clearTimeout(dayTicking);
  if (!daySeen || !day.now || day.asking) return;
  dayTicking = setTimeout(() => {
    day.left -= 1;
    if (!day.left) {
      day.asking = true;
      buddy.rest('curious');
      talk(() => tr('finishAsk', { task: taskText(day.now) }));
    }
    drawDay();
    if (day.asking && withKeyboard) $('dayAsk').querySelector('button').focus();
    runDay();
  }, 160);
}

function work(task, minutes) {
  day.now = task;
  day.minutes = day.left = minutes;
  day.asking = false;
  buddy.rest('work');
  drawDay();
  runDay();
}

/** The task written in the box: one of the list, or a new one. */
function written() {
  const text = $('dayInput').value.trim();
  if (!text) return null;
  const known = day.tasks.find((t) => taskText(t) === text);
  if (known) return known;
  const task = { own: text };
  day.tasks.push(task);
  drawList();
  return task;
}

$('dayForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const task = written();
  if (!task) return $('dayInput').focus();
  task.done = false;
  const which = lastSaid.start ?? -1;
  talk(() => sameLine('start', which, { task: taskText(task), minutes: 25 }));
  work(task, 25);
});

$('dayAdd').addEventListener('click', () => {
  written();
  $('dayInput').value = $('dayInput').dataset.offered = '';
  $('dayInput').focus();
});

$('dayAsk').addEventListener('click', (e) => {
  const { answer } = e.target.closest('button')?.dataset ?? {};
  if (!answer) return;
  const task = day.now;
  WEEK[TODAY] = Math.min(220, WEEK[TODAY] + day.minutes);
  drawWeek();
  if (answer === 'almost') {
    talk(() => tr('sayAlmost'));
    work(task, 10);
    return;
  }
  task.done = answer === 'yes';
  day.now = null;
  day.asking = false;
  buddy.rest('idle');
  buddy.does(task.done ? 'celebrate' : 'stretch');
  const which = lastSaid.done ?? -1;
  talk(task.done ? () => sameLine('done', which, { task: taskText(task), goalMin: day.minutes }) : () => tr('sayLater'));
  drawList();
  $('dayInput').value = '';
  suggest();
  drawDay();
  if (withKeyboard) $('dayInput').focus();
});

whileSeen($('day'), (seen) => {
  daySeen = seen;
  runDay();
});
onLang.push(() => {
  drawList();
  drawWeek();
  suggest();
  drawDay();
  talk(day.says);
});
