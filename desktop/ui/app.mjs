import { copy, fill, languages, pageLanguage, systemLanguage } from './i18n.mjs';
import {
  addToToday, dayKey, readSession, readSettings, todayTotal, useStorage, writeSession, writeSettings,
} from './settings.mjs';
import { openStore } from './store.mjs';
import { appPhase, distraction, footerNote, mood, nudged, sessionEffects } from './focus.mjs';
import { createSession, pause, remaining, restoreSession, resume, status } from './timer.mjs';
import { newStats, summaryText, trackStats, wholeMinutes } from './stats.mjs';
import {
  clockText, doneText, minutesAria, minutesError, nextTick, nudgeText, parseMinutes, stepMinutes,
  taskError, windowTitle as titleFor,
} from './display.mjs';
import { maxPresets, newPreset, presetLabel, renamedTo, withoutPreset } from './presets.mjs';
import { appName, sortByName, unknownIds } from './apps.mjs';

const byId = (id) => document.getElementById(id);
const form = byId('setup');
const task = byId('task');
const minutes = byId('minutes');
const grace = byId('grace');
const repeat = byId('repeat');
const away = byId('away');
const awayField = byId('away-field');
const moreSettings = byId('more-settings');
const nudgeFields = byId('nudge-fields');
const clock = byId('remaining');
const message = byId('status');
const heading = byId('heading');
const summary = byId('summary');
const today = byId('today');
const language = byId('language');
const actions = byId('actions');
const toggle = byId('toggle');
const reset = byId('reset');
const activeApp = byId('active-app');
const picker = byId('app-picker');
const appList = byId('allowed-apps');
const addApp = byId('add-app');
const openLabel = byId('open-label');
const openList = byId('open-apps');
const presetRow = byId('preset-row');
const presetSelect = byId('preset');
const renamePreset = byId('rename-preset');
const addPreset = byId('new-preset');
const presetEditor = byId('preset-editor');
const presetName = byId('preset-name');
const savePreset = byId('save-preset');
const deletePreset = byId('delete-preset');
const detection = byId('detection');
const pip = byId('pip');
const bridge = window.__TAURI__;
const appWindow = bridge?.window?.getCurrentWindow?.();
const attention = bridge?.window?.UserAttentionType?.Informational ?? 2;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const selectedApps = new Map();
// Names and icons from each app's launcher entry, by lowercase ID; asked for once per ID.
const appInfo = new Map();
const pendingInfo = new Set();
// Everything saved comes from pop_OUT's own files. The first launch after an update also moves
// over what older builds kept in localStorage.
const store = await openStore(invoke, oldWebStorage());
useStorage(store);
const settings = readSettings();
minutes.value = String(settings.minutes);
grace.value = String(settings.grace);
repeat.value = String(settings.repeat);
away.value = String(settings.away);

// The system's languages, best first. A saved choice wins; none means follow the system.
const systemLanguages = () => navigator.languages?.length ? navigator.languages : [navigator.language];
let locale = settings.language ?? systemLanguage(systemLanguages());
let session = null;
let taskName = '';
let durationMs = 0;
let stats = newStats();
let finished = null;
let tick;
let phase = 'ready';
let manuallyPaused = false;
let restored = false;
let hovered = false;
// WebKitGTK can report document.hasFocus() as false while focused, so follow the window's
// focus events instead. A new window normally starts focused.
let windowFocused = true;
let attentionRequested = false;
let currentDistraction = null;
let nudgeNotification = null;
let windowTitle = 'pop_OUT';
let savedState = '';
let snapshot = {
  revision: -1, available: false, backend: null, active: null, lastExternal: null, openApps: [],
  idle: false, locked: false, idleAvailable: false,
};
let allowed = new Set();
let savedBackend = null;

function invoke(command, args) {
  return bridge ? bridge.core.invoke(command, args) : Promise.reject(new Error('No Tauri bridge'));
}

function oldWebStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function currentPreset() {
  return settings.presets.find((preset) => preset.id === settings.lastPresetId) ?? settings.presets[0];
}

