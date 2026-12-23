// Settings page: language, presets, pets, AI prompt, pet import.
import { applyI18n, LANGUAGES, presetLabel, t, tf, type Key } from '../shared/i18n';
import { incognitoTipKey } from '../shared/incognito';
import { isBrokenPattern, normalizePattern } from '../shared/match';
import {
  buildPrompt,
  importErrorText,
  manifestFor,
  normalizeSheet,
  PetImportError,
  slug,
  spriteKeyframes,
  spriteStyle,
  validateManifest,
} from '../shared/pets';
import { shortcutText } from '../shared/shortcuts';
import { addCustomPet, getPets, getSettings, removeCustomPet, saveSettings, saveTotals } from '../shared/storage';
import type { Command, PetStyle, Preset, Settings, StoredPet } from '../shared/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let settings: Settings;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  node.append(...kids);
  return node;
}

// ---------- general ----------

function bindGeneral(): void {
  const lang = $<HTMLSelectElement>('lang');
  const grace = $<HTMLInputElement>('grace');
  const idle = $<HTMLInputElement>('idle');
  // Each language by its own name, read by screen readers in that language.
  lang.replaceChildren(
    ...LANGUAGES.map(({ code, nativeName }) => Object.assign(new Option(nativeName, code), { lang: code })),
  );
  lang.value = settings.lang;
  grace.value = String(settings.graceSeconds);
  idle.value = String(settings.idleMinutes);

  lang.onchange = async () => {
    // Edits still waiting to be saved go first: the cards are drawn again in the new language.
    await flushPresets();
    settings.lang = lang.value as Settings['lang'];
    await saveSettings(settings);
    renderAll();
  };
  grace.onchange = async () => {
    settings.graceSeconds = Math.max(30, Number(grace.value) || 30);
    await saveSettings(settings);
  };
  idle.onchange = async () => {
    settings.idleMinutes = Math.max(1, Number(idle.value) || 5);
    await saveSettings(settings);
  };
  $('testPop').onclick = testPop;
  $('clearTotals').onclick = async () => {
    await saveTotals(null);
    $('totalsCleared').hidden = false;
  };
}

async function testPop(): Promise<void> {
  // Show it on the last tab you were on (not this settings tab).
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
  const current = await chrome.tabs.getCurrent();
  const target = tabs.filter((tb) => tb.id !== current?.id && /^https?:/.test(tb.url ?? '')).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  if (target?.id) await chrome.tabs.update(target.id, { active: true });
  const cmd: Command = { type: 'test-pop' };
  setTimeout(() => chrome.runtime.sendMessage(cmd), 300);
}

/** The first-run card: shown until "Got it", then never again. */
async function bindWelcome(): Promise<void> {
  const { welcomed } = await chrome.storage.local.get('welcomed');
  const card = $('welcome');
  card.hidden = !!welcomed;
  $('welcomeTest').onclick = testPop;
  $('welcomeDone').onclick = async () => {
    card.hidden = true;
    // The card took its button with it: move the keyboard to the start of the settings, not the page.
    $('generalTitle').focus();
    await chrome.storage.local.set({ welcomed: true });
  };
}

// ---------- presets ----------

function presetCard(p: Preset): HTMLElement {
  const lang = settings.lang;
  const emoji = el('input', { className: 'emoji', value: p.emoji, maxLength: 4 });
  // dir: a name or a site list keeps its own direction on an Arabic page (sites are always LTR).
  const name = el('input', { value: presetLabel(p, lang), maxLength: 30, dir: 'auto' });
  // No room for visible labels in the card's top row, so screen readers get them this way.
  emoji.setAttribute('aria-label', t(lang, 'presetEmoji'));
  name.setAttribute('aria-label', t(lang, 'presetName'));
  const sites = el('textarea', { rows: 4, value: p.sites.join('\n'), dir: 'ltr' });
  const broken = el('p', { className: 'warn', hidden: true });
  const outside = el('input', { type: 'checkbox', checked: p.countOutsideBrowser });
  const remove = el('button', { className: 'danger', textContent: t(lang, 'remove') });
  const card = el(
    'div',
    { className: 'preset' },
    el('div', { className: 'top' }, emoji, name, remove),
    el('label', {}, t(lang, 'presetSites'), sites),
    broken,
    el('label', { className: 'check' }, outside, t(lang, 'countOutside')),
  );
  card.dataset.id = p.id;
  // Every change in the card (typing, the checkbox) is saved shortly after.
  card.addEventListener('input', schedulePresetSave);
  remove.onclick = () => {
    card.remove();
    schedulePresetSave();
  };
  // Say right away when a line can never match, instead of nagging on the user's own work later.
  const check = () => {
    const bad = splitSites(sites.value).filter(isBrokenPattern);
    broken.hidden = bad.length === 0;
    broken.textContent = tf(lang, 'brokenPatterns', { list: bad.join(', ') });
  };
  sites.oninput = check;
  check();
  return card;
}

