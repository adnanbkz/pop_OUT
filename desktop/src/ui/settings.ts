// Settings, in the order people look for them: where the pet lives, how it behaves, and what
// pop_OUT does with the system. What cannot be done on this one is not here, or says why.
import { defaultPresets } from '../../../crates/popout-wasm/core.ts';
import {
  openDataFolder,
  openPolicy,
  resetDesktopPetPosition,
  setMinimizeToTrayPref,
  setAutostart,
} from '../shared/bridge.ts';
import { HOTKEY_MODES, hotkeyModifiers } from '../shared/hotkeys.ts';
import { LANGUAGES, type Key } from '../shared/i18n.ts';
import { loadLines } from '../shared/brain.ts';
import { blockModeHere, can, isManual } from '../shared/platform.ts';
import type { BlockMode, Lang, OverlayCorner, PetSize, Settings, Theme, Tone } from '../shared/types.ts';
import { app, draw, drawWith, lang, minutes, persist, persistForgetting, resolvedTheme, running, tr } from './app-state.ts';
import { motivationSoon, resetPetPosition, setDesktopPet, syncPet, testBubble } from './bubbles.ts';
import { button, chips, h, icon, iconButton, line, openDialog, show, stepper, swap, toggle, type Choice } from './dom.ts';
import { act, applyHotkeys, check, planNextCheck, refusedHotkeys, syncTray } from './session.ts';
import { removeShield, shieldBusy } from './shield.ts';

const PLACES: Array<{ theme: Exclude<Theme, 'auto'>; key: Key }> = [
  { theme: 'paper', key: 'placePaper' },
  { theme: 'obsidian', key: 'placeObsidian' },
  { theme: 'forest', key: 'placeForest' },
  { theme: 'sakura', key: 'placeSakura' },
  { theme: 'butter', key: 'placeButter' },
  { theme: 'matcha', key: 'placeMatcha' },
];

const choices = <T extends string | number>(...all: Array<[T, Key]>): Array<Choice<T>> =>
  all.map(([value, key]) => ({ value, label: tr(key) }));

async function set<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  app.state.settings[key] = value;
  await persist();
  draw('settings');
}

function setTheme(theme: Theme): void {
  app.state.settings.theme = theme;
  syncPet(true);
  void persist();
  draw();
}

function places(): HTMLElement {
  const now = resolvedTheme();
  return h(
    'div.places',
    { role: 'radiogroup', 'aria-label': tr('placeTitle') },
    PLACES.map(({ theme, key }) =>
      h(
        'label.place-pick',
        {},
        h('input', { type: 'radio', name: 'place', checked: theme === now, 'data-k': `place:${theme}`, onchange: () => setTheme(theme) }),
        h('span.place', { style: `background-image:url(art/place-${theme}.png)` }),
        tr(key),
      ),
    ),
  );
}

async function setCorner(corner: OverlayCorner): Promise<void> {
  const { settings } = app.state;
  settings.overlayCorner = corner;
  settings.petPosition = null;
  await resetDesktopPetPosition(corner, settings.petSize);
  await persist();
  syncPet(true);
  draw('settings');
}

function deskPet(s: Settings): HTMLElement[] {
  const { floatingPet, notices, petFailed } = can();
  if (!floatingPet) return [h('p.small.muted', {}, tr(petFailed ? 'petFailed' : notices ? 'petStays' : 'petStaysQuiet'))];
  const hint = s.desktopPetEnabled ? tr('deskPetHint') : notices ? tr('deskPetOffHint') : null;
  return [
    line(tr('deskPet'), hint, toggle('desk', s.desktopPetEnabled, (on) => void setDesktopPet(on))),
    line(
      tr('petSizeLabel'),
      null,
      chips<PetSize>(tr('petSizeLabel'), choices(['sm', 'petSizeSm'], ['md', 'petSizeMd'], ['lg', 'petSizeLg']), s.petSize, async (size) => {
        await set('petSize', size);
        syncPet(true);
      }),
    ),
    line(
      tr('cornerLabel'),
      tr('cornerHint'),
      h(
        'div.col.corners',
        {},
        chips<OverlayCorner>(
          tr('cornerLabel'),
          choices(['top-left', 'cornerTL'], ['top-right', 'cornerTR'], ['bottom-left', 'cornerBL'], ['bottom-right', 'cornerBR']),
          s.overlayCorner,
          (corner) => void setCorner(corner),
        ),
        s.petPosition && button('tiny', tr('petMenuReset'), () => void resetPetPosition().then(() => draw('settings')), { 'data-k': 'go-home' }),
      ),
    ),
  ];
}

const TONE_HINT: Record<Tone, Key> = { soft: 'toneSoftHint', normal: 'toneNormalHint', firm: 'toneFirmHint' };