/** Shows the chosen preset's list for this desktop's backend (X11 and Wayland name apps differently). */
function loadApps() {
  selectedApps.clear();
  for (const app of currentPreset().apps[savedBackend] ?? []) selectedApps.set(app.toLowerCase(), app);
}

function saveApps() {
  if (savedBackend) {
    currentPreset().apps[savedBackend] = [...selectedApps.values()];
    writeSettings(settings);
  }
}

function updatePresets() {
  const labels = copy[locale];
  const options = settings.presets.map((preset) => new Option(presetLabel(preset, labels), preset.id));
  presetSelect.replaceChildren(...options);
  presetSelect.value = currentPreset().id;
  addPreset.disabled = settings.presets.length >= maxPresets;
  deletePreset.hidden = settings.presets.length <= 1;
}

function choosePreset(id) {
  settings.lastPresetId = id;
  writeSettings(settings);
  loadApps();
  updatePresets();
  updatePicker();
  render();
}

function editPresetName(editing) {
  presetRow.hidden = editing;
  presetEditor.hidden = !editing;
  if (editing) {
    presetName.value = presetLabel(currentPreset(), copy[locale]);
    presetName.focus();
    presetName.select();
  } else {
    renamePreset.focus();
  }
}

function requestAppInfo(ids) {
  const missing = unknownIds(ids, appInfo, pendingInfo);
  if (!missing.length || !bridge) return;
  for (const id of missing) pendingInfo.add(id.toLowerCase());
  invoke('app_info', { ids: missing })
    .catch(() => [])
    .then((list) => {
      for (const id of missing) pendingInfo.delete(id.toLowerCase());
      // Remember misses and failures too, so an app without an entry isn't asked about again.
      for (const id of missing) appInfo.set(id.toLowerCase(), { name: null, icon: null });
      for (const item of Array.isArray(list) ? list : []) {
        if (typeof item?.id !== 'string') continue;
        appInfo.set(item.id.toLowerCase(), {
          name: typeof item.name === 'string' ? item.name : null,
          icon: typeof item.icon === 'string' && item.icon.startsWith('data:image/') ? item.icon : null,
        });
      }
      updatePicker();
      render();
    });
}

/** A chip label: the app's icon when it has one, then its name; the raw ID shows on hover. */
function chipLabel(button, id, text) {
  const icon = appInfo.get(id.toLowerCase())?.icon;
  if (icon) {
    const image = document.createElement('img');
    image.src = icon;
    image.alt = '';
    image.className = 'app-icon';
    image.width = 16;
    image.height = 16;
    button.append(image);
  }
  button.append(text);
  if (appName(appInfo, id) !== id) button.title = id;
}

function addSelected(id) {
  selectedApps.set(id.toLowerCase(), id);
  saveApps();
  updatePicker();
  render();
}

/** Every open app not yet in the list, as one-click "app +" buttons. */
function updateOpenApps(labels) {
  const open = (snapshot.openApps ?? []).filter((id) => !selectedApps.has(id.toLowerCase()));
  const offered = sortByName(open, appInfo, locale);
  openLabel.hidden = offered.length === 0;
  openList.replaceChildren(...offered.map((id, index) => {
    const item = document.createElement('li');
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'secondary';
    // "Name +" mirrors the "Name ×" chips above; the sign says what a click does.
    chipLabel(add, id, appName(appInfo, id) + ' +');
    add.setAttribute('aria-label', labels.add + ' ' + appName(appInfo, id));
    add.addEventListener('click', () => {
      addSelected(id);
      // Stay in this list, so several apps can be added in a row from the keyboard.
      const next = openList.children[Math.min(index, openList.children.length - 1)];
      (next?.firstElementChild ?? appList.lastElementChild?.firstElementChild ?? task).focus();
    });
    item.append(add);
    return item;
  }));
  return offered;
}