function splitSites(text: string): string[] {
  return text.split(/[\n,]+/).map((line) => line.trim()).filter(Boolean);
}

function renderPresets(): void {
  const box = $('presets');
  box.replaceChildren(...settings.presets.map(presetCard));
}

function readPresets(): Preset[] {
  return [...document.querySelectorAll<HTMLElement>('.preset')].flatMap((card) => {
    const [emoji, name] = card.querySelectorAll<HTMLInputElement>('.top input');
    const sites = splitSites(card.querySelector('textarea')!.value).map(normalizePattern).filter(Boolean);
    const outside = card.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked;
    // A card just added and still empty isn't a preset yet.
    if (!card.dataset.id && !name.value.trim() && !sites.length) return [];
    const label = name.value.trim() || t(settings.lang, 'presetFallback');
    // The id is fixed the first time the card is saved, so later saves update the same preset.
    card.dataset.id ||= slug(label) + '-' + Date.now().toString(36);
    return [{ id: card.dataset.id, name: label, emoji: emoji.value || '⭐', sites, countOutsideBrowser: outside }];
  });
}

// Presets save themselves, like every other setting on this page: 400 ms after the last
// change, so a burst of typing is one write. Nothing is lost by switching the language
// or closing the tab.
let presetTimer: number | undefined;
let savedTimer: number | undefined;

function schedulePresetSave(): void {
  clearTimeout(presetTimer);
  presetTimer = window.setTimeout(() => void savePresets(), 400);
}

async function savePresets(): Promise<void> {
  clearTimeout(presetTimer);
  presetTimer = undefined;
  const presets = readPresets();
  // With no preset there is nothing to start a session with.
  $('presetError').hidden = presets.length > 0;
  if (!presets.length) return;
  settings.presets = presets;
  await saveSettings(settings);
  const msg = $('savedMsg');
  msg.hidden = false;
  clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => (msg.hidden = true), 1500);
}

/** Save now if a change is still waiting for its 400 ms. */
async function flushPresets(): Promise<void> {
  if (presetTimer !== undefined) await savePresets();
}

function bindPresets(): void {
  $('addPreset').onclick = () => {
    const card = presetCard({ id: '', name: '', emoji: '⭐', sites: [], countOutsideBrowser: false });
    $('presets').append(card);
    card.querySelector<HTMLInputElement>('.top input:not(.emoji)')?.focus();
  };
  // Leaving the page (closing the tab, switching away) saves a change still waiting.
  window.addEventListener('pagehide', () => void flushPresets());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void flushPresets();
  });
  // The popup's "Add to preset" saves settings while this page may be open. Take the new presets,
  // so the next save here doesn't put the old list back; if no edit is waiting, show them too.
  chrome.storage.onChanged.addListener((changes, area) => {
    const fresh = changes.settings?.newValue as Settings | undefined;
    if (area !== 'local' || !fresh?.presets) return;
    if (JSON.stringify(fresh.presets) === JSON.stringify(settings.presets)) return; // this page's own save
    settings.presets = fresh.presets;
    if (presetTimer === undefined) renderPresets();
  });
}

// ---------- pets ----------

const STYLE_LABELS: Record<PetStyle, Key> = { cozy: 'petStyleCozy', pixel: 'petStylePixel', studio: 'petStyleStudio' };
/** The style chip picked above the pets. Not saved: it's only a way to browse. */
let petFilter: PetStyle | 'all' = 'all';