/** How it reminds you of the task: only where it can know that you left it. */
function nudges(s: Settings): HTMLElement[] {
  if (isManual()) return [h('p.small.muted', {}, tr('manualTimer'))];
  const seconds = (n: number) => (n % 60 ? tr('seconds', { n }) : minutes(n / 60));
  const labels = { less: tr('less'), more: tr('more') };
  const { floatingPet, notices } = can();
  // The firm one walks to the middle of the screen. Without that it is the normal one.
  const tone = s.tone === 'firm' && !floatingPet ? 'normal' : s.tone;
  const tones = choices<Tone>(['soft', 'toneSoft'], ['normal', 'toneNormal'], ['firm', 'toneFirm']);
  return [
    line(
      tr('toneLabel'),
      tr(TONE_HINT[tone]),
      h(
        'div.row.wrap',
        {},
        chips<Tone>(tr('toneLabel'), tones.filter((c) => floatingPet || c.value !== 'firm'), tone, (next) => void set('tone', next)),
        (floatingPet || notices) && button('tiny', tr('toneTry'), () => void testBubble(), { 'data-k': 'try' }),
      ),
    ),
    line(
      tr('graceLabel'),
      tr('graceHint'),
      stepper('grace', s.graceSeconds, { min: 10, max: 600, step: s.graceSeconds >= 60 ? 30 : 10, show: seconds(s.graceSeconds), ...labels }, (n) => void set('graceSeconds', n)),
    ),
    line(
      tr('repeatLabel'),
      null,
      stepper('repeat', s.nudgeRepeatSeconds, { min: 30, max: 600, step: 30, show: seconds(s.nudgeRepeatSeconds), ...labels }, (n) => void set('nudgeRepeatSeconds', n)),
    ),
  ];
}

function reminders(s: Settings): Array<HTMLElement | false> {
  const labels = { less: tr('less'), more: tr('more') };
  const { floatingPet, idle, notices } = can();
  return [
    ...nudges(s),
    idle && line(tr('idleLabel'), tr('idleHint'), stepper('idle', s.idleMinutes, { min: 1, max: 60, step: 1, show: tr('minutesShort', { n: s.idleMinutes }), ...labels }, (n) => void setIdle(n))),
    line(tr('soundLabel'), tr('soundHint'), toggle('sound', s.soundEnabled, (on) => void set('soundEnabled', on).then(() => syncPet()))),
    (floatingPet || notices) && line(
      tr('kindWords'),
      tr('kindWordsHint'),
      h(
        'div.row.wrap',
        {},
        chips<number>(tr('kindWords'), [
          { value: 0, label: tr('never') },
          ...[5, 15, 30].map((n) => ({ value: n, label: tr('minutesShort', { n }) })),
        ], s.motivationIntervalMin, async (n) => {
          await set('motivationIntervalMin', n);
          motivationSoon();
        }),
        button('tiny', tr('kindWordsMine'), ownWords, { 'data-k': 'own' }),
      ),
    ),
  ];
}

async function setIdle(minutes: number): Promise<void> {
  // Count the running session under the old limit first: its next check was planned with it, and a
  // shorter one would read that wait as time nobody was watching.
  if (running()) await check(false, true);
  await set('idleMinutes', minutes);
  if (running()) planNextCheck();
}

/** What somebody wrote and then removed must not stay in the backup copy. */
const forgetting = () => persistForgetting();

/** The person's own kind words; the pet says these instead of its own. */
function ownWords(): void {
  const { settings } = app.state;
  const box = h('div.col');
  const save = (phrases: string[], saving = persist) => {
    settings.motivationPhrases = phrases;
    void saving();
    fill();
  };
  const fill = () => {
    const input = h('input', { maxLength: 120, placeholder: tr('kindWordsPlaceholder'), 'data-k': 'words' });
    swap(
      box,
      h('p', {}, tr('kindWordsMineHint')),
      h(
        'form.row',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            const text = input.value.trim();
            if (text) save([...settings.motivationPhrases, text].slice(-20));
          },
        },
        h('label.field.grow', {}, h('span.sr', {}, tr('kindWordsPlaceholder')), input),
        h('button.btn.main', { type: 'submit' }, tr('add')),
      ),
      h(
        'ul.log',
        {},
        settings.motivationPhrases.map((text, at) =>
          h(
            'li',
            {},
            h('span.grow', {}, text),
            iconButton('trash', tr('removeItem', { name: text }), () => save(settings.motivationPhrases.filter((_, i) => i !== at), forgetting)),
          ),
        ),
      ),
      button('', tr('kindWordsNow'), () => act('motivate-now')),
    );
  };
  fill();
  openDialog(tr('kindWordsMine'), tr('close'), box);
}