function updatePicker() {
  const labels = copy[locale];
  const candidate = snapshot.lastExternal;
  picker.hidden = !snapshot.available;
  nudgeFields.hidden = !snapshot.available;
  awayField.hidden = !snapshot.idleAvailable;
  moreSettings.hidden = nudgeFields.hidden && awayField.hidden;
  byId('picker-hint').textContent = labels.picker;
  appList.setAttribute('aria-label', labels.apps);
  requestAppInfo([...selectedApps.values(), ...(snapshot.openApps ?? []), candidate]);
  const offered = updateOpenApps(labels);
  // The last app you used, in case it has closed since; an open one is already offered above.
  addApp.hidden = !candidate || selectedApps.has(candidate.toLowerCase())
    || offered.some((id) => id.toLowerCase() === candidate.toLowerCase());
  if (candidate) addApp.textContent = labels.add + ' ' + appName(appInfo, candidate);

  appList.replaceChildren();
  for (const [key, name] of selectedApps) {
    const item = document.createElement('li');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    chipLabel(remove, name, appName(appInfo, name) + ' ×');
    remove.setAttribute('aria-label', appName(appInfo, name) + ' — ' + labels.remove);
    remove.addEventListener('click', () => {
      selectedApps.delete(key);
      saveApps();
      updatePicker();
      render();
      (addApp.hidden ? task : addApp).focus();
    });
    item.append(remove);
    appList.append(item);
  }
}

function applySnapshot(next) {
  if (next.revision <= snapshot.revision) return;
  const pickerChanged = next.available !== snapshot.available || next.lastExternal !== snapshot.lastExternal
    || next.backend !== snapshot.backend || next.idleAvailable !== snapshot.idleAvailable
    || String(next.openApps) !== String(snapshot.openApps);
  if (next.backend && savedBackend !== next.backend) {
    savedBackend = next.backend;
    loadApps();
  }
  snapshot = next;
  requestAppInfo([next.active]);
  if (pickerChanged) updatePicker();
  render();
}

presetSelect.addEventListener('change', () => choosePreset(presetSelect.value));
renamePreset.addEventListener('click', () => editPresetName(true));
addPreset.addEventListener('click', () => {
  if (settings.presets.length >= maxPresets) return;
  const preset = newPreset(settings.presets, copy[locale]);
  settings.presets.push(preset);
  choosePreset(preset.id);
  // A new preset starts empty: name it first, then add its apps.
  editPresetName(true);
});
savePreset.addEventListener('click', () => {
  const preset = currentPreset();
  preset.name = renamedTo(preset, presetName.value, copy[locale]);
  writeSettings(settings);
  updatePresets();
  editPresetName(false);
});
deletePreset.addEventListener('click', () => {
  const remaining = withoutPreset(settings.presets, currentPreset().id);
  if (remaining === settings.presets) return;
  settings.presets = remaining;
  editPresetName(false);
  choosePreset(remaining[0].id);
});
presetName.addEventListener('keydown', (event) => {
  // Enter would submit the form and start a session; here it only saves the name.
  if (event.key === 'Enter') {
    event.preventDefault();
    savePreset.click();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    editPresetName(false);
  }
});

addApp.addEventListener('click', () => {
  const candidate = snapshot.lastExternal;
  if (!candidate) return;
  addSelected(candidate);
  appList.lastElementChild.firstElementChild.focus();
});

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// Pip plays a short animation when its mood changes and is still otherwise, so nothing
// redraws while you work.
const wiggle = [0, 33.333, 66.667, 100, 100]
  .map((x) => ({ backgroundPositionX: x + '%', easing: 'steps(1, end)' }));

function setMood(next) {
  if (pip.dataset.mood === next) return;
  pip.dataset.mood = next;
  if (!reducedMotion.matches && !document.hidden && pip.animate) {
    pip.animate(wiggle, { duration: 2000 / 3, iterations: 3 });
  }
}

function sendNudge() {
  const text = nudgeText(taskName, copy[locale]);
  // A repeat replaces the earlier notification instead of stacking a new one.
  const earlier = nudgeNotification ?? Promise.resolve(0);
  nudgeNotification = earlier
    .then((replaces) => invoke('notify', { ...text, replaces }))
    .catch(() => 0);
  requestAttention(true);
}