/**
 * Drawn once per language. A click only moves aria-pressed and draws the pets again: drawing
 * the chips again would remove the one just pressed, and the keyboard would land on the page.
 */
function styleChips(): void {
  const lang = settings.lang;
  const chips = (['all', 'cozy', 'pixel', 'studio'] as const).map((id) => {
    const chip = el('button', { type: 'button', textContent: t(lang, id === 'all' ? 'petStyleAll' : STYLE_LABELS[id]) });
    chip.dataset.style = id;
    chip.onclick = () => {
      petFilter = id;
      pressChip();
      void renderPets();
    };
    return chip;
  });
  $('petStyles').replaceChildren(...chips);
  pressChip();
}

function pressChip(): void {
  $('petStyles')
    .querySelectorAll<HTMLButtonElement>('button')
    .forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.style === petFilter)));
}

/** Your own pets have no style, so they show under every chip, like in the other apps. */
const shownWith = (pet: StoredPet) => petFilter === 'all' || !pet.builtin || pet.style === petFilter;

async function renderPets(): Promise<void> {
  const lang = settings.lang;
  const pets = await getPets();
  const cards = pets.filter(shownWith).map((pet) => {
    const active = pet.manifest.id === settings.petId;
    const sprite = el('div');
    sprite.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, active ? 'happy' : 'idle', 96));
    const use = el('button', { className: active ? 'primary' : '', textContent: active ? t(lang, 'inUse') : t(lang, 'use') });
    // Screen readers hear "Use Kuma" instead of a row of identical "Use" buttons.
    use.setAttribute('aria-label', `${use.textContent} ${pet.manifest.name}`);
    use.dataset.pet = pet.manifest.id;
    // aria-disabled, not disabled: the button stays focusable, so the keyboard can stay on it
    // when it turns into "In use" (the whole list is drawn again).
    if (active) use.setAttribute('aria-disabled', 'true');
    use.onclick = async () => {
      if (active) return;
      const hadFocus = document.activeElement === use;
      settings.petId = pet.manifest.id;
      await saveSettings(settings);
      await renderPets();
      if (hadFocus) $('pets').querySelector<HTMLElement>(`button[data-pet="${CSS.escape(pet.manifest.id)}"]`)?.focus();
    };
    const style = t(lang, pet.style ? STYLE_LABELS[pet.style] : 'petStyleCustom');
    const card = el(
      'div',
      { className: 'petCard' + (active ? ' active' : '') },
      sprite,
      el('span', { className: 'name', textContent: pet.manifest.name, dir: 'auto' }),
      el('span', { className: 'style', textContent: style }),
      use,
    );
    if (!pet.builtin) {
      const del = el('button', { className: 'danger', textContent: t(lang, 'remove') });
      del.setAttribute('aria-label', `${del.textContent} ${pet.manifest.name}`);
      del.onclick = async () => {
        const hadFocus = document.activeElement === del;
        await removeCustomPet(pet.manifest.id);
        if (settings.petId === pet.manifest.id) {
          settings.petId = 'pip';
          await saveSettings(settings);
        }
        await renderPets();
        // The card is gone with its button: go back to the top of the list, the style chips.
        if (hadFocus) $('petStyles').querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
      };
      card.append(del);
    }
    return card;
  });
  $('pets').replaceChildren(...cards);
  const hero = pets.find((p) => p.manifest.id === settings.petId) ?? pets[0];
  $('heroPet').setAttribute('style', spriteStyle(hero.manifest, hero.sheetUrl, 'celebrate', 72));
}

function updatePrompt(): void {
  $('promptPreview').textContent = buildPrompt($<HTMLInputElement>('petName').value || 'Pet', $<HTMLTextAreaElement>('petDesc').value);
}

