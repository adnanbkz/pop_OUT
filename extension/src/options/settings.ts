// Settings, in the order people look for them: where the pet lives, how it reminds, and what
// pop_OUT does with what it knows.
import { button, chips, h, icon, line, show, stepper, toggle } from '../../../desktop/src/ui/dom.ts';
import { LANGUAGES, type Key } from '../shared/i18n';
import { incognitoTipKey } from '../shared/incognito';
import { shortcutText } from '../shared/shortcuts';
import { PLACES } from '../shared/themes';
import type { Lang, Place, Settings, Tone } from '../shared/types';
import { boardExists } from '../shared/board';
import { accountsExist } from '../shared/server';
import { accountEmail } from './account';
import { app, change, lang, minutes, place, placeStyle, send, tr } from '../ui/app';

const PLACE_NAMES: Record<Place, Key> = {
  paper: 'placePaper',
  obsidian: 'placeObsidian',
  forest: 'placeForest',
  sakura: 'placeSakura',
  butter: 'placeButter',
  matcha: 'placeMatcha',
};

/** The whole privacy policy. Only a link: nothing is read from there unless the person opens it. */
const POLICY = 'https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md';
export const policy = (of: Lang) => (of === 'es' ? `${POLICY}#política-de-privacidad` : POLICY);

const set = <K extends keyof Settings>(key: K, value: Settings[K]) => void change((s) => (s[key] = value));

/** The pet pops out on the last website you were on, not on this tab. */
export async function tryPet(): Promise<void> {
  const here = await chrome.tabs.getCurrent();
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
  const [last] = tabs
    .filter((tab) => tab.id !== here?.id && /^https?:/.test(tab.url ?? ''))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  if (last?.id !== undefined) await chrome.tabs.update(last.id, { active: true });
  setTimeout(() => void send({ type: 'test-pop' }), 300);
}

function places(): HTMLElement {
  const now = place();
  return h(
    'div.places',
    { role: 'radiogroup', 'aria-label': tr('placeTitle') },
    PLACES.map((theme) =>
      h(
        'label.place-pick',
        {},
        h('input', { type: 'radio', name: 'place', checked: theme === now, 'data-k': `place:${theme}`, onchange: () => set('theme', theme) }),
        h('span.place', { style: placeStyle(theme) }),
        tr(PLACE_NAMES[theme]),
      ),
    ),
  );
}

function reminders(s: Settings): HTMLElement[] {
  const labels = { less: tr('less'), more: tr('more') };
  const seconds = (n: number) => (n % 60 ? tr('seconds', { n }) : minutes(n / 60));
  return [
    line(
      tr('toneLabel'),
      tr(s.tone === 'soft' ? 'toneSoftHint' : 'toneNormalHint'),
      h(
        'div.row.wrap',
        {},
        chips<Tone>(
          tr('toneLabel'),
          [
            { value: 'soft', label: tr('toneSoft') },
            { value: 'normal', label: tr('toneNormal') },
          ],
          s.tone,
          (tone) => set('tone', tone),
        ),
        button('tiny', tr('toneTry'), () => void tryPet(), { 'data-k': 'try' }),
      ),
    ),
    // Browsers don't ring an alarm sooner than 30 s, so it starts there.
    line(
      tr('graceLabel'),
      tr('graceHint'),
      stepper('grace', s.graceSeconds, { min: 30, max: 600, step: s.graceSeconds >= 60 ? 30 : 10, show: seconds(s.graceSeconds), ...labels }, (n) => set('graceSeconds', n)),
    ),
    line(
      tr('idleLabel'),
      tr('idleHint'),
      stepper('idle', s.idleMinutes, { min: 1, max: 60, step: 1, show: tr('minutesShort', { n: s.idleMinutes }), ...labels }, (n) => set('idleMinutes', n)),
    ),
  ];
}

// ---------- The keyboard ----------