// Highlights pop_OUT in the taskbar or dock until you come back to it.
function requestAttention(wanted) {
  if (wanted === attentionRequested) return;
  attentionRequested = wanted;
  appWindow?.requestUserAttention(wanted ? attention : null).catch(() => {});
}

function endNudge() {
  const shown = nudgeNotification;
  nudgeNotification = null;
  // Back at work: the reminder is no longer true, so take it off the screen.
  shown?.then((id) => id && invoke('close_notification', { id })).catch(() => {});
  requestAttention(false);
}

function finish() {
  // The countdown only moves while you focus, so reaching zero means all of it was focus.
  finished = { focusedMs: durationMs, drifts: stats.drifts, longestMs: stats.longestMs };
  addToToday(dayKey(new Date()), durationMs);
  writeSession(null);
  savedState = '';
  invoke('notify', { ...doneText(taskName, wholeMinutes(durationMs), copy[locale]), replaces: 0 })
    .catch(() => {});
  requestAttention(true);
}

function saveSession(ms, force = false) {
  if (!session || phase === 'done') return;
  // Saved on phase changes and once a minute while counting, never every second.
  const state = phase + ':' + Math.ceil(ms / 60_000);
  if (state === savedState && !force) return;
  savedState = state;
  const streak = stats.streakFrom === null ? 0 : stats.streakFrom - ms;
  writeSession({
    task: taskName,
    durationMs,
    remainingMs: Math.max(1, Math.round(ms)),
    allowed: [...allowed],
    drifts: stats.drifts,
    longestMs: Math.max(stats.longestMs, streak),
  });
}

function render() {
  clearTimeout(tick);
  tick = undefined;
  const now = performance.now();
  const previous = phase;
  phase = 'ready';
  if (session) {
    if (status(session, now) === 'done') {
      phase = 'done';
    } else {
      phase = manuallyPaused ? 'paused' : appPhase(snapshot, allowed);
      // The minutes without input before the idle signal were not focus either.
      const excludeMs = phase === 'idle' && previous === 'running' && snapshot.idle
        ? Number(away.value) * 60_000
        : 0;
      session = phase === 'running' ? resume(session, now) : pause(session, now, excludeMs);
    }
  }
  const ms = session ? remaining(session, now) : (parseMinutes(minutes.value) ?? 25) * 60_000;
  if (session) stats = trackStats(stats, previous, phase, ms);
  if (sessionEffects(previous, phase).includes('done')) finish();

  const before = currentDistraction;
  currentDistraction = distraction(currentDistraction, phase, now, Number(grace.value) * 1000);
  if (before?.notified && !currentDistraction?.notified) endNudge();
  let nudge = phase === 'distracted' ? currentDistraction : null;
  if (nudge && now >= nudge.deadline) {
    currentDistraction = nudge = nudged(nudge, now, Number(repeat.value) * 1000);
    sendNudge();
  }

  const labels = copy[locale];
  // Seconds only matter while you look at pop_OUT; otherwise it wakes once a minute.
  const precise = !session || phase === 'done' || hovered || windowFocused;
  setText(clock, clockText(ms, precise, labels));
  const statusText = nudge?.notified ? labels.nudged
    : phase === 'paused' && restored ? labels.restored
      : labels[phase];
  setText(message, statusText);
  setText(heading, session ? taskName : labels.heading);
  activeApp.hidden = allowed.size === 0 || !snapshot.active || !session || phase === 'done';
  if (!activeApp.hidden) setText(activeApp, labels.active + ' · ' + appName(appInfo, snapshot.active));

  const note = phase === 'done' && finished ? summaryText(finished, labels, locale) : '';
  summary.hidden = !note;
  setText(summary, note);
  // Read on every screen, so an earlier day's total is deleted even during a session.
  const day = todayTotal(phase, new Date());
  const todayMinutes = wholeMinutes(day.shownMs);
  today.hidden = todayMinutes === 0;
  setText(today, todayMinutes ? fill(labels.today, { minutes: todayMinutes }) : '');

  setText(detection, footerNote({
    available: snapshot.available,
    backend: snapshot.backend,
    sessionActive: Boolean(session),
    allowedCount: allowed.size,
    selectedCount: selectedApps.size,
    grace: grace.value,
  }, labels));
  form.hidden = Boolean(session);
  actions.hidden = !session;
  toggle.hidden = phase === 'done';
  setText(toggle, manuallyPaused ? labels.resume : labels.pause);
  document.body.dataset.phase = phase;
  setMood(mood(phase, Boolean(nudge?.notified)));

  // The taskbar shows the time left, so you can check it without switching to pop_OUT.
  const title = titleFor({ sessionActive: Boolean(session), phase, ms, task: taskName }, labels);
  if (title !== windowTitle) {
    windowTitle = title;
    document.title = title;
    appWindow?.setTitle(title).catch(() => {});
  }
  saveSession(ms);

  if (phase === 'running') {
    tick = setTimeout(render, nextTick(ms, precise));
  } else if (currentDistraction?.waitingUntil) {
    tick = setTimeout(render, Math.max(1, currentDistraction.waitingUntil - now));
  } else if (nudge && Number.isFinite(nudge.deadline)) {
    tick = setTimeout(render, Math.max(1, nudge.deadline - now));
  } else if (phase === 'done' && document.activeElement === document.body) {
    reset.focus();
  }
  // With nothing sooner to wake for, wake at midnight on any screen: the day's total goes back to
  // zero and its file is deleted. A running timer redraws within a minute anyway.
  if (tick === undefined && day.wakeMs !== null) tick = setTimeout(render, day.wakeMs);
}

