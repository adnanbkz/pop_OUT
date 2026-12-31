// What pop_OUT's own pages (the popup and Settings) know while they are open, and how they ask the
// background for things. They only read and draw; the rules run in the background.
import type { Growth } from '../../../pets/growth.ts';
import { newPurse } from '../../../pets/purse.ts';
import { fitPixels } from '../../../desktop/src/shared/pixel.ts';
import { linesOf, pickLine, type Lines, type Pool } from '../shared/brain';
import { minutesText, setPageLanguage, t, tf, type Key } from '../shared/i18n';
import type { Totals } from '../shared/stats';
import { getGrowth, getPurse, getSession, getSettings, getTasks, getTotals, saveSettings } from '../shared/storage';
import { placeOf } from '../shared/themes';
import type { Task } from '../shared/today';
import type { Command, Place, Session, Settings } from '../shared/types';

export const app = {
  settings: undefined as unknown as Settings,
  session: null as Session | null,
  tasks: [] as Task[],
  totals: {} as Totals,
  growth: {} as Growth,
  purse: newPurse(),
  lines: {} as Lines,
};

export const lang = () => app.settings.lang;
export const tr = (key: Key, vars?: Record<string, string | number>) => (vars ? tf(lang(), key, vars) : t(lang(), key));
export const minutes = (min: number) => minutesText(lang(), min);
/** What the pet says, in its own voice. */
export const say = (pool: Pool, voice: string | undefined, vars: object = {}) => pickLine(app.lines, lang(), voice, pool, vars);

const dark = window.matchMedia('(prefers-color-scheme: dark)');
export const place = (): Place => placeOf(app.settings.theme, dark.matches);
export const placeStyle = (which = place()) => `background-image:url(/art/place-${which}.png)`;

let reads = 0;

/** Reads everything, discarding the result if a newer read started meanwhile. True when applied. */
async function read(): Promise<boolean> {
  const turn = ++reads;
  const [settings, session, tasks, totals, growth, purse] = await Promise.all([getSettings(), getSession(), getTasks(), getTotals(), getGrowth(), getPurse()]);
  const lines = await linesOf(settings.lang).catch(() => ({}));
  if (turn !== reads) return false;
  Object.assign(app, { settings, session, tasks, totals, growth, purse, lines });
  return true;
}

function dress(): void {
  setPageLanguage(lang());
  document.documentElement.dataset.theme = place();
}

/** Reads everything, and again whenever something saved changes. `changed` draws the page. */
export async function openPage(changed: (keys: string[]) => void | Promise<void>): Promise<void> {
  fitPixels();
  await read();
  dress();
  const pending = new Set<string>();
  const again = async (keys: string[]) => {
    for (const key of keys) pending.add(key);
    if (!(await read())) return;
    const all = [...pending];
    pending.clear();
    dress();
    await changed(all);
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') void again(Object.keys(changes));
  });
  dark.addEventListener('change', () => void again(['theme']));
}

/** Change the settings as they are now, not as they were when the page opened. */
export async function change(edit: (settings: Settings) => void): Promise<void> {
  const settings = await getSettings();
  edit(settings);
  await saveSettings(settings);
}

/** Ask the background for something. False when it couldn't be done. */
export async function send(cmd: Command): Promise<boolean> {
  const reply = (await chrome.runtime.sendMessage(cmd).catch(() => undefined)) as { ok?: boolean } | undefined;
  return reply?.ok === true;
}

export type View = 'pets' | 'play' | 'profiles' | 'diary' | 'settings';

/** Settings in a tab: the one already open, if there is one. */
export async function openSettings(view: View): Promise<void> {
  const page = chrome.runtime.getURL('options/options.html');
  const [open] = await chrome.tabs.query({ url: `${page}*` }).catch(() => []);
  const url = `${page}#${view}`;
  if (open?.id === undefined) await chrome.tabs.create({ url });
  else {
    await chrome.tabs.update(open.id, { active: true, url });
    await chrome.windows?.update(open.windowId, { focused: true }).catch(() => undefined);
  }
}
