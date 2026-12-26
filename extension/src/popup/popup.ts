// The toolbar popup: the pet, the task of now and the diary of the week. It redraws when something
// saved changes, and once a second only while the clock is moving.
import { isAchievement } from '../../../pets/achievements.ts';
import { countOf, newsOf } from '../../../desktop/src/ui/achievements.ts';
import { button, h, icon, iconButton, ignoreSecondClicks, swap, type IconName } from '../../../desktop/src/ui/dom.ts';
import type { Key } from '../shared/i18n';
import { incognitoTipKey } from '../shared/incognito';
import { getPet, ourPets } from '../shared/petstore';
import { getNote, setNote } from '../shared/storage';
import { achievements, app, openPage, openSettings, send, tr, type View } from '../ui/app';
import { settlePets } from '../ui/pet';
import { week } from '../ui/week';
import { counting, during, ended, finished, tick } from './session';
import { setup } from './setup';
import { focusOn, popup, type Notice } from './state';

const $ = (id: string) => document.getElementById(id) as HTMLElement;

// ---------- The tabs ----------

const TABS: Array<{ icon: IconName; key: Key; view?: 'today' | 'diary'; page?: View }> = [
  { icon: 'home', key: 'navHome', view: 'today' },
  { icon: 'paw', key: 'navPets', page: 'pets' },
  { icon: 'shield', key: 'navPresets', page: 'profiles' },
  { icon: 'diary', key: 'navDiary', view: 'diary' },
  { icon: 'gear', key: 'navSettings', page: 'settings' },
];

function openTab({ view, page }: (typeof TABS)[number]): void {
  if (page) {
    void openSettings(page).then(() => window.close());
    return;
  }
  popup.view = view ?? 'today';
  draw();
}

function tabs(): HTMLElement[] {
  return TABS.map((tab) =>
    h(
      'button',
      { 'aria-current': tab.view === popup.view ? 'page' : null, 'data-k': `tab:${tab.key}`, onclick: () => openTab(tab) },
      icon(tab.icon),
      h('span', {}, tr(tab.key)),
    ),
  );
}

// ---------- What needs to be read first ----------

let petCount = 0;

function strip([name, notice]: [string, Notice]): HTMLElement {
  const { key, vars, warn, close, action } = notice;
  return h(
    warn ? 'section.strip.warn' : 'section.strip',
    { role: warn ? 'alert' : 'status', 'data-notice': name },
    h('p.grow', {}, tr(key, { n: petCount, name: popup.pet.name, ...vars })),
    action && h('button.btn.tiny', { onclick: action.run }, tr(action.label)),
    close &&
      iconButton('close', tr('close'), () => {
        popup.notices.delete(name);
        close();
        draw();
      }, 'tiny plain'),
  );
}

/** The pet changed at the end of a session, which can happen with the popup open. */
async function readEvolved(): Promise<void> {
  if ((await getNote('evolved')) !== app.settings.petId) popup.notices.delete('evolved');
  else {
    const close = () => void setNote('evolved', undefined);
    popup.notices.set('evolved', { key: 'petEvolved', close, action: { label: 'petEvolvedSee', run: () => (close(), openTab(TABS[1])) } });
  }
}

const seeFeats = () => openTab({ icon: 'diary', key: 'navDiary', page: 'diary' });

async function readNewFeats(): Promise<void> {
  const saved = await getNote('newFeats');
  const won = Array.isArray(saved) ? saved.filter(isAchievement) : [];
  if (!won.length) popup.notices.delete('feats');
  else {
    const close = () => void setNote('newFeats', undefined);
    popup.notices.set('feats', { ...newsOf(won, { tr }), close, action: { label: 'featsSee', run: () => (close(), seeFeats()) } });
  }
}

async function readNotices(): Promise<void> {
  await readEvolved();
  await readNewFeats();
  const { notices } = popup;
  // Firefox (and sometimes Safari) ask for access to websites separately.
  if (!(await chrome.permissions.contains({ origins: ['<all_urls>'] }))) notices.set('access', { key: 'needPermission', warn: true });
  if (await getNote('petNews')) {
    petCount = (await ourPets()).length;
    const close = () => void setNote('petNews', undefined);
    notices.set('news', { key: 'newPets', close, action: { label: 'newPetsSee', run: () => (close(), openTab(TABS[1])) } });
  }
  // Incognito windows are invisible to extensions unless the user allows them.
  const tip = (await getNote('incognitoTipHidden')) ? null : await incognitoTipKey();
  if (tip) notices.set('incognito', { key: tip, close: () => void setNote('incognitoTipHidden', true) });
}

/** One at a time, the most important first: there isn't much room. */
function strips(): HTMLElement[] {
  if (app.session && !app.session.done) return [];
  const first = ['start', 'access', 'evolved', 'feats', 'news', 'incognito'].map((name) => [name, popup.notices.get(name)] as const).find(([, n]) => n);
  return first ? [strip(first as [string, Notice])] : [];
}

// ---------- Drawing ----------

/** They are all in Settings, where there is room. */
function featsLine(): HTMLElement {
  return h(
    'div.line',
    {},
    icon('star', true),
    h('span.grow', {}, h('b', {}, tr('feats')), h('span.small.muted', {}, countOf(achievements(), { tr }))),
    button('tiny', tr('featsSee'), seeFeats, { 'data-k': 'feats' }),
  );
}

function content(): Array<HTMLElement | false> {
  const { session } = app;
  if (popup.view === 'diary') return [...week(draw), featsLine()];
  if (popup.ending && (!session || session.done)) return ended(popup.ending);
  if (!session) return setup();
  return session.done ? finished(session) : during(session);
}

let clockTimer: number | undefined;

/** The one-second clock starts and stops with what is on screen. */
function syncClock(): void {
  const wanted = counting() && !document.hidden;
  if (wanted === (clockTimer !== undefined)) return;
  clearInterval(clockTimer);
  clockTimer = wanted ? window.setInterval(tick, 1000) : undefined;
  if (wanted) tick();
}

/** Browsers show no more of a popup than this. */
const MAX_HEIGHT = 600;

function draw(): void {
  if (!app.session || app.session.done) popup.stopping = false;
  const view = $('view');
  view.className = popup.view === 'diary' ? 'page' : '';
  swap($('strips'), strips());
  swap(view, content());
  const nav = $('tabs');
  nav.setAttribute('aria-label', tr('navMain'));
  swap(nav, tabs());
  // With long words it would not all fit in the window, and the tabs would cover the last buttons:
  // the pet takes a step back.
  if (popup.view !== 'diary') view.classList.toggle('tight', document.documentElement.scrollHeight > MAX_HEIGHT);
  settlePets();
  syncClock();
}
popup.draw = draw;

async function readTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  popup.tabUrl = tab?.url ?? '';
}

async function init(): Promise<void> {
  ignoreSecondClicks();
  void send({ type: 'drop-old' });
  await openPage(async () => {
    popup.pet = await getPet(app.settings.petId);
    await readEvolved();
    await readNewFeats();
    await readTab(); // the status changed: the page may have too
    draw();
  });
  popup.pet = await getPet(app.settings.petId);
  await readTab();
  const [preset, goal] = await Promise.all([getNote<string>('lastPreset'), getNote<number>('lastGoal')]);
  if (typeof preset === 'string') popup.form.presetId = preset;
  if (typeof goal === 'number' && goal >= 1 && goal <= 600) popup.form.goalMin = Math.round(goal);
  await readNotices();
  draw();
  // So you can type right away.
  if (!app.session) focusOn('task');
  document.addEventListener('visibilitychange', syncClock);
}

void init();
