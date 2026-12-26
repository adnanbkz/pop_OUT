// The Settings tab: the bar with its sections, and the welcome of the first time.
import { button, h, icon, iconButton, ignoreSecondClicks, swap, type IconName } from '../../../desktop/src/ui/dom.ts';
import type { Key } from '../shared/i18n';
import { boardExists } from '../shared/board';
import { accountsExist } from '../shared/server';
import { getNote, setNote } from '../shared/storage';
import { openPage, tr, type View } from '../ui/app';
import { settlePets } from '../ui/pet';
import { drawAccount, leaveAccount, readAccount } from './account';
import { drawDiary } from './diary';
import { drawFriends, leaveFriends, readFriends } from './friends';
import { drawPets, readPets } from './pets';
import { drawProfiles } from './profiles';
import { drawSettings, tryPet } from './settings';

const TABS: Array<{ view: View; icon: IconName; key: Key; draw: () => void }> = [
  { view: 'pets', icon: 'paw', key: 'navPets', draw: drawPets },
  { view: 'profiles', icon: 'shield', key: 'navPresets', draw: drawProfiles },
  { view: 'diary', icon: 'diary', key: 'navDiary', draw: () => drawDiary(draw) },
  ...(boardExists() ? [{ view: 'friends', icon: 'star', key: 'navFriends', draw: () => drawFriends(draw) } as const] : []),
  { view: 'settings', icon: 'gear', key: 'navSettings', draw: drawSettings },
];

/** Opened from the diary and from Settings, and not in the bar: most people never need it. */
const ACCOUNT = { view: 'account', key: 'accountTitle', draw: () => drawAccount(draw) } as const;

const byId = (id: string) => document.getElementById(id) as HTMLElement;

/** The section is in the address, so the popup can open one and the Back button works. */
const current = () => (accountsExist() && location.hash === '#account' ? ACCOUNT : currentTab());
const currentTab = () => TABS.find((tab) => `#${tab.view}` === location.hash) ?? TABS[0];

let welcome = false;

/** The first time: what to do before the first session. Hidden for good once it is closed. */
function welcomeCard(): HTMLElement {
  const steps: Key[] = ['welcomePin', 'welcomeLists', 'welcomeTest', 'welcomeStart'];
  return h(
    'section.strip',
    {},
    h(
      'div.welcome.grow',
      {},
      h('h2', {}, tr('welcomeTitle')),
      h('ol', {}, steps.map((key, at) => h('li', {}, h('b', { 'aria-hidden': 'true' }, String(at + 1)), h('span', {}, tr(key))))),
      h(
        'div.row.wrap',
        {},
        button('main', tr('gotIt'), closeWelcome, { 'data-k': 'got-it' }),
        button('', tr('toneTry'), () => void tryPet(), { 'data-k': 'welcome-try' }),
      ),
    ),
    iconButton('close', tr('close'), closeWelcome, 'tiny plain'),
  );
}

function closeWelcome(): void {
  welcome = false;
  void setNote('welcomed', true);
  draw();
  document.querySelector<HTMLElement>('.tab[aria-current="page"]')?.focus();
}

function draw(): void {
  const now = current();
  document.title = `${tr(now.key)} · pop_OUT`;
  swap(
    byId('bar'),
    h('span.logo', {}, 'pop', h('b', {}, '_'), 'OUT'),
    h(
      'nav.tabs',
      { 'aria-label': tr('navMain') },
      TABS.map((tab) =>
        h(
          'a.tab' as 'a',
          { href: `#${tab.view}`, 'aria-current': tab === now || (now === ACCOUNT && tab.view === 'settings') ? 'page' : null, 'aria-label': tr(tab.key), title: tr(tab.key), 'data-k': `tab:${tab.view}` },
          icon(tab.icon),
          h('span', {}, tr(tab.key)),
        ),
      ),
    ),
  );
  swap(byId('strips'), welcome && welcomeCard());
  now.draw();
  settlePets();
}

async function init(): Promise<void> {
  ignoreSecondClicks();
  await openPage(async (keys) => {
    if (keys.includes('petIndex') || keys.includes('customPets')) await readPets();
    await Promise.all([readFriends(), readAccount()]);
    // While the clock runs the background saves the session: only what is on screen matters here.
    if (keys.length === 1 && keys[0] === 'session' && current().view !== 'profiles') return;
    draw();
  });
  await Promise.all([readPets(), readFriends(), readAccount()]);
  welcome = !(await getNote('welcomed'));
  window.addEventListener('hashchange', () => {
    if (current().view !== 'friends') leaveFriends();
    if (current().view !== 'account') leaveAccount();
    draw();
    window.scrollTo(0, 0); // on a narrow window the whole page scrolls: a new section starts at its top
  });
  draw();
}

void init();
