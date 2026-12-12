import { readSettings, writeSettings } from './settings.mjs';
import { appPhase, distraction } from './focus.mjs';
import { createSession, pause, remaining, resume, status } from './timer.mjs';

const copy = {
  es: {
    heading: 'Tu sesión de enfoque', task: 'Tarea', minutes: 'Duración en minutos',
    placeholder: '¿En qué vas a trabajar?', start: 'Iniciar sesión', pause: 'Pausar',
    resume: 'Reanudar', reset: 'Nueva sesión', ready: 'Ponle nombre a tu próxima tarea.',
    running: 'Pip te acompaña mientras trabajas.', paused: 'Sesión en pausa.',
    done: '¡Tiempo cumplido! Buen trabajo.', note: 'Temporizador manual · Todo se queda en este equipo',
    apps: 'Aplicaciones de trabajo', picker: 'Abre una aplicación, vuelve aquí y añádela. Si dejas la lista vacía, el reloj es manual.',
    add: 'Añadir', remove: 'Quitar', active: 'Aplicación activa',
    waiting: 'Abre una aplicación de trabajo para que el reloj avance.',
    distracted: 'El reloj está en pausa mientras estás fuera de tus aplicaciones de trabajo.',
    nudged: 'Pip · ¿Volvemos a la tarea que elegiste?',
    unavailable: 'Detección no disponible. El reloj está en pausa.',
    manual: 'Temporizador manual · El escritorio no ofrece detección compatible',
    automatic: 'Detección local en {backend} · Pip te avisa tras {seconds} s fuera de tus apps',
    grace: 'Avisar tras', seconds10: '10 segundos', seconds30: '30 segundos', seconds60: '60 segundos',
    language: 'English', switchLabel: 'Switch to English',
  },
  en: {
    heading: 'Your focus session', task: 'Task', minutes: 'Duration in minutes',
    placeholder: 'What are you working on?', start: 'Start session', pause: 'Pause',
    resume: 'Resume', reset: 'New session', ready: 'Name your next task.',
    running: 'Pip is here while you work.', paused: 'Session paused.',
    done: 'Time’s up! Nice work.', note: 'Manual timer · Everything stays on this device',
    apps: 'Work apps', picker: 'Open an app, come back here, and add it. Leave the list empty for a manual timer.',
    add: 'Add', remove: 'Remove', active: 'Active app',
    waiting: 'Open a work app to start counting.',
    distracted: 'The timer is paused while you’re outside your work apps.',
    nudged: 'Pip · Ready to get back to your task?',
    unavailable: 'App detection is unavailable. The timer is paused.',
    manual: 'Manual timer · App detection is unavailable on this desktop',
    automatic: 'Local detection on {backend} · Pip nudges after {seconds}s outside your work apps',
    grace: 'Remind me after', seconds10: '10 seconds', seconds30: '30 seconds', seconds60: '60 seconds',
    language: 'Español', switchLabel: 'Cambiar a español',
  },
};

const byId = (id) => document.getElementById(id);
const form = byId('setup');
const task = byId('task');
const minutes = byId('minutes');
const grace = byId('grace');
const clock = byId('remaining');
const message = byId('status');
const heading = byId('heading');
const language = byId('language');
const actions = byId('actions');
const toggle = byId('toggle');
const reset = byId('reset');
const activeApp = byId('active-app');
const picker = byId('app-picker');
const appList = byId('allowed-apps');
const addApp = byId('add-app');
const bridge = window.__TAURI__;
const selectedApps = new Map();
const settings = readSettings();
minutes.value = String(settings.minutes);
grace.value = String(settings.grace);

let locale = settings.language ?? (navigator.language.startsWith('es') ? 'es' : 'en');
let session = null;
let taskName = '';
let tick;
let manuallyPaused = false;
let currentDistraction = null;
let snapshot = { revision: -1, available: false, backend: null, active: null, lastExternal: null };
let allowed = new Set();
let savedBackend = null;

function saveApps() {
  if (savedBackend) {
    settings.apps[savedBackend] = [...selectedApps.values()];
    writeSettings(settings);
  }
}

function updatePicker() {
  const labels = copy[locale];
  const candidate = snapshot.lastExternal;
  picker.hidden = !snapshot.available;
  byId('picker-hint').textContent = labels.picker;
  appList.setAttribute('aria-label', labels.apps);
  addApp.hidden = !candidate || selectedApps.has(candidate.toLowerCase());
  if (candidate) addApp.textContent = labels.add + ' ' + candidate;

  appList.replaceChildren();
  for (const [key, name] of selectedApps) {
    const item = document.createElement('li');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = name + ' ×';
    remove.setAttribute('aria-label', name + ' — ' + labels.remove);
    remove.addEventListener('click', () => {
      selectedApps.delete(key);
      saveApps();
      updatePicker();
      (addApp.hidden ? task : addApp).focus();
    });
    item.append(remove);
    appList.append(item);
  }
  document.querySelector('.note[data-copy=note]').textContent = snapshot.available
    ? labels.automatic.replace('{backend}', snapshot.backend === 'wayland' ? 'Wayland' : 'X11')
      .replace('{seconds}', grace.value)
    : labels.manual;
}