const SHORTCUTS: [command: string, label: Key][] = [
  ['_execute_action', 'shortcutOpen'],
  ['toggle-pause', 'shortcutPause'],
  ['focus-pet', 'shortcutPet'],
];

/** The real shortcuts (people can change them in the browser), and where to change them. */
async function fillShortcuts(box: HTMLElement): Promise<void> {
  const [commands, platform] = await Promise.all([
    chrome.commands?.getAll?.().catch(() => undefined),
    chrome.runtime.getPlatformInfo?.().catch(() => undefined),
  ]);
  if (!commands) return; // this browser has no extension shortcuts
  const mac = platform?.os === 'mac';
  const keyOf = (name: string) => commands.find((c) => c.name === name)?.shortcut;
  // Chrome, Edge and Firefox 137+ can open their shortcut page; older Firefox only has it in a menu.
  const openFirefox = (chrome.commands as { openShortcutSettings?: () => Promise<void> }).openShortcutSettings;
  const firefox = chrome.runtime.getURL('').startsWith('moz-extension:');
  const open = () => void (openFirefox ? openFirefox() : chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  box.replaceChildren(
    h('h2', {}, tr('shortcutsTitle')),
    h(
      'dl.keys',
      {},
      SHORTCUTS.flatMap(([name, label]) => {
        const key = keyOf(name);
        // A shortcut reads left to right in every language: in Arabic, "⌃⇧O" must not become "O⇧⌃".
        return [h('dt', {}, tr(label)), h('dd', {}, key ? h('kbd', { dir: 'ltr' }, shortcutText(key, mac)) : h('span.muted', {}, icon('warn'), ' ', tr('shortcutNone')))];
      }),
    ),
    // The browser leaves one unset when its keys are taken (by itself or by another extension).
    ...(SHORTCUTS.some(([name]) => !keyOf(name)) ? [h('p.small', {}, tr('shortcutUnset'))] : []),
    h('p.small.muted', {}, tr('shortcutEsc')),
    firefox && !openFirefox ? h('p.small.muted', {}, tr('shortcutsFirefox')) : button('tiny', tr('changeShortcuts'), open, { 'data-k': 'keys' }),
  );
}

export function drawSettings(): void {
  const s = app.settings;
  const keys = h('section');
  const tip = h('p.small.muted');
  show(
    'page',
    h('h1', {}, tr('navSettings')),
    h('h2', {}, tr('placeTitle')),
    places(),
    line(tr('placeAuto'), tr('autoHint'), toggle('auto', s.theme === 'auto', (on) => set('theme', on ? 'auto' : place()))),
    h('h2', {}, tr('setReminders')),
    reminders(s),
    h('h2', {}, tr('languageLabel')),
    chips<Lang>(tr('languageLabel'), LANGUAGES.map((l) => ({ value: l.code, label: l.nativeName })), lang(), (code) => set('lang', code)),
    keys,
    accountsExist() && h('h2', {}, tr('accountTitle')),
    accountsExist() &&
      line(
        accountEmail() ?? tr('accountNone'),
        tr(accountEmail() ? 'accountWhen' : 'accountOfferHint'),
        button('tiny', tr(accountEmail() ? 'accountSee' : 'accountOfferGo'), () => (location.hash = '#account'), { 'data-k': 'account-open' }),
      ),
    h('h2', {}, tr(boardExists() ? 'privacyBoth' : 'privacyTitle')),
    h('div.line', {}, icon('lock', true), h('p.grow', {}, tr('privacyHow'))),
    boardExists() && h('div.line', {}, icon('star', true), h('p.grow', {}, tr(accountsExist() ? 'privacyTwo' : 'privacyBoard'))),
    h('p', {}, h('a', { href: policy(lang()), target: '_blank', rel: 'noopener noreferrer' }, tr('privacyRead'))),
    tip,
  );
  void fillShortcuts(keys);
  void incognitoTipKey().then((key) => {
    if (key) tip.textContent = tr(key);
  });
}