// `required` rejects an empty task, but spaces alone pass it, so check the trimmed text.
function updateTaskValidity() {
  task.setCustomValidity(taskError(task.value, copy[locale]));
  if (task.validity.valid) task.removeAttribute('aria-invalid');
}

// The duration is a text field (see parseMinutes), so it checks its own range and tells screen
// readers its value itself, as a number field would (the 1 to 180 range is in index.html).
function updateMinutesValidity() {
  minutes.setCustomValidity(minutesError(minutes.value, copy[locale]));
  if (minutes.validity.valid) minutes.removeAttribute('aria-invalid');
  const { valueNow, valueText } = minutesAria(minutes.value, copy[locale]);
  setOrRemove(minutes, 'aria-valuenow', valueNow);
  setOrRemove(minutes, 'aria-valuetext', valueText);
}

function setOrRemove(element, name, value) {
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

/** "System language" first, then each language in its own name and script. */
function updateLanguages(labels) {
  const system = new Option(labels.systemLanguage, '');
  const options = languages.map(({ code, name, tag }) => {
    const option = new Option(name, code);
    // Read each name in its own language, so a screen reader says "Français" the French way.
    option.lang = tag;
    return option;
  });
  language.replaceChildren(system, ...options);
  language.value = settings.language ?? '';
  language.setAttribute('aria-label', labels.languageLabel);
}

function translate() {
  const labels = copy[locale];
  const page = pageLanguage(locale);
  document.documentElement.lang = page.lang;
  // Arabic reads right to left; the layout mirrors with it.
  document.documentElement.dir = page.dir;
  for (const element of document.querySelectorAll('[data-copy]')) {
    element.textContent = labels[element.dataset.copy];
  }
  task.placeholder = labels.placeholder;
  updateLanguages(labels);
  updateTaskValidity();
  updateMinutesValidity();
  updatePresets();
  updatePicker();
  render();
}

task.addEventListener('input', updateTaskValidity);
task.addEventListener('invalid', () => {
  task.setAttribute('aria-invalid', 'true');
  setText(message, copy[locale].taskRequired);
});
minutes.addEventListener('invalid', () => {
  minutes.setAttribute('aria-invalid', 'true');
  setText(message, copy[locale].minutesInvalid);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  updateTaskValidity();
  updateMinutesValidity();
  if (!task.reportValidity() || !minutes.reportValidity()) return;
  taskName = task.value.trim();
  settings.minutes = parseMinutes(minutes.value);
  minutes.value = String(settings.minutes);
  writeSettings(settings);
  allowed = snapshot.available ? new Set(selectedApps.keys()) : new Set();
  manuallyPaused = false;
  restored = false;
  durationMs = settings.minutes * 60_000;
  stats = newStats();
  finished = null;
  savedState = '';
  session = createSession(durationMs, performance.now());
  render();
  toggle.focus();
});

toggle.addEventListener('click', () => {
  manuallyPaused = !manuallyPaused;
  restored = false;
  render();
});

reset.addEventListener('click', () => {
  const now = performance.now();
  if (session && status(session, now) !== 'done') {
    // Count the focus of a session you end early too.
    addToToday(dayKey(new Date()), durationMs - remaining(session, now));
  }
  session = null;
  allowed = new Set();
  manuallyPaused = false;
  restored = false;
  stats = newStats();
  finished = null;
  writeSession(null);
  savedState = '';
  render();
  task.focus();
});

language.addEventListener('change', () => {
  settings.language = language.value || null;
  writeSettings(settings);
  locale = settings.language ?? systemLanguage(systemLanguages());
  translate();
});
// Following the system: switch along if its language changes while pop_OUT is open.
window.addEventListener('languagechange', () => {
  if (settings.language) return;
  locale = systemLanguage(systemLanguages());
  translate();
});

minutes.addEventListener('input', () => {
  updateMinutesValidity();
  render();
});
// Show typed Arabic-Indic or full-width digits back in the Western digits the clock uses.
minutes.addEventListener('change', () => {
  const chosen = parseMinutes(minutes.value);
  if (chosen !== null) minutes.value = String(chosen);
});
minutes.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  minutes.value = String(stepMinutes(minutes.value, event.key === 'ArrowUp' ? 1 : -1));
  updateMinutesValidity();
  render();
});
grace.addEventListener('change', () => {
  settings.grace = Number(grace.value);
  writeSettings(settings);
  render();
});
repeat.addEventListener('change', () => {
  settings.repeat = Number(repeat.value);
  writeSettings(settings);
});
away.addEventListener('change', () => {
  settings.away = Number(away.value);
  writeSettings(settings);
  invoke('set_away_minutes', { minutes: settings.away }).catch(() => {});
});
document.addEventListener('visibilitychange', () => {
  render();
  if (session) saveSession(remaining(session, performance.now()), true);
});
window.addEventListener('focus', () => {
  windowFocused = true;
  requestAttention(false);
  render();
});
window.addEventListener('blur', () => {
  windowFocused = false;
  render();
});
document.documentElement.addEventListener('mouseenter', () => {
  hovered = true;
  render();
});
document.documentElement.addEventListener('mouseleave', () => {
  hovered = false;
  render();
});