function applySnapshot(next) {
  if (next.revision <= snapshot.revision) return;
  const pickerChanged = next.available !== snapshot.available || next.lastExternal !== snapshot.lastExternal
    || next.backend !== snapshot.backend;
  if (next.backend && savedBackend !== next.backend) {
    savedBackend = next.backend;
    selectedApps.clear();
    for (const app of settings.apps[savedBackend] ?? []) selectedApps.set(app.toLowerCase(), app);
  }
  snapshot = next;
  if (pickerChanged) updatePicker();
  render();
}

addApp.addEventListener('click', () => {
  const candidate = snapshot.lastExternal;
  if (!candidate) return;
  selectedApps.set(candidate.toLowerCase(), candidate);
  saveApps();
  updatePicker();
  appList.lastElementChild.firstElementChild.focus();
});

function format(ms) {
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

function render() {
  clearTimeout(tick);
  const now = performance.now();
  let phase = 'ready';
  if (session) {
    if (status(session, now) === 'done') {
      phase = 'done';
    } else {
      phase = manuallyPaused ? 'paused' : appPhase(snapshot, allowed);
      session = phase === 'running' ? resume(session, now) : pause(session, now);
    }
  }
  currentDistraction = distraction(currentDistraction, phase, now, Number(grace.value) * 1000);
  const nudge = phase === 'distracted' ? currentDistraction : null;
  if (nudge && !nudge.notified && now >= nudge.deadline) {
    nudge.notified = true;
    bridge?.core.invoke('notify', {
      title: 'Pip · pop_OUT',
      body: locale === 'es' ? '¿Volvemos a la tarea que elegiste?' : 'Ready to get back to your task?',
      replaces: 0,
    }).catch(() => {});
  }
  const ms = session ? remaining(session, now) : (minutes.valueAsNumber || 25) * 60_000;
  const labels = copy[locale];
  const time = format(Math.max(0, ms));

  if (clock.textContent !== time) clock.textContent = time;
  const statusText = nudge?.notified ? labels.nudged : labels[phase];
  if (message.textContent !== statusText) message.textContent = statusText;
  const title = session ? taskName : labels.heading;
  if (heading.textContent !== title) heading.textContent = title;
  activeApp.hidden = allowed.size === 0 || !snapshot.active || !session;
  if (!activeApp.hidden) {
    const text = labels.active + ' · ' + snapshot.active;
    if (activeApp.textContent !== text) activeApp.textContent = text;
  }
  form.hidden = Boolean(session);
  actions.hidden = !session;
  toggle.hidden = phase === 'done';
  toggle.textContent = manuallyPaused ? labels.resume : labels.pause;
  document.body.dataset.phase = phase;

  if (phase === 'running') {
    // When minimized, only schedule the completion callback.
    const delay = document.hidden ? ms : ms % 1000 || 1000;
    tick = setTimeout(render, Math.max(1, delay));
  } else if (currentDistraction?.waitingUntil) {
    tick = setTimeout(render, Math.max(1, currentDistraction.waitingUntil - now));
  } else if (nudge && !nudge.notified) {
    tick = setTimeout(render, Math.max(1, nudge.deadline - now));
  } else if (phase === 'done' && document.activeElement === document.body) {
    reset.focus();
  }
}

function translate() {
  const labels = copy[locale];
  document.documentElement.lang = locale;
  for (const element of document.querySelectorAll('[data-copy]')) {
    element.textContent = labels[element.dataset.copy];
  }
  task.placeholder = labels.placeholder;
  language.textContent = labels.language;
  language.setAttribute('aria-label', labels.switchLabel);
  updatePicker();
  render();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  taskName = task.value.trim();
  if (!taskName) {
    task.focus();
    return;
  }
  settings.minutes = minutes.valueAsNumber;
  writeSettings(settings);
  allowed = snapshot.available ? new Set(selectedApps.keys()) : new Set();
  manuallyPaused = false;
  session = createSession(minutes.valueAsNumber * 60_000, performance.now());
  render();
  toggle.focus();
});

toggle.addEventListener('click', () => {
  manuallyPaused = !manuallyPaused;
  render();
});

reset.addEventListener('click', () => {
  session = null;
  allowed = new Set();
  manuallyPaused = false;
  render();
  task.focus();
});

language.addEventListener('click', () => {
  locale = locale === 'es' ? 'en' : 'es';
  settings.language = locale;
  writeSettings(settings);
  translate();
});

minutes.addEventListener('input', render);
grace.addEventListener('change', () => {
  settings.grace = Number(grace.value);
  writeSettings(settings);
  updatePicker();
});
document.addEventListener('visibilitychange', render);

translate();

if (bridge) {
  // Subscribe before reading the initial value and ignore snapshots older than a received event.
  bridge.event.listen('active-app', ({ payload }) => applySnapshot(payload))
    .then(() => bridge.core.invoke('focus_snapshot'))
    .then(applySnapshot)
    .catch(() => {});
}