function bindPets(): void {
  $('petName').oninput = updatePrompt;
  $('petDesc').oninput = updatePrompt;
  $('copyPrompt').onclick = async () => {
    await navigator.clipboard.writeText($('promptPreview').textContent ?? '');
    const msg = $('copiedMsg');
    msg.hidden = false;
    setTimeout(() => (msg.hidden = true), 1500);
  };
  $('importBtn').onclick = async () => {
    const out = $('importMsg');
    try {
      const jsonFile = $<HTMLInputElement>('petJson').files?.[0];
      const sheetFile = $<HTMLInputElement>('petSheet').files?.[0];
      if (!sheetFile) throw new PetImportError('pickSheet');
      // pet.json is optional: many image AIs can only give you the picture.
      const manifest = validateManifest(
        jsonFile ? JSON.parse(await jsonFile.text()) : defaultManifestFromName(sheetFile.name),
      );
      const stored = await normalizeSheet(sheetFile, manifest);
      await addCustomPet({ ...stored, builtin: false });
      out.textContent = t(settings.lang, 'importOk');
      await renderPets();
    } catch (e) {
      out.textContent = '⚠️ ' + importErrorText(e, settings.lang);
    }
  };
}

function defaultManifestFromName(fileName: string) {
  const file = fileName.replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').trim();
  // The prompt asks for a file called "sprites.png", so that name says nothing about the pet (and the
  // next one would replace it): then the name typed for the prompt is the pet's.
  const typed = $<HTMLInputElement>('petName').value.trim();
  const name = /^sprites?( ?\(\d+\))?$/i.test(file) && typed ? typed : file;
  return manifestFor(name || 'My pet');
}

// ---------- boot ----------

function renderAll(): void {
  applyI18n(document, settings.lang);
  renderPresets();
  styleChips();
  void renderPets();
  updatePrompt();
  void showIncognitoTip();
  void showShortcuts();
}

const SHORTCUTS: [command: string, label: Key][] = [
  ['_execute_action', 'shortcutOpen'],
  ['toggle-pause', 'shortcutPause'],
  ['focus-pet', 'shortcutPet'],
];

/** The real shortcuts (people can change them in the browser), and where to change them. */
async function showShortcuts(): Promise<void> {
  const lang = settings.lang;
  const box = $('shortcuts');
  const [commands, platform] = await Promise.all([
    chrome.commands?.getAll?.().catch(() => undefined),
    chrome.runtime.getPlatformInfo?.().catch(() => undefined),
  ]);
  box.hidden = !commands;
  if (!commands) return; // this browser has no extension shortcuts
  const mac = platform?.os === 'mac';
  let unset = 0;
  $('shortcutList').replaceChildren(
    ...SHORTCUTS.flatMap(([name, label]) => {
      const key = commands.find((c) => c.name === name)?.shortcut;
      if (!key) unset += 1;
      // A shortcut reads left to right in every language: in Arabic, "⌃⇧O" must not become "O⇧⌃".
      // The browser leaves one unset when its keys are taken (by the browser itself or by another
      // extension): that is said in the warning colour, with what to do just below the list.
      const kbd = key
        ? el('kbd', { textContent: shortcutText(key, mac), dir: 'ltr' })
        : el('span', { className: 'unset', textContent: t(lang, 'shortcutNone') });
      return [el('dt', { textContent: t(lang, label) }), el('dd', {}, kbd)];
    }),
  );
  $('shortcutUnset').hidden = unset === 0;
  // Chrome, Edge and Firefox 137+ can open their shortcut page; older Firefox only has it in a menu.
  const openFirefox = (chrome.commands as { openShortcutSettings?: () => Promise<void> }).openShortcutSettings;
  const firefox = chrome.runtime.getURL('').startsWith('moz-extension:');
  const change = $<HTMLButtonElement>('changeShortcuts');
  change.hidden = firefox && !openFirefox;
  $('shortcutsHint').hidden = !change.hidden;
  change.onclick = () => void (openFirefox ? openFirefox() : chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
}

async function showIncognitoTip(): Promise<void> {
  const key = await incognitoTipKey();
  const tip = $('incognitoTip');
  tip.hidden = !key;
  if (key) tip.textContent = t(settings.lang, key);
}

async function init(): Promise<void> {
  settings = await getSettings();
  const style = document.createElement('style');
  style.textContent = spriteKeyframes;
  document.head.append(style);
  bindGeneral();
  bindPresets();
  bindPets();
  renderAll();
  await bindWelcome();
  await showIncognitoTip();
}

void init();