const saved = readSession();
if (saved) {
  // Come back paused: the time while pop_OUT was closed was not tracked.
  taskName = saved.task;
  durationMs = saved.durationMs;
  allowed = new Set(saved.allowed);
  stats = { ...newStats(), drifts: saved.drifts, longestMs: saved.longestMs };
  session = restoreSession(saved.remainingMs);
  manuallyPaused = true;
  restored = true;
}

translate();

if (bridge) {
  // Subscribe before reading the initial value and ignore snapshots older than a received event.
  bridge.event.listen('active-app', ({ payload }) => applySnapshot(payload))
    .then(() => invoke('focus_snapshot'))
    .then(applySnapshot)
    .catch(() => {});
  // Timers don't count time asleep, so after a suspend redraw at once: a day that ended while
  // the computer slept starts now, and its total is deleted (see bus.rs).
  bridge.event.listen('resumed', () => render()).catch(() => {});
  invoke('set_away_minutes', { minutes: settings.away }).catch(() => {});
  // Save the exact time left when the window closes; minute-by-minute saves cover crashes.
  appWindow?.onCloseRequested(() => {
    try {
      if (session) saveSession(remaining(session, performance.now()), true);
    } catch {
      // Closing must never be blocked.
    }
    // The window closes once the files are written, or after a second at most.
    return Promise.race([store.flush(), new Promise((resolve) => setTimeout(resolve, 1000))]);
  }).catch(() => {});
}
