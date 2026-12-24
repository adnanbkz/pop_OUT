// Profiles: for each kind of work, what goes with it and what takes you away.
import { validateIpOrCidr, withoutMissingPresets } from '../../../crates/popout-wasm/core.ts';
import { listRunningApps } from '../shared/bridge.ts';
import { can, isManual, onWindows } from '../shared/platform.ts';
import { slug } from '../shared/pets.ts';
import {
  has,
  knownOffers,
  openOffers,
  profileItems,
  typedOffer,
  withoutItem,
  withoutOffer,
  withOffer,
  type Offer,
  type Side,
} from '../shared/profile.ts';
import type { Preset, RunningApp } from '../shared/types.ts';
import { app, drawWith, persistForgetting, running, tr } from './app-state.ts';
import { askFirst, button, h, icon, iconButton, line, openDialog, show, toggle, type IconName } from './dom.ts';
import { profileChanged } from './session.ts';

let editing = '';
let renaming = false;

const NAME_LENGTH = 40;

function edited(): Preset {
  const { presets } = app.state.settings;
  return presets.find((p) => p.id === editing) ?? presets.find((p) => p.id === app.state.lastPresetId) ?? presets[0];
}

function change(next: Preset): void {
  const { settings } = app.state;
  settings.presets = settings.presets.map((p) => (p.id === next.id ? next : p));
  void profileChanged();
}

/** The rules know the apps of every system by their file name on Windows, which says nothing elsewhere. */
const fullName = (entry: string, label: string) => (entry.endsWith('.exe') && !onWindows() ? label : entry);

/** What the lists cannot do on this system, or null. */
function limits(): HTMLElement | null {
  if (isManual()) return h('p.small.muted', {}, tr('manualTimer'));
  return can().sees === 'apps' ? h('p.small.muted', {}, tr('seesApps')) : null;
}

const KIND_ICON: Record<'app' | 'site' | 'address', IconName> = { app: 'app', site: 'globe', address: 'lock' };

/** 0.3.0 let you save ranges that hold part of the home network. They are never blocked, and here it says so. */
function refused(address: string): HTMLElement | null {
  if (!can().networkBlock) return null;
  const check = validateIpOrCidr(address);
  if (check.ok || check.reason === 'invalid') return null;
  return h('p.small.muted', {}, h('b', { dir: 'ltr' }, address), ' ', tr(check.reason === 'too_broad' ? 'ipErrTooBroad' : 'ipErrProtected'));
}

function list(preset: Preset, side: Side): HTMLElement {
  const items = profileItems(preset, side);
  return h(
    `section.box.list.${side === 'allow' ? 'ok' : 'bad'}-list` as 'section',
    {},
    h('h2', {}, icon(side === 'allow' ? 'check' : 'close'), tr(side === 'allow' ? 'listGood' : 'listBad')),
    items.length
      ? h(
          'ul',
          { 'data-scroll': side },
          items.map((item) =>
            h(
              'li',
              {},
              icon(KIND_ICON[item.kind]),
              h('span.grow.cut', { title: fullName(item.entry, item.label), dir: 'auto' }, item.label),
              h(
                'button',
                {
                  'aria-label': tr('removeItem', { name: item.label }),
                  title: tr('removeItem', { name: item.label }),
                  'data-k': `${side}:${item.entry}`,
                  onclick: () => change(withoutItem(edited(), side, item)),
                },
                icon('close'),
              ),
            ),
          ),
        )
      : h('p.muted', {}, tr(side === 'allow' ? 'listGoodEmpty' : 'listBadEmpty')),
    items.map((item) => item.kind === 'address' && refused(item.entry)),
    button('', [icon('plus'), tr('listAdd')], () => addTo(side), { 'data-k': `${side}+` }),
  );
}

// ---------- Adding ----------

