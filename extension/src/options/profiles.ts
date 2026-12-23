// Profiles: for each kind of work, the websites that go with it and the ones that take you away.
import { askFirst, button, h, icon, iconButton, line, openDialog, show, toggle } from '../../../windows/src/ui/dom.ts';
import { presetLabel } from '../shared/i18n';
import { isBrokenPattern, normalizePattern } from '../shared/match';
import { slug } from '../shared/pets';
import { defaultBlocked, DISTRACTORS, WORK_SITES, withoutSite, withSite, type Side } from '../shared/presets';
import { getNote, getTasks, saveTasks, setNote } from '../shared/storage';
import type { Preset } from '../shared/types';
import { app, change, lang, tr } from '../ui/app';

const NAME_LENGTH = 40;

let editing = '';
let renaming = false;
/** What is typed in each list and not added yet, so a redraw doesn't lose it. */
const typed: Record<Side, string> = { sites: '', blocked: '' };
let warning: { side: Side; name: string } | null = null;

const edited = () => app.settings.presets.find((p) => p.id === editing) ?? app.settings.presets[0];

function edit(id: string, how: (preset: Preset) => Preset): Promise<void> {
  return change((s) => (s.presets = s.presets.map((p) => (p.id === id ? how(p) : p))));
}

function list(preset: Preset, side: Side): HTMLElement {
  const good = side === 'sites';
  const entries = preset[side];
  return h(
    `section.box.list.${good ? 'ok' : 'bad'}-list` as 'section',
    { 'data-side': side },
    h('h2', {}, icon(good ? 'check' : 'close'), tr(good ? 'listGood' : 'listBad')),
    entries.length
      ? h(
          'ul',
          { 'data-scroll': side },
          entries.map((entry) =>
            h(
              'li',
              {},
              icon('globe'),
              h('span.grow.cut', { title: entry, dir: 'ltr' }, entry),
              isBrokenPattern(entry) && h('span', { title: tr('siteBroken', { name: entry }) }, icon('warn'), h('span.sr', {}, tr('siteBroken', { name: entry }))),
              h(
                'button',
                {
                  'aria-label': tr('removeItem', { name: entry }),
                  title: tr('removeItem', { name: entry }),
                  'data-k': `${side}:${entry}`,
                  onclick: () => void edit(preset.id, (p) => withoutSite(p, side, entry)),
                },
                icon('close'),
              ),
            ),
          ),
        )
      : h('p.muted', {}, tr(good ? 'sitesGoodEmpty' : 'sitesBadEmpty')),
    addForm(preset, side),
    button('tiny', [icon('plus'), tr('addKnown')], () => offers(preset.id, side), { 'data-k': `${side}+` }),
  );
}

function addForm(preset: Preset, side: Side): HTMLElement {
  const input = h('input', {
    value: typed[side],
    placeholder: tr('siteAdd'),
    autocomplete: 'off',
    spellcheck: false,
    dir: 'auto',
    maxLength: 300,
    'data-k': `${side}-new`,
    oninput: () => {
      typed[side] = input.value;
    },
  });
  const wrong = warning?.side === side ? warning.name : '';
  return h(
    'form.add',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!normalizePattern(text)) return input.focus();
        if (isBrokenPattern(text)) {
          warning = { side, name: text };
          drawProfiles();
          return;
        }
        warning = null;
        typed[side] = '';
        void edit(preset.id, (p) => withSite(p, side, text));
      },
    },
    h(
      'div.row',
      {},
      h('label.field.grow', {}, h('span.sr', {}, tr('siteLabel')), input),
      h('button.btn.tiny.icon', { type: 'submit', 'aria-label': tr('addThis', { name: tr('siteAdd') }), title: tr('siteAdd') }, icon('plus')),
    ),
    wrong && h('p.small', { role: 'alert' }, tr('siteBroken', { name: wrong })),
  );
}

/** Well-known websites, to add them with one click. */
function offers(id: string, side: Side): void {
  const chips = h('div.row.wrap.chips');
  const fill = () => {
    const preset = app.settings.presets.find((p) => p.id === id);
    if (!preset) return;
    chips.replaceChildren(
      ...(side === 'sites' ? WORK_SITES : DISTRACTORS).map((site) => {
        const on = preset[side].includes(site);
        return h(
          'button.chip',
          {
            'aria-pressed': on,
            dir: 'ltr',
            onclick: async (e: Event) => {
              const at = [...chips.children].indexOf(e.currentTarget as Element);
              const next = (p: Preset) => (on ? withoutSite(p, side, site) : withSite(p, side, site));
              Object.assign(preset, next(preset)); // shown now; the page behind redraws once it is saved
              await edit(id, next);
              fill();
              (chips.children[at] as HTMLElement).focus();
            },
          },
          on && icon('check'),
          site,
        );
      }),
    );
  };
  fill();
  const preset = edited();
  openDialog(
    tr(side === 'sites' ? 'addGoodTitle' : 'addBadTitle', { name: presetLabel(preset, lang()) }),
    tr('close'),
    h('div.offers', {}, chips),
  );
}

