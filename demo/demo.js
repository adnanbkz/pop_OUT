'use strict';

const text = {
  es: {
    title: 'pop_OUT · Un pequeño empujón para volver al foco',
    skip: 'Saltar a la demo',
    nav: 'Navegación principal',
    demo: 'Demo',
    how: 'Cómo funciona',
    eyebrow: 'EXTENSIÓN DE CONCENTRACIÓN',
    headline: 'Vuelve a',
    headlineAccent: 'lo tuyo.',
    intro: 'Dile a pop_OUT qué vas a hacer. El reloj avanza mientras sigues en los sitios de tu tarea. Si te desvías, Pip te ayuda a volver.',
    start: 'Iniciar demo',
    reset: 'Reiniciar demo',
    privacy: 'Funciona en tu navegador. Sin cuenta.',
    simulation: 'Demo interactiva',
    rotate: 'Girar escena',
    scenarios: 'Cambiar situación',
    focusTime: 'Tiempo de enfoque',
    focus: 'En tarea',
    drift: 'Distracción',
    return: 'De vuelta',
    initial: 'Prueba qué pasa cuando cambias de sitio durante una sesión.',
    focusHint: 'Estás en un sitio de tu perfil. El tiempo de concentración cuenta.',
    driftHint: 'El reloj se pausa. La demo simula que ya han pasado los 30 segundos de espera.',
    returnHint: 'Vuelves a un sitio del perfil. El reloj sigue desde donde estaba.',
    focusSpeech: '¡A por ello!',
    driftSpeech: '¿Volvemos al proyecto?',
    returnSpeech: '¡Ya estás de vuelta!',
    projectHost: 'proyecto.local',
    driftHost: 'videos.local',
    done: 'Meta alcanzada',
    doneSpeech: '¡Lo lograste!',
    howIntro: 'Tú eliges a qué dedicarle tiempo. pop_OUT te ayuda a seguir ahí.',
    step1: 'Elige tus sitios',
    detail1: 'Escribe una tarea y elige un perfil de sitios permitidos, como Estudio o Proyecto.',
    step2: 'El reloj se detiene',
    detail2: 'Si cambias a un sitio fuera del perfil, tu tiempo de concentración deja de contar.',
    step3: 'Pip te ayuda a volver',
    detail3: 'Si te quedas allí más de 30 segundos, Pip aparece con un recordatorio. Puedes ajustar esa espera.',
    sourceTitle: 'Pip cabe en tu navegador.',
    sourceIntro: 'Código abierto y ajustes guardados en tu dispositivo.',
    install: 'Instalar desde el código',
    footer: 'Código abierto · Licencia MIT',
  },
  en: {
    title: 'pop_OUT · A little nudge back to focus',
    skip: 'Skip to demo',
    nav: 'Main navigation',
    demo: 'Demo',
    how: 'How it works',
    eyebrow: 'BROWSER EXTENSION FOR FOCUS',
    headline: 'Find your',
    headlineAccent: 'focus again.',
    intro: 'Tell pop_OUT what you’re working on. The timer moves while you’re on the right sites. If you drift, Pip helps you get back.',
    start: 'Start demo',
    reset: 'Reset demo',
    privacy: 'Runs in your browser. No account.',
    simulation: 'Interactive demo',
    rotate: 'Rotate scene',
    scenarios: 'Change scenario',
    focusTime: 'Focus time',
    focus: 'On track',
    drift: 'Distracted',
    return: 'Back on track',
    initial: 'See what happens when you change sites during a session.',
    focusHint: 'You’re on a site in your preset. Focus time counts.',
    driftHint: 'The timer pauses. The demo skips the 30-second wait for a nudge.',
    returnHint: 'You’re back on a site in your preset. The timer picks up where it left off.',
    focusSpeech: 'You’ve got this!',
    driftSpeech: 'Back to your project?',
    returnSpeech: 'Welcome back!',
    projectHost: 'project.local',
    driftHost: 'videos.local',
    done: 'Goal reached',
    doneSpeech: 'You made it!',
    howIntro: 'You choose what to spend time on. pop_OUT helps you stay there.',
    step1: 'Choose your sites',
    detail1: 'Name a task and pick a preset of allowed sites, such as Study or Project.',
    step2: 'The clock pauses',
    detail2: 'When you visit a site outside your preset, the timer stops counting focus time.',
    step3: 'Pip brings you back',
    detail3: 'Stay there for 30 seconds and Pip appears with a nudge. You can adjust the wait.',
    sourceTitle: 'Pip lives in your browser.',
    sourceIntro: 'Open source, with settings stored on your device.',
    install: 'Install from source',
    footer: 'Open source · MIT license',
  },
};