const BLOCK_HINT: Record<BlockMode, Key> = { nudge: 'blockNudgeHint', shield: 'blockShieldHint', strict: 'blockStrictHint' };

function blocking(s: Settings): Array<HTMLElement | false> {
  // Without seeing the apps, or without a way to put one away, there is nothing to choose.
  if (isManual() || !can().putAway) return [];
  const now = blockModeHere(s.blockMode);
  const modes = choices<BlockMode>(['nudge', 'blockNudge'], ['shield', 'blockShield'], ['strict', 'blockStrict']);
  return [
    h('h2', {}, tr('setBlock')),
    line(
      tr('blockLabel'),
      tr(BLOCK_HINT[now]),
      chips<BlockMode>(tr('blockLabel'), modes.filter((c) => c.value === blockModeHere(c.value)), now, async (mode) => {
        await set('blockMode', mode);
        if (mode !== 'strict' && app.shield.osActive) void removeShield('sessionEnd');
      }),
    ),
    now !== 'nudge' && can().closeApps && line(tr('blockClose'), tr('blockCloseHint'), toggle('close-apps', s.shieldCloseApps, (on) => void set('shieldCloseApps', on))),
    now === 'strict' && h('p.small.muted', {}, tr('blockSafe')),
    app.shield.osActive &&
      line(
        tr('shieldOn', { sites: app.shield.domainsCount, ips: app.shield.ipsCount }),
        tr('shieldOnHint'),
        button('tiny', tr('shieldRestore'), () => void removeShield('userRestore'), { disabled: shieldBusy(), 'data-k': 'restore' }),
      ),
  ];
}

function withSystem(s: Settings): Array<HTMLElement | false> {
  const { autostart, tray, hotkeys } = can();
  const mods = hotkeyModifiers(s.hotkeys);
  const keysHint = refusedHotkeys.length
    ? tr('hotkeysTaken', { keys: refusedHotkeys.join(', ') })
    : mods
      ? tr('hotkeysOnHint', { mods })
      : tr('hotkeysOffHint');
  return [
    autostart && line(tr('autostart'), null, toggle('autostart', s.launchAtStartup, async (on) => void set('launchAtStartup', await setAutostart(on)))),
    tray && line(tr('trayLabel'), tr('trayHint'), toggle('tray', s.minimizeToTray, async (on) => {
      await setMinimizeToTrayPref(on);
      await set('minimizeToTray', on);
    })),
    hotkeys && line(
      tr('hotkeysTitle'),
      keysHint,
      chips(tr('hotkeysTitle'), HOTKEY_MODES.map((mode) => ({ value: mode, label: hotkeyModifiers(mode) ?? tr('hotkeysOff') })), s.hotkeys, async (mode) => {
        await set('hotkeys', mode);
        await applyHotkeys();
      }),
    ),
  ];
}

/** The four profiles we made change their names with the language, unless the person renamed them. */
export async function setLanguage(next: Lang): Promise<void> {
  const { settings } = app.state;
  if (settings.lang === next) return;
  await loadLines(next).catch(() => {});
  const before = defaultPresets(settings.lang);
  const after = defaultPresets(next);
  settings.presets = settings.presets.map((p) => {
    const old = before.find((d) => d.id === p.id);
    const now = after.find((d) => d.id === p.id);
    return old && now && p.name === old.name ? { ...p, name: now.name } : p;
  });
  settings.lang = next;
  await persist();
  syncPet(true);
  syncTray(true);
  draw();
}

function drawSettings(): void {
  const s = app.state.settings;
  show(
    'page',
    h('h1', {}, tr('navSettings')),
    h('h2', {}, tr('placeTitle')),
    places(),
    line(tr('placeAuto'), tr('placeAutoHint'), toggle('auto', s.theme === 'auto', (on) => setTheme(on ? 'auto' : resolvedTheme()))),
    h('h2', {}, tr('setPet')),
    deskPet(s),
    h('h2', {}, tr('setReminders')),
    reminders(s),
    blocking(s),
    h('h2', {}, tr('setWindows')),
    withSystem(s),
    line(
      tr('languageLabel'),
      null,
      chips<Lang>(tr('languageLabel'), LANGUAGES.map((l) => ({ value: l.code, label: l.nativeName })), lang(), (code) => void setLanguage(code)),
    ),
    line(
      tr('privacyTitle'),
      tr('privacyHint'),
      h(
        'div.row',
        {},
        button('tiny', tr('privacyRead'), () => void openPolicy(lang() === 'es'), { 'data-k': 'policy' }),
        button('tiny', tr('privacyOpen'), () => void openDataFolder(), { 'data-k': 'data' }),
      ),
      icon('lock', true),
    ),
  );
}

drawWith('settings', drawSettings);
