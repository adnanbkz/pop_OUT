import { createSession, pause, remaining, resume, status } from './timer.mjs';

const copy = {
  es: {
    heading: 'Tu sesión de enfoque', task: 'Tarea', minutes: 'Duración en minutos',
    placeholder: '¿En qué vas a trabajar?', start: 'Iniciar sesión', pause: 'Pausar',
    resume: 'Reanudar', reset: 'Nueva sesión', ready: 'Ponle nombre a tu próxima tarea.',
    running: 'Pip te acompaña mientras trabajas.', paused: 'Sesión en pausa.',
    done: '¡Tiempo cumplido! Buen trabajo.', note: 'Temporizador manual · Todo se queda en este equipo',
    language: 'English', switchLabel: 'Switch to English',
  },
  en: {
    heading: 'Your focus session', task: 'Task', minutes: 'Duration in minutes',
    placeholder: 'What are you working on?', start: 'Start session', pause: 'Pause',
    resume: 'Resume', reset: 'New session', ready: 'Name your next task.',
    running: 'Pip is here while you work.', paused: 'Session paused.',
    done: 'Time’s up! Nice work.', note: 'Manual timer · Everything stays on this device',
    language: 'Español', switchLabel: 'Cambiar a español',
  },
};

const byId = (id) => document.getElementById(id);
const form = byId('setup');
const task = byId('task');
const minutes = byId('minutes');
const clock = byId('remaining');
const message = byId('status');
const heading = byId('heading');
const language = byId('language');
const actions = byId('actions');
const toggle = byId('toggle');
const reset = byId('reset');

let locale = navigator.language.startsWith('es') ? 'es' : 'en';
let session = null;
let taskName = '';
let tick;

function format(ms) {
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

function render() {
  clearTimeout(tick);
  const now = performance.now();
  const phase = session ? status(session, now) : 'ready';
  const ms = session ? remaining(session, now) : (minutes.valueAsNumber || 25) * 60_000;
  const labels = copy[locale];
  const time = format(Math.max(0, ms));

  if (clock.textContent !== time) clock.textContent = time;
  if (message.textContent !== labels[phase]) message.textContent = labels[phase];
  heading.textContent = session ? taskName : labels.heading;
  form.hidden = Boolean(session);
  actions.hidden = !session;
  toggle.hidden = phase === 'done';
  toggle.textContent = phase === 'paused' ? labels.resume : labels.pause;
  document.body.dataset.phase = phase;

  if (phase === 'running') {
    // When minimized, only schedule the completion callback.
    const delay = document.hidden ? ms : ms % 1000 || 1000;
    tick = setTimeout(render, Math.max(1, delay));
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
  render();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  taskName = task.value.trim();
  if (!taskName) {
    task.focus();
    return;
  }
  session = createSession(minutes.valueAsNumber * 60_000, performance.now());
  render();
  toggle.focus();
});

toggle.addEventListener('click', () => {
  const now = performance.now();
  session = status(session, now) === 'paused' ? resume(session, now) : pause(session, now);
  render();
});

reset.addEventListener('click', () => {
  session = null;
  render();
  task.focus();
});

language.addEventListener('click', () => {
  locale = locale === 'es' ? 'en' : 'es';
  translate();
});

minutes.addEventListener('input', render);
document.addEventListener('visibilitychange', render);

translate();