const frame = document.querySelector('.demo-frame');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const localeButton = document.querySelector('.locale');
const sessionButton = document.getElementById('session-action');
const sessionLabel = sessionButton.lastElementChild;
const timer = document.getElementById('timer');
const timerSummary = document.getElementById('timer-summary');
const caption = document.getElementById('caption');
const simStatus = document.getElementById('sim-status');
const speech = document.getElementById('pet-speech');
const host = document.getElementById('host');

const goalMs = 25 * 60_000;
let locale = 'es';
let scenario = 'focus';
let running = false;
let storedMs = 0;
let activeSince = null;
let tick;
let completed = false;

function elapsed() {
  const activeMs = activeSince === null ? 0 : performance.now() - activeSince;
  return Math.min(goalMs, storedMs + activeMs);
}

function stopCounting() {
  storedMs = elapsed();
  activeSince = null;
  clearTimeout(tick);
}

function updateTimer() {
  const currentMs = elapsed();
  const totalSeconds = Math.floor(currentMs / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  const displayed = minutes + ':' + seconds;
  timer.firstChild.nodeValue = displayed;
  timerSummary.textContent = text[locale].focusTime + ' ' + displayed + ' / 25:00';

  if (currentMs === goalMs && !completed) {
    stopCounting();
    completed = true;
    render();
  }

  if (activeSince !== null) {
    tick = setTimeout(updateTimer, 1000 - (currentMs % 1000));
  }
}

function syncTimer() {
  stopCounting();
  if (running && !completed && scenario !== 'drift' && !document.hidden) {
    activeSince = performance.now();
  }
  updateTimer();
}

function render() {
  const copy = text[locale];
  frame.dataset.scenario = scenario;
  sessionButton.dataset.running = String(running);
  sessionLabel.textContent = running ? copy.reset : copy.start;
  const captionKey = running ? scenario + 'Hint' : 'initial';
  const nextCaption = completed ? copy.done : copy[captionKey];
  if (caption.textContent !== nextCaption) caption.textContent = nextCaption;
  simStatus.textContent = completed ? copy.done : copy[scenario];
  speech.textContent = completed ? copy.doneSpeech : copy[scenario + 'Speech'];
  host.textContent = scenario === 'drift' ? copy.driftHost : copy.projectHost;
  for (const button of modeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === scenario));
  }
}

sessionButton.addEventListener('click', () => {
  stopCounting();
  running = !running;
  scenario = 'focus';
  storedMs = 0;
  completed = false;
  render();
  syncTimer();
  if (running && matchMedia('(max-width: 820px)').matches) {
    frame.scrollIntoView({ block: 'nearest' });
  }
});

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    if (completed) {
      storedMs = 0;
      completed = false;
    }
    running = true;
    scenario = button.dataset.mode;
    render();
    syncTimer();
  });
}

localeButton.addEventListener('click', () => {
  locale = locale === 'es' ? 'en' : 'es';
  const copy = text[locale];
  document.documentElement.lang = locale;
  document.title = copy.title;
  localeButton.textContent = locale === 'es' ? 'English' : 'Español';
  localeButton.setAttribute('aria-label', locale === 'es' ? 'Switch to English' : 'Cambiar a español');

  for (const element of document.querySelectorAll('[data-copy]')) {
    element.textContent = copy[element.dataset.copy];
  }
  for (const element of document.querySelectorAll('[data-label]')) {
    const label = copy[element.dataset.label];
    element.setAttribute('aria-label', label);
    if (element.hasAttribute('title')) element.title = label;
  }
  render();
  syncTimer();
});
document.addEventListener('visibilitychange', syncTimer);

const stage = document.getElementById('stage');
const scene = document.getElementById('scene');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let angle = 0;
const viewpoints = [[0, 0], [8, -15], [-7, 15]];

function orient(pitch, yaw) {
  scene.style.setProperty('--pitch', pitch + 'deg');
  scene.style.setProperty('--yaw', yaw + 'deg');
}

document.getElementById('rotate').addEventListener('click', () => {
  angle = (angle + 1) % viewpoints.length;
  orient(...viewpoints[angle]);
});

stage.addEventListener('pointermove', (event) => {
  if (reducedMotion.matches || event.pointerType !== 'mouse') return;
  const box = stage.getBoundingClientRect();
  const [pitch, yaw] = viewpoints[angle];
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  orient(pitch - y * 8, yaw + x * 12);
});
stage.addEventListener('pointerleave', () => orient(...viewpoints[angle]));

render();