// ---------- The profiles themselves ----------

function nameForm(value: string, label: string, save: (name: string) => void): HTMLFormElement {
  const input = h('input', { value, maxLength: NAME_LENGTH, autofocus: true, dir: 'auto', 'data-k': 'name' });
  return h(
    'form.row.grow',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        const name = input.value.trim();
        if (name) save(name);
        else input.focus();
      },
    },
    h('label.field.grow', {}, h('span.sr', {}, tr('profileName')), input),
    h('button.btn.main', { type: 'submit' }, label),
  );
}

function newProfile(): void {
  const box = openDialog(
    tr('profileNew'),
    tr('close'),
    h('p', {}, tr('profileNewHint')),
    nameForm('', tr('profileCreate'), (name) => {
      const id = `${slug(name)}-${Date.now().toString(36)}`;
      const fresh: Preset = { id, name, emoji: '🎯', sites: [], blocked: defaultBlocked([]), askUnlisted: true, countOutsideBrowser: false };
      editing = id;
      box.close();
      void change((s) => s.presets.push(fresh));
    }),
  );
}

/** The id of a profile holds its name, so nothing may keep it: not the last one used, not the tasks. */
async function forgetPreset(id: string): Promise<void> {
  if ((await getNote('lastPreset')) === id) await setNote('lastPreset', undefined);
  const tasks = await getTasks();
  if (tasks.some((task) => task.presetId === id)) {
    await saveTasks(tasks.map(({ presetId, ...task }) => (presetId === id || !presetId ? task : { ...task, presetId })));
  }
}

function deleteProfile(preset: Preset): void {
  askFirst(
    {
      title: tr('profileDeleteTitle', { name: presetLabel(preset, lang()) }),
      text: tr('profileDeleteText'),
      yes: tr('profileDelete'),
      no: tr('keepIt'),
    },
    async () => {
      editing = '';
      await change((s) => {
        if (s.presets.length > 1) s.presets = s.presets.filter((p) => p.id !== preset.id);
      });
      await forgetPreset(preset.id);
    },
  );
}

export function drawProfiles(): void {
  const { presets } = app.settings;
  const preset = edited();
  const { id } = preset;
  const label = presetLabel(preset, lang());
  const inUse = app.session !== null && app.session.presetId === id;
  show(
    'split',
    h(
      'nav.side',
      { 'aria-label': tr('navPresets'), 'data-scroll': 'side' },
      presets.map((p) =>
        h(
          'button.side-item',
          {
            'aria-current': p.id === id,
            'data-k': `profile:${p.id}`,
            onclick: () => {
              editing = p.id;
              renaming = false;
              warning = null;
              typed.sites = typed.blocked = '';
              drawProfiles();
            },
          },
          h('b.cut', {}, presetLabel(p, lang())),
          h('span.small.muted', {}, tr('profileCount', { good: p.sites.length, bad: p.blocked.length })),
        ),
      ),
      button('', [icon('plus'), tr('profileNew')], newProfile, { 'data-k': 'profile+' }),
    ),
    h(
      'section.page',
      { 'data-scroll': 'profile' },
      renaming
        ? nameForm(label, tr('save'), (name) => {
            renaming = false;
            void edit(id, (p) => ({ ...p, name })).then(drawProfiles);
          })
        : h(
            'div.row',
            {},
            h('h1.grow', { dir: 'auto' }, label),
            iconButton(
              'pencil',
              tr('profileRename'),
              () => {
                renaming = true;
                drawProfiles();
                document.querySelector<HTMLInputElement>('[data-k="name"]')?.select();
              },
              'tiny',
              { 'data-k': 'rename' },
            ),
            iconButton('trash', tr('profileDelete'), () => deleteProfile(preset), 'tiny', {
              'data-k': 'delete',
              disabled: presets.length <= 1 || inUse,
            }),
          ),
      inUse && h('p.small.muted', {}, tr('profileInUse')),
      h('div.two', {}, list(preset, 'sites'), list(preset, 'blocked')),
      h('p.small.muted', {}, tr('siteHelp')),
      line(tr('unlisted'), tr('unlistedHint'), toggle('unlisted', preset.askUnlisted, (on) => void edit(id, (p) => ({ ...p, askUnlisted: on })))),
      line(
        tr('countOutside'),
        tr('countOutsideHint'),
        toggle('outside', preset.countOutsideBrowser, (on) => void edit(id, (p) => ({ ...p, countOutsideBrowser: on }))),
      ),
    ),
  );
}