function addTo(side: Side): void {
  let open: RunningApp[] = [];
  const body = h('div.offers');
  const input = h('input', {
    placeholder: tr('addPlaceholder'),
    autocomplete: 'off',
    autofocus: true,
    maxLength: 80,
    oninput: () => fill(),
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      // The first one is then an app that is open, and nobody asked for it.
      if (!input.value.trim()) return;
      // What is already on the list has a tick, and pressing it takes it off: that is for the mouse.
      const first = body.querySelector<HTMLButtonElement>('button');
      if (first?.getAttribute('aria-pressed') !== 'true') first?.click();
    },
  });

  const chip = (offer: Offer, label = offer.label) => {
    const on = has(edited(), side, offer);
    return h(
      'button.chip',
      {
        'aria-pressed': on,
        title: fullName(offer.hint, label) || null,
        onclick: () => {
          const preset = edited();
          change(on ? withoutOffer(preset, side, offer) : withOffer(preset, side, offer));
          fill();
        },
      },
      on && icon('check'),
      label,
    );
  };
  const group = (title: string, chips: HTMLElement[]) =>
    chips.length > 0 && h('section', {}, h('h3', {}, title), h('div.row.wrap.chips', {}, chips));

  function typed(): HTMLElement | null {
    const text = input.value;
    const found = typedOffer(side, text);
    if (!found) return null;
    if (found.kind !== 'offers' && !can().networkBlock) return h('p', { role: 'status' }, tr('addressNotHere'));
    if (found.kind === 'badAddress') {
      return h('p', { role: 'status' }, tr(found.reason === 'too_broad' ? 'ipErrTooBroad' : 'ipErrProtected'));
    }
    if (found.kind === 'address') {
      const { address } = found;
      const preset = edited();
      const there = (preset.blockedIps ?? []).includes(address);
      return h(
        'section',
        {},
        button('main', [icon('lock'), tr('addAddress', { address })], () => {
          change({ ...preset, blockedIps: [...(preset.blockedIps ?? []), address] });
          input.value = '';
          fill();
        }, { disabled: there }),
        h('p.small.muted', {}, tr('addAddressHint')),
      );
    }
    const { app: asApp } = found;
    const name = text.trim();
    // Where the page is not seen only an app can be found. A blocked word is looked for in its name.
    const site = can().sees !== 'apps' || (side === 'block' && !name.includes('.')) ? found.site : undefined;
    if (!asApp && !site) return limits();
    // A plain word says neither what it is; "slack.com" and "slack.exe" do.
    const unclear = side === 'allow' && !name.includes('.');
    return h(
      'div.row.wrap.chips',
      {},
      asApp && chip(asApp, tr(unclear ? 'addAsApp' : 'addThis', { name })),
      site && chip(site, tr(unclear ? 'addAsSite' : 'addThis', { name })),
    );
  }

  const known = (q: string) => knownOffers(side, q).filter((o) => can().sees !== 'apps' || o.entries.apps.length > 0);

  function fill(): void {
    const q = input.value;
    body.replaceChildren(
      ...[
        typed(),
        group(tr('addOpenNow'), openOffers(open, q).map((o) => chip(o))),
        group(tr('addKnown'), known(q).map((o) => chip(o))),
      ].filter((el) => el instanceof HTMLElement),
    );
  }
  fill();
  openDialog(
    tr(side === 'allow' ? 'addGoodTitle' : 'addBadTitle', { name: edited().name }),
    tr('close'),
    h('label.field', {}, icon('search'), h('span.sr', {}, tr('addPlaceholder')), input),
    body,
  );
  void listRunningApps().then((apps) => {
    open = apps;
    fill();
  });
}

// ---------- The profiles themselves ----------

function nameForm(value: string, label: string, save: (name: string) => void): HTMLFormElement {
  const input = h('input', { value, maxLength: NAME_LENGTH, autofocus: true, 'data-k': 'name' });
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
      const fresh: Preset = {
        id: `${slug(name)}-${Date.now().toString(36)}`,
        name,
        emoji: '🎯',
        apps: [],
        browserKeywords: [],
        blockedKeywords: ['youtube', 'discord.exe', 'steam.exe'],
        blockedIps: [],
        allowUnknownBrowsers: false,
        allowUnknownApps: false,
      };
      app.state.settings.presets.push(fresh);
      editing = fresh.id;
      box.close();
      void profileChanged();
    }),
  );
}

function deleteProfile(preset: Preset): void {
  askFirst(
    { title: tr('profileDeleteTitle', { name: preset.name }), text: tr('profileDeleteText'), yes: tr('profileDelete'), no: tr('keepIt') },
    async () => {
      const { settings } = app.state;
      const left = settings.presets.filter((p) => p.id !== preset.id);
      if (!left.length || running()?.presetId === preset.id) return;
      settings.presets = left;
      // Its id holds its name: the last profile used and the recent tasks must not keep it on disk.
      app.state = withoutMissingPresets(app.state, left);
      editing = '';
      await persistForgetting();
      await profileChanged();
    },
  );
}

function drawProfiles(): void {
  const { presets } = app.state.settings;
  const preset = edited();
  const inUse = running()?.presetId === preset.id;
  const count = (p: Preset) => tr('profileCount', { good: profileItems(p, 'allow').length, bad: profileItems(p, 'block').length });
  const open = preset.allowUnknownBrowsers && preset.allowUnknownApps === true;
  show(
    'split',
    h(
      'nav.side',
      { 'aria-label': tr('navPresets'), 'data-scroll': 'side' },
      presets.map((p) =>
        h(
          'button.side-item',
          {
            'aria-current': p.id === preset.id,
            'data-k': `profile:${p.id}`,
            onclick: () => {
              editing = p.id;
              renaming = false;
              drawProfiles();
            },
          },
          h('b.cut', { dir: 'auto' }, p.name),
          h('span.small.muted', {}, count(p)),
        ),
      ),
      button('', [icon('plus'), tr('profileNew')], newProfile, { 'data-k': 'profile+' }),
    ),
    h(
      'section.page',
      { 'data-scroll': 'profile' },
      renaming
        ? nameForm(preset.name, tr('save'), (name) => {
            renaming = false;
            change({ ...edited(), name });
          })
        : h(
            'div.row',
            {},
            h('h1.grow', { dir: 'auto' }, preset.name),
            iconButton('pencil', tr('profileRename'), () => {
              renaming = true;
              drawProfiles();
              document.querySelector<HTMLInputElement>('[data-k="name"]')?.select();
            }, 'tiny', { 'data-k': 'rename' }),
            iconButton('trash', tr('profileDelete'), () => deleteProfile(preset), 'tiny', {
              'data-k': 'delete',
              disabled: presets.length <= 1 || inUse,
            }),
          ),
      inUse && h('p.small.muted', {}, tr('profileInUse')),
      limits(),
      h('div.two', {}, list(preset, 'allow'), list(preset, 'block')),
      line(
        tr('unlisted'),
        tr('unlistedHint'),
        toggle('unlisted', !open, (on) => change({ ...edited(), allowUnknownBrowsers: !on, allowUnknownApps: !on })),
      ),
    ),
  );
}

drawWith('profiles', drawProfiles);
